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
 * What the bridge cannot do, and the map's own player rules can: the player
 * fires these from its position updates, so a sound can be up to a quarter of
 * a second late; and after a jump back to before a layer change, it keeps the
 * later layer until the change is passed again.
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
  for (const layer of map.layers) {
    if (layer.render !== 'live') continue;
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
  };
}
