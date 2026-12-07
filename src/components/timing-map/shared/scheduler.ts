import type { TimingLayer, TimingMap, TimingMoment } from './format';

/**
 * The player's look-ahead: how live sounds land on time. A browser tells a
 * page where its audio is only a few times a second, so a sound fired when
 * the page notices its moment has passed can be a quarter of a second late.
 * Instead, every 25 ms the scheduler looks a little way ahead and books each
 * sound that is due on the audio clock itself, which is exact.
 *
 * It holds the player rules and no browser code: its host gives it the two
 * clocks and plays what it books.
 *
 * - Narration starts or resumes: the media clock is anchored to the audio
 *   clock and sounds are booked from there.
 * - Pause: every one-off is cancelled, booked or sounding. Layers are left as
 *   they are: whether an atmosphere plays on through a pause is the host's
 *   choice.
 * - Stall, or the end of the file: every booked one-off is cancelled; one
 *   already sounding plays out.
 * - A jump: one-off sounds it passes are skipped; a layer the listener lands
 *   inside comes in at the right point with a short fade.
 * - A speed change: the map stays at normal speed; only the conversion from
 *   the map's time to the audio clock changes.
 * - A sound is booked once. One that has begun, or has been handed to the
 *   output and not been heard yet, is not booked again by a speed change, a
 *   stall or a small slip of the clocks (the narration found a quarter of a
 *   second behind, or less). Only a jump back past it, or a pause, makes it
 *   due again.
 * - The audio clock stops or is replaced while narration plays: every one-off
 *   booked on it is cancelled, and what is due is booked again on the clock
 *   that runs. A clock that stopped would play its sounds when it runs again,
 *   late, and a sound still booked on it would be booked twice.
 *
 * Both clocks are read as what is heard. Speakers and headphones play sound a
 * little after it is handed to them (Bluetooth, a fifth of a second or more),
 * so a sound is booked that much ahead as well.
 */

export interface TimingSchedulerHost {
  /**
   * The audio clock as it is heard, in seconds: the time, on an AudioContext's
   * clock, of the sound leaving the speakers now.
   */
  contextTime(): number;
  /**
   * How long a sound handed to the audio output takes to be heard, in seconds.
   * A sound has to be booked at least this far ahead to begin on time. None
   * when absent.
   */
  outputDelay?(): number;
  /** Where the narration is in its file, in seconds, as it is heard. */
  mediaTime(): number;
  playbackRate(): number;
  /**
   * Books a live one-off sound to be heard at `when` on the audio clock (the
   * host starts it at once when that is too soon to book). Returns what
   * cancels it, whether it is still waiting or already sounding, or `false`
   * when it could not be booked.
   */
  playMoment(moment: TimingMoment, when: number): (() => void) | false;
  /**
   * The live layers that should be sounding now, each with how far into it
   * the listener is. `fadeMs` is set after a jump: the layers come in that fast.
   */
  setLayers(active: readonly TimingActiveLayer[], fadeMs?: number): void;
  /** Sounds that will be needed soon, to load ahead of time. */
  preload?(sounds: readonly string[]): void;
  /** What became of each one-off sound, for a timing readout. */
  onMoment?(report: TimingMomentReport): void;
}

export interface TimingActiveLayer {
  layer: TimingLayer;
  offsetMs: number;
}

export interface TimingMomentReport {
  moment: TimingMoment;
  /** How far ahead of the last moment it could be booked on time the sound was booked; negative when it was already late by that much. */
  leadMs: number;
  /**
   * `booked` ahead of time; `landed` when the narration started on it or
   * jumped onto it, so it plays at once; played `late` (within the grace); or
   * `missed` (too late to play, or not bookable).
   */
  outcome: 'booked' | 'landed' | 'late' | 'missed';
}

/** How well the two clocks are being followed, for a timing readout. */
export interface TimingClockReadout {
  /** How far the newest reading of the narration's place sat from where the audio clock put it. */
  gapMs: number;
  /** The furthest it has sat since narration last started. */
  largestGapMs: number;
  /** Jumps the scheduler found without being told. */
  jumps: number;
  /** The output delay sounds are being booked ahead for. */
  outputDelayMs: number;
}

