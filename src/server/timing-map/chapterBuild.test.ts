import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cueSound } from '../../components/timing-map/development/soundNames';
import { sha256Hex } from '../../components/timing-map/shared/fingerprint';
import { RUNNING_ORDER_FORMAT, type OrderMoment, type RunningOrder } from '../../components/timing-map/shared/runningOrder';
import { fakeClip, fakeEpisodePorts } from '../../test-utils/timingMapPorts';
import { buildChapterAudio, sapCuesName, TimingRevisionMismatch, type ChapterBuildRequest } from './chapterBuild';
import { publishTimingPair, readCurrentTimingMap, timingPointerName } from './publishPair';

/**
 * The chapter build step against a real folder, with stand-ins for the voice
 * and for ffmpeg: what it publishes, in what order, and how the next build
 * finishes one that was stopped part of the way.
 */

const GONG = 'https://media.example/sounds/gong.mp3';
const order = (words: string, moments: OrderMoment[] = [{ id: 'cue', kind: 'sound-cue', line: 'b', sound: cueSound(GONG), render: 'live' }]): RunningOrder => ({
  format: RUNNING_ORDER_FORMAT,
  id: 'test:work:unit:en:voice',
  source: { app: 'test', work: 'work', unit: 'unit', language: 'en' },
  mix: 'voice',
  speakers: [{ id: 'narrator', name: 'Narrator', voice: 'fake:low' }],
  sections: [{ id: 'unit', kind: 'chapter', title: 'Unit', toc: true }],
  items: [
    { type: 'line', id: 'a', speaker: 'narrator', text: words, section: 'unit' },
    { type: 'line', id: 'b', speaker: 'narrator', text: 'the second line', section: 'unit' },
  ],
  moments,
});

let directory: string;
const request = (words: string, more: Partial<ChapterBuildRequest> = {}): ChapterBuildRequest => ({
  order: order(words), baseName: 'unit', directory, ports: fakeEpisodePorts(),
  // A live sound's recording, as raw samples the stand-in decoder reads.
  fetchSound: async () => { const samples = fakeClip('gong', 'sound'); return new Uint8Array(samples.buffer.slice(0)); },
  ...more,
});
const files = async () => (await readdir(directory)).sort();
const pointer = async () => JSON.parse(await readFile(path.join(directory, timingPointerName('unit')), 'utf8')) as unknown;

beforeEach(async () => { directory = await mkdtemp(path.join(tmpdir(), 'timing-map-')); });
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

