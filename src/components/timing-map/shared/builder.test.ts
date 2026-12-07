import { describe, expect, it } from 'vitest';
import { FAKE_RATE, fakeClip, fakeEpisodePorts } from '../../../test-utils/timingMapPorts';
import { buildEpisode } from './builder';
import { sha256Hex } from './fingerprint';
import { parseTimingMap, timingLineChanges } from './format';
import { RUNNING_ORDER_FORMAT, runningOrderProblems, type OrderItem, type OrderLayer, type OrderMoment, type RunningOrder } from './runningOrder';

/** A fake voice speaks 40 ms a character, after 300 ms of silence and before 200 ms more. */
const A = 'abcde';
const B = 'abcdefghij';
const C = 'abc';

const order = (items: OrderItem[], extra: { moments?: OrderMoment[]; layers?: OrderLayer[] } = {}): RunningOrder => ({
  format: RUNNING_ORDER_FORMAT,
  id: 'test:work:unit:en:voice',
  source: { app: 'test', work: 'work', unit: 'unit', language: 'en' },
  mix: 'voice',
  speakers: [{ id: 'narrator', name: 'Narrator', voice: 'fake:low' }, { id: 'hero', name: 'Hero', voice: 'fake:higher' }],
  sections: [{ id: 'unit', kind: 'chapter', title: 'Unit', toc: true }],
  items,
  ...extra,
});
const line = (id: string, text: string, more: Partial<Extract<OrderItem, { type: 'line' }>> = {}): OrderItem => ({ type: 'line', id, speaker: 'narrator', text, section: 'unit', ...more });
const near = (value: number, target: number, within = 2) => expect(Math.abs(value - target), `${value} is not within ${within} of ${target}`).toBeLessThanOrEqual(within);