export interface SchedulerTiming {
  /** How often the player should call `tick`. */
  tickMs: number;
  /** How far ahead a tick books. */
  lookAheadMs: number;
  /** The furthest it books ahead when ticks come slowly (a page in the background). */
  maxLookAheadMs: number;
  /** How far ahead live sounds are loaded. */
  preloadMs: number;
  /** How fast a layer comes in after a jump. */
  seekFadeMs: number;
  /** A sound found this late is still played at once; later than this, it is dropped. */
  lateGraceMs: number;
  /** A gap this wide between the two clocks is a jump, not drift. */
  snapMs: number;
  /** A sound this little behind where narration starts from, or a jump lands, still plays: the listener is on it, not past it. */
  landingMs: number;
  /** The narration found this far behind the audio clock, or less, has slipped: a sound that began for it is not played again. Further back is a jump: the sounds ahead of where it landed are due again. */
  slipMs: number;
}

export const SCHEDULER_TIMING: SchedulerTiming = Object.freeze({
  tickMs: 25,
  lookAheadMs: 120,
  maxLookAheadMs: 2_500,
  preloadMs: 10_000,
  seekFadeMs: 100,
  lateGraceMs: 150,
  snapMs: 80,
  landingMs: 30,
  slipMs: 250,
});

/**
 * A browser can report the narration's place a little stale, never early, so
 * the freshest of the last few readings is the true one. This many readings
 * are kept (0.3 s of ticks), and each tick closes this much of the gap to the
 * freshest: drift is followed, jitter is not.
 */
const READINGS_KEPT = 12;
const DRIFT_FOLLOW = 0.25;
/** A sound is booked this much before its output delay, so one slow tick does not make it late. */
const DELAY_MARGIN_MS = 60;

interface Booking {
  /** Which one-off sound it is, as a place in the scheduler's list. */
  index: number;
  when: number;
  cancel: () => void;
}

export class TimingScheduler {
  private readonly moments: readonly TimingMoment[];
  private readonly layers: readonly TimingLayer[];
  private anchor: { media: number; context: number; rate: number } | undefined;
  /** Recent readings of the narration's place, each as how far it sat from the anchored line, in seconds. */
  private readings: number[] = [];
  private next = 0;
  private bookings: Booking[] = [];
  private sounding: string | undefined;
  private jumped = false;
  /** Up to here, a sound could not have been booked ahead: the narration started or landed too close to it. */
  private landedUntilMs = -Infinity;
  private lastTick: number | undefined;
  private readonly loaded = new Set<string>();
  private readout: TimingClockReadout = { gapMs: 0, largestGapMs: 0, jumps: 0, outputDelayMs: 0 };

  constructor(
    map: Pick<TimingMap, 'moments' | 'layers'>,
    private readonly host: TimingSchedulerHost,
    private readonly timing: SchedulerTiming = SCHEDULER_TIMING,
  ) {
    // A player fires only live sounds; baked ones are already in the file.
    this.moments = map.moments.filter(moment => moment.render === 'live');
    this.layers = map.layers.filter(layer => layer.render === 'live');
  }

  /** Whether sounds are being booked: narration is moving and the clocks are anchored. */
  get running(): boolean {
    return this.anchor !== undefined;
  }

  /** How well the clocks are being followed. */
  get clock(): TimingClockReadout {
    return this.readout;
  }

  /** Where the narration is, in the map's milliseconds: read off the audio clock while running, so it moves smoothly. */
  positionMs(): number {
    if (!this.anchor) return this.host.mediaTime() * 1000;
    return (this.anchor.media + (this.host.contextTime() - this.anchor.context) * this.anchor.rate) * 1000;
  }

  /**
   * Narration began or resumed: anchor the clocks and book what is due. Called
   * while already running, the audio clock under the narration has changed:
   * everything booked on the last one is cancelled first.
   */
  start(): void {
    if (this.anchor) this.cancelAll();
    this.reanchor();
    this.readout = { ...this.readout, gapMs: 0, largestGapMs: 0 };
    this.tick();
  }

  /** The listener paused: nothing booked may sound, and what is sounding stops. */
  halt(): void {
    this.cancelAll();
    this.release();
  }

  /** Narration stalled or reached its end: nothing more begins, a sound already sounding plays out, and a layer that ends with the file ends. */
  hold(): void {
    if (this.anchor) this.cancelPending(this.renderTime(this.host.contextTime()));
    this.release();
    this.syncLayers(this.host.mediaTime() * 1000);
  }

