import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCueManifest } from '@seihouse/audio-player';
import { describe, expect, it } from 'vitest';
import { runningOrderFingerprint } from '../../components/timing-map/shared/builder';
import { sha256Hex } from '../../components/timing-map/shared/fingerprint';
import { parseTimingMap, placeInRebuild, resumePointAt, resumeTime, timingLineChanges, timingPairNames, type TimingMap } from '../../components/timing-map/shared/format';
import { mp3GaplessInfo } from '../../components/timing-map/shared/mp3Info';
import { samplesToMs } from '../../components/timing-map/shared/pcm';
import { SHORE_GATE, SHORE_GATE_REVISIONS, shoreGateOrder } from '../../components/timing-map/development/shoreGateScene';
import { sapCuesName } from './chapterBuild';
import { timingPointerName, type TimingPointer } from './publishPair';
import { shoreGateAtmosphereCaption, shoreGateCast } from './shoreGateBuild';

/**
 * The pairs the Timing Map preview plays, as they are committed: each must be
 * the build of the scene as it is written now. When this fails after the
 * scene, the pacing or the builder changed, run `npm run build:timing-map-scene`.
 */
const folder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public/timing-map/shore-gate');
const bytes = async (name: string) => new Uint8Array(await readFile(path.join(folder, name)));
const json = async (name: string) => JSON.parse(await readFile(path.join(folder, name), 'utf8')) as unknown;
async function published(revision: number): Promise<{ map: TimingMap; audio: Uint8Array; names: { audio: string; map: string } }> {
  const names = timingPairNames(SHORE_GATE.baseName, revision);
  const reading = parseTimingMap(await json(names.map));
  if (!reading.ok) throw new Error(`${names.map}: ${reading.reason}`);
  return { map: reading.map, audio: await bytes(names.audio), names };
}

