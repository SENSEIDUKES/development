import type { ReaderMixer, ReaderMixerDuckLease, ReaderMixerLayerAvailability, ReaderMixerVoiceOutput } from '@seihouse/audio-player';
import { currentLine, placeInRebuild, timingCaptions, type TimingCaption, type TimingLayer, type TimingMap } from '../shared/format';
import { SCHEDULER_TIMING, TimingScheduler, type TimingActiveLayer, type TimingMomentReport, type TimingSchedulerHost } from '../shared/scheduler';
import { atmosphereSoundId, cueSoundAddress } from './soundNames';
import { createLiveSounds, loadTimingPair, type AudibleClock, type LiveSounds, type LoadedTimingPair, type TimingPairAddress, type TimingPairCheck } from './timingPlayback';

/**
 * A Timing Map player for the browser. The narration is the one audio file,
 * played by an ordinary audio element, so it plays on behind a locked screen
 * like any audio. Everything live is the map's:
 *
 * - one-off sounds are booked on the audio clock by the look-ahead scheduler;
 * - atmosphere layers are the reader mixer's Atmosphere, changed where the
 *   map says;
 * - the reader's own levels still set everything: Sound Cues and Atmosphere
 *   on the mixer, and the narration as its Voice.
 *
 * A map that does not belong to the file it was loaded with is not used:
 * the audio plays alone, with no live sounds and no highlights.
 */

/** How far the atmosphere drops under the voice: the Reader's Listen uses the same dip. */
export const SPEECH_DUCK = 0.25;
/** How often the page is told where the narration is, when nothing else changed. */
const POSITION_EVERY_MS = 100;

export interface TimingPlayerReadout {
  /** The audio clock one-off sounds are booked on; `none` before the first tap. */
  soundClock: AudioContextState | 'none';
  /** Where the output delay was read from. */
  delaySource: ReturnType<AudibleClock['source']>;
  outputDelayMs: number;
  gapMs: number;
  largestGapMs: number;
  jumps: number;
  /** The file's length as the browser reports it. */
  fileMs?: number;
  /** One-off sounds: booked ahead, played at once because the narration started on them, begun late, or not played. */
  sounds: { booked: number; landed: number; late: number; missed: number };
  last?: { label: string; outcome: TimingMomentReport['outcome']; leadMs: number };
}

export interface TimingPlayerSnapshot {
  /**
   * How the last pair asked for is doing. While another build of a scene
   * loads, the one before it plays on and is still what `file`, `check` and
   * `map` describe. After a failure nothing is on offer: they are absent, and
   * the place and length read 0.
   */
  status: 'loading' | 'ready' | 'failed';
  problem?: string;
  /** The audio file's name. */
  file?: string;
  check?: TimingPairCheck;
  /** The map, only when it belongs to the file. */
  map?: TimingMap;
  playing: boolean;
  /** Playing, but waiting for sound. */
  waiting: boolean;
  ended: boolean;
  positionMs: number;
  durationMs: number;
  rate: number;
  /** The line being spoken (or just spoken). */
  lineId?: string;
  /** The sound labels showing now. */
  captions: readonly TimingCaption[];
  readout: TimingPlayerReadout;
}

const NO_READOUT: TimingPlayerReadout = { soundClock: 'none', delaySource: 'none', outputDelayMs: 0, gapMs: 0, largestGapMs: 0, jumps: 0, sounds: { booked: 0, landed: 0, late: 0, missed: 0 } };
export const IDLE_TIMING_PLAYER: TimingPlayerSnapshot = Object.freeze({
  status: 'loading', playing: false, waiting: false, ended: false, positionMs: 0, durationMs: 0, rate: 1, captions: [], readout: NO_READOUT,
});

const MEDIA_EVENTS = ['play', 'playing', 'pause', 'waiting', 'stalled', 'ended', 'seeked', 'canplay', 'loadedmetadata', 'durationchange', 'timeupdate'] as const;

/** Whether this browser lets a page set an audio element's volume (an iPhone does not). */
function elementVolumeWorks(): boolean {
  const probe = document.createElement('audio');
  probe.volume = 0.5;
  return probe.volume === 0.5;
}

