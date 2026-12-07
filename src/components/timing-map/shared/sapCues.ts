import type { CueEvent, CueManifest } from '@seihouse/audio-player';
import type { TimingLayer, TimingMap } from './format';

/**
 * A Timing Map as the cue manifest SEIHouse audio player 5.2.0 already reads
 * (`sap-cues/1`): the bridge until the player reads maps itself. Only live
 * sounds are exported; baked ones are in the audio file.
 *
 * - A one-off sound becomes a time trigger that plays a named clip
 *   (`sprite.play`). The player plays clips out of one sound file (a sprite
 *   pack), so the caller says which pack holds each sound.
 * - A layer becomes a time trigger that crossfades the ambience
 *   (`ambience.crossfade`) to the layer's sound.
 *
 * What the bridge cannot do, and the map's own player rules can:
 *
 * - The player fires a cue when it next reports where the narration is, so a
 *   sound is as late as that report is. Nothing is booked ahead on the audio
 *   clock.
 * - After a jump back to before a layer change, it keeps the later layer
 *   until the change is passed again.
 * - The format can change an atmosphere but not stop one, and the player
 *   holds one at a time. A layer that ends before the file does plays on,
 *   unless a later layer has taken its place by then; the export lists those
 *   layers as `unended`. A layer that begins and ends inside another is one
 *   of them: when it ends, nothing brings the other back.
 */

/** One sound file holding every one-off clip, as player 5.2.0 loads it. Offsets and durations are seconds. */
export interface SapSpritePack {
  src: string;
  clips: Record<string, { offset: number; duration: number }>;
}

export interface SapCueExportOptions {
  /** The pack that holds the one-off sounds, and the clip each sound is in it. */
  sprites?: { pack: SapSpritePack; clipOf: Readonly<Record<string, string>> };
  /** The ambience profile a layer's sound is known by to the host; the sound's own name when absent. */
  profileOf?(layer: TimingLayer): string;
}

export interface SapCueExport {
  manifest: CueManifest;
  /** One-off sounds left out because no clip holds them. */
  missing: string[];
  /** Live layers whose end the manifest cannot say: each still holds the player's one atmosphere when it ends, before the file does, and plays on. */
  unended: string[];
}

/** The player loads the pack named `default`. */
const PACK = 'default';
const seconds = (ms: number) => ms / 1000;

export function exportSapCues(map: TimingMap, options: SapCueExportOptions = {}): SapCueExport {
  const missing: string[] = [];
  const timed: { atMs: number; cue: CueEvent }[] = [];
  for (const moment of map.moments) {
    if (moment.render !== 'live') continue;
    const clip = options.sprites?.clipOf[moment.sound];
    if (!clip || !options.sprites?.pack.clips[clip]) { missing.push(moment.sound); continue; }
    timed.push({ atMs: moment.atMs, cue: {
      id: moment.id,
      trigger: { kind: 'time', at: seconds(moment.atMs) },
      actions: [{ command: 'sprite.play', pack: PACK, clip, ...(moment.volume !== undefined ? { volume: moment.volume } : {}) }],
      // A jump past it skips it; after a jump back to before it, it is due again.
      replayable: true,
    } });
  }
  const liveLayers = map.layers.filter(layer => layer.render === 'live');
  for (const layer of liveLayers) {
    timed.push({ atMs: layer.startMs, cue: {
      id: layer.id,
      trigger: { kind: 'time', at: seconds(layer.startMs) },
      actions: [{ command: 'ambience.crossfade', profile: options.profileOf?.(layer) ?? layer.sound, ...(layer.fadeInMs !== undefined ? { durationMs: layer.fadeInMs } : {}) }],
      // Landing past a layer's start still brings it in, and it can begin again after a jump back.
      fireOnSeek: true,
      replayable: true,
    } });
  }
  timed.sort((left, right) => left.atMs - right.atMs);
  // The player holds one atmosphere, and each layer's cue takes it. A layer has handed it on by its own end only when a layer whose cue comes after its own has begun by then; one that began before it has not.
  const handedOn = (layer: TimingLayer, place: number) => liveLayers.some((other, at) =>
    (other.startMs > layer.startMs || (other.startMs === layer.startMs && at > place)) && other.startMs <= layer.endMs);
  const title = map.sections.find(section => section.title)?.title;
  return {
    manifest: {
      version: 'sap-cues/1',
      id: map.id,
      metadata: {
        ...(title ? { title } : {}),
        chapterId: map.source.unit,
        source: map.format,
        audioFile: map.audio.file,
        audioSha256: map.audio.sha256,
        revision: map.revision,
      },
      ...(options.sprites && timed.some(({ cue }) => cue.actions[0].command === 'sprite.play') ? { assets: { spritePacks: { [PACK]: options.sprites.pack } } } : {}),
      cues: timed.map(({ cue }) => cue),
    },
    missing: [...new Set(missing)],
    unended: liveLayers.filter((layer, place) => layer.endMs < map.audio.durationMs && !handedOn(layer, place)).map(layer => layer.id),
  };
}
