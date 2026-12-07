import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SHORE_GATE } from '../../components/timing-map/development/shoreGateScene';
import { timingPairNames } from '../../components/timing-map/shared/format';
import { fakeClip, fakeEpisodePorts } from '../../test-utils/timingMapPorts';
import { sapCuesName } from './chapterBuild';
import { timingPointerName } from './publishPair';
import { buildShoreGate, type ShoreGateBuildOptions } from './shoreGateBuild';

/**
 * The scene build against a real folder, with stand-ins for the voice server
 * and for ffmpeg: what a second run does with what the first one published,
 * whole or stopped part of the way.
 */

const base = SHORE_GATE.baseName;
let directory: string;
const options = (more: Partial<ShoreGateBuildOptions> = {}): ShoreGateBuildOptions => ({
  directory, environment: {}, ports: fakeEpisodePorts(),
  // A live sound's recording, as raw samples the stand-in decoder reads.
  fetchSound: async () => { const samples = fakeClip('gong', 'sound'); return new Uint8Array(samples.buffer.slice(0)); },
  ...more,
});
const files = async () => (await readdir(directory)).sort();
const pointerFile = () => path.join(directory, timingPointerName(base));
const pointer = async () => JSON.parse(await readFile(pointerFile(), 'utf8')) as unknown;
const pointTo = (revision: number) => writeFile(pointerFile(), JSON.stringify({ revision, ...timingPairNames(base, revision) }));
const statuses = async (more: Partial<ShoreGateBuildOptions> = {}) => (await buildShoreGate(options(more))).map(report => `${report.revision} ${report.status}`);

beforeEach(async () => { directory = await mkdtemp(path.join(tmpdir(), 'shore-gate-')); });
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

describe('the Shore Gate scene build', () => {
  it('builds both revisions, and a second run finds them published without asking for a voice', async () => {
    expect(await statuses()).toEqual(['1 published', '2 published']);
    expect(await files()).toEqual([
      `${base}.current.json`,
      `${base}.r1.mp3`, `${base}.r1.sap-cues.json`, `${base}.r1.timing.json`,
      `${base}.r2.mp3`, `${base}.r2.sap-cues.json`, `${base}.r2.timing.json`,
    ]);
    expect(await pointer()).toMatchObject({ revision: 2 });

    const ports = fakeEpisodePorts();
    expect(await statuses({ ports })).toEqual(['1 already-published', '2 already-published']);
    expect(ports.requests).toEqual([]);
    expect(ports.encodes).toBe(0);
    expect(await files()).toHaveLength(7);
  });

  it('finishes a run that stopped after the second revision’s map, and builds nothing again', async () => {
    await buildShoreGate(options());
    // As if the run had stopped before revision 2's cue export: the pointer is still on revision 1.
    await rm(path.join(directory, sapCuesName(base, 2)));
    await pointTo(1);
    const audioBefore = await readFile(path.join(directory, `${base}.r2.mp3`));

    const ports = fakeEpisodePorts();
    expect(await statuses({ ports })).toEqual(['1 already-published', '2 already-published']);
    expect(ports.requests).toEqual([]);
    expect(await pointer()).toEqual({ revision: 2, audio: `${base}.r2.mp3`, map: `${base}.r2.timing.json` });
    expect(JSON.parse(await readFile(path.join(directory, sapCuesName(base, 2)), 'utf8'))).toMatchObject({ version: 'sap-cues/1', metadata: { revision: 2 } });
    expect((await readFile(path.join(directory, `${base}.r2.mp3`))).equals(audioBefore)).toBe(true);
  });

  it('finishes a run that stopped after the first revision’s map, then builds the second', async () => {
    await buildShoreGate(options());
    // Only revision 1's audio and map got out.
    for (const name of await files()) if (!name.startsWith(`${base}.r1.`) || name === sapCuesName(base, 1)) await rm(path.join(directory, name));
    expect(await files()).toEqual([`${base}.r1.mp3`, `${base}.r1.timing.json`]);

    expect(await statuses()).toEqual(['1 already-published', '2 published']);
    expect(await files()).toHaveLength(7);
    expect(await pointer()).toMatchObject({ revision: 2 });
  });

  it('says the published pairs are out of step when they were built from another scene, and leaves them alone', async () => {
    await buildShoreGate(options());
    // The pointer on revision 1 with no revision 2 beside it reads as a scene that only ever had one revision; a third pair nobody asked for does not.
    const map = JSON.parse(await readFile(path.join(directory, `${base}.r1.timing.json`), 'utf8')) as { builtFrom: string };
    await writeFile(path.join(directory, `${base}.r1.timing.json`), JSON.stringify({ ...map, builtFrom: 'another scene' }));
    const before = await files();

    const ports = fakeEpisodePorts();
    await expect(buildShoreGate(options({ ports }))).rejects.toThrow(/out of step with the scene at revision 1\. Rebuild from nothing with --fresh/);
    expect(ports.requests).toEqual([]);
    expect(await files()).toEqual(before);

    // From nothing, both are built again.
    expect(await statuses({ fresh: true })).toEqual(['1 published', '2 published']);
  });
});
