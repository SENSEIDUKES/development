# SEN Arc Goals

Repository lifecycle and reference rules: [AGENTS.md](../../../AGENTS.md#core-rule).

- **Created:** 2026-09-13
- **Last recorded Workshop update:** 2026-11-19
- **Status:** neutral SEN contract integrated with the DEV HARNESS host
- **Preview:** existing Story Seed ARC workspace and HARNESS Reader Codex chapter recaps
- **Historical source inspection:** DEV implementation audited 2026-09-13; no production replica imported

`shared/arcGoals.ts` is the single authority for arc length, position, goal structure,
validation, sequential segments, completion predicates, active goal selection,
and revision-based plan editing.
`development/ArcPlanView.tsx` is its shared quiet inspector and editor.
The package exposes these through `@seihouse/sen/arc-goals`.

## Ownership and flow

| Behavior | Owner |
| --- | --- |
| Exactly 30 chapters (`ARC_LENGTH`), one standard size the product prices and sells by; a saved plan holds one to ten weighted sequential goals (`MAX_ARC_GOALS`) | Neutral SEN arc contract |
| Every planned arc is a route of steps: 4 to 10 goals (`ARC_GOAL_COUNT`), none longer than 8 chapters (`ARC_GOAL_CHAPTERS`), each an event a chapter can show happening; refused otherwise (`arcPlanPacingProblem`, in `arcPlanFromDraft`). A route whose chapters do not add up to 30 is settled to 30, each goal keeping its share (`settleDraftChapters`) | Neutral SEN arc contract; both planners are asked for it, and a creator's Arc 1 goal over 8 chapters is refused before the Blueprint call |
| A goal's chapters are a budget, not a quota: a goal reached early hands over to the next in the following chapter, which keeps its own deadline (`activeArcGoal`) | Neutral SEN arc contract; the HARNESS response contract tells the writer the deadline is a limit and that every chapter changes the story's situation |
| The story length the creator chooses | Story Seed ARC page, Story Length (`story.optional.arcCount`); left blank, the Blueprint suggests one |
| Destined Ending, story length, Arc 1's goals and the hidden look-ahead | Existing Story Seed Blueprint provider; the Blueprint plans only Arc 1, for the Seed's Story Length when set |
| Creator review and edits before generation | Blueprint review Arc Goals (`BlueprintArcGoalsSection`, reusing `ArcPlanView`): Arc 1 and the story length; Arc 1's first goal is the Seed's Active Arc Goal |
| Arc 1 validation (`validateArcPlan`, `validateBlueprintArcPlan`) | Neutral SEN arc contract and the Story Seed Manifest gate |
| The hidden look-ahead (`ArcLookaheadEntry`, `normalizeArcLookahead`, `arcLookaheadFromPlans`) | Neutral SEN arc contract; only the arc planner reads it, and no reader surface shows it |
| Seed/Blueprint precedence and one-way transfer of Arc 1, the length and the look-ahead | Library `createHarnessFoundationFromStorySeed` (`src/library/story-seed/harnessFoundation.ts`) |
| Durable per-arc revisions, frozen context, confirmed completion | Existing HARNESS story record, controller, and IndexedDB repository |
| Planning each later arc when the reader begins it (`planNextArc`; `ARC_PLAN_DRAFT_SCHEMA`, `arcPlanFromDraft` give it the HARNESS's arc number and goal identities) | HARNESS controller and `shared/arcState.ts` (`arcPlanningContext`, `nextArcStep`) |
| The review before each arc's first chapter (accept or edit), in both modes | HARNESS `arcReviewGap` / `arcGoalEditState`, shown in the Reader's `BlueprintArcPage` (the World Blueprint's goal section) and the Workshop's Blueprint tab |
| Mode edit rules (`arcGoalEditState`): Regular Reader edits active/upcoming arcs while private; Fate Survival sets each arc once before it begins and locks it at generation; completed and missed goals are history in both, and a goal not yet reached never gets a deadline before the next chapter | HARNESS `shared/arcState.ts`, enforced by the controller (`editArcGoals`) |
| Deadline rule: in both modes an unachieved deadline chapter commits and records the goal as missed; the mode decides what a miss means (Regular Reader: off track, continuing past a missed final goal; Fate Survival: a broken route, after which the next chapter must end the story) | HARNESS `commitHarnessArc` / `harnessArcContext` in `shared/arcState.ts` |
| Chapter grouping, plan inspection and editing | HARNESS SEN adapter (`harnessChapterArc` keeps the chapter ending a broken route, and past-final-goal chapters, in the arc they continue), Reader session, and Codex chapter-recap area |
| Active Arc Goal display (arc, goal n of total, text, allocated range, next chapter, deadline/status by mode, the arc's goals) | SEN `FateArcGoalCard` (HARNESS `development/FatePanel.tsx`), shown on the Reader's Fate page and in the Library workspace, reading `harnessArcContext`; `ArcPlanView` marks completed and missed goals |

The Blueprint establishes the Destined Ending and the story's length, plans Arc 1, and
writes a hidden look-ahead: one line each for at most the next two arcs. The reader sees
only Arc 1. Readers change the story as they go, so later arcs are not planned ahead of
time. An authored Seed Active Arc Goal is Arc 1's first goal. HARNESS copies Arc 1 and
the look-ahead once, at creation; subsequent seed changes do not silently overwrite
generated-story state.

When the reader begins a later arc, its goals are planned from where the story is: the
planner receives the earlier arcs' goals with their outcomes, the look-ahead, and
whether this is the final arc, whose last goal is reaching the Destined Ending. It
returns a fresh look-ahead. The World Blueprint's goal section then reappears for the
reader to accept or edit the goals before the arc's first chapter. Plan edits append
effective-chapter revisions per arc. Frozen chapter requests and committed prose remain
historical evidence. Each chapter request carries only the active goal of its own arc,
its deadline, and the arc's position on the planned route, never the look-ahead. Once
every arc of the story's length is written the route is complete and HARNESS stops
rather than inventing another arc.

The creator may set the length up front, as the Story Seed's Story Length on its ARC
page; the Blueprint is then generated for exactly that length and follows it. A length is
10 to 40 arcs (`STORY_LENGTH_ARCS`: 300 to 1,200 chapters); `MAX_ROADMAP_ARCS` (100) is
only the longest a saved story or draft may carry, so ones saved before the range still
load. It may be changed there or in the Blueprint review before the story begins without
a model call, since Arc 1 is always planned as the opening. An older Blueprint planned
for one arc (whose Arc 1 ends at the Destined Ending) records that
(`WorldBlueprint.arcOneScope`) and needs regenerating; the Manifest gate says so.

Completion requires a positive model assessment of the generated prose plus
a continuous exact evidence quotation from that prose. A matching quotation proves
provenance; semantic assessment remains the model's responsibility. Completion is
scoped to arc, goal identity, and wording. A goal completed early hands over at once:
the next goal starts in the following chapter, keeps its own deadline and gains the spare
chapters (`activeArcGoal`). Once every goal of an arc is resolved, the last stays active,
as reached, for the rest of the arc.

Goals are recorded honestly in both Fate modes. A deadline chapter always commits; a
goal it did not achieve is recorded as missed (`ArcGoalCompletion.outcome: 'missed'`,
with no evidence), and the next goal begins at the segment boundary
(`arcGoalResolved`; `arcGoalCompleted` stays true only for a completed goal).
`arcMissedGoals` lists an arc's missed goals. The final arc's last goal is the
Destined Ending itself (`ArcGenerationContext.finalGoal`): completing it, in either
mode, records the story's conclusion. What a miss means belongs to the HARNESS Fate
mode (see the HARNESS README, "Fate modes"): off track in Regular Reader mode, where a
missed final goal lets the story continue past its roadmap toward the same ending; a
count toward a broken route in Fate Survival. No extension, regeneration, reward,
penalty, or automatic retry policy is supplied.

## How many goals

One rule decides the count (SENSEI, 2026-11-18): a goal takes at most 8 chapters, so a
30-chapter arc needs at least 4 goals (30 ÷ 8, rounded up); at 3 chapters a step, at most
10 fit. Models had planned almost every arc as three long goals, which left the writer
holding a goal met in Chapter 1 for seven more chapters. Saved plans are read as they
are; the rule applies to every plan a model writes from now on, so an existing story
gets it from its next arc. Tying goals to cards and tags is proposed in
[Arc goals on cards](../../../docs/plans/arc-goals-on-cards.md).

## Integration boundaries

Story Seed Blueprints saved when every arc was planned keep their Arc 1, and their next
two arcs become the look-ahead; a saved Arc 1 planned for 100-chapter arcs no longer
validates, so its Blueprint plans Arc 1 again. HARNESS schema 27 (arcs of 30 chapters)
upgrades nothing older, by the product owner's decision: every earlier story was a test
story, so an older workspace is kept as an untouched copy and opens empty. Completion
records saved without an outcome read as completed.
The shipped HTTP adapter supports automatic planning, and every chapter-generation
adapter must support that plan operation before its first model call. HARNESS persistence
remains the existing local IndexedDB boundary; this work does not add account/cloud story
synchronization.

## Implementation inventory

The packages and NovelExpanded app built here are the destination. Keep Workshop
controls, fixtures and adapters outside reusable package entries; another repository
changes only when the owner asks. Historical references stay untouched.

## Verification

Focused tests cover allocation invariants, schema resets, seed export round trips,
frozen requests, deadline enforcement, evidence-backed completion, unrestricted
revision-based editing, and automatic boundary planning.

## History

- **2026-12-03:** A planned route whose chapter counts do not add up to 30 is settled
  to 30 instead of refused, each goal keeping its share within 1 to 8 chapters
  (`settleDraftChapters`, in `arcPlanFromDraft`, for the Blueprint's Arc 1 and every
  later arc). A Blueprint had been refused for that arithmetic alone. Too few or too
  many goals, or a goal over 8 chapters, are still refused.
- **2026-11-19:** Every planned arc has 4 to 10 goals of at most 8 chapters, worked
  out from `ARC_GOAL_CHAPTERS`; saved plans of one to ten goals still read.
