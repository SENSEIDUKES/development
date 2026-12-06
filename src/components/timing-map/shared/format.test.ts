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
