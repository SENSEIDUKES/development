import { rm } from 'node:fs/promises';
import { speakerCardKey } from '@seihouse/sen/harness-generation';
import type { ReadAloudLine } from '@seihouse/sen/reader-runtime';
import { runningOrderFingerprint, type EpisodePorts } from '../../components/timing-map/shared/builder';
import { timingLineChanges, type TimingLineChange, type TimingMap, type TimingSpeaker } from '../../components/timing-map/shared/format';
import { SHORE_GATE, SHORE_GATE_REVISIONS, shoreGateOrder } from '../../components/timing-map/development/shoreGateScene';
import { SEN_SCENE_ATMOSPHERES } from '../../host/media/atmosphereCatalog';
import { kokoroVoice } from '../../host/reader/kokoroNarration';
import type { KokoroVoiceEnvironment } from '../audio/kokoroVoice';
import { buildChapterAudio, TimingRevisionMismatch, type ChapterBuildResult } from './chapterBuild';
import { decodeAudio, encodeMp3, measureLoudness } from './ffmpegAudio';
import { createKokoroClipSource, kokoroSpeakerVoice } from './kokoroClips';
import { readPublishedTimingMap, readPublishedTimingMaps } from './publishPair';

/**
 * Builds the Workshop's Timing Map scene (The Shore Gate): revision 1, then
 * revision 2 with one line made longer, each through the chapter build step.
 * Run by `npm run build:timing-map-scene`; the pairs it publishes are the
 * files the Timing Map preview plays.
 */

/** Who voices a line of the scene, as the Reader's Listen would choose: the narrator, or the heroine's own Kokoro voice. */
export function shoreGateCast(line: ReadAloudLine): TimingSpeaker {
  if (line.role === 'narrator' || !line.speaker) return { id: 'narrator', name: 'Narrator', voice: kokoroSpeakerVoice(kokoroVoice({ role: 'narrator' })) };
  // The scene has no Codex cards, so the speaker's key is the one a card-less character is kept under.
  const { key, name } = speakerCardKey({ speaker: line.speaker, protagonist: line.role === 'protagonist' }, []);
  return { id: key, name, voice: kokoroSpeakerVoice(kokoroVoice(line, { key, main: line.role === 'protagonist', gender: 'female' })) };
}

/** An atmosphere's short label for captions: the word the Library knows it by. */
export const shoreGateAtmosphereCaption = (atmosphereId: string): string | undefined => SEN_SCENE_ATMOSPHERES.find(atmosphere => atmosphere.id === atmosphereId)?.word;

export interface ShoreGateBuildReport {
  revision: number;
  status: 'published' | 'already-published';
  map: TimingMap;
  made: string[];
  reused: string[];
  changes?: TimingLineChange[];
  check?: { mixedSamples: number; decodedSamples: number; offsetSamples: number; gainDb: number };
}

export interface ShoreGateBuildOptions {
  directory: string;
  environment: KokoroVoiceEnvironment;
  /** Removes everything published first, and builds both revisions again. */
  fresh?: boolean;
  /** Stand-ins for the voice server, ffmpeg and the sound recordings, for tests. */
  ports?: EpisodePorts;
  fetchSound?(address: string): Promise<Uint8Array>;
}

export async function buildShoreGate(options: ShoreGateBuildOptions): Promise<ShoreGateBuildReport[]> {
  if (options.fresh) await rm(options.directory, { recursive: true, force: true });
  // The voice server is asked for only when a line has to be voiced: a run that finds everything published needs no address or key for it.
  let kokoro: EpisodePorts['voice'] | undefined;
  const ports = options.ports ?? {
    voice: request => (kokoro ??= createKokoroClipSource(options.environment))(request),
    decode: decodeAudio, measure: measureLoudness, encode: encodeMp3,
  } satisfies EpisodePorts;
  const fetchSound = options.fetchSound ?? (async (address: string) => {
    const response = await fetch(address, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`${address} could not be fetched (${response.status}).`);
    return new Uint8Array(await response.arrayBuffer());
  });
  const chapter = { baseName: SHORE_GATE.baseName, directory: options.directory, ports, fetchSound };
  const reports: ShoreGateBuildReport[] = [];
  let before: TimingMap | undefined;
  for (const revision of SHORE_GATE_REVISIONS) {
    const order = shoreGateOrder(revision, shoreGateCast, shoreGateAtmosphereCaption);
    const outOfStep = () => new Error(`The published pairs are out of step with the scene at revision ${revision}. Rebuild from nothing with --fresh.`);
    // The newest pair, a stopped build's included, is the one this run goes by. Nothing is written here: the build step finishes a stopped build once it has accepted the revision.
    const { newest } = await readPublishedTimingMaps(options.directory, SHORE_GATE.baseName);
    // A revision behind the newest, published from this exact scene, is left alone: a pair is never written over, and the pointer stays on the newest.
    const earlier = newest && newest.revision > revision ? await readPublishedTimingMap(options.directory, SHORE_GATE.baseName, revision) : undefined;
    if (earlier && earlier.builtFrom === await runningOrderFingerprint(order)) {
      reports.push({ revision, status: 'already-published', map: earlier, made: [], reused: [] });
      before = earlier;
      continue;
    }
    // Otherwise the build step decides. It refuses, before making or writing anything, a scene that would not be published as this revision.
    const result: ChapterBuildResult = await buildChapterAudio({ ...chapter, order, expectedRevision: revision })
      .catch((error: unknown) => { throw error instanceof TimingRevisionMismatch ? outOfStep() : error; });
    if (result.status === 'unchanged') {
      reports.push({ revision, status: 'already-published', map: result.map, made: [], reused: [] });
      before = result.map;
      continue;
    }
    const { build } = result;
    reports.push({
      revision, status: 'published', map: build.map, made: build.report.made, reused: build.report.reused,
      ...(before ? { changes: timingLineChanges(before, build.map) } : {}),
      check: { mixedSamples: build.report.mixedSamples, decodedSamples: build.report.decodedSamples, offsetSamples: build.report.offsetSamples, gainDb: build.report.gainDb },
    });
    before = build.map;
  }
  return reports;
}
