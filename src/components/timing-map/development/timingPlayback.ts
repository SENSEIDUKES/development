import { canFingerprint, sha256Hex } from '../shared/fingerprint';
import { parseTimingMap, type TimingMap, type TimingMoment } from '../shared/format';

/**
 * The browser side of a Timing Map player: loading a pair and checking that
 * the map belongs to the file, reading the audio clock as it is heard, and
 * booking one-off sounds on that clock. No React here; `useTimingMapPlayer`
 * joins these to an audio element, the look-ahead scheduler and the reader
 * mixer.
 */

/** Where a pair's two files are. */
export interface TimingPairAddress {
  map: string;
  audio: string;
}

/**
 * Whether the map may be trusted with this audio file. Live sounds and
 * highlights are allowed only when it is: a matching length is not proof.
 */
export type TimingPairCheck =
  | { ok: true }
  | { ok: false; why: 'no-map' | 'map-refused' | 'wrong-file' | 'wrong-fingerprint' | 'cannot-check'; detail: string };

export interface LoadedTimingPair {
  address: TimingPairAddress;
  /** The audio, as the exact bytes that were checked. */
  audio: Blob;
  /** The map, when it could be read at all. Its times are only to be used when `check.ok`. */
  map?: TimingMap;
  check: TimingPairCheck;
}