export class TimingMapPlayback {
  private readonly audio: HTMLAudioElement;
  private readonly sounds: LiveSounds;
  private readonly mixer: ReaderMixer | null;
  private readonly cleanups: (() => void)[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly loaded = new Map<string, Promise<LoadedTimingPair>>();
  private snapshot: TimingPlayerSnapshot = IDLE_TIMING_PLAYER;
  private pair: LoadedTimingPair | undefined;
  private map: TimingMap | undefined;
  private captions: readonly TimingCaption[] = [];
  private scheduler: TimingScheduler | undefined;
  /** The audio clock the scheduler is anchored to; the page's own clock when there is none. */
  private clock: AudibleClock | undefined;
  private objectUrl: string | undefined;
  private loads = 0;
  private status: TimingPlayerSnapshot['status'] = 'loading';
  private problem: string | undefined;
  /** True after a failure, until a pair is attached: what is still attached is not on offer, and is kept only for the listener's place. */
  private setAside = false;
  /**
   * What a pair just attached does once the browser has read its file: go to
   * the listener's place, and play on if they were listening. A pause or a
   * jump of the listener's own before then is the newer wish, and wins.
   */
  private handoff: { startMs: number; resume: boolean } | undefined;
  private moving = false;
  private speaking = false;
  /** True from the listener's first play until the narration ends: only then do layers sound. */
  private open = false;
  private wanted: readonly TimingActiveLayer[] = [];
  private wantedFadeMs: number | undefined;
  private lastLayer: TimingLayer | undefined;
  private sounding: string | null = null;
  private ticker: number | undefined;
  private frame: number | undefined;
  private duck: ReaderMixerDuckLease | undefined;
  private releaseActivity: (() => void) | undefined;
  private published = 0;
  private counts = { booked: 0, landed: 0, late: 0, missed: 0 };
  private last: TimingPlayerReadout['last'];
  private readonly atmosphereBefore: string | null | undefined;
  private readonly availabilityBefore: Pick<ReaderMixerLayerAvailability, 'soundscapes' | 'atmosphere' | 'cues'> | undefined;
  private disposed = false;

  constructor(options: { mixer?: ReaderMixer | null } = {}) {
    this.mixer = options.mixer ?? null;
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.sounds = createLiveSounds({
      // Without a reader mixer to do it, ask an iPhone to treat the page's sound as playback, so its silent switch does not mute the one-off sounds.
      onBeforeWake: () => {
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (!this.mixer && session && session.type === 'auto') { try { session.type = 'playback'; } catch { /* not settable here */ } }
      },
    });

    for (const name of MEDIA_EVENTS) this.audio.addEventListener(name, this.sync);
    this.audio.addEventListener('seeking', this.onSeeking);
    this.audio.addEventListener('ratechange', this.onRate);
    this.audio.addEventListener('error', this.onError);
    this.audio.addEventListener('ended', this.onEnded);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.cleanups.push(this.sounds.onStateChange(this.onSoundClock));

    const mixer = this.mixer;
    if (mixer) {
      this.atmosphereBefore = mixer.getPreferences().atmosphereId;
      // Voice is left alone: the mixer shows it for as long as a narration is connected.
      const { soundscapes, atmosphere, cues } = mixer.getState().availability;
      this.availabilityBefore = { soundscapes, atmosphere, cues };
      // The reader's Sound Cues level sets the one-off sounds, as it does in the Reader.
      const follow = () => this.sounds.setLevel(mixer.getState().layers.cues.effectiveLevel);
      follow();
      this.cleanups.push(mixer.subscribe(follow), mixer.connectVoice(this.voiceOutput()));
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = (): TimingPlayerSnapshot => this.snapshot;

  /**
   * Loads a pair and makes it the one that plays. When another build of the
   * same thing was playing, the listener keeps their place, line for line.
   */
  async load(address: TimingPairAddress): Promise<void> {
    if (this.disposed) return;
    const turn = ++this.loads;
    this.status = 'loading';
    this.problem = undefined;
    this.publish();
    const key = `${address.map}\n${address.audio}`;
    let pending = this.loaded.get(key);
    if (!pending) {
      pending = loadTimingPair(address);
      this.loaded.set(key, pending);
    }
    let pair: LoadedTimingPair;
    try {
      pair = await pending;
    } catch (error) {
      if (this.loaded.get(key) === pending) this.loaded.delete(key);
      if (turn !== this.loads || this.disposed) return;
      this.fail(error instanceof Error ? error.message : 'The audio file could not be loaded.');
      return;
    }
    // Only a pair whose map belongs to its file is kept: one that came without its map is asked for again next time, when the map may be there.
    if (!pair.check.ok && this.loaded.get(key) === pending) this.loaded.delete(key);
    if (turn !== this.loads || this.disposed) return;
    // The build before this one played on while this one loaded, so the listener's place is read now, as this one takes over.
    const before = this.map;
    const startMs = before && pair.check.ok && pair.map ? placeInRebuild(before, pair.map, this.positionMs()) : 0;
    this.attach(pair, startMs, !this.audio.paused && !this.audio.ended);
  }

  /** Starts the narration. Call it from a tap: it also starts the audio clock the one-off sounds are booked on. */
  play(): void {
    if (this.status !== 'ready') return;
    this.sounds.wake();
    this.mixer?.unlock();
    if (this.audio.ended) this.audio.currentTime = 0;
    void this.audio.play().catch(() => { this.publish(); });
  }

  pause(): void {
    if (this.handoff) this.handoff.resume = false;
    this.audio.pause();
  }

  toggle(): void {
    if (this.audio.paused || this.audio.ended) this.play(); else this.pause();
  }

  seekTo(ms: number): void {
    if (this.status !== 'ready') return;
    if (this.handoff) this.handoff.startMs = 0;
    const end = this.durationMs();
    this.audio.currentTime = Math.min(Math.max(0, ms), end > 0 ? end : ms) / 1000;
    // The element reports the jump a moment later; the page hears of it now, so a dragged scrubber never snaps back.
    this.onSeeking();
  }

  setRate(rate: number): void {
    this.audio.defaultPlaybackRate = rate;
    this.audio.playbackRate = rate;
    // The element reports the change a moment later; the scheduler and the page hear of it now.
    this.onRate();
  }

  dispose(): void {
    if (this.disposed) return;
    this.setMoving(false);
    this.setSpeaking(false);
    this.disposed = true;
    this.handoff = undefined;
    this.scheduler?.dispose();
    this.scheduler = undefined;
    for (const name of MEDIA_EVENTS) this.audio.removeEventListener(name, this.sync);
    this.audio.removeEventListener('seeking', this.onSeeking);
    this.audio.removeEventListener('ratechange', this.onRate);
    this.audio.removeEventListener('error', this.onError);
    this.audio.removeEventListener('ended', this.onEnded);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    this.sounds.close();
    this.listeners.clear();
    // Leave the reader's mixer as it was found.
    this.restoreAtmosphereChoice();
    const mixer = this.mixer;
    if (mixer && !mixer.isDisposed() && this.availabilityBefore) mixer.setLayerAvailability(this.availabilityBefore);
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  }

  /**
   * Stops the map's atmosphere and puts back the one the mixer had. The mixer
   * saves whichever atmosphere it plays as the reader's (a chapter's, in the
   * Reader, the same way), so the player hands back what it found when it
   * closes. A page left by a full load closes nothing: there the last
   * atmosphere played stays saved, as it does after a chapter.
   */
  private restoreAtmosphereChoice(): void {
    const mixer = this.mixer;
    if (!mixer || mixer.isDisposed() || this.atmosphereBefore === undefined) return;
    if (this.sounding !== null) {
      mixer.stopAtmosphere();
      this.sounding = null;
    }
    if (mixer.getPreferences().atmosphereId !== this.atmosphereBefore) mixer.setPreferences({ ...mixer.getPreferences(), atmosphereId: this.atmosphereBefore });
  }

  private attach(pair: LoadedTimingPair, startMs: number, resume: boolean): void {
    this.setMoving(false);
    this.setSpeaking(false);
    this.scheduler?.dispose();
    this.audio.pause();
    const previousUrl = this.objectUrl;
    this.objectUrl = URL.createObjectURL(pair.audio);
    this.pair = pair;
    this.setAside = false;
    this.map = pair.check.ok ? pair.map : undefined;
    const map = this.map;
    this.captions = map ? timingCaptions(map).filter(caption => caption.kind === 'sound') : [];
    this.counts = { booked: 0, landed: 0, late: 0, missed: 0 };
    this.last = undefined;
    this.scheduler = map ? new TimingScheduler(map, this.host) : undefined;
    // What the last pair wanted is not what this one wants; a map that is not trusted wants nothing.
    this.wanted = [];
    this.wantedFadeMs = undefined;
    if (!map) this.applyLayers();
    // Every live one-off sound is fetched and decoded now, well before its moment.
    for (const moment of map?.moments ?? []) {
      const address = moment.render === 'live' ? cueSoundAddress(moment.sound) : undefined;
      if (address) this.sounds.load(moment.sound, address);
    }
    // The reader's mixer shows only the layers this file can play: none when the map is not trusted.
    this.mixer?.setLayerAvailability({
      soundscapes: false,
      atmosphere: Boolean(map?.layers.some(layer => layer.render === 'live' && atmosphereSoundId(layer.sound) !== undefined)),
      cues: Boolean(map?.moments.some(moment => moment.render === 'live')),
    });
    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({ title: map?.sections.find(section => section.title)?.title ?? this.fileName(), artist: 'SEIHouse Timing Map' });
    }
    const rate = this.audio.playbackRate;
    this.audio.src = this.objectUrl;
    this.audio.defaultPlaybackRate = rate;
    this.audio.playbackRate = rate;
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    const handoff = { startMs, resume };
    this.handoff = handoff;
    const settle = () => {
      this.audio.removeEventListener('loadedmetadata', settle);
      if (this.handoff !== handoff) return;
      this.handoff = undefined;
      // A place to return to is a jump, and the jump brings the layers along; at the start, or where the listener has jumped to meanwhile, they are asked for here.
      if (handoff.startMs > 0) this.audio.currentTime = handoff.startMs / 1000; else this.scheduler?.seek();
      if (handoff.resume) this.play();
    };
    this.audio.addEventListener('loadedmetadata', settle);
    this.audio.load();
    this.status = 'ready';
    this.publish();
  }

  /** What the scheduler is given: the two clocks, and what plays what it books. */
  private readonly host: TimingSchedulerHost = {
    contextTime: () => (this.clock ? this.clock.time() : performance.now() / 1000),
    outputDelay: () => this.clock?.delay() ?? 0,
    mediaTime: () => this.audio.currentTime,
    playbackRate: () => this.audio.playbackRate,
    playMoment: (moment, when) => (this.clock ? this.sounds.book(moment, when) : false),
    setLayers: (active, fadeMs) => {
      this.wanted = active;
      this.wantedFadeMs = fadeMs;
      this.applyLayers();
    },
    preload: sounds => {
      for (const sound of sounds) {
        const address = cueSoundAddress(sound);
        if (address) this.sounds.load(sound, address);
      }
    },
    onMoment: report => {
      this.counts = { ...this.counts, [report.outcome]: this.counts[report.outcome] + 1 };
      this.last = { label: report.moment.caption ?? report.moment.id, outcome: report.outcome, leadMs: Math.round(report.leadMs) };
    },
  };

  /** The atmosphere the map wants, on the reader mixer. Nothing sounds before the listener presses play. */
  private applyLayers(): void {
    const mixer = this.mixer;
    if (!mixer) return;
    // Only an atmosphere the mixer holds can play; any other layer is left silent.
    const known = (candidate: TimingLayer) => {
      const id = atmosphereSoundId(candidate.sound);
      return id !== undefined && mixer.getAtmosphereOptions().some(option => option.id === id);
    };
    const layer = this.open ? this.wanted.map(entry => entry.layer).find(known) : undefined;
    const atmosphere = layer ? atmosphereSoundId(layer.sound)! : null;
    if (atmosphere === this.sounding) return;
    this.sounding = atmosphere;
    if (layer && atmosphere) {
      // An atmosphere is a loop, so it has no place to pick up from: it comes in, quickly after a jump.
      const fadeMs = this.wantedFadeMs ?? layer.fadeInMs;
      if (mixer.getState().atmosphereActive) {
        mixer.setAtmosphere(atmosphere, { fadeMs });
      } else {
        // The mixer only auditions an atmosphere chosen while none is started (ten seconds, then silence): it is made the mixer's own first, then started to stay.
        if (mixer.getPreferences().atmosphereId !== atmosphere) mixer.setPreferences({ ...mixer.getPreferences(), atmosphereId: atmosphere });
        mixer.startAtmosphere({ fadeMs });
      }
      this.lastLayer = layer;
    } else {
      mixer.stopAtmosphere({ fadeMs: this.wantedFadeMs ?? this.lastLayer?.fadeOutMs });
    }
  }

  /** The narration as the mixer's Voice, so the reader's Voice level and switch set it. */
  private voiceOutput(): ReaderMixerVoiceOutput {
    const audio = this.audio;
    const volumeControl = elementVolumeWorks() ? 'level' as const : 'on-off' as const;
    return {
      getState: () => ({
        status: audio.error ? 'failed' : audio.ended || !audio.currentSrc ? 'idle' : audio.paused ? 'paused' : audio.readyState < 3 ? 'loading' : 'playing',
        current: this.pair ? this.fileName() : null,
        muted: audio.muted,
        routing: 'element',
        volumeControl,
      }),
      subscribe: listener => {
        const events = ['play', 'playing', 'pause', 'waiting', 'ended', 'emptied', 'volumechange', 'error'];
        for (const name of events) audio.addEventListener(name, listener);
        return () => { for (const name of events) audio.removeEventListener(name, listener); };
      },
      setLevel: level => { audio.volume = Math.min(1, Math.max(0, level)); },
      setEnabled: enabled => { audio.muted = !enabled; },
      pause: () => this.pause(),
      resume: () => { if (this.open && !audio.ended) void audio.play().catch(() => undefined); },
    };
  }

  /** One rule for every change in the narration: is it moving, paused, or held up? */
  private readonly sync = (): void => {
    if (this.disposed) return;
    const audio = this.audio;
    const moving = !audio.paused && !audio.ended && !audio.seeking && audio.readyState >= 3;
    if (!audio.paused && !audio.ended) this.open = true;
    const scheduler = this.scheduler;
    if (scheduler) {
      if (moving) {
        if (!scheduler.running) this.startScheduler();
      } else if (audio.paused && !audio.ended) {
        scheduler.halt();
      } else {
        scheduler.hold();
      }
    }
    if (audio.ended) {
      // The file is over: its layers ended with it.
      this.open = false;
      this.applyLayers();
    } else if (this.open) {
      this.applyLayers();
    }
    this.setMoving(moving);
    this.setSpeaking(!audio.paused && !audio.ended);
    this.publish();
  };

  private readonly onSeeking = (): void => {
    // A jump: nothing booked may sound, and layers follow the new place.
    this.scheduler?.seek();
    this.sync();
  };

  private readonly onRate = (): void => {
    this.scheduler?.rateChanged();
    this.publish();
  };

  private readonly onError = (): void => {
    if (!this.audio.currentSrc) return;
    this.fail('This browser could not play the audio file.');
  };

  /**
   * The pair asked for did not load, or its file cannot be played. Whatever
   * is still attached falls silent, so nothing plays that the page offers no
   * control for; it keeps the listener's place for the build that loads next.
   */
  private fail(problem: string): void {
    this.audio.pause();
    this.open = false;
    this.applyLayers();
    this.setAside = true;
    this.status = 'failed';
    this.problem = problem;
    this.sync();
  }

  private readonly onEnded = (): void => {
    // The mixer's "End of chapter" sleep choice waits for this.
    this.mixer?.notifyChapterEnd();
  };

  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'visible') {
      // Back from another app or a locked screen: the audio clock may have been stopped meanwhile.
      if (this.sounds.state() !== 'none' && this.sounds.state() !== 'running') this.sounds.wake();
    } else {
      // Going to the background, where the next tick may be a second away: book what falls before it now.
      this.scheduler?.tick(true);
    }
    this.publish();
  };

