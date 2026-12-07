import { describe, expect, it } from 'vitest';
import { currentLine, linesAt, parseTimingMap, placeInRebuild, resumePointAt, resumeTime, timingCaptions, timingPairNames, type TimingMap } from './format';

/** The proposal's own example: a Novel Expanded chapter's voice-only file. */
const example = (): TimingMap => ({
  format: 'seihouse.timing/1',
  id: 'ne:book-123:ch-12:en:voice',
  revision: 3,
  builtAt: '2026-12-03T21:00:00Z',
  builtFrom: 'sha256:9f2c',
  audio: { file: 'ch-12.r3.mp3', sha256: '4be1', durationMs: 1_262_480, sampleRate: 48_000, codec: 'mp3', bitrate: 'cbr-96k', mix: 'voice', loudness: { lufs: -16, truePeakDb: -1 } },
  source: { app: 'novel-expanded', work: 'book-123', unit: 'ch-12', language: 'en' },
  speakers: [{ id: 'narrator', name: 'Narrator', voice: 'kokoro:bm_lewis' }],
  sections: [{ id: 'ch-12', kind: 'chapter', title: 'The Pier', startMs: 0, endMs: 1_262_480, toc: true }],
  lines: [
    { id: 'p14:0-28', section: 'ch-12', speaker: 'narrator', lane: 0, startMs: 41_230, endMs: 43_010, text: 'The door slammed behind her.',
      anchor: { blockId: 'p14', start: 0, end: 28 }, clip: { key: 'kokoro-1/bm_lewis/3a7d', placedMs: 41_190, leadInMs: 40 } },
    { id: 'p14:29-51', section: 'ch-12', speaker: 'narrator', lane: 0, startMs: 43_310, endMs: 45_120, text: 'The beach roared back.',
      anchor: { blockId: 'p14', start: 29, end: 51 }, clip: { key: 'kokoro-1/bm_lewis/c81e', placedMs: 43_260, leadInMs: 50 } },
  ],
  moments: [{ id: 'sound-cue:p14:0-16', kind: 'sound-cue', atMs: 41_230, line: 'p14:0-28', sound: 'cue:door-slam-03', render: 'live', caption: '[door slams]', onSeek: 'skip' }],
  layers: [{ id: 'atmosphere:change', kind: 'atmosphere', startMs: 43_310, endMs: 1_262_480, fromLine: 'p14:29-51', anchor: { blockId: 'p14', start: 39, end: 45 },
    snap: 'line-start', sound: 'atmosphere:surf-02', loop: true, fadeInMs: 1_500, fadeOutMs: 3_000, duckUnderSpeech: true, render: 'live', caption: '[waves]' }],
});

const changed = (change: (map: TimingMap) => void) => { const map = example(); change(map); return parseTimingMap(JSON.parse(JSON.stringify(map))); };