const fileName = (address: string): string => decodeURIComponent(address.split(/[?#]/)[0].split('/').pop() ?? '');

/** The check itself: the map names this file, and its fingerprint is the file's. */
export async function checkTimingPair(map: TimingMap, audioAddress: string, audio: ArrayBuffer): Promise<TimingPairCheck> {
  if (map.audio.file !== fileName(audioAddress)) {
    return { ok: false, why: 'wrong-file', detail: `The map belongs to ${map.audio.file}, not ${fileName(audioAddress)}.` };
  }
  if (!map.audio.sha256) return { ok: false, why: 'wrong-fingerprint', detail: 'The map carries no fingerprint for its file.' };
  if (!canFingerprint()) return { ok: false, why: 'cannot-check', detail: 'This page cannot fingerprint the file (that needs HTTPS).' };
  const fingerprint = await sha256Hex(audio);
  return fingerprint === map.audio.sha256 ? { ok: true } : { ok: false, why: 'wrong-fingerprint', detail: 'The audio file is not the one the map was built for.' };
}

const AUDIO_UNREACHED = 'The audio file could not be reached. Check the connection.';

/**
 * Loads a pair. The audio must load, or there is nothing to play. A map that
 * is missing, unreadable or built for another file leaves the audio playable
 * on its own, with `check` saying why.
 */
export async function loadTimingPair(address: TimingPairAddress, options: { fetch?: typeof fetch; signal?: AbortSignal } = {}): Promise<LoadedTimingPair> {
  const fetchFile = options.fetch ?? fetch;
  // A request that never reaches its file fails in the browser's own words; the listener is told what happened instead.
  const unreached = () => undefined;
  const audioFile = async () => {
    const response = await fetchFile(address.audio, { signal: options.signal }).catch(unreached);
    if (!response) throw new Error(AUDIO_UNREACHED);
    if (!response.ok) throw new Error(`The audio file could not be loaded (${response.status}).`);
    const bytes = await response.arrayBuffer().catch(unreached);
    if (!bytes) throw new Error(AUDIO_UNREACHED);
    return { bytes, type: response.headers.get('content-type')?.split(';')[0] || 'audio/mpeg' };
  };
  // Without its audio there is no pair. That failure is told at once: a map request still on its way is not waited for.
  const [{ bytes, type }, mapResponse] = await Promise.all([audioFile(), fetchFile(address.map, { signal: options.signal }).catch(unreached)]);
  const audio = new Blob([bytes], { type });
  const loaded = (check: TimingPairCheck, map?: TimingMap): LoadedTimingPair => ({ address, audio, ...(map ? { map } : {}), check });
  if (!mapResponse?.ok) return loaded({ ok: false, why: 'no-map', detail: 'The Timing Map could not be loaded.' });
  let value: unknown;
  try { value = await mapResponse.json(); } catch { return loaded({ ok: false, why: 'map-refused', detail: 'The Timing Map is not readable.' }); }
  const reading = parseTimingMap(value);
  if (!reading.ok) return loaded({ ok: false, why: 'map-refused', detail: reading.reason });
  return loaded(await checkTimingPair(reading.map, address.audio, bytes), reading.map);
}

/** The parts of an AudioContext the clock reads. */
export type ClockContext = Pick<AudioContext, 'currentTime'> & Partial<Pick<AudioContext, 'getOutputTimestamp' | 'outputLatency'>>;

export interface AudibleClock {
  /** The context time of the sound leaving the speakers now. */
  time(): number;
  /** How long a sound handed to the output takes to be heard, in seconds. */
  delay(): number;
  /** Where the delay was read from: the browser's output timestamp, its latency estimate, or nowhere (taken as none). */
  source(): 'output-timestamp' | 'output-latency' | 'none';
}

/** A delay longer than this is not believed. */
const MOST_DELAY = 1;

/**
 * An AudioContext's clock as it is heard. A context's `currentTime` is the
 * time of the sound being handed to the output; speakers play it a little
 * later, Bluetooth headphones a fifth of a second or more. The browser's
 * output timestamp says which moment is leaving the speakers, and at what
 * time on the page's own clock, so the heard time can be read smoothly
 * between the audio system's steps.
 */
export function audibleClock(context: ClockContext, now: () => number = () => performance.now()): AudibleClock {
  const read = (): { time: number; delay: number; source: ReturnType<AudibleClock['source']> } => {
    const handed = context.currentTime;
    const stamp = context.getOutputTimestamp?.();
    if (stamp && (stamp.contextTime ?? 0) > 0 && (stamp.performanceTime ?? 0) > 0) {
      const age = (now() - stamp.performanceTime!) / 1000;
      const heard = stamp.contextTime! + age;
      // The stamp has to be recent, and the heard time no later than what has been handed over.
      if (age >= 0 && age < 1 && handed - heard >= -0.005 && handed - heard <= MOST_DELAY) {
        return { time: Math.min(handed, heard), delay: Math.max(0, handed - heard), source: 'output-timestamp' };
      }
    }
    const latency = context.outputLatency;
    if (typeof latency === 'number' && latency > 0 && latency <= MOST_DELAY) return { time: handed - latency, delay: latency, source: 'output-latency' };
    return { time: handed, delay: 0, source: 'none' };
  };
  return { time: () => read().time, delay: () => read().delay, source: () => read().source };
}

type AudioContextMaker = new (options?: AudioContextOptions) => AudioContext;
type OfflineContextMaker = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;
type AudioWindow = { AudioContext?: AudioContextMaker; webkitAudioContext?: AudioContextMaker; OfflineAudioContext?: OfflineContextMaker; webkitOfflineAudioContext?: OfflineContextMaker };
const audioWindow = (): AudioWindow => (typeof window === 'undefined' ? {} : window as unknown as AudioWindow);

/** Decodes with either form of `decodeAudioData`: older Safari only calls back. */
const decode = (context: BaseAudioContext, bytes: ArrayBuffer) => new Promise<AudioBuffer>((resolve, reject) => {
  const pending = context.decodeAudioData(bytes, resolve, reject) as Promise<AudioBuffer> | undefined;
  pending?.catch(reject);
});

/** How fast a one-off sound that is cut short fades, so it does not click. */
const CUT_FADE_S = 0.03;

export interface LiveSounds {
  /** The audio clock, once it exists (created on the listener's first tap). */
  clock(): AudibleClock | undefined;
  /** `none` before the first tap or where the browser has no Web Audio. */
  state(): AudioContextState | 'none';
  /** Starts the audio clock. Must be called from a tap. */
  wake(): void;
  /** Fetches and decodes a sound ahead of time, once. */
  load(sound: string, address: string): void;
  /** Whether a sound is decoded and ready to book. */
  ready(sound: string): boolean;
  /** Books a sound to be heard at `when` on the audio clock. Returns its cancel, or false when it cannot play. */
  book(moment: TimingMoment, when: number): (() => void) | false;
  /** The level one-off sounds play at, 0 to 1 (the reader's Sound Cues level). */
  setLevel(level: number): void;
  /** Called when the audio clock starts, stops or is interrupted. */
  onStateChange(listener: () => void): () => void;
  close(): void;
}

/**
 * One-off sounds on the audio clock: each is decoded ahead of time and booked
 * with a sample-exact start, which a media element cannot do.
 */
export function createLiveSounds(options: { fetch?: typeof fetch; onBeforeWake?: () => void } = {}): LiveSounds {
  const fetchFile = options.fetch ?? fetch;
  const makers = audioWindow();
  const Context = makers.AudioContext ?? makers.webkitAudioContext;
  const Offline = makers.OfflineAudioContext ?? makers.webkitOfflineAudioContext;
  const buffers = new Map<string, AudioBuffer>();
  const waiting = new Map<string, ArrayBuffer>();
  const asked = new Set<string>();
  const listeners = new Set<() => void>();
  let context: AudioContext | undefined;
  let bus: GainNode | undefined;
  let clock: AudibleClock | undefined;
  let level = 1;
  let closed = false;
  // Decoding needs no tap: an offline context decodes before the audio clock exists.
  let decoder: BaseAudioContext | undefined;
  try { decoder = Offline ? new Offline(1, 1, 44_100) : undefined; } catch { decoder = undefined; }

  const decodeInto = (sound: string, bytes: ArrayBuffer, using: BaseAudioContext) => {
    decode(using, bytes).then(buffer => { if (!closed) buffers.set(sound, buffer); }).catch(() => { /* a sound that cannot be decoded is reported when its moment comes */ });
  };
  const notify = () => { for (const listener of listeners) listener(); };

  return {
    clock: () => (context?.state === 'running' ? clock : undefined),
    state: () => context?.state ?? 'none',
    wake() {
      if (closed || !Context) return;
      if (!context) {
        options.onBeforeWake?.();
        try {
          context = new Context({ latencyHint: 'interactive' });
        } catch { return; }
        bus = context.createGain();
        bus.gain.value = level;
        bus.connect(context.destination);
        clock = audibleClock(context);
        context.addEventListener('statechange', notify);
        for (const [sound, bytes] of waiting) decodeInto(sound, bytes, context);
        waiting.clear();
      }
      if (context.state !== 'running') void context.resume().catch(() => undefined);
    },
    load(sound, address) {
      if (closed || asked.has(sound)) return;
      asked.add(sound);
      fetchFile(address)
        .then(response => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
        .then(bytes => {
          if (closed) return;
          const using = context ?? decoder;
          if (using) decodeInto(sound, bytes, using); else waiting.set(sound, bytes);
        })
        .catch(() => { asked.delete(sound); });
    },
    ready: sound => buffers.has(sound),
    book(moment, when) {
      const buffer = buffers.get(moment.sound);
      if (!context || !bus || context.state !== 'running' || !buffer) return false;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = Math.min(1, Math.max(0, moment.volume ?? 1));
      source.connect(gain).connect(bus);
      // A time already past starts at once.
      source.start(Math.max(0, when));
      let done = false;
      source.onended = () => { done = true; gain.disconnect(); };
      const audio = context;
      return () => {
        if (done) return;
        done = true;
        try {
          if (when > audio.currentTime) { source.stop(); gain.disconnect(); return; }
          gain.gain.setTargetAtTime(0, audio.currentTime, CUT_FADE_S / 3);
          source.stop(audio.currentTime + CUT_FADE_S * 2);
        } catch { /* already stopped */ }
      };
    },
    setLevel(next) {
      level = Math.min(1, Math.max(0, next));
      if (bus && context) bus.gain.setTargetAtTime(level, context.currentTime, 0.02);
    },
    onStateChange(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    close() {
      closed = true;
      listeners.clear();
      context?.removeEventListener('statechange', notify);
      void context?.close().catch(() => undefined);
      context = undefined;
      buffers.clear();
      waiting.clear();
    },
  };
}