  private readonly onSoundClock = (): void => {
    // The audio clock started, stopped or was interrupted. The scheduler drops what it booked on it and anchors again on whichever clock is running.
    if (this.scheduler?.running) this.startScheduler();
    this.publish();
  };

  private startScheduler(): void {
    this.clock = this.sounds.clock();
    this.scheduler?.start();
  }

  /** While the narration moves, the scheduler is ticked and the page is told where it is. */
  private setMoving(moving: boolean): void {
    if (moving === this.moving) return;
    this.moving = moving;
    if (moving) {
      this.ticker = window.setInterval(this.tick, SCHEDULER_TIMING.tickMs);
      this.frame = requestAnimationFrame(this.paint);
      return;
    }
    if (this.ticker !== undefined) window.clearInterval(this.ticker);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.ticker = undefined;
    this.frame = undefined;
  }

  /**
   * While the narration is on (through a jump or a wait for sound, until it
   * is paused or ends), the mixer keeps playing and the atmosphere sits under
   * the voice.
   */
  private setSpeaking(speaking: boolean): void {
    if (speaking === this.speaking) return;
    this.speaking = speaking;
    const mixer = this.mixer;
    if (speaking && mixer) {
      this.releaseActivity = mixer.retainActivity();
      if (this.map?.layers.some(layer => layer.render === 'live' && layer.duckUnderSpeech)) {
        this.duck = mixer.retainDuck();
        this.duck.setDuck(SPEECH_DUCK);
      }
      return;
    }
    this.duck?.release();
    this.duck = undefined;
    this.releaseActivity?.();
    this.releaseActivity = undefined;
  }