describe('the episode builder', () => {
  it('lays clips end to end and measures where each voice begins', async () => {
    const { map, audio, names } = await buildEpisode(order([line('a', A), line('b', B)]), { baseName: 'unit', revision: 1, ports: fakeEpisodePorts() });
    const [first, second] = map.lines;
    expect(first.clip?.placedMs).toBe(0);
    near(first.startMs, 300);
    near(first.endMs, 500);
    // The second clip begins where the first one's 700 ms ends; its voice, 300 ms after that.
    expect(second.clip?.placedMs).toBe(700);
    near(second.startMs, 1_000);
    near(second.endMs, 1_400);
    for (const placed of map.lines) expect(placed.clip!.placedMs + placed.clip!.leadInMs).toBe(placed.startMs);
    expect(map.audio.durationMs).toBe(1_600);
    expect(map.sections).toEqual([{ id: 'unit', kind: 'chapter', title: 'Unit', startMs: 0, endMs: 1_600, toc: true }]);
    // The map names its own file and carries its fingerprint.
    expect(names).toEqual({ audio: 'unit.r1.mp3', map: 'unit.r1.timing.json' });
    expect(map.audio.file).toBe('unit.r1.mp3');
    expect(map.audio.sha256).toBe(await sha256Hex(audio));
    expect(parseTimingMap(JSON.parse(JSON.stringify(map))).ok).toBe(true);
  });

  it('keeps only a little of each clip\'s own silence when asked, and adds the gaps the order sets', async () => {
    const { map } = await buildEpisode(order([line('a', A), line('b', B, { gapMs: 270 }), { type: 'pause', ms: 600 }]), {
      baseName: 'unit', revision: 1, ports: fakeEpisodePorts(), edges: { leadInMs: 60, tailMs: 120 },
    });
    near(map.lines[0].startMs, 60);
    // 120 ms of tail, the 270 ms gap, 60 ms of lead-in: 450 ms between the voices.
    near(map.lines[1].startMs - map.lines[0].endMs, 450);
    near(map.lines[1].clip!.leadInMs, 60);
    near(map.audio.durationMs - map.lines[1].endMs, 720);
  });

  it('plays a one-off sound as its line begins, and begins a layer with the line its word is in', async () => {
    const { map } = await buildEpisode(order(
      [line('a', A, { anchor: { blockId: 'p1', start: 0, end: 5 } }), line('b', B, { anchor: { blockId: 'p1', start: 6, end: 16 } })],
      {
        moments: [{ id: 'cue', kind: 'sound-cue', line: 'b', sound: 'cue:door', render: 'live', caption: '[door slams]', volume: 0.9 }],
        layers: [
          { id: 'opening', kind: 'atmosphere', toLine: 'b', sound: 'atmosphere:wind', loop: true, render: 'live' },
          { id: 'change', kind: 'atmosphere', fromLine: 'b', anchor: { blockId: 'p1', start: 10, end: 14 }, sound: 'atmosphere:surf', loop: true, render: 'live' },
        ],
      },
    ), { baseName: 'unit', revision: 1, ports: fakeEpisodePorts() });
    const second = map.lines[1];
    expect(map.moments).toEqual([{ id: 'cue', kind: 'sound-cue', atMs: second.startMs, line: 'b', sound: 'cue:door', render: 'live', caption: '[door slams]', onSeek: 'skip', volume: 0.9 }]);
    expect(map.layers[0]).toMatchObject({ id: 'opening', startMs: 0, endMs: second.startMs });
    expect(map.layers[1]).toMatchObject({ id: 'change', startMs: second.startMs, endMs: map.audio.durationMs, fromLine: 'b', snap: 'line-start' });
    expect(map.layers[0].snap).toBeUndefined();
  });

  it('rebuilds after one line changes: only that line is made, and everything after it moves together', async () => {
    const ports = fakeEpisodePorts();
    const extra = { moments: [{ id: 'cue', kind: 'sound-cue', line: 'c', sound: 'cue:door', render: 'live' as const }] };
    const before = await buildEpisode(order([line('a', A), line('b', B), line('c', C)], extra), { baseName: 'unit', revision: 1, ports });
    const longer = `${A} and then some more`;
    const after = await buildEpisode(order([line('a', longer), line('b', B), line('c', C)], extra), { baseName: 'unit', revision: 2, ports, previous: before.map });

    expect(after.report.made).toEqual(['a']);
    expect(after.report.reused).toEqual(['b', 'c']);
    expect(after.report.unchangedFromPrevious).toBe(2);
    expect(after.map.revision).toBe(2);
    expect(after.map.audio.file).toBe('unit.r2.mp3');
    expect(after.map.builtFrom).not.toBe(before.map.builtFrom);

    const grew = (longer.length - A.length) * 40;
    for (const id of ['b', 'c']) {
      const was = before.map.lines.find(candidate => candidate.id === id)!;
      const now = after.map.lines.find(candidate => candidate.id === id)!;
      near(now.startMs - was.startMs, grew, 1);
      expect(now.clip!.key).toBe(was.clip!.key);
    }
    // Nobody touched a time: the sound is still on its line.
    expect(after.map.moments[0].atMs).toBe(after.map.lines[2].startMs);
    expect(timingLineChanges(before.map, after.map)).toEqual([
      { id: 'a', speaker: 'narrator', text: longer, nowMs: after.map.lines[0].startMs, wasMs: before.map.lines[0].startMs, wasText: A },
      { id: 'b', speaker: 'narrator', text: B, nowMs: after.map.lines[1].startMs, wasMs: before.map.lines[1].startMs },
      { id: 'c', speaker: 'narrator', text: C, nowMs: after.map.lines[2].startMs, wasMs: before.map.lines[2].startMs },
    ]);
  });

  it('gives the same plan the same fingerprint, and a different speaker a different clip', async () => {
    const ports = fakeEpisodePorts();
    const one = await buildEpisode(order([line('a', A)]), { baseName: 'unit', revision: 1, ports });
    const same = await buildEpisode(order([line('a', A)]), { baseName: 'unit', revision: 2, ports });
    const other = await buildEpisode(order([line('a', A, { speaker: 'hero' })]), { baseName: 'unit', revision: 3, ports });
    expect(same.map.builtFrom).toBe(one.map.builtFrom);
    expect(same.report.made).toEqual([]);
    expect(other.report.made).toEqual(['a']);
    expect(other.map.lines[0].clip!.key).not.toBe(one.map.lines[0].clip!.key);
  });

  it('puts a line spoken over another on the next lane, starting before the other ends', async () => {
    const { map } = await buildEpisode(order([line('a', B), line('b', A, { speaker: 'hero', overlapMs: 300 }), line('c', C)]), { baseName: 'unit', revision: 1, ports: fakeEpisodePorts() });
    const [first, over, next] = map.lines;
    expect(over.lane).toBe(1);
    near(first.endMs - over.startMs, 300);
    expect(next.lane).toBe(0);
    expect(next.clip!.placedMs).toBeGreaterThanOrEqual(over.endMs);
  });

  it('keeps an overlap exact at the start of the file by cutting the clip\'s own silence, and refuses one its voice cannot make', async () => {
    // The first speech ends at 500 ms. A voice 300 ms over it begins at 200 ms, which is less than its clip's 300 ms of silence.
    const { map } = await buildEpisode(order([line('a', A), line('b', B, { speaker: 'hero', overlapMs: 300 })]), { baseName: 'unit', revision: 1, ports: fakeEpisodePorts() });
    const first = map.lines.find(candidate => candidate.id === 'a')!;
    const over = map.lines.find(candidate => candidate.id === 'b')!;
    near(first.endMs - over.startMs, 300);
    expect(over.clip!.placedMs).toBe(0);
    near(over.clip!.leadInMs, 200);
    near(over.endMs - over.startMs, B.length * 40);
    // 600 ms over a speech that ends at 500 ms would begin before the file does.
    await expect(buildEpisode(order([line('a', A), line('b', B, { speaker: 'hero', overlapMs: 600 })]), { baseName: 'unit', revision: 1, ports: fakeEpisodePorts() }))
      .rejects.toThrow(/Line "b" cannot be spoken 600 ms over the line before it/);
  });

  it('judges loudness on the finished file, and makes up what an encoder turns down', async () => {
    const ports = fakeEpisodePorts({ encoderGain: 0.9 });
    const { map, report } = await buildEpisode(order([line('a', A), line('b', B)]), { baseName: 'unit', revision: 1, ports });
    near(map.audio.loudness!.lufs, -16, 0.2);
    expect(map.audio.loudness!.truePeakDb).toBeLessThanOrEqual(-0.95);
    expect(ports.encodes).toBeGreaterThan(1);
    expect(report.offsetSamples).toBe(0);
    expect(report.decodedSamples).toBe(report.mixedSamples);
  });

  it('holds a mix that needed no gain to the target too', async () => {
    const ports = fakeEpisodePorts({ encoderGain: 0.9 });
    // The raw sound already measures exactly what is asked for; the encoder then turns it down by 0.9 dB.
    const already = (await ports.measure(fakeClip(A, 'fake:low'), FAKE_RATE)).lufs;
    const { map } = await buildEpisode(order([line('a', A)]), { baseName: 'unit', revision: 1, ports, loudness: { lufs: already, truePeakDb: -1 } });
    near(map.audio.loudness!.lufs, already, 0.2);
    expect(ports.encodes).toBeGreaterThan(1);
  });

  it('refuses a file it cannot bring to the loudness asked for, instead of publishing a quiet one', async () => {
    // Peaks held 30 dB down leave no room for -16 LUFS.
    await expect(buildEpisode(order([line('a', A), line('b', B)]), { baseName: 'unit', revision: 1, ports: fakeEpisodePorts(), loudness: { lufs: -16, truePeakDb: -30 } }))
      .rejects.toThrow(/could not be brought to -16 LUFS under -30 dBTP: it measures -3\d\.\d LUFS/);
  });

  it('builds silence as silence', async () => {
    const quiet = fakeEpisodePorts({ voiceShape: { leadInMs: 300, tailMs: 200, msPerCharacter: 40, level: 0 } });
    const { map, report } = await buildEpisode(order([line('a', A)]), { baseName: 'unit', revision: 1, ports: quiet });
    expect(report.gainDb).toBe(0);
    expect(quiet.encodes).toBe(1);
    expect(map.audio.durationMs).toBe(700);
  });

  it('refuses voices too quiet to measure, instead of publishing them as if they were silence', async () => {
    // Sound, but far under the bottom of the loudness scale: a voice server that answered with next to nothing.
    const faint = fakeEpisodePorts({ voiceShape: { leadInMs: 300, tailMs: 200, msPerCharacter: 40, level: 0.00005 } });
    await expect(buildEpisode(order([line('a', A)]), { baseName: 'unit', revision: 1, ports: faint })).rejects.toThrow(/too quiet to set their loudness/);
    expect(faint.encodes).toBe(0);
  });

  it('refuses a file whose encoder moved the sound, since the map would be wrong', async () => {
    await expect(buildEpisode(order([line('a', A), line('b', B)]), { baseName: 'unit', revision: 1, ports: fakeEpisodePorts({ encoderDelaySamples: 1_105 }) }))
      .rejects.toThrow(/moved the sound/);
  });

  it('says what it does not build yet: baked sounds and song clips', async () => {
    const baked = order([line('a', A)], { moments: [{ id: 'cue', kind: 'sound-cue', line: 'a', sound: 'cue:door', render: 'baked' }] });
    await expect(buildEpisode(baked, { baseName: 'unit', revision: 1, ports: fakeEpisodePorts() })).rejects.toThrow(/Baked sounds are not built yet/);
    const song = order([line('a', A), { type: 'clip', id: 'song', sound: 'vault:track/1', inMs: 0, outMs: 30_000 }]);
    await expect(buildEpisode(song, { baseName: 'unit', revision: 1, ports: fakeEpisodePorts() })).rejects.toThrow(/song/);
  });
});

describe('checking a running order', () => {
  it('names what cannot be built', () => {
    const broken = order([line('a', A, { speaker: 'nobody' }), line('a', ' '), { type: 'pause', ms: 100 }, line('b', B, { overlapMs: 200 })], {
      moments: [{ id: 'cue', kind: 'sound-cue', line: 'gone', sound: 'cue:door', render: 'live' }],
      layers: [{ id: 'change', kind: 'atmosphere', fromLine: 'gone', sound: 'atmosphere:surf', render: 'live' }],
    });
    const problems = runningOrderProblems(broken).join('\n');
    expect(problems).toMatch(/Line "a" has no speaker record/);
    expect(problems).toMatch(/"a" is used by more than one item/);
    expect(problems).toMatch(/Line "a" has no words/);
    expect(problems).toMatch(/Line "b" overlaps something that is not a line/);
    expect(problems).toMatch(/Sound "cue" hangs on a line the order does not hold/);
    expect(problems).toMatch(/Layer "change" begins on a line the order does not hold/);
    expect(runningOrderProblems(order([line('a', A)]))).toEqual([]);
  });
});
