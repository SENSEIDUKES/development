// @vitest-environment jsdom
import { CueRuntime, validateCueManifest } from '@seihouse/audio-player';
import { describe, expect, it } from 'vitest';
import type { TimingMap } from './format';
import { exportSapCues } from './sapCues';

const map: TimingMap = {
  format: 'seihouse.timing/1',
  id: 'ne:book-123:ch-12:en:voice',
  revision: 3,
  builtAt: '2026-12-03T21:00:00Z',
  builtFrom: 'sha256:9f2c',
  audio: { file: 'ch-12.r3.mp3', sha256: '4be1', durationMs: 60_000, sampleRate: 48_000, codec: 'mp3', bitrate: 'cbr-96k', mix: 'voice' },
  source: { app: 'novel-expanded', work: 'book-123', unit: 'ch-12', language: 'en' },
  speakers: [{ id: 'narrator', name: 'Narrator', voice: 'kokoro:bm_lewis' }],
  sections: [{ id: 'ch-12', kind: 'chapter', title: 'The Pier', startMs: 0, endMs: 60_000, toc: true }],
  lines: [
    { id: 'p14:0-28', speaker: 'narrator', lane: 0, startMs: 41_230, endMs: 43_010, text: 'The door slammed behind her.' },
    { id: 'p14:29-51', speaker: 'narrator', lane: 0, startMs: 43_310, endMs: 45_120, text: 'The beach roared back.' },
  ],
  moments: [
    { id: 'sound-cue:p14:0-16', kind: 'sound-cue', atMs: 41_230, line: 'p14:0-28', sound: 'cue:door-slam-03', render: 'live', caption: '[door slams]', onSeek: 'skip', volume: 0.9 },
    { id: 'baked-knock', kind: 'sound-cue', atMs: 42_000, sound: 'cue:knock', render: 'baked' },
  ],
  layers: [
    { id: 'atmosphere:opening', kind: 'atmosphere', startMs: 0, endMs: 43_310, sound: 'atmosphere:wind-01', loop: true, fadeInMs: 1_500, render: 'live' },
    { id: 'atmosphere:change', kind: 'atmosphere', startMs: 43_310, endMs: 60_000, sound: 'atmosphere:surf-02', loop: true, fadeInMs: 1_500, render: 'live' },
  ],
};
const sprites = { pack: { src: 'ch-12.r3.cues.mp3', clips: { door_slam_03: { offset: 0, duration: 1.2 } } }, clipOf: { 'cue:door-slam-03': 'door_slam_03' } };
const profileOf = (layer: { sound: string }) => layer.sound.replace(/^atmosphere:/, '');

/** The shared player's own cue runtime, with a sound layer and a page that record what it does. */
function playerRuntime(manifest: ReturnType<typeof exportSapCues>['manifest']) {
  const root = document.createElement('div');
  const played: { clip: string; volume?: number; at: number }[] = [];
  const ambience: { profile: string; durationMs?: number; at: number }[] = [];
  let now = 0;
  root.addEventListener('sap-narrative-cue', event => {
    const detail = (event as CustomEvent<{ command: string; profile: string; durationMs?: number }>).detail;
    if (detail.command === 'ambience.crossfade') ambience.push({ profile: detail.profile, durationMs: detail.durationMs, at: now });
  });
  const context = {
    getEngine: () => ({}),
    getRootElement: () => root,
    getAudioElement: () => null,
    getCurrentTrack: () => null,
    getNextTrack: () => null,
    getSourceKey: () => 'ch-12',
    sounds: {
      loadSpritePack: async () => {},
      playSprite: (clip: string, options?: { volume?: number }) => { played.push({ clip, volume: options?.volume, at: now }); return `sprite-${played.length}`; },
      stopSprite: () => {},
      fadeSprite: () => {},
      stopAllSprites: () => {},
    },
  };
  const runtime = new CueRuntime(context as unknown as ConstructorParameters<typeof CueRuntime>[0], manifest);
  /** Narration plays on. This stand-in player reports its position four times a second; a real one reports as often as its page lets it. */
  const playTo = (seconds: number) => { while (now < seconds) { now = Math.min(seconds, now + 0.25); runtime.handleTimeUpdate(now); } };
  const seekTo = (seconds: number) => { now = seconds; runtime.handleTimeUpdate(now, true); };
  return { played, ambience, playTo, seekTo };
}

