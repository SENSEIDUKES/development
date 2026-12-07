import { buildEpisode, runningOrderFingerprint, type EpisodeBuild, type EpisodePorts } from '../../components/timing-map/shared/builder';
import { msToSamples, TIMING_SAMPLE_RATE } from '../../components/timing-map/shared/pcm';
import type { RunningOrder } from '../../components/timing-map/shared/runningOrder';
import { exportSapCues, type SapSpritePack } from '../../components/timing-map/shared/sapCues';
import type { TimingMap } from '../../components/timing-map/shared/format';
import { CHAPTER_PACING } from '../../components/timing-map/development/chapterRunningOrder';
import { atmosphereSoundId, cueSoundAddress } from '../../components/timing-map/development/soundNames';
import { finishTimingPublication, publishTimingPair, readCurrentTimingMap, readPublishedTimingMap } from './publishPair';

/**
 * The chapter build step: a chapter's running order in, its audio file and
 * Timing Map published as the next revision. It compares the order with the
 * one the current pair was built from and does nothing when they are the
 * same; otherwise every unchanged line's kept clip is used again and only the
 * changed lines are made.
 *
 * It also writes the map out in the shared player's current cue format
 * (`sap-cues/1`), beside the pair.
 *
 * A build that was stopped after its pair was written, before its cue export
 * or the pointer, is finished first (`finishStoppedBuilds`): the pointer is
 * caught up with what is already published before anything is decided.
 */
export interface ChapterBuildRequest {
  order: RunningOrder;
  /** The pair's name before its revision. */
  baseName: string;
  /** Where pairs are published. */
  directory: string;
  ports: EpisodePorts;
  /** Fetches a live sound's recording by its address, to learn its length for the cue export. */
  fetchSound?(address: string): Promise<Uint8Array>;
  builtAt?: string;
  /** The revision this build has to be. One that would come out as any other is refused before anything is made or published. */
  expectedRevision?: number;
}

/** Where a chapter's pairs are published, and what its cue export is made with. */
export type PublishedChapter = Pick<ChapterBuildRequest, 'baseName' | 'directory' | 'ports' | 'fetchSound'>;

export type ChapterBuildResult =
  | { status: 'unchanged'; map: TimingMap }
  | {
    status: 'published'; build: EpisodeBuild; previous?: TimingMap; cueExport: string;
    /** What the cue export could not carry: one-off sounds no clip holds, and layers whose end the format cannot say. */
    cueExportMissing: string[]; cueExportUnended: string[];
  };

/** The build would not be the revision its caller expects: the published pairs are not where the caller thinks they are. */
export class TimingRevisionMismatch extends Error {
  constructor(readonly expected: number, readonly next: number) {
    super(`This build would be revision ${next}, not revision ${expected}. Nothing was built or published.`);
    this.name = 'TimingRevisionMismatch';
  }
}

export const sapCuesName = (baseName: string, revision: number): string => `${baseName}.r${revision}.sap-cues.json`;
const cueSpriteName = (baseName: string, revision: number): string => `${baseName}.r${revision}.cues.mp3`;
/** Silence between clips in a sprite sheet, so one never bleeds into the next. */
const SPRITE_GAP_MS = 250;