  /** The listener jumped: one-off sounds are skipped and layers follow the new place. */
  seek(): void {
    this.cancelAll();
    this.jumped = true;
    if (this.anchor) this.reanchor();
    this.syncLayers(this.host.mediaTime() * 1000);
  }

  /** The speed changed: sounds not yet begun are booked again at the new speed. */
  rateChanged(): void {
    // A browser reports one change of speed several times over; only a change books anything again.
    if (!this.anchor || this.rate() === this.anchor.rate) return;
    const context = this.host.contextTime();
    const positionMs = this.positionMs();
    this.cancelPending(this.renderTime(context));
    this.anchor = { media: positionMs / 1000, context, rate: this.rate() };
    this.readings = [];
    this.next = this.firstFrom(positionMs);
    this.landedUntilMs = positionMs + this.outputDelayMs() * this.anchor.rate;
    this.tick();
  }

  /**
   * One look ahead. The player calls it every `tickMs` while narration plays.
   * `far` looks as far ahead as it ever does: for the last tick before the
   * page goes to the background, where the next one may be a second away.
   */
  tick(far = false): void {
    if (!this.anchor) return;
    const context = this.host.contextTime();
    const delayMs = this.outputDelayMs();
    this.follow(context);
    const anchor = this.anchor;
    const nowMs = (anchor.media + (context - anchor.context) * anchor.rate) * 1000;
    // Ticks slow down when the page is in the background; look further ahead to cover the next one.
    const sinceLast = this.lastTick === undefined ? 0 : (context - this.lastTick) * 1000;
    this.lastTick = context;
    const lookAheadMs = far ? this.timing.maxLookAheadMs
      : Math.min(this.timing.maxLookAheadMs, Math.max(this.timing.lookAheadMs, sinceLast * 2, delayMs + DELAY_MARGIN_MS));

    const horizonMs = nowMs + lookAheadMs * anchor.rate;
    while (this.next < this.moments.length && this.moments[this.next].atMs <= horizonMs) {
      const index = this.next;
      const moment = this.moments[index];
      this.next += 1;
      // How long until it should be heard, and how much of that is left after the output's own delay.
      const untilHeardMs = (moment.atMs - nowMs) / anchor.rate;
      const leadMs = untilHeardMs - delayMs;
      // A sound the narration started on or landed on never had its output delay to spare, however long that delay is: it is late only once its own time has passed.
      const landed = moment.atMs <= this.landedUntilMs;
      if ((landed ? untilHeardMs : leadMs) < -this.timing.lateGraceMs) {
        this.host.onMoment?.({ moment, leadMs, outcome: 'missed' });
        continue;
      }
      const when = context + untilHeardMs / 1000;
      const cancel = this.host.playMoment(moment, when);
      if (cancel) this.bookings.push({ index, when, cancel });
      this.host.onMoment?.({ moment, leadMs, outcome: !cancel ? 'missed' : leadMs >= 0 ? 'booked' : landed ? 'landed' : 'late' });
    }
    this.syncLayers(nowMs);
    this.preload(nowMs);
  }

  /** Loads the live sounds of the next few seconds from `fromMs`. */
  preload(fromMs: number): void {
    if (!this.host.preload) return;
    const until = fromMs + this.timing.preloadMs;
    const due = [
      ...this.moments.filter(moment => moment.atMs >= fromMs && moment.atMs <= until),
      ...this.layers.filter(layer => layer.startMs <= until && layer.endMs > fromMs),
    ].map(item => item.sound).filter(sound => !this.loaded.has(sound));
    if (!due.length) return;
    for (const sound of due) this.loaded.add(sound);
    this.host.preload([...new Set(due)]);
  }

  dispose(): void {
    this.halt();
  }

  private rate(): number {
    const rate = this.host.playbackRate();
    return Number.isFinite(rate) && rate > 0 ? rate : 1;
  }

  private outputDelayMs(): number {
    const delay = this.host.outputDelay?.() ?? 0;
    const delayMs = Number.isFinite(delay) && delay > 0 ? delay * 1000 : 0;
    this.readout.outputDelayMs = delayMs;
    return delayMs;
  }

  /** The audio clock's own time for something heard at `heard`: sound handed over now is heard one output delay later. */
  private renderTime(heard: number): number {
    return heard + this.outputDelayMs() / 1000;
  }

