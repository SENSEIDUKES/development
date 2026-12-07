// @vitest-environment jsdom
import { webcrypto } from 'node:crypto';
import type { ReaderMixer } from '@seihouse/audio-player';
import type { ReaderPreferenceStorage } from '@seihouse/sen/reader-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ATMOSPHERE_ID, SEN_ATMOSPHERES } from '../../../host/media/atmosphereCatalog';
import { createHostReaderMixer } from '../../../host/reader/readerMixer';
import { installAudioMediaStubs } from '../../../test-utils/renderWithDevAudio';
import { sha256Hex } from '../shared/fingerprint';
import { TIMING_MAP_FORMAT, type TimingLine, type TimingMap } from '../shared/format';
import { atmosphereSound, cueSound } from './soundNames';
import { SPEECH_DUCK, TimingMapPlayback } from './timingMapPlayback';

/**
 * The player against a real reader mixer: what it asks the mixer to play, and
 * how it leaves the mixer when it closes. The narration is an audio element
 * whose transport the test moves by hand.
 */

const [WIND, WAVES] = SEN_ATMOSPHERES.filter(option => option.id !== DEFAULT_ATMOSPHERE_ID).map(option => option.id);
const AUDIO = new Uint8Array([73, 68, 51, 4, 0, 0, 0, 0, 0, 21, 255, 251, 144, 100]);
const FOLDER = '/scene/';

const line = (id: string, startMs: number, endMs: number, key: string): TimingLine =>
  ({ id, speaker: 'narrator', lane: 0, startMs, endMs, text: id, clip: { key, placedMs: startMs, leadInMs: 0 } });

/** A scene of three lines: wind until the last line, then waves; a gong on the second line. `longer` is the same scene with its second line rewritten, a second longer. */
async function scene(revision: number, longer = false): Promise<TimingMap> {
  const shift = longer ? 1_000 : 0;
  return {
    format: TIMING_MAP_FORMAT, id: 'ne:test:scene:en:voice', revision, builtAt: '2026-12-06T00:00:00.000Z', builtFrom: 'sha256:0',
    audio: { file: `scene.r${revision}.mp3`, sha256: await sha256Hex(AUDIO), durationMs: 6_000 + shift, sampleRate: 48_000, codec: 'mp3', bitrate: 'cbr-96k', mix: 'voice' },
    source: { app: 'novel-expanded', work: 'test', unit: 'scene', language: 'en' },
    speakers: [{ id: 'narrator', name: 'Narrator' }],
    sections: [],
    lines: [line('one', 0, 2_000, 'clip-one'), line('two', 2_000, 4_000 + shift, longer ? 'clip-two-longer' : 'clip-two'), line('three', 4_000 + shift, 6_000 + shift, 'clip-three')],
    moments: [{ id: 'gong', kind: 'cue', atMs: 2_000, line: 'two', sound: cueSound('https://media.example/gong.mp3'), render: 'live', caption: '[gong]' }],
    layers: [
      { id: 'wind', kind: 'atmosphere', startMs: 0, endMs: 4_000 + shift, sound: atmosphereSound(WIND), loop: true, fadeInMs: 400, fadeOutMs: 400, duckUnderSpeech: true, render: 'live' },
      { id: 'waves', kind: 'atmosphere', startMs: 4_000 + shift, endMs: 6_000 + shift, sound: atmosphereSound(WAVES), loop: true, fadeInMs: 400, fadeOutMs: 400, duckUnderSpeech: true, render: 'live' },
    ],
  };
}

const address = (revision: number) => ({ map: `${FOLDER}scene.r${revision}.timing.json`, audio: `${FOLDER}scene.r${revision}.mp3` });

/** Moves an audio element's transport by hand: jsdom plays nothing. A file loads, plays, is paused and ends as a browser reports it. */
function transport(element: HTMLAudioElement) {
  const state = { paused: true, ended: false, seeking: false, readyState: 0, currentTime: 0, duration: Number.NaN, playbackRate: 1, defaultPlaybackRate: 1, currentSrc: '' };
  for (const key of Object.keys(state) as (keyof typeof state)[]) {
    Object.defineProperty(element, key, { configurable: true, get: () => state[key], set: (value: never) => { state[key] = value; } });
  }
  const fire = (name: string) => { element.dispatchEvent(new Event(name)); };
  Object.assign(element, {
    load: () => {
      const source = element.getAttribute('src') ?? '';
      Object.assign(state, { currentSrc: source, readyState: 0, currentTime: 0, duration: Number.NaN, paused: true, ended: false });
      if (!source) return;
      // A browser reads a file's length a moment after it is asked to load it.
      queueMicrotask(() => {
        if (element.getAttribute('src') !== source) return;
        Object.assign(state, { readyState: 4, duration: 60 });
        fire('loadedmetadata');
        fire('canplay');
      });
    },
    play: () => {
      Object.assign(state, { paused: false, ended: false });
      fire('play');
      fire('playing');
      return Promise.resolve();
    },
    pause: () => {
      if (state.paused) return;
      state.paused = true;
      fire('pause');
    },
  });
  return {
    element,
    state,
    /** The file plays to its end. */
    end: () => {
      Object.assign(state, { paused: true, ended: true });
      fire('pause');
      fire('ended');
    },
  };
}