describe('a Timing Map as the shared player\'s cue manifest', () => {
  it('is a manifest the player accepts, with its live sounds as time triggers in seconds', () => {
    const { manifest, missing } = exportSapCues(map, { sprites, profileOf });
    expect(missing).toEqual([]);
    expect(validateCueManifest(JSON.parse(JSON.stringify(manifest)))).not.toBeNull();
    expect(manifest.version).toBe('sap-cues/1');
    expect(manifest.metadata).toMatchObject({ title: 'The Pier', chapterId: 'ch-12', source: 'seihouse.timing/1', audioFile: 'ch-12.r3.mp3', audioSha256: '4be1', revision: 3 });
    expect(manifest.assets?.spritePacks?.default).toEqual(sprites.pack);
    expect(manifest.cues.map(cue => [cue.id, cue.trigger])).toEqual([
      ['atmosphere:opening', { kind: 'time', at: 0 }],
      ['sound-cue:p14:0-16', { kind: 'time', at: 41.23 }],
      ['atmosphere:change', { kind: 'time', at: 43.31 }],
    ]);
    expect(manifest.cues[1].actions).toEqual([{ command: 'sprite.play', pack: 'default', clip: 'door_slam_03', volume: 0.9 }]);
    expect(manifest.cues[1]).toMatchObject({ replayable: true });
    expect(manifest.cues[1].fireOnSeek).toBeUndefined();
    // A sound that is already in the file is not exported.
    expect(JSON.stringify(manifest)).not.toContain('knock');
  });

  it('plays in the player\'s own cue runtime: the sound once, at its time, and each atmosphere as it begins', () => {
    const player = playerRuntime(exportSapCues(map, { sprites, profileOf }).manifest);
    player.playTo(50);
    expect(player.played).toHaveLength(1);
    expect(player.played[0]).toMatchObject({ clip: 'door_slam_03', volume: 0.9 });
    // The player notices a time when its next position report passes it: here, up to the quarter second between this test's reports.
    expect(player.played[0].at - 41.23).toBeGreaterThanOrEqual(0);
    expect(player.played[0].at - 41.23).toBeLessThanOrEqual(0.25);
    expect(player.ambience.map(change => change.profile)).toEqual(['wind-01', 'surf-02']);
    expect(player.ambience[0]).toMatchObject({ durationMs: 1_500, at: 0.25 });
  });

  it('skips the one-off sound on a jump past it, and still brings in the atmosphere the listener lands in', () => {
    const player = playerRuntime(exportSapCues(map, { sprites, profileOf }).manifest);
    player.playTo(1);
    player.seekTo(50);
    player.playTo(55);
    expect(player.played).toEqual([]);
    expect(player.ambience.map(change => change.profile)).toEqual(['wind-01', 'surf-02']);
    // Jumping back before the sound makes it due again.
    player.seekTo(40);
    player.playTo(42);
    expect(player.played.map(sprite => sprite.clip)).toEqual(['door_slam_03']);
  });

  it('lists a layer whose end it cannot say: one that ends before the file with nothing after it', () => {
    expect(exportSapCues(map, { sprites, profileOf }).unended).toEqual([]);
    // The surf stops ten seconds before the file does, and nothing takes over.
    const bounded: TimingMap = { ...map, layers: [map.layers[0], { ...map.layers[1], endMs: 50_000 }] };
    const exported = exportSapCues(bounded, { sprites, profileOf });
    expect(exported.unended).toEqual(['atmosphere:change']);
    expect(exported.manifest.cues.map(cue => cue.id)).toContain('atmosphere:change');
    // A layer that ends under another one is taken over by it.
    const under: TimingMap = { ...map, layers: [{ ...map.layers[0], endMs: 45_000 }, map.layers[1]] };
    expect(exportSapCues(under, { sprites, profileOf }).unended).toEqual([]);
  });

  it('lists a layer that begins and ends inside another: the player holds one atmosphere, and nothing brings the first back', () => {
    // The wind runs the whole file; the surf comes in over it and stops ten seconds before the end.
    const inside: TimingMap = { ...map, layers: [{ ...map.layers[0], endMs: 60_000 }, { ...map.layers[1], endMs: 50_000 }] };
    const exported = exportSapCues(inside, { sprites, profileOf });
    expect(exported.unended).toEqual(['atmosphere:change']);
    // In the player the surf took the wind's place, and it is still the atmosphere at the end of the file.
    const player = playerRuntime(exported.manifest);
    player.playTo(60);
    expect(player.ambience.map(change => change.profile)).toEqual(['wind-01', 'surf-02']);
    // Two layers that begin together: the one whose cue comes second holds the atmosphere, so its end is the one that cannot be said.
    const together: TimingMap = { ...map, layers: [{ ...map.layers[0], endMs: 60_000 }, { ...map.layers[1], startMs: 0, endMs: 30_000 }] };
    expect(exportSapCues(together, { sprites, profileOf }).unended).toEqual(['atmosphere:change']);
  });

  it('lists a one-off sound no clip holds instead of exporting a cue that cannot play', () => {
    const { manifest, missing } = exportSapCues(map, { profileOf });
    expect(missing).toEqual(['cue:door-slam-03']);
    expect(manifest.cues.map(cue => cue.id)).toEqual(['atmosphere:opening', 'atmosphere:change']);
    expect(manifest.assets).toBeUndefined();
    expect(validateCueManifest(manifest)).not.toBeNull();
  });
});
