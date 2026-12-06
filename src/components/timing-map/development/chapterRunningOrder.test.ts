import { describe, expect, it } from 'vitest';
import type { TimingSpeaker } from '../shared/format';
import { runningOrderProblems } from '../shared/runningOrder';
import { CHAPTER_PACING } from './chapterRunningOrder';
import { atmosphereSound, atmosphereSoundId, cueSound, cueSoundAddress } from './soundNames';
import { SHORE_GATE, shoreGateChapter, shoreGateOrder, shoreGateScript } from './shoreGateScene';

const cast = (line: { role: string; speaker?: string }): TimingSpeaker =>
  (line.role === 'narrator' || !line.speaker ? { id: 'narrator', name: 'Narrator', voice: 'kokoro:bm_lewis' } : { id: `character:${line.speaker.toLowerCase()}`, name: line.speaker, voice: 'kokoro:af_heart' });
const order = (revision: 1 | 2) => shoreGateOrder(revision, cast, id => (id.includes('waves') ? 'strong waves' : 'strong wind'));
const linesOf = (revision: 1 | 2) => order(revision).items.flatMap(item => (item.type === 'line' ? [item] : []));

describe('a Novel Expanded chapter as a running order', () => {
  it('keeps each Read Aloud line under its own key, with its speaker and its place in the text', () => {
    const script = shoreGateScript(shoreGateChapter(1));
    const lines = linesOf(1);
    expect(lines.map(line => line.id)).toEqual(script.lines.map(line => line.key));
    expect(lines.map(line => [line.speaker, line.text])).toEqual([
      ['narrator', 'Chapter 1. The Shore Gate'],
      ['narrator', 'Lin Yue reached the shore gate as the last light failed.'],
      ['narrator', 'The sect gong sounded once behind her, and the gate swung shut.'],
      ['character:lin yue', '“There is no going back now,”'],
      ['narrator', 'she said.'],
      ['narrator', 'She turned to the sea.'],
      ['narrator', 'The tide roared back.'],
    ]);
    // A line's id is its paragraph and character positions, and its anchor says the same.
    expect(lines[2].id).toBe('c1-p1:57-120');
    expect(lines[2].anchor).toEqual({ blockId: 'c1-p1', start: 57, end: 120 });
    expect(lines[0].anchor).toBeUndefined();
    expect(order(1).speakers.map(speaker => speaker.id)).toEqual(['narrator', 'character:lin yue']);
    expect(runningOrderProblems(order(1))).toEqual([]);
  });

  it('paces lines by where they fall: tighter inside a sentence, wider between paragraphs', () => {
    expect(linesOf(1).map(line => line.gapMs)).toEqual([
      undefined,
      CHAPTER_PACING.afterTitleMs,
      CHAPTER_PACING.nextSentenceMs,
      CHAPTER_PACING.nextParagraphMs,
      undefined,
      CHAPTER_PACING.nextParagraphMs,
      CHAPTER_PACING.nextSentenceMs,
    ]);
    expect(order(1).items.at(-1)).toEqual({ type: 'pause', ms: CHAPTER_PACING.closingMs });
  });

  it('hangs the Sound Cue on the line that begins at its words, under the cue\'s own id', () => {
    const [cue] = shoreGateChapter(1).soundCues;
    expect(order(1).moments).toEqual([{
      id: cue.id, kind: 'sound-cue', line: 'c1-p1:57-120', sound: cueSound(SHORE_GATE.gong), render: 'live', caption: '[gong strikes]', volume: 1,
    }]);
    expect(cueSoundAddress(order(1).moments![0].sound)).toBe(SHORE_GATE.gong);
    expect(cueSoundAddress('atmosphere:wind')).toBeUndefined();
  });

  it('opens with the chapter\'s atmosphere and begins its change with the line that holds the change\'s word', () => {
    const [opening, change] = order(1).layers!;
    const seaLine = linesOf(1).at(-1)!;
    expect(seaLine.text).toBe('The tide roared back.');
    expect(opening).toMatchObject({ id: 'atmosphere:opening', sound: atmosphereSound(SHORE_GATE.openingAtmosphere), toLine: seaLine.id, render: 'live', loop: true, duckUnderSpeech: true, caption: '[strong wind]' });
    expect(change).toMatchObject({ id: 'atmosphere-change:shore-gate', sound: atmosphereSound(SHORE_GATE.changedAtmosphere), fromLine: seaLine.id, caption: '[strong waves]' });
    // The change sits on one word inside the line, so it begins with the line.
    expect(change.anchor!.start).toBeGreaterThan(seaLine.anchor!.start);
    expect(atmosphereSoundId(change.sound)).toBe(SHORE_GATE.changedAtmosphere);
  });

  it('changes nothing but the edited line\'s words when one line is made longer', () => {
    const before = linesOf(1);
    const after = linesOf(2);
    expect(after.map(line => line.speaker)).toEqual(before.map(line => line.speaker));
    expect(after.map(line => line.text).filter((text, index) => text !== before[index].text)).toEqual([
      'Lin Yue reached the shore gate as the last light failed over the water, three days later than she had sworn.',
    ]);
    // The cue keeps its id and still hangs on the line that begins at its words, wherever that line now sits.
    expect(order(2).moments![0].id).toBe(order(1).moments![0].id);
    expect(after.find(line => line.id === order(2).moments![0].line)!.text).toBe('The sect gong sounded once behind her, and the gate swung shut.');
    expect(order(2).layers).toEqual(order(1).layers);
  });
});