const memory = (): ReaderPreferenceStorage => {
  const values = new Map<string, string>();
  return { read: key => values.get(key) ?? null, write: (key, value) => { values.set(key, value); }, remove: key => { values.delete(key); } };
};
/** Lets a load finish: the fetches, the fingerprint and the element's own load. */
const settled = async () => { for (let turn = 0; turn < 20; turn += 1) await new Promise(resolve => setTimeout(resolve, 0)); };

let mixer: ReaderMixer;
let playback: TimingMapPlayback;
let narration: ReturnType<typeof transport>;
let files: Record<string, Uint8Array<ArrayBuffer> | string>;
/** The mixer's layers as they were before the player existed. */
let found: ReturnType<ReaderMixer['getState']>['availability'];

beforeEach(async () => {
  installAudioMediaStubs();
  // jsdom offers no Web Crypto digest and no addresses for bytes held in the page.
  if (typeof globalThis.crypto?.subtle?.digest !== 'function') vi.stubGlobal('crypto', webcrypto);
  URL.createObjectURL = vi.fn(() => 'blob:narration');
  URL.revokeObjectURL = vi.fn();
  files = {
    [address(1).audio]: AUDIO, [address(1).map]: JSON.stringify(await scene(1)),
    [address(2).audio]: AUDIO, [address(2).map]: JSON.stringify(await scene(2, true)),
  };
  vi.stubGlobal('fetch', (async (input: RequestInfo | URL) => {
    const file = files[String(input)];
    return file === undefined ? new Response('missing', { status: 404 }) : new Response(file, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
  }) as typeof fetch);
  // The narration's element is the one the player makes; the mixer makes its own for its loops.
  const made: HTMLAudioElement[] = [];
  const RealAudio = globalThis.Audio;
  vi.stubGlobal('Audio', function Audio(source?: string) {
    const element = new RealAudio(source);
    made.push(element);
    return element;
  });
  mixer = createHostReaderMixer(memory());
  found = mixer.getState().availability;
  const before = made.length;
  playback = new TimingMapPlayback({ mixer });
  narration = transport(made[before]);
  vi.stubGlobal('Audio', RealAudio);
});

afterEach(() => {
  playback.dispose();
  mixer.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the Timing Map player on the reader mixer', () => {
  it('shows the mixer what the file can play, and plays nothing before the listener presses play', async () => {
    await playback.load(address(1));
    await settled();
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', check: { ok: true }, playing: false, durationMs: 6_000 });
    expect(mixer.getState().availability).toMatchObject({ soundscapes: false, atmosphere: true, cues: true, voice: true });
    expect(mixer.getState().atmosphereActive).toBe(false);
    expect(mixer.getState().atmospherePreviewing).toBe(false);
    expect(mixer.getPreferences().atmosphereId).toBe(DEFAULT_ATMOSPHERE_ID);
    expect(playback.getSnapshot().captions).toEqual([]);
  });

  it('starts the map’s atmosphere to stay, not as the mixer’s ten-second audition', async () => {
    await playback.load(address(1));
    await settled();
    playback.play();
    expect(playback.getSnapshot().playing).toBe(true);
    expect(mixer.getPreferences().atmosphereId).toBe(WIND);
    expect(mixer.getState().atmosphereActive).toBe(true);
    expect(mixer.getState().atmospherePreviewing).toBe(false);
  });

  it('changes the atmosphere where the map says, and ends it with the file', async () => {
    await playback.load(address(1));
    await settled();
    playback.play();
    const setAtmosphere = vi.spyOn(mixer, 'setAtmosphere');
    // A jump past the change: the new atmosphere comes in quickly, and stays.
    playback.seekTo(4_500);
    expect(setAtmosphere).toHaveBeenLastCalledWith(WAVES, { fadeMs: 100 });
    expect(mixer.getPreferences().atmosphereId).toBe(WAVES);
    expect(mixer.getState().atmosphereActive).toBe(true);
    expect(mixer.getState().atmospherePreviewing).toBe(false);
    // Back before it: the first one returns.
    playback.seekTo(500);
    expect(mixer.getPreferences().atmosphereId).toBe(WIND);

    narration.end();
    expect(playback.getSnapshot()).toMatchObject({ playing: false, ended: true });
    expect(mixer.getState().atmosphereActive).toBe(false);
  });

  it('keeps the atmosphere through a pause, and sits it under the voice only while the narration is on', async () => {
    const retainDuck = vi.spyOn(mixer, 'retainDuck');
    await playback.load(address(1));
    await settled();
    playback.play();
    expect(retainDuck).toHaveBeenCalledTimes(1);
    const lease = retainDuck.mock.results[0].value as ReturnType<ReaderMixer['retainDuck']>;
    const release = vi.spyOn(lease, 'release');
    expect(SPEECH_DUCK).toBeGreaterThan(0);

    playback.pause();
    expect(playback.getSnapshot().playing).toBe(false);
    expect(release).toHaveBeenCalledTimes(1);
    expect(mixer.getState().atmosphereActive).toBe(true);

    playback.play();
    expect(retainDuck).toHaveBeenCalledTimes(2);
  });

  it('plays the narration as the mixer’s Voice, at the reader’s level', async () => {
    await playback.load(address(1));
    await settled();
    mixer.setLayerLevel('voice', 0.4);
    expect(narration.element.volume).toBeCloseTo(0.4, 5);
    mixer.setLayerEnabled('voice', false);
    expect(narration.element.muted).toBe(true);
    mixer.setLayerEnabled('voice', true);
    expect(narration.element.muted).toBe(false);
  });

  it('keeps the listener’s place, line for line, when another build of the scene takes over', async () => {
    await playback.load(address(1));
    await settled();
    // The player reads a moving narration's place off the page's clock. This narration stands still, so the clock is held still too.
    vi.spyOn(performance, 'now').mockReturnValue(performance.now());
    playback.play();
    // Half a second into the last line.
    playback.seekTo(4_500);
    await playback.load(address(2));
    await settled();
    // The same line begins a second later in the longer build; the listener is still half a second into it, and still listening.
    expect(narration.state.currentTime).toBeCloseTo(5.5, 3);
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', playing: true, lineId: 'three', durationMs: 7_000 });
    expect(mixer.getPreferences().atmosphereId).toBe(WAVES);
  });

  it('takes over where the listener is when the next build arrives, and stays paused if they paused meanwhile', async () => {
    await playback.load(address(1));
    await settled();
    // The page's clock, moved by hand along with the narration.
    let now = performance.now();
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    playback.play();
    playback.seekTo(4_100);
    // The longer build takes a while to arrive.
    let arrive!: () => void;
    const arrival = new Promise<void>(resolve => { arrive = resolve; });
    const served = globalThis.fetch;
    vi.stubGlobal('fetch', (async (input: RequestInfo | URL) => { await arrival; return served(input); }) as typeof fetch);
    const loading = playback.load(address(2));
    expect(playback.getSnapshot()).toMatchObject({ status: 'loading', playing: true, lineId: 'three' });
    // Meanwhile the first build plays on for 400 ms, and then the listener pauses it.
    now += 400;
    narration.state.currentTime = 4.5;
    playback.pause();
    arrive();
    await loading;
    await settled();
    // Half a second into the last line when the longer build took over: the same there, and still paused.
    expect(narration.state.currentTime).toBeCloseTo(5.5, 3);
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', playing: false, lineId: 'three', durationMs: 7_000 });
  });

  it('falls silent when the next build does not load, and keeps the listener’s place for the one that does', async () => {
    await playback.load(address(1));
    await settled();
    vi.spyOn(performance, 'now').mockReturnValue(performance.now());
    playback.play();
    playback.seekTo(4_500);
    expect(mixer.getState().atmosphereActive).toBe(true);

    // The longer build's audio is not there.
    const audio = files[address(2).audio];
    delete files[address(2).audio];
    await playback.load(address(2));
    // The first build does not play on with no way to pause it, and nothing of it is on offer.
    expect(narration.state.paused).toBe(true);
    expect(mixer.getState().atmosphereActive).toBe(false);
    const failed = playback.getSnapshot();
    expect(failed).toMatchObject({ status: 'failed', problem: 'The audio file could not be loaded (404).', playing: false, positionMs: 0, durationMs: 0 });
    expect(failed.map).toBeUndefined();
    expect(failed.file).toBeUndefined();
    playback.play();
    expect(narration.state.paused).toBe(true);

    // On the next try it is there: the same line, the same distance in, waiting for the listener to press play.
    files[address(2).audio] = audio;
    await playback.load(address(2));
    await settled();
    expect(narration.state.currentTime).toBeCloseTo(5.5, 3);
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', check: { ok: true }, playing: false, lineId: 'three', durationMs: 7_000 });
    expect(mixer.getState().atmosphereActive).toBe(false);
    playback.play();
    expect(playback.getSnapshot().playing).toBe(true);
    expect(mixer.getPreferences().atmosphereId).toBe(WAVES);
    expect(mixer.getState().atmosphereActive).toBe(true);
  });

  it('lets a pause or a jump made before the next build’s file is read win over the handoff', async () => {
    await playback.load(address(1));
    await settled();
    vi.spyOn(performance, 'now').mockReturnValue(performance.now());
    playback.play();
    playback.seekTo(4_500);
    /** Runs once, as soon as the longer build is on the page and before the browser has read its file. */
    const meanwhile = (act: () => void) => {
      let acted = false;
      return playback.subscribe(() => {
        if (acted || playback.getSnapshot().durationMs !== 7_000 || narration.state.readyState !== 0) return;
        acted = true;
        act();
      });
    };
    // The listener presses play and thinks better of it: the build does not start playing by itself a moment later.
    let stop = meanwhile(() => { playback.toggle(); playback.toggle(); });
    await playback.load(address(2));
    await settled();
    stop();
    expect(narration.state.currentTime).toBeCloseTo(5.5, 3);
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', playing: false, lineId: 'three' });

    // Back on the first build, playing. This time the listener jumps to the first line while the longer build's file is read: they are left there, still listening.
    await playback.load(address(1));
    await settled();
    playback.play();
    playback.seekTo(4_500);
    stop = meanwhile(() => { playback.seekTo(1_000); });
    await playback.load(address(2));
    await settled();
    stop();
    expect(narration.state.currentTime).toBeCloseTo(1, 3);
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', playing: true, lineId: 'one' });
  });

  it('asks again for a build that came without its map', async () => {
    // The longer build's map cannot be fetched: its audio plays alone.
    const map = files[address(2).map];
    delete files[address(2).map];
    await playback.load(address(2));
    await settled();
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', check: { ok: false, why: 'no-map' } });
    // The map is there the next time the build is chosen.
    files[address(2).map] = map;
    await playback.load(address(1));
    await settled();
    await playback.load(address(2));
    await settled();
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', check: { ok: true }, durationMs: 7_000 });
  });

  it('hands the mixer back as it was found when it closes', async () => {
    await playback.load(address(1));
    await settled();
    playback.play();
    expect(mixer.getPreferences().atmosphereId).toBe(WIND);

    playback.dispose();
    expect(mixer.getState().atmosphereActive).toBe(false);
    expect(mixer.getPreferences().atmosphereId).toBe(DEFAULT_ATMOSPHERE_ID);
    // Its layers are the host's again, and the narration is no longer its Voice.
    expect(found.voice).toBe(false);
    expect(mixer.getState().availability).toEqual(found);
  });

  it('plays the audio alone when the map does not belong to the file', async () => {
    // Revision 1's map, handed revision 2's file.
    await playback.load({ map: address(1).map, audio: address(2).audio });
    await settled();
    expect(playback.getSnapshot()).toMatchObject({ status: 'ready', check: { ok: false, why: 'wrong-file' } });
    expect(playback.getSnapshot().map).toBeUndefined();
    expect(mixer.getState().availability).toMatchObject({ soundscapes: false, atmosphere: false, cues: false, voice: true });

    playback.play();
    expect(playback.getSnapshot().playing).toBe(true);
    expect(playback.getSnapshot().lineId).toBeUndefined();
    expect(mixer.getState().atmosphereActive).toBe(false);
    expect(mixer.getPreferences().atmosphereId).toBe(DEFAULT_ATMOSPHERE_ID);
  });

  it('says so when there is no audio to play', async () => {
    await playback.load({ map: address(1).map, audio: `${FOLDER}missing.mp3` });
    expect(playback.getSnapshot()).toMatchObject({ status: 'failed', problem: 'The audio file could not be loaded (404).' });
  });
});