describe('reading a Timing Map', () => {
  it('reads the proposal\'s example', () => {
    expect(parseTimingMap(JSON.parse(JSON.stringify(example())))).toMatchObject({ ok: true });
  });

  it('ignores fields and kinds it does not know', () => {
    const reading = changed(map => {
      Object.assign(map, { somethingNew: true });
      map.moments.push({ id: 'spark', kind: 'a-kind-from-later', atMs: 50_000, sound: 'x', render: 'baked' });
    });
    expect(reading.ok).toBe(true);
  });

  it('reads later additions to version 1 and refuses another major version or format', () => {
    expect(changed(map => { map.format = 'seihouse.timing/1'; }).ok).toBe(true);
    expect(changed(map => { map.format = 'seihouse.timing/2'; })).toMatchObject({ ok: false });
    expect(changed(map => { map.format = 'sap-cues/1'; })).toMatchObject({ ok: false });
    expect(parseTimingMap(null)).toMatchObject({ ok: false });
  });

  it('refuses times it cannot trust', () => {
    expect(changed(map => { map.lines[0].startMs = 41_230.5; }).ok).toBe(false);
    expect(changed(map => { map.lines[0].endMs = 41_000; }).ok).toBe(false);
    expect(changed(map => { map.lines.reverse(); }).ok).toBe(false);
    expect(changed(map => { map.lines[1].startMs = 42_000; }).ok).toBe(false);
    expect(changed(map => { map.moments[0].line = 'not-a-line'; }).ok).toBe(false);
    expect(changed(map => { map.layers[0].endMs = 2_000_000; }).ok).toBe(false);
    expect(changed(map => { (map.moments[0] as { render: string }).render = 'sometimes'; }).ok).toBe(false);
    expect(changed(map => { (map.audio as { file?: string }).file = undefined; }).ok).toBe(false);
  });

  it('refuses a speaker that is not a speaker', () => {
    expect(changed(map => { (map.speakers as unknown[])[0] = null; })).toEqual({ ok: false, reason: 'A speaker has no id or name.' });
    expect(changed(map => { (map.speakers as unknown[]).push({ id: 'guest' }); }).ok).toBe(false);
    expect(changed(map => { map.speakers.push({ id: 'guest', name: 'Guest' }); }).ok).toBe(true);
  });

  it('lets a line on lane 1 overlap the line before it', () => {
    const reading = changed(map => {
      map.lines = [
        { id: 'track-3:a2', speaker: 'host-a', lane: 0, startMs: 352_400, endMs: 358_900, text: 'A' },
        { id: 'track-3:b2', speaker: 'host-b', lane: 1, startMs: 358_600, endMs: 361_200, text: 'B' },
      ];
      map.moments = [];
      map.layers = [];
    });
    expect(reading.ok).toBe(true);
    if (!reading.ok) return;
    expect(linesAt(reading.map, 358_700).map(line => line.id)).toEqual(['track-3:a2', 'track-3:b2']);
    expect(linesAt(reading.map, 359_000).map(line => line.id)).toEqual(['track-3:b2']);
  });

  it('still finds a long line under any number of short ones spoken over it', () => {
    // One host talks for ten seconds while the other nine each say a second's worth.
    const long = { id: 'long', speaker: 'host-a', lane: 0, startMs: 300, endMs: 10_300, text: 'A' };
    const short = Array.from({ length: 9 }, (_, index) => ({ id: `short-${index + 1}`, speaker: 'host-b', lane: index + 1, startMs: 400 + index * 100, endMs: 1_400 + index * 100, text: 'B' }));
    const crowd = { lines: [long, ...short] };
    expect(linesAt(crowd, 1_250).map(line => line.id)).toEqual(['long', ...short.map(line => line.id)]);
    expect(linesAt(crowd, 2_200).map(line => line.id)).toEqual(['long']);
    expect(currentLine(crowd, 2_200)?.id).toBe('long');
  });
});