  private readonly tick = (): void => {
    this.scheduler?.tick();
    // A page in the background gets no frames; the tick keeps its state current.
    if (document.visibilityState !== 'visible') this.publish(false);
  };

  private readonly paint = (): void => {
    this.publish(false);
    if (this.moving) this.frame = requestAnimationFrame(this.paint);
  };

  private positionMs(): number {
    return this.scheduler?.running ? this.scheduler.positionMs() : this.audio.currentTime * 1000;
  }

  private durationMs(): number {
    if (this.map) return this.map.audio.durationMs;
    return Number.isFinite(this.audio.duration) ? this.audio.duration * 1000 : 0;
  }

  private fileName(): string {
    return decodeURIComponent(this.pair?.address.audio.split(/[?#]/)[0].split('/').pop() ?? '');
  }

  /**
   * Tells the page what changed. While the narration moves this runs every
   * frame, so unless `always`, it only speaks when the line, a label or a
   * tenth of a second has changed.
   */
  private publish(always = true): void {
    if (this.disposed) return;
    const audio = this.audio;
    const offered = !this.setAside;
    const map = offered ? this.map : undefined;
    const durationMs = offered ? this.durationMs() : 0;
    const positionMs = offered ? Math.min(Math.max(0, this.positionMs()), durationMs || Infinity) : 0;
    const lineId = map ? currentLine(map, positionMs)?.id : undefined;
    // A sound's label shows while it plays, so none shows before the listener has pressed play.
    const captions = this.open ? this.captions.filter(caption => caption.startMs <= positionMs && positionMs < caption.endMs) : [];
    const previous = this.snapshot;
    const sameCaptions = captions.length === previous.captions.length && captions.every((caption, index) => caption.id === previous.captions[index].id);
    const now = performance.now();
    if (!always && lineId === previous.lineId && sameCaptions && now - this.published < POSITION_EVERY_MS) return;
    this.published = now;
    const clock = this.scheduler?.clock;
    const audible = this.sounds.clock();
    this.snapshot = {
      status: this.status,
      ...(this.problem ? { problem: this.problem } : {}),
      ...(offered && this.pair ? { file: this.fileName(), check: this.pair.check } : {}),
      ...(map ? { map } : {}),
      playing: !audio.paused && !audio.ended,
      waiting: !audio.paused && !audio.ended && audio.readyState < 3,
      ended: offered && audio.ended,
      positionMs,
      durationMs,
      rate: audio.playbackRate,
      ...(lineId ? { lineId } : {}),
      captions: sameCaptions ? previous.captions : captions,
      readout: {
        soundClock: this.sounds.state(),
        delaySource: audible?.source() ?? 'none',
        outputDelayMs: Math.round(clock?.outputDelayMs ?? (audible ? audible.delay() * 1000 : 0)),
        gapMs: Math.round(clock?.gapMs ?? 0),
        largestGapMs: Math.round(clock?.largestGapMs ?? 0),
        jumps: clock?.jumps ?? 0,
        ...(offered && Number.isFinite(audio.duration) ? { fileMs: Math.round(audio.duration * 1000) } : {}),
        sounds: this.counts,
        ...(this.last ? { last: this.last } : {}),
      },
    };
    for (const listener of this.listeners) listener();
  }
}
