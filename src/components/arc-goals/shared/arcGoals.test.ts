import { describe, expect, it } from 'vitest';
import { ARC_GOAL_CHAPTERS, ARC_GOAL_COUNT, ARC_LENGTH, ARC_LOOKAHEAD_TEXT_LIMIT, MAX_ARC_GOALS, MAX_ARC_LOOKAHEAD, MAX_ROADMAP_ARCS, activeArcGoal, arcGenerationContext, arcGoalSegments, arcLookaheadFromPlans, arcPlanFromDraft, arcPlanPacingProblem, confirmArcGoal, createArcChapterPosition, editArcPlan, normalizeArcLookahead, validateArcPlan, type ArcPlan } from '@seihouse/sen/arc-goals';

const plan: ArcPlan = { arcNumber: 1, goals: [
  { id: 'rank', text: 'Reach Foundation rank.', chapters: 21 },
  { id: 'enemy', text: 'Kill the invader.', chapters: 9 },
] };

describe('Central SEN arc authority', () => {
  it('owns exactly 30 chapters and reads any saved plan of one through ten goals', () => {
    expect(ARC_LENGTH).toBe(30);
    expect(createArcChapterPosition(30)).toMatchObject({ arcNumber: 1, chapterInArc: 30, display: 'Arc 1 — Chapter 30/30' });
    expect(createArcChapterPosition(31)).toMatchObject({ arcNumber: 2, chapterInArc: 1 });
    expect(() => createArcChapterPosition(1, 50)).toThrow('exactly 30');
    expect(MAX_ARC_GOALS).toBe(10);
    for (let count = 1; count <= MAX_ARC_GOALS; count++) {
      const goals = Array.from({ length: count }, (_, index) => ({ id: String(index), text: 'Goal', chapters: index ? 1 : 31 - count }));
      expect(validateArcPlan({ arcNumber: 1, goals }).goals).toHaveLength(count);
    }
    expect(() => validateArcPlan({ arcNumber: 1, goals: [] })).toThrow();
    expect(() => validateArcPlan({ arcNumber: 1, goals: Array.from({ length: 11 }, (_, i) => ({ id: String(i), text: 'Goal', chapters: i ? 2 : 10 })) })).toThrow('one through 10');
  });

  it('works out how many goals a planned arc has from the longest and shortest step', () => {
    expect(ARC_GOAL_CHAPTERS).toEqual({ min: 3, max: 8 });
    // 30 chapters at most 8 a goal needs 4 goals; at 3 a goal, 10 fit.
    expect(ARC_GOAL_COUNT).toEqual({ min: 4, max: 10 });
  });

  it('holds every model-planned arc to a route of four to ten steps, none longer than eight chapters', () => {
    const draft = (chapters: number[]) => ({ goals: chapters.map((count, index) => ({ text: `Step ${index + 1}.`, chapters: count })) });
    // The three long waits models default to are refused, however they split.
    expect(() => arcPlanFromDraft(draft([10, 10, 10]), 2)).toThrow('4 to 10 goals; this one has 3');
    expect(() => arcPlanFromDraft(draft([8, 8, 14]), 2)).toThrow('4 to 10 goals');
    expect(() => arcPlanFromDraft(draft([12, 6, 6, 6]), 2)).toThrow('at most 8 chapters; "Step 1." takes 12');
    expect(arcPlanFromDraft(draft([8, 8, 7, 7]), 2).goals).toHaveLength(4);
    expect(arcPlanFromDraft(draft([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), 2).goals).toHaveLength(10);
    // A plan saved before the rule still reads; only new plans are held to it.
    expect(arcPlanPacingProblem(plan)).toContain('this one has 2');
    expect(arcGoalSegments(plan)).toHaveLength(2);
  });

  it('allows unequal weights and covers every chapter with sequential non-overlapping segments', () => {
    const segments = arcGoalSegments(plan);
    expect(segments.map(goal => [goal.startChapter, goal.endChapter])).toEqual([[1, 21], [22, 30]]);
    const completed = [{ goalId: 'rank', chapterNumber: 21, evidence: 'She reached Foundation rank.' }];
    for (let chapter = 1; chapter <= 30; chapter++) {
      expect(segments.filter(goal => chapter >= goal.startChapter && chapter <= goal.endChapter)).toHaveLength(1);
      expect(activeArcGoal(plan, chapter, completed).id).toBe(chapter <= 21 ? 'rank' : 'enemy');
    }
  });

  it('uses prose evidence for completion and never advances an unconfirmed goal', () => {
    const context = arcGenerationContext(plan, 21, 'Unite the heavens.');
    expect(confirmArcGoal(context, 21, 'She tried.', { goalId: 'rank', completed: true, evidence: 'She reached Foundation rank.' })).toBeUndefined();
    expect(confirmArcGoal(context, 21, 'She tried.', { goalId: 'rank', completed: false, evidence: 'She tried.' })).toBeUndefined();
    const done = confirmArcGoal(context, 21, 'She reached Foundation rank.', { goalId: 'rank', completed: true, evidence: 'She reached Foundation rank.' });
    expect(done?.chapterNumber).toBe(21);
    expect(arcGenerationContext(plan, 22, 'Ending').activeGoal.id).toBe('rank');
    expect(arcGenerationContext(plan, 22, 'Ending', [done!]).activeGoal.id).toBe('enemy');
  });

  it('hands a goal reached early to the next at once; the next keeps its own deadline and gains the spare chapters', () => {
    const reached = (goalId: string, chapterNumber: number) => ({ arcNumber: 1, goalId, chapterNumber, evidence: 'It happened.' });
    // Rank is reached in Chapter 5 of its 21: the invader is the goal from Chapter 6, still due by Chapter 30.
    expect(activeArcGoal(plan, 5, [reached('rank', 5)]).id).toBe('rank');
    expect(arcGenerationContext(plan, 6, 'Ending', [reached('rank', 5)])).toMatchObject({
      activeGoal: { id: 'enemy', startChapter: 6, endChapter: 30 }, completionDeadline: 30, positionInSegment: 1, completionConfirmed: false,
    });
    // Every goal reached early: the last stays active, as reached, for the rest of the arc.
    expect(arcGenerationContext(plan, 12, 'Ending', [reached('rank', 5), reached('enemy', 11)])).toMatchObject({
      activeGoal: { id: 'enemy', startChapter: 6 }, positionInSegment: 7, completionConfirmed: true,
    });
    // A goal missed at its deadline hands over where it always did.
    const missed = { arcNumber: 1, goalId: 'rank', chapterNumber: 21, evidence: '', outcome: 'missed' as const };
    expect(arcGenerationContext(plan, 22, 'Ending', [missed])).toMatchObject({ activeGoal: { id: 'enemy', startChapter: 22 }, positionInSegment: 1 });
  });

  it('allows unrestricted edits as new validated plan revisions', () => {
    const edited: ArcPlan = { ...plan, goals: [
      { id: 'enemy', text: 'Expose the invader before the duel.', chapters: 12 },
      { id: 'rank', text: 'Reach Foundation rank through the surviving path.', chapters: 18 },
    ] };
    expect(editArcPlan(plan, edited)).toEqual(edited);
    expect(() => editArcPlan(plan, { ...edited, goals: [{ ...edited.goals[0], chapters: 13 }, edited.goals[1]] })).toThrow('total 30');
    expect(() => editArcPlan(plan, { ...edited, arcNumber: 2 })).toThrow('another arc');
  });
});

describe('Arcs planned as they begin', () => {
  it('keeps a usable look-ahead: arcs after the last planned one, within the length, one line each, nearest first, at most two', () => {
    expect(normalizeArcLookahead([
      { arcNumber: 4, direction: 'Four.' }, { arcNumber: 1, direction: 'Already planned.' }, { arcNumber: 2, direction: ' Two,\n  across lines. ' },
      { arcNumber: 2, direction: 'A second Arc 2.' }, { arcNumber: 3, direction: 'Three.' }, { arcNumber: 9, direction: 'Past the end.' }, { arcNumber: 5, direction: '   ' }, 'junk',
    ], { afterArc: 1, plannedArcCount: 5 })).toEqual([{ arcNumber: 2, direction: 'Two, across lines.' }, { arcNumber: 3, direction: 'Three.' }]);
    expect(normalizeArcLookahead('not a list', { afterArc: 1 })).toEqual([]);
    expect(normalizeArcLookahead([{ arcNumber: 2, direction: 'x'.repeat(ARC_LOOKAHEAD_TEXT_LIMIT + 50) }], { afterArc: 1 })[0].direction).toHaveLength(ARC_LOOKAHEAD_TEXT_LIMIT);
    expect(MAX_ARC_LOOKAHEAD).toBe(2);
  });

  it('turns saved later arcs into a look-ahead for Blueprints that planned every arc', () => {
    const later = [2, 3, 4].map(arcNumber => ({ arcNumber, goals: [{ id: `arc-${arcNumber}-a`, text: `Arc ${arcNumber} begins.`, chapters: 15 }, { id: `arc-${arcNumber}-b`, text: `Arc ${arcNumber} ends.`, chapters: 15 }] }));
    expect(arcLookaheadFromPlans(later, { afterArc: 1, plannedArcCount: 4 })).toEqual([
      { arcNumber: 2, direction: 'Arc 2 begins. Then Arc 2 ends.' }, { arcNumber: 3, direction: 'Arc 3 begins. Then Arc 3 ends.' },
    ]);
  });

  it('gives a planned arc its number and goal identities no other arc uses, whatever the draft carried', () => {
    const plan = arcPlanFromDraft({ arcNumber: 9, goals: [{ id: 'arc-1-a', text: 'Dive\nto the stacks.', chapters: 8 }, { text: 'Reopen the archive.', chapters: 8 }, { text: 'Read the sealed index.', chapters: 7 }, { text: 'Escape the stacks.', chapters: 7 }] }, 2, ['arc-2-1']);
    expect(plan).toEqual({ arcNumber: 2, goals: [{ id: 'arc-2-1-2', text: 'Dive to the stacks.', chapters: 8 }, { id: 'arc-2-2', text: 'Reopen the archive.', chapters: 8 }, { id: 'arc-2-3', text: 'Read the sealed index.', chapters: 7 }, { id: 'arc-2-4', text: 'Escape the stacks.', chapters: 7 }] });
    expect(() => arcPlanFromDraft({ goals: [{ text: 'Too short.', chapters: 12 }] }, 2)).toThrow('total 30');
    expect(() => arcPlanFromDraft({}, 2)).toThrow('no goals');
  });

  it('settles a planned route whose chapters do not add up to the arc, keeping each goal\'s share (SENSEI, 2026-12-03)', () => {
    const chaptersOf = (counts: number[]) => arcPlanFromDraft({ goals: counts.map((chapters, index) => ({ text: `Step ${index + 1}.`, chapters })) }, 1)
      .goals.map(goal => goal.chapters);
    // One over and two under: the goals nearest the next whole chapter move.
    expect(chaptersOf([5, 5, 6, 6, 5, 4])).toEqual([5, 5, 6, 5, 5, 4]);
    expect(chaptersOf([3, 4, 5, 6, 4, 3, 3])).toEqual([3, 4, 6, 7, 4, 3, 3]);
    // No goal is settled past the longest step, or below one chapter.
    expect(chaptersOf([8, 8, 8, 8])).toEqual([8, 8, 7, 7]);
    expect(chaptersOf([8, 8, 8, 1])).toEqual([8, 8, 8, 6]);
    expect(chaptersOf(Array.from({ length: 10 }, () => 8))).toEqual(Array.from({ length: 10 }, () => 3));
    // A route that already fills the arc is the model's own, untouched.
    expect(chaptersOf([8, 2, 8, 2, 8, 2])).toEqual([8, 2, 8, 2, 8, 2]);
    // Only the arithmetic is settled: what is not a route of steps is still refused.
    expect(() => chaptersOf([10, 10, 9])).toThrow('total 30');
    expect(() => chaptersOf([12, 6, 6, 5])).toThrow('total 30');
    expect(() => chaptersOf([12, 6, 6, 6])).toThrow('at most 8 chapters');
    expect(() => chaptersOf([7.5, 7.5, 7, 7])).toThrow('positive whole chapter allocations');
  });
});