  /**
   * Keeps the anchored line on the narration. Each reading is how far the
   * narration's reported place sits from the line; the freshest of the last
   * few is the truth, and the line moves a part of the way to it. A reading
   * far ahead, or a whole run of readings far behind, is a jump.
   */
  private follow(context: number): void {
    const anchor = this.anchor!;
    const gap = this.host.mediaTime() - (anchor.media + (context - anchor.context) * anchor.rate);
    this.readings.push(gap);
    if (this.readings.length > READINGS_KEPT) this.readings.shift();
    const freshest = Math.max(...this.readings);
    const snap = this.timing.snapMs / 1000;
    this.readout.gapMs = gap * 1000;
    if (gap > snap || (freshest < -snap && this.readings.length >= 3)) {
      // The narration is not where the audio clock says: it jumped. Start again from where it is.
      this.cancelPending(this.renderTime(context));
      this.reanchor(gap > snap ? 0 : -freshest * 1000);
      this.readout.jumps += 1;
      return;
    }
    this.readout.largestGapMs = Math.max(this.readout.largestGapMs, Math.abs(freshest) * 1000);
    const step = freshest * DRIFT_FOLLOW;
    anchor.media += step;
    this.readings = this.readings.map(reading => reading - step);
  }

  /** Anchors the clocks where the narration is. `backMs` is how far behind the audio clock it was found, when that is how the scheduler came to look. */
  private reanchor(backMs = 0): void {
    const media = this.host.mediaTime();
    this.anchor = { media, context: this.host.contextTime(), rate: this.rate() };
    this.readings = [];
    const positionMs = media * 1000;
    const delayMs = this.outputDelayMs();
    // Sounds were being begun for where the audio clock had the narration, `backMs` ahead of where it is. One begun for a place well ahead of that is from before a jump back: it stops, and plays again when the narration reaches it.
    const reachMs = positionMs + backMs + (delayMs + DELAY_MARGIN_MS) * this.anchor.rate + this.timing.snapMs;
    // Found only a little behind, the narration slipped, and a sound that began for it within that reach has been heard. Found further back, it went back: any sound ahead of where it is now is due again, however near.
    const slipped = backMs <= this.timing.slipMs * this.anchor.rate;
    const fromMs = positionMs - this.timing.landingMs;
    this.bookings = this.bookings.filter(booking => {
      const atMs = this.moments[booking.index].atMs;
      if (atMs <= reachMs && (slipped || atMs < fromMs)) return true;
      booking.cancel();
      return false;
    });
    this.next = this.firstFrom(fromMs);
    this.landedUntilMs = positionMs + delayMs * this.anchor.rate;
  }

  private release(): void {
    this.anchor = undefined;
    this.readings = [];
    this.lastTick = undefined;
  }

  /** The first one-off sound at or after a place: everything before it is behind the listener. */
  private firstAfter(positionMs: number): number {
    const index = this.moments.findIndex(moment => moment.atMs >= positionMs);
    return index < 0 ? this.moments.length : index;
  }

  /** The first one-off sound to book from a place: none behind it, and none that is still booked, which has begun or is on its way to the speakers. */
  private firstFrom(positionMs: number): number {
    const begun = this.bookings.reduce((last, booking) => Math.max(last, booking.index), -1);
    return Math.max(this.firstAfter(positionMs), begun + 1);
  }

  private cancelAll(): void {
    for (const booking of this.bookings) booking.cancel();
    this.bookings = [];
  }

  /** Cancels what has not begun by `now` on the audio clock; a sound already sounding plays out. */
  private cancelPending(now: number): void {
    this.bookings = this.bookings.filter(booking => {
      if (booking.when <= now) return true;
      booking.cancel();
      return false;
    });
  }

  private syncLayers(nowMs: number): void {
    const active = this.layers.filter(layer => layer.startMs <= nowMs && nowMs < layer.endMs);
    const sounding = active.map(layer => layer.id).join('\n');
    if (sounding === this.sounding && !this.jumped) return;
    const fadeMs = this.jumped ? this.timing.seekFadeMs : undefined;
    this.sounding = sounding;
    this.jumped = false;
    this.host.setLayers(active.map(layer => ({ layer, offsetMs: Math.max(0, Math.round(nowMs - layer.startMs)) })), fadeMs);
  }
}