/** A clip name from a recording's address: its file name, made unique. */
function clipName(address: string, taken: Set<string>): string {
  const stem = decodeURIComponent(address.split(/[?#]/)[0].split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w-]+/g, '_') || 'sound';
  let name = stem;
  for (let copy = 2; taken.has(name); copy += 1) name = `${stem}_${copy}`;
  taken.add(name);
  return name;
}

/**
 * The pack the shared player plays one-off sounds from. One sound is played
 * from its own recording; several are joined into one sheet, because the
 * player loads a single file.
 */
async function cueSprites(map: TimingMap, request: PublishedChapter, revision: number): Promise<{ sprites?: { pack: SapSpritePack; clipOf: Record<string, string> }; sheet?: { name: string; audio: Uint8Array } }> {
  const sounds = [...new Set(map.moments.filter(moment => moment.render === 'live').map(moment => moment.sound))]
    .flatMap(sound => { const address = cueSoundAddress(sound); return address ? [{ sound, address }] : []; });
  if (!sounds.length || !request.fetchSound) return {};
  const taken = new Set<string>();
  const decoded = await Promise.all(sounds.map(async ({ sound, address }) => ({
    sound, address, clip: clipName(address, taken),
    samples: await request.ports.decode(await request.fetchSound!(address), TIMING_SAMPLE_RATE),
  })));
  const clipOf = Object.fromEntries(decoded.map(({ sound, clip }) => [sound, clip]));
  if (decoded.length === 1) {
    const [only] = decoded;
    return { sprites: { pack: { src: only.address, clips: { [only.clip]: { offset: 0, duration: only.samples.length / TIMING_SAMPLE_RATE } } }, clipOf } };
  }
  const gap = msToSamples(SPRITE_GAP_MS, TIMING_SAMPLE_RATE);
  const sheet = new Float32Array(decoded.reduce((total, { samples }) => total + samples.length + gap, 0));
  const placed: [string, SapSpritePack['clips'][string]][] = [];
  let at = 0;
  for (const { clip, samples } of decoded) {
    sheet.set(samples, at);
    placed.push([clip, { offset: at / TIMING_SAMPLE_RATE, duration: samples.length / TIMING_SAMPLE_RATE }]);
    at += samples.length + gap;
  }
  // Made from entries, so a recording with a name like `__proto__` is kept as a clip like any other.
  const clips: SapSpritePack['clips'] = Object.fromEntries(placed);
  const name = cueSpriteName(request.baseName, revision);
  return { sprites: { pack: { src: name, clips }, clipOf }, sheet: { name, audio: (await request.ports.encode(sheet, TIMING_SAMPLE_RATE)).audio } };
}

/** A map in the shared player's cue format, with the files that go out beside its pair. */
async function cueFiles(map: TimingMap, request: PublishedChapter) {
  const { sprites, sheet } = await cueSprites(map, request, map.revision);
  const exported = exportSapCues(map, { ...(sprites ? { sprites } : {}), profileOf: layer => atmosphereSoundId(layer.sound) ?? layer.sound });
  const name = sapCuesName(request.baseName, map.revision);
  const extras: Record<string, Uint8Array | string> = { [name]: `${JSON.stringify(exported.manifest, null, 2)}\n`, ...(sheet ? { [sheet.name]: sheet.audio } : {}) };
  return { name, extras, missing: exported.missing, unended: exported.unended };
}

/**
 * The newest published map, after finishing what a stopped build left. A
 * revision past the pointer was published by a build that stopped before it
 * finished: its cue export and the pointer are written, and it is the newest.
 * Nothing is voiced or mixed for it.
 */
export async function finishStoppedBuilds(chapter: PublishedChapter): Promise<TimingMap | undefined> {
  let newest = await readCurrentTimingMap(chapter.directory, chapter.baseName);
  for (;;) {
    const left = await readPublishedTimingMap(chapter.directory, chapter.baseName, (newest?.revision ?? 0) + 1);
    if (!left) return newest;
    await finishTimingPublication(chapter.directory, chapter.baseName, left, (await cueFiles(left, chapter)).extras);
    newest = left;
  }
}

export async function buildChapterAudio(request: ChapterBuildRequest): Promise<ChapterBuildResult> {
  const previous = await finishStoppedBuilds(request);
  if (previous && previous.builtFrom === await runningOrderFingerprint(request.order)) return { status: 'unchanged', map: previous };
  const revision = (previous?.revision ?? 0) + 1;
  if (request.expectedRevision !== undefined && revision !== request.expectedRevision) throw new TimingRevisionMismatch(request.expectedRevision, revision);
  const build = await buildEpisode(request.order, {
    baseName: request.baseName,
    revision,
    ports: request.ports,
    edges: CHAPTER_PACING.edges,
    previous,
    ...(request.builtAt ? { builtAt: request.builtAt } : {}),
  });
  const cues = await cueFiles(build.map, request);
  await publishTimingPair(request.directory, request.baseName, { ...build, extras: cues.extras });
  return { status: 'published', build, ...(previous ? { previous } : {}), cueExport: cues.name, cueExportMissing: cues.missing, cueExportUnended: cues.unended };
}