describe('the published Shore Gate pairs', () => {
  it.each(SHORE_GATE_REVISIONS)('revision %i is one file and the map that belongs to it', async revision => {
    const { map, audio, names } = await published(revision);
    expect(map.revision).toBe(revision);
    expect(map.audio.file).toBe(names.audio);
    expect(map.audio.sha256).toBe(await sha256Hex(audio));
    // Built from the scene as it is written now.
    expect(map.builtFrom).toBe(await runningOrderFingerprint(shoreGateOrder(revision, shoreGateCast, shoreGateAtmosphereCaption)));
    // A constant bitrate, with the header that tells a decoder the exact length: the map's length is the file's.
    const info = mp3GaplessInfo(audio);
    expect(info).toMatchObject({ tag: 'Info', bitrateKbps: 96, sampleRate: 48_000 });
    expect(samplesToMs(info!.samples, info!.sampleRate)).toBe(map.audio.durationMs);
    expect(map.audio).toMatchObject({ codec: 'mp3', bitrate: 'cbr-96k', mix: 'voice', sampleRate: 48_000 });
    expect(Math.abs(map.audio.loudness!.lufs + 16)).toBeLessThanOrEqual(0.3);
    expect(map.audio.loudness!.truePeakDb).toBeLessThanOrEqual(-0.9);
  });

  it.each(SHORE_GATE_REVISIONS)('revision %i holds two voices, the gong on its words and the change of atmosphere on its line', async revision => {
    const { map } = await published(revision);
    expect(map.speakers).toEqual([
      { id: 'narrator', name: 'Narrator', voice: 'kokoro:bm_lewis' },
      { id: 'character:lin yue', name: 'Lin Yue', voice: 'kokoro:af_heart' },
    ]);
    expect(map.lines.find(line => line.speaker === 'character:lin yue')?.text).toBe('“There is no going back now,”');
    expect(map.lines.every(line => line.lane === 0 && line.clip!.placedMs + line.clip!.leadInMs === line.startMs)).toBe(true);

    const [gong] = map.moments;
    const gongLine = map.lines.find(line => line.id === gong.line)!;
    expect(gongLine.text).toBe('The sect gong sounded once behind her, and the gate swung shut.');
    expect(gong).toMatchObject({ id: 'sound-cue:c1-p1:57-78', atMs: gongLine.startMs, render: 'live', caption: '[gong strikes]', onSeek: 'skip', sound: `cue:${SHORE_GATE.gong}` });

    const [opening, change] = map.layers;
    const seaLine = map.lines.find(line => line.text === 'The tide roared back.')!;
    expect(opening).toMatchObject({ startMs: 0, endMs: seaLine.startMs, sound: `atmosphere:${SHORE_GATE.openingAtmosphere}`, render: 'live', caption: '[strong wind]' });
    expect(change).toMatchObject({ id: 'atmosphere-change:shore-gate', startMs: seaLine.startMs, endMs: map.audio.durationMs, fromLine: seaLine.id, snap: 'line-start', sound: `atmosphere:${SHORE_GATE.changedAtmosphere}`, caption: '[strong waves]' });
    expect(map.sections).toEqual([{ id: 'shore-gate', kind: 'chapter', title: 'The Shore Gate', startMs: 0, endMs: map.audio.durationMs, toc: true }]);
  });

  it('moved everything after the longer line by the same amount, and made only that line again', async () => {
    const [before, after] = await Promise.all([published(1), published(2)]);
    const changes = timingLineChanges(before.map, after.map);
    const rewritten = changes.filter(change => change.wasText);
    expect(rewritten.map(change => change.text)).toEqual(['Lin Yue reached the shore gate as the last light failed over the water, three days later than she had sworn.']);
    const at = changes.indexOf(rewritten[0]);
    // Before the edit nothing moved; after it, every line moved together, to the millisecond.
    expect(changes.slice(0, at + 1).every(change => change.nowMs === change.wasMs)).toBe(true);
    const moved = changes.slice(at + 1).map(change => change.nowMs - change.wasMs!);
    expect(moved.length).toBeGreaterThanOrEqual(5);
    expect(moved[0]).toBeGreaterThan(1_000);
    expect(Math.max(...moved) - Math.min(...moved)).toBeLessThanOrEqual(1);
    // The sounds went with their words.
    expect(after.map.moments[0].atMs - before.map.moments[0].atMs).toBe(moved[0]);
    expect(Math.abs((after.map.layers[1].startMs - before.map.layers[1].startMs) - moved[0])).toBeLessThanOrEqual(1);
    // Every other line is the same kept clip.
    const keys = (map: TimingMap) => new Set(map.lines.map(line => line.clip!.key));
    expect([...keys(after.map)].filter(key => !keys(before.map).has(key))).toHaveLength(1);
  });

  it('keeps a listener\'s place from one build to the next', async () => {
    const [before, after] = await Promise.all([published(1), published(2)]);
    const at = (map: TimingMap, text: string) => map.lines.find(line => line.text.startsWith(text))!;
    // Half a second into the heroine's line: the same half second of the same line, 2.95 s later in the file.
    const spoken = at(before.map, '“There is no going back');
    expect(placeInRebuild(before.map, after.map, spoken.startMs + 500)).toBe(at(after.map, '“There is no going back').startMs + 500);
    // The gong's line got a new name (its paragraph grew before it), and is still found, by its clip.
    const gongLine = at(before.map, 'The sect gong');
    expect(after.map.lines.some(line => line.id === gongLine.id)).toBe(false);
    const point = resumePointAt(before.map, gongLine.startMs + 1_000)!;
    expect(point.clip).toEqual({ key: gongLine.clip!.key, nth: 0 });
    expect(resumeTime(after.map, point)).toBe(at(after.map, 'The sect gong').startMs + 1_000);
    // Inside the line that was rewritten there is no same place: the new line is heard from its start.
    const rewritten = at(before.map, 'Lin Yue reached');
    expect(placeInRebuild(before.map, after.map, rewritten.startMs + 2_000)).toBe(at(after.map, 'Lin Yue reached').startMs);
    // Before anything is spoken, the start.
    expect(placeInRebuild(before.map, after.map, 0)).toBe(0);
  });

  it('points at the newest pair, both files at once', async () => {
    const newest = SHORE_GATE_REVISIONS.at(-1)!;
    const names = timingPairNames(SHORE_GATE.baseName, newest);
    expect(await json(timingPointerName(SHORE_GATE.baseName))).toEqual({ revision: newest, audio: names.audio, map: names.map } satisfies TimingPointer);
  });

  it.each(SHORE_GATE_REVISIONS)('revision %i also went out in the shared player\'s cue format, at the same times', async revision => {
    const { map } = await published(revision);
    const manifest = validateCueManifest(await json(sapCuesName(SHORE_GATE.baseName, revision)));
    expect(manifest).not.toBeNull();
    expect(manifest!.metadata).toMatchObject({ audioFile: map.audio.file, audioSha256: map.audio.sha256, revision });
    const at = (id: string) => { const cue = manifest!.cues.find(candidate => candidate.id === id)!; return cue.trigger.kind === 'time' ? Math.round(cue.trigger.at * 1000) : -1; };
    expect(at(map.moments[0].id)).toBe(map.moments[0].atMs);
    expect(at(map.layers[1].id)).toBe(map.layers[1].startMs);
    // The one-off sound is played out of the gong's own recording.
    expect(manifest!.assets?.spritePacks?.default.src).toBe(SHORE_GATE.gong);
  });
});
