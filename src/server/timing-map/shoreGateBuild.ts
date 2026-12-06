import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { speakerCardKey } from '@seihouse/sen/harness-generation';
import type { ReadAloudLine } from '@seihouse/sen/reader-runtime';
import { runningOrderFingerprint } from '../../components/timing-map/shared/builder';
import { parseTimingMap, timingLineChanges, timingPairNames, type TimingLineChange, type TimingMap, type TimingSpeaker } from '../../components/timing-map/shared/format';
import { SHORE_GATE, SHORE_GATE_REVISIONS, shoreGateOrder } from '../../components/timing-map/development/shoreGateScene';
import { SEN_SCENE_ATMOSPHERES } from '../../host/media/atmosphereCatalog';
import { kokoroVoice } from '../../host/reader/kokoroNarration';
import type { KokoroVoiceEnvironment } from '../audio/kokoroVoice';
import { buildChapterAudio, type ChapterBuildResult } from './chapterBuild';
import { decodeAudio, encodeMp3, measureLoudness } from './ffmpegAudio';
import { createKokoroClipSource, kokoroSpeakerVoice } from './kokoroClips';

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

export async function buildShoreGate(options: { directory: string; environment: KokoroVoiceEnvironment; fresh?: boolean }): Promise<ShoreGateBuildReport[]> {
  if (options.fresh) await rm(options.directory, { recursive: true, force: true });
  const ports = { voice: createKokoroClipSource(options.environment), decode: decodeAudio, measure: measureLoudness, encode: encodeMp3 };
  const fetchSound = async (address: string) => {
    const response = await fetch(address, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`${address} could not be fetched (${response.status}).`);
    return new Uint8Array(await response.arrayBuffer());
  };
  const reports: ShoreGateBuildReport[] = [];
  let before: TimingMap | undefined;
  for (const revision of SHORE_GATE_REVISIONS) {
    const order = shoreGateOrder(revision, shoreGateCast, shoreGateAtmosphereCaption);
    // A revision already published from this exact scene is left alone: a pair is never written over.
    const published = await readFile(path.join(options.directory, timingPairNames(SHORE_GATE.baseName, revision).map), 'utf8').catch(() => undefined);
    const existing = published ? parseTimingMap(JSON.parse(published)) : undefined;
    if (existing?.ok && existing.map.builtFrom === await runningOrderFingerprint(order)) {
      reports.push({ revision, status: 'already-published', map: existing.map, made: [], reused: [] });
      before = existing.map;
      continue;
    }
    const result: ChapterBuildResult = await buildChapterAudio({ order, baseName: SHORE_GATE.baseName, directory: options.directory, ports, fetchSound });
    if (result.status !== 'published' || result.build.map.revision !== revision) {
      throw new Error(`The published pairs are out of step with the scene at revision ${revision}. Rebuild from nothing with --fresh.`);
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