describe('finding the place in a map', () => {
  const map = example();

  it('finds the line being spoken, and holds the line just spoken through the pause after it', () => {
    expect(currentLine(map, 41_229)).toBeUndefined();
    expect(currentLine(map, 41_230)?.id).toBe('p14:0-28');
    expect(linesAt(map, 43_100)).toEqual([]);
    expect(currentLine(map, 43_100)?.id).toBe('p14:0-28');
    expect(currentLine(map, 43_310)?.id).toBe('p14:29-51');
    expect(currentLine(map, 900_000)?.id).toBe('p14:29-51');
  });

  it('keeps a listener\'s place as a line and an offset, so it survives a rebuild', () => {
    const place = resumePointAt(map, 44_000);
    expect(place).toEqual({ lineId: 'p14:29-51', offsetMs: 690, clip: { key: 'kokoro-1/bm_lewis/c81e', nth: 0 } });
    // The next build moved everything three seconds later.
    const rebuilt = example();
    for (const line of rebuilt.lines) { line.startMs += 3_000; line.endMs += 3_000; }
    expect(resumeTime(rebuilt, place!)).toBe(47_000);
    expect(resumeTime(rebuilt, { lineId: 'a-line-that-was-cut', offsetMs: 10 })).toBeUndefined();
    // A line that got shorter: the place is no further than its end.
    expect(resumeTime(rebuilt, { lineId: 'p14:29-51', offsetMs: 60_000 })).toBe(48_120);
  });

  it('keeps a place in the pause after a line, for as long as the pause still runs', () => {
    // 90 ms into the 300 ms pause after the first line.
    const place = resumePointAt(map, 43_100)!;
    expect(place).toEqual({ lineId: 'p14:0-28', offsetMs: 1_780, pauseMs: 90, clip: { key: 'kokoro-1/bm_lewis/3a7d', nth: 0 } });
    expect(resumeTime(map, place)).toBe(43_100);
    expect(placeInRebuild(map, map, 43_100)).toBe(43_100);
    // A rebuild that closes the pause up to 50 ms: the place is where the next line begins.
    const closer = example();
    closer.lines[1].startMs = 43_060;
    expect(resumeTime(closer, place)).toBe(43_060);
    // After the last line, the pause runs to the end of the file.
    const tail = resumePointAt(map, 45_500)!;
    expect(tail).toMatchObject({ lineId: 'p14:29-51', offsetMs: 1_810, pauseMs: 380 });
    expect(resumeTime(map, tail)).toBe(45_500);
  });

  it('finds a line a rebuild renamed by its clip, and the right one of two lines that share a clip', () => {
    const twice = example();
    // "she said." twice: the same clip, spoken at two places.
    twice.lines.push(
      { id: 'p15:30-39', speaker: 'narrator', lane: 0, startMs: 50_000, endMs: 50_600, text: 'she said.', clip: { key: 'kokoro-1/bm_lewis/5a1d', placedMs: 49_950, leadInMs: 50 } },
      { id: 'p16:41-50', speaker: 'narrator', lane: 0, startMs: 60_000, endMs: 60_600, text: 'she said.', clip: { key: 'kokoro-1/bm_lewis/5a1d', placedMs: 59_950, leadInMs: 50 } },
    );
    const place = resumePointAt(twice, 60_200)!;
    expect(place).toEqual({ lineId: 'p16:41-50', offsetMs: 200, clip: { key: 'kokoro-1/bm_lewis/5a1d', nth: 1 } });
    // An edit earlier in each paragraph renamed both lines.
    const rebuilt = example();
    rebuilt.lines.push(
      { ...twice.lines[2], id: 'p15:44-53', startMs: 51_000, endMs: 51_600 },
      { ...twice.lines[3], id: 'p16:55-64', startMs: 62_000, endMs: 62_600 },
    );
    expect(resumeTime(rebuilt, place)).toBe(62_200);
    expect(placeInRebuild(twice, rebuilt, 50_100)).toBe(51_100);
    // An id that now names a different line is not trusted over the clip.
    rebuilt.lines[2].id = 'p16:41-50';
    rebuilt.lines[2].clip = { key: 'kokoro-1/bm_lewis/other', placedMs: 50_950, leadInMs: 50 };
    expect(resumeTime(rebuilt, place)).toBeUndefined();
  });

  it('tells two lines with the very same words apart by the lines around them, when one build takes over from another', () => {
    type Line = TimingMap['lines'][number];
    const said = (id: string, startMs: number): Line =>
      ({ id, speaker: 'narrator', lane: 0, startMs, endMs: startMs + 600, text: 'she said.', clip: { key: 'kokoro-1/bm_lewis/5a1d', placedMs: startMs - 50, leadInMs: 50 } });
    const go = (id: string, startMs: number): Line =>
      ({ id, speaker: 'narrator', lane: 0, startMs, endMs: startMs + 400, text: '“Go,”', clip: { key: 'kokoro-1/bm_lewis/90b2', placedMs: startMs - 50, leadInMs: 50 } });
    // "she said." twice, with a spoken line between them.
    const before = example();
    before.lines.push(said('c1-p15:30-39', 50_000), go('c1-p16:0-5', 55_000), said('c1-p16:6-15', 60_000));

    // A paragraph is written in ahead of everything, with a "she said." of its own: every line after it is renamed, and there are three of them now.
    const after = example();
    after.lines = [said('c1-p13:20-29', 30_000), ...after.lines, said('c1-p16:30-39', 53_000), go('c1-p17:0-5', 58_000), said('c1-p17:6-15', 63_000)];
    for (const [index, line] of after.lines.entries()) line.id = `renamed-${index}`;
    // The listener, 200 ms into the second of the two, stays in it; so does one in the first.
    expect(placeInRebuild(before, after, 60_200)).toBe(63_200);
    expect(placeInRebuild(before, after, 50_200)).toBe(53_200);
    expect(placeInRebuild(before, after, 44_000)).toBe(44_000);

    // The listener's own "she said." is rewritten and the later one is not: the new words are heard from their start, and the later line is not jumped to.
    const rewritten = example();
    rewritten.lines.push(
      { ...said('c1-p15:30-44', 50_000), text: 'she whispered.', clip: { key: 'kokoro-1/bm_lewis/77aa', placedMs: 49_950, leadInMs: 50 } },
      go('c1-p16:0-5', 55_500), said('c1-p16:6-15', 60_500),
    );
    expect(placeInRebuild(before, rewritten, 50_300)).toBe(50_000);
    expect(placeInRebuild(before, rewritten, 60_200)).toBe(60_700);

    // The first of the two is cut: a listener in the second is still in it, and one who was in the first is at the start of what follows.
    const cut = example();
    cut.lines.push(go('c1-p15:0-5', 53_000), said('c1-p15:6-15', 58_000));
    expect(placeInRebuild(before, cut, 60_200)).toBe(58_200);
    expect(placeInRebuild(before, cut, 50_200)).toBe(53_000);
  });

  it('keeps a listener in the same words when one of two identical lines side by side is dropped', () => {
    type Line = TimingMap['lines'][number];
    const said = (id: string, startMs: number): Line =>
      ({ id, speaker: 'narrator', lane: 0, startMs, endMs: startMs + 600, text: 'she said.', clip: { key: 'kokoro-1/bm_lewis/5a1d', placedMs: startMs - 50, leadInMs: 50 } });
    const go = (id: string, startMs: number): Line =>
      ({ id, speaker: 'narrator', lane: 0, startMs, endMs: startMs + 400, text: '“Go,”', clip: { key: 'kokoro-1/bm_lewis/90b2', placedMs: startMs - 50, leadInMs: 50 } });
    const before = example();
    before.lines.push(said('a', 50_000), said('b', 52_000), go('z', 55_000));
    // One "she said." is gone. The order of the lines cannot say which, and pairs the first with the one that is left.
    const after = example();
    after.lines.push(said('b', 50_000), go('z', 53_000));
    // A listener in either is 200 ms into the one that is left, not thrown on to the next line.
    expect(placeInRebuild(before, after, 50_200)).toBe(50_200);
    expect(placeInRebuild(before, after, 52_200)).toBe(50_200);
    // And one in the pause after the second is in the pause after it.
    expect(placeInRebuild(before, after, 52_700)).toBe(50_700);

    // Rewritten instead of dropped, the new words stand in its place and are heard from their start.
    const rewritten = example();
    rewritten.lines.push(said('a', 50_000), { ...said('b', 52_000), text: 'she whispered.', clip: { key: 'kokoro-1/bm_lewis/77aa', placedMs: 51_950, leadInMs: 50 } }, go('z', 55_000));
    expect(placeInRebuild(before, rewritten, 52_200)).toBe(52_000);
    // Dropped from between other words, the place is the start of what follows, as before.
    const apart = example();
    apart.lines.push(said('a', 50_000), go('y', 52_000), said('b', 54_000), go('z', 57_000));
    const cut = example();
    cut.lines.push(said('a', 50_000), go('y', 52_000), go('z', 55_000));
    expect(placeInRebuild(apart, cut, 54_200)).toBe(55_000);
  });

  it('keeps a listener in the same words when what stood between two identical lines is dropped with one of them', () => {
    type Line = TimingMap['lines'][number];
    const spoken = (id: string, startMs: number, text: string, clip: string): Line =>
      ({ id, speaker: 'narrator', lane: 0, startMs, endMs: startMs + 600, text, clip: { key: `kokoro-1/bm_lewis/${clip}`, placedMs: startMs - 50, leadInMs: 50 } });
    const said = (id: string, startMs: number) => spoken(id, startMs, 'she said.', '5a1d');
    // "she said." "Wait." "she said." "Go,"
    const before = example();
    before.lines.push(said('a', 50_000), spoken('x', 51_000, 'Wait.', '1c3e'), said('b', 52_000), spoken('z', 53_000, '“Go,”', '90b2'));
    // "Wait." and one "she said." are gone. Nothing says whether the "she said." that is left was the first or the second.
    const after = example();
    after.lines.push(said('s', 50_000), spoken('z', 51_000, '“Go,”', '90b2'));
    // A listener 200 ms into the second hears the rest of the same words and then "Go," as the old build would have played them. Sent on to "Go," instead, a listener whose line was the one kept would lose the rest of it.
    expect(placeInRebuild(before, after, 52_200)).toBe(50_200);
    // A listener in the first is in the one that is left as well.
    expect(placeInRebuild(before, after, 50_200)).toBe(50_200);
    // And one who was in "Wait.", which no line of the new build repeats, is at the start of what follows.
    expect(placeInRebuild(before, after, 51_200)).toBe(51_000);
  });

  it('keeps a listener\'s place in a build too long to compare line against line', () => {
    type Line = TimingMap['lines'][number];
    // 1,200 lines a second apart. Every tenth is the same "she said."; the rest are said once.
    const spoken = (index: number, startMs: number, text = index % 10 === 9 ? 'she said.' : `Sentence ${index}.`): Line =>
      ({ id: `line-${startMs}`, speaker: 'narrator', lane: 0, startMs, endMs: startMs + 600, text, clip: { key: `kokoro-1/bm_lewis/${text}`, placedMs: startMs - 50, leadInMs: 50 } });
    const long = (lines: Line[]): TimingMap => ({ ...example(), lines, audio: { ...example().audio, durationMs: lines.length * 1_000 + 1_000 } });
    const before = long(Array.from({ length: 1_200 }, (_, index) => spoken(index, index * 1_000)));
    // The rebuild rewrites the first line and the last, so neither end pairs off as it stands, and writes three lines in after the fifth, one of them a "she said." of its own.
    const kept = before.lines.map(line => ({ ...line }));
    kept[0] = spoken(0, 0, 'A new first sentence.');
    kept[1_199] = spoken(1_199, 1_199_000, 'A new last sentence.');
    kept.splice(5, 0, spoken(-1, 0, 'A new sentence.'), spoken(-2, 0, 'she said.'), spoken(-3, 0, 'Another new sentence.'));
    const after = long(kept.map((line, index) => ({ ...line, id: `renamed-${index}`, startMs: index * 1_000, endMs: index * 1_000 + 600 })));

    // A listener in the middle of the build stays in their line, three lines later than it was.
    expect(placeInRebuild(before, after, 600_200)).toBe(603_200);
    // So does one in a "she said.": the 30th of them, not the one written in before it.
    expect(before.lines[299].text).toBe('she said.');
    expect(placeInRebuild(before, after, 299_200)).toBe(302_200);
    expect(placeInRebuild(before, after, 9_200)).toBe(12_200);
    // Before the new lines, nothing moved; and the rewritten last line is heard from its start.
    expect(placeInRebuild(before, after, 3_200)).toBe(3_200);
    expect(placeInRebuild(before, after, 1_199_300)).toBe(1_202_000);
  });

  it('keeps a listener on their line when the whole file is voiced again: the line from its beginning, or the pause after it', () => {
    const revoiced = example();
    for (const line of revoiced.lines) line.clip = { ...line.clip!, key: line.clip!.key.replace('bm_lewis', 'af_heart') };
    // The other voice takes longer over the same words.
    Object.assign(revoiced.lines[0], { startMs: 41_630, endMs: 43_910 });
    Object.assign(revoiced.lines[1], { startMs: 44_310, endMs: 46_620 });
    // Half-way through a line is not a place in another recording of it.
    expect(placeInRebuild(map, revoiced, 44_000)).toBe(44_310);
    // The pause after a line is: 90 ms into it.
    expect(placeInRebuild(map, revoiced, 43_100)).toBe(44_000);
    // A line given to another speaker is not the same line: the place is the start of what follows the last line both hold.
    const given = example();
    given.speakers.push({ id: 'lin-yue', name: 'Lin Yue', voice: 'kokoro:af_heart' });
    given.lines[1].speaker = 'lin-yue';
    expect(placeInRebuild(map, given, 44_000)).toBe(43_310);
  });

  it('gives captions: each line, and a label for each sound', () => {
    expect(timingCaptions(map).map(caption => [caption.startMs, caption.kind, caption.text])).toEqual([
      [41_230, 'line', 'The door slammed behind her.'],
      [41_230, 'sound', '[door slams]'],
      [43_310, 'line', 'The beach roared back.'],
      [43_310, 'sound', '[waves]'],
    ]);
  });

  it('names a build\'s pair with its revision in both names', () => {
    expect(timingPairNames('ch-12', 3)).toEqual({ audio: 'ch-12.r3.mp3', map: 'ch-12.r3.timing.json' });
  });
});