describe('the chapter build step', () => {
  it('publishes the pair, its cue export, then the pointer; and does nothing when nothing changed', async () => {
    const first = await buildChapterAudio(request('one'));
    expect(first.status).toBe('published');
    expect(await files()).toEqual(['unit.current.json', 'unit.r1.mp3', 'unit.r1.sap-cues.json', 'unit.r1.timing.json']);
    expect(await pointer()).toEqual({ revision: 1, audio: 'unit.r1.mp3', map: 'unit.r1.timing.json' });
    const map = (await readCurrentTimingMap(directory, 'unit'))!;
    expect(map.audio.sha256).toBe(await sha256Hex(new Uint8Array(await readFile(path.join(directory, 'unit.r1.mp3')))));

    expect(await buildChapterAudio(request('one'))).toMatchObject({ status: 'unchanged', map: { revision: 1 } });
    expect(await files()).toHaveLength(4);

    // One line changes: the next revision, beside the first, and the pointer moves to it.
    const second = await buildChapterAudio(request('one, longer'));
    expect(second).toMatchObject({ status: 'published', build: { map: { revision: 2 } }, previous: { revision: 1 }, cueExportMissing: [], cueExportUnended: [] });
    expect(await files()).toEqual(['unit.current.json', 'unit.r1.mp3', 'unit.r1.sap-cues.json', 'unit.r1.timing.json', 'unit.r2.mp3', 'unit.r2.sap-cues.json', 'unit.r2.timing.json']);
    expect(await pointer()).toEqual({ revision: 2, audio: 'unit.r2.mp3', map: 'unit.r2.timing.json' });
  });

  it('refuses a build that would not be the revision asked for, before making or publishing anything', async () => {
    await buildChapterAudio(request('one'));
    await buildChapterAudio(request('two'));
    const ports = fakeEpisodePorts();
    // The scene's first revision was rewritten: built now, it would come out as revision 3.
    await expect(buildChapterAudio(request('one, rewritten', { ports, expectedRevision: 1 }))).rejects.toBeInstanceOf(TimingRevisionMismatch);
    expect(ports.requests).toEqual([]);
    expect(await files()).toHaveLength(7);
    expect(await pointer()).toMatchObject({ revision: 2 });
    // The revision it would be is allowed.
    expect(await buildChapterAudio(request('one, rewritten', { expectedRevision: 3 }))).toMatchObject({ status: 'published', build: { map: { revision: 3 } } });
  });

  it('refuses a revision that is not the one asked for before it finishes a stopped build', async () => {
    await buildChapterAudio(request('one'));
    await buildChapterAudio(request('one, longer'));
    // Revision 2 stopped before its cue export: the pointer is still on revision 1.
    await rm(path.join(directory, sapCuesName('unit', 2)));
    await writeFile(path.join(directory, timingPointerName('unit')), JSON.stringify({ revision: 1, audio: 'unit.r1.mp3', map: 'unit.r1.timing.json' }));
    const before = await files();
    // A caller that takes revision 1 for the newest: its build would be revision 3.
    await expect(buildChapterAudio(request('one, rewritten', { expectedRevision: 1 }))).rejects.toThrow(/This build would be revision 3, not revision 1\. Nothing was built or published/);
    // And one whose chapter is the stopped build's own: that is revision 2.
    await expect(buildChapterAudio(request('one, longer', { expectedRevision: 1 }))).rejects.toThrow(/already published as revision 2, not revision 1\. Nothing was built or published/);
    expect(await files()).toEqual(before);
    expect(await pointer()).toMatchObject({ revision: 1 });
  });

  it('replaces audio left by a build that stopped before its map was written', async () => {
    // Only the audio of revision 1 got out, and not this build's audio.
    await writeFile(path.join(directory, 'unit.r1.mp3'), new Uint8Array([1, 2, 3]));
    const built = await buildChapterAudio(request('one'));
    expect(built).toMatchObject({ status: 'published', build: { map: { revision: 1 } } });
    const map = (await readCurrentTimingMap(directory, 'unit'))!;
    expect(map.audio.sha256).toBe(await sha256Hex(new Uint8Array(await readFile(path.join(directory, 'unit.r1.mp3')))));
  });

  it('finishes a build that stopped after its map was written: the cue export and the pointer follow, and nothing is built again', async () => {
    await buildChapterAudio(request('one'));
    await buildChapterAudio(request('one, longer'));
    // As if revision 2 had stopped before its cue export: the pointer is still on revision 1.
    await rm(path.join(directory, 'unit.r2.sap-cues.json'));
    await writeFile(path.join(directory, timingPointerName('unit')), JSON.stringify({ revision: 1, audio: 'unit.r1.mp3', map: 'unit.r1.timing.json' }));
    const audioBefore = await readFile(path.join(directory, 'unit.r2.mp3'));

    const ports = fakeEpisodePorts();
    expect(await buildChapterAudio(request('one, longer', { ports, expectedRevision: 2 }))).toMatchObject({ status: 'unchanged', map: { revision: 2 } });
    expect(ports.requests).toEqual([]);
    expect(await pointer()).toEqual({ revision: 2, audio: 'unit.r2.mp3', map: 'unit.r2.timing.json' });
    expect(JSON.parse(await readFile(path.join(directory, sapCuesName('unit', 2)), 'utf8'))).toMatchObject({ version: 'sap-cues/1', metadata: { revision: 2, audioFile: 'unit.r2.mp3' } });
    expect((await readFile(path.join(directory, 'unit.r2.mp3'))).equals(audioBefore)).toBe(true);

    // The same stop, and then the chapter changes again: revision 2 is finished first, and the new build is revision 3.
    await writeFile(path.join(directory, timingPointerName('unit')), JSON.stringify({ revision: 1, audio: 'unit.r1.mp3', map: 'unit.r1.timing.json' }));
    expect(await buildChapterAudio(request('one, longer still'))).toMatchObject({ status: 'published', build: { map: { revision: 3 } }, previous: { revision: 2 } });
    expect(await pointer()).toMatchObject({ revision: 3 });
  });

  it('finishes a build that stopped just before the pointer without fetching a recording again', async () => {
    await buildChapterAudio(request('one'));
    await buildChapterAudio(request('one, longer'));
    // Revision 2 is whole but for the pointer.
    await writeFile(path.join(directory, timingPointerName('unit')), JSON.stringify({ revision: 1, audio: 'unit.r1.mp3', map: 'unit.r1.timing.json' }));
    const cuesBefore = await readFile(path.join(directory, sapCuesName('unit', 2)));

    const ports = fakeEpisodePorts();
    const unreachable = async (): Promise<Uint8Array> => { throw new Error('The recording could not be fetched.'); };
    expect(await buildChapterAudio(request('one, longer', { ports, fetchSound: unreachable }))).toMatchObject({ status: 'unchanged', map: { revision: 2 } });
    expect(ports.encodes).toBe(0);
    expect(await pointer()).toEqual({ revision: 2, audio: 'unit.r2.mp3', map: 'unit.r2.timing.json' });
    expect((await readFile(path.join(directory, sapCuesName('unit', 2)))).equals(cuesBefore)).toBe(true);
  });

  it('writes a cue export that a stopped build left part-written again as one set', async () => {
    const two: OrderMoment[] = [
      { id: 'cue-a', kind: 'sound-cue', line: 'a', sound: cueSound('https://media.example/sounds/bell.mp3'), render: 'live' },
      { id: 'cue-b', kind: 'sound-cue', line: 'b', sound: cueSound(GONG), render: 'live' },
    ];
    // The recordings as they are fetched: how long they are is set below.
    let recorded = 'gong';
    const fetchSound = async () => new Uint8Array(fakeClip(recorded, 'sound').buffer.slice(0));
    const build = () => buildChapterAudio({ ...request('one', { fetchSound }), order: order('one', two) });
    type Manifest = { assets: { spritePacks: { default: { src: string; clips: Record<string, { offset: number; duration: number }> } } } };
    const manifestFile = () => path.join(directory, sapCuesName('unit', 1));
    const sheetFile = () => path.join(directory, 'unit.r1.cues.mp3');
    /** The manifest's clips fit the sheet that is there: the last one ends where the sheet does, less the silence after it. */
    const expectOneMaking = async (clipSeconds: number) => {
      const { clips } = (JSON.parse(await readFile(manifestFile(), 'utf8')) as Manifest).assets.spritePacks.default;
      expect(Object.values(clips).map(clip => clip.duration)).toEqual([clipSeconds, clipSeconds]);
      const sheetSeconds = (await readFile(sheetFile())).byteLength / Float32Array.BYTES_PER_ELEMENT / 48_000;
      expect(sheetSeconds).toBeCloseTo(Math.max(...Object.values(clips).map(clip => clip.offset + clip.duration)) + 0.25, 6);
    };
    await build();
    await expectOneMaking(0.66);

    // As if the build had stopped after the sheet, before the manifest that names it. The recordings are longer by the time it is run again.
    await rm(manifestFile());
    await rm(path.join(directory, timingPointerName('unit')));
    recorded = 'a much longer gong';
    expect(await build()).toMatchObject({ status: 'unchanged', map: { revision: 1 } });
    await expectOneMaking(1.22);
    expect(await pointer()).toMatchObject({ revision: 1 });

    // A manifest left without its sheet is not kept beside a sheet made later, either.
    await rm(sheetFile());
    await rm(path.join(directory, timingPointerName('unit')));
    recorded = 'gong';
    expect(await build()).toMatchObject({ status: 'unchanged', map: { revision: 1 } });
    await expectOneMaking(0.66);
  });

  it('never writes over a published revision, and never moves the pointer back', async () => {
    const first = await buildChapterAudio(request('one'));
    await buildChapterAudio(request('one, longer'));
    if (first.status !== 'published') throw new Error('not published');
    // Revision 1 handed to publishing again, as a build that was already published: nothing changes.
    expect(await publishTimingPair(directory, 'unit', first.build)).toBe('already-published');
    expect(await pointer()).toMatchObject({ revision: 2 });
    // Nor do its other files, whatever comes with it this time.
    const cuesBefore = await readFile(path.join(directory, sapCuesName('unit', 1)));
    expect(await publishTimingPair(directory, 'unit', { ...first.build, extras: [{ name: sapCuesName('unit', 1), content: 'another making' }] })).toBe('already-published');
    expect((await readFile(path.join(directory, sapCuesName('unit', 1)))).equals(cuesBefore)).toBe(true);
    // Another build under the same revision is refused.
    const elsewhere = await mkdtemp(path.join(tmpdir(), 'timing-map-other-'));
    const other = await buildChapterAudio({ ...request('something else'), directory: elsewhere }).finally(() => rm(elsewhere, { recursive: true, force: true }));
    if (other.status !== 'published') throw new Error('not published');
    await expect(publishTimingPair(directory, 'unit', other.build)).rejects.toThrow(/never written over/);
  });

  it('will not finish a published map whose audio is not the file it was built for', async () => {
    await buildChapterAudio(request('one'));
    await buildChapterAudio(request('one, longer'));
    await writeFile(path.join(directory, timingPointerName('unit')), JSON.stringify({ revision: 1, audio: 'unit.r1.mp3', map: 'unit.r1.timing.json' }));
    await writeFile(path.join(directory, 'unit.r2.mp3'), new Uint8Array([1, 2, 3]));
    await expect(buildChapterAudio(request('one, longer'))).rejects.toThrow(/unit\.r2\.timing\.json is published without the audio file it was built for/);
    expect(await pointer()).toMatchObject({ revision: 1 });
  });

  it('keeps every one-off sound in the cue export, whatever its recording is called', async () => {
    const proto = 'https://media.example/sounds/__proto__.mp3';
    const two: OrderMoment[] = [
      { id: 'cue-a', kind: 'sound-cue', line: 'a', sound: cueSound(proto), render: 'live' },
      { id: 'cue-b', kind: 'sound-cue', line: 'b', sound: cueSound(GONG), render: 'live' },
    ];
    const built = await buildChapterAudio({ ...request('one'), order: order('one', two) });
    expect(built).toMatchObject({ status: 'published', cueExportMissing: [] });
    const manifest = JSON.parse(await readFile(path.join(directory, sapCuesName('unit', 1)), 'utf8')) as { assets: { spritePacks: { default: { src: string; clips: Record<string, unknown> } } }; cues: { actions: { clip?: string }[] }[] };
    // Two sounds are joined into one sheet; each cue names a clip the sheet holds.
    expect(manifest.assets.spritePacks.default.src).toBe('unit.r1.cues.mp3');
    expect(Object.keys(manifest.assets.spritePacks.default.clips).sort()).toEqual(['__proto__', 'gong']);
    for (const cue of manifest.cues) expect(Object.keys(manifest.assets.spritePacks.default.clips)).toContain(cue.actions[0].clip);
  });
});
