import { describe, expect, it } from 'vitest';
import type { TimingLayer, TimingMoment } from './format';
import { SCHEDULER_TIMING, TimingScheduler, type TimingActiveLayer, type TimingMomentReport, type TimingSchedulerHost } from './scheduler';

const moment = (id: string, atMs: number, render: 'live' | 'baked' = 'live'): TimingMoment => ({ id, kind: 'sound-cue', atMs, sound: `cue:${id}`, render, onSeek: 'skip' });
const layer = (id: string, startMs: number, endMs: number, render: 'live' | 'baked' = 'live'): TimingLayer => ({ id, kind: 'atmosphere', startMs, endMs, sound: `atmosphere:${id}`, loop: true, render });

/** Two clocks a test moves by hand: the audio clock, and narration that follows it at a speed. */
function fakePlayer(map: { moments: TimingMoment[]; layers: TimingLayer[] }) {
  const state = { context: 100, media: 0, rate: 1, playing: false, bookable: true, mediaStepMs: 0, outputDelay: 0 };
  const booked: { id: string; when: number; cancelled: boolean }[] = [];
  const layerCalls: { ids: string[]; offsets: number[]; fadeMs?: number }[] = [];
  const reports: TimingMomentReport[] = [];
  const preloads: string[][] = [];
  const host: TimingSchedulerHost = {
    contextTime: () => state.context,
    outputDelay: () => state.outputDelay,
    // A browser may only refresh the narration's place every so often: between refreshes it reads stale.
    mediaTime: () => (state.mediaStepMs ? (Math.floor((state.media * 1000) / state.mediaStepMs + 1e-9) * state.mediaStepMs) / 1000 : state.media),
    playbackRate: () => state.rate,
    playMoment(item, when) {
      if (!state.bookable) return false;
      const booking = { id: item.id, when, cancelled: false };
      booked.push(booking);
      return () => { booking.cancelled = true; };
    },
    setLayers(active: readonly TimingActiveLayer[], fadeMs) {
      layerCalls.push({ ids: active.map(entry => entry.layer.id), offsets: active.map(entry => entry.offsetMs), ...(fadeMs !== undefined ? { fadeMs } : {}) });
    },
    preload: sounds => { preloads.push([...sounds]); },
    onMoment: report => { reports.push(report); },
  };
  const scheduler = new TimingScheduler(map, host);
  /** Time passes: the audio clock always, the narration only while it plays. */
  const pass = (ms: number, tickMs = SCHEDULER_TIMING.tickMs) => {
    for (let passed = 0; passed < ms; passed += tickMs) {
      state.context += tickMs / 1000;
      if (state.playing) state.media += (tickMs / 1000) * state.rate;
      scheduler.tick();
    }
  };
  const play = () => { state.playing = true; scheduler.start(); };
  const live = () => booked.filter(booking => !booking.cancelled);
  return { state, scheduler, booked, live, layerCalls, reports, preloads, pass, play };
}
const near = (value: number, target: number, within = 1e-6) => expect(Math.abs(value - target), `${value} is not ${target}`).toBeLessThanOrEqual(within);

describe('the look-ahead scheduler', () => {
  it('books a sound on the audio clock a little before it is due, at exactly its time', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    player.play();
    player.pass(850);
    expect(player.booked).toEqual([]);
    player.pass(50);
    // Booked about 100 ms ahead, for the audio-clock time the narration reaches 1,000 ms.
    expect(player.booked).toHaveLength(1);
    near(player.booked[0].when, 101);
    expect(player.reports[0].outcome).toBe('booked');
    expect(player.reports[0].leadMs).toBeGreaterThan(50);
    expect(player.reports[0].leadMs).toBeLessThanOrEqual(SCHEDULER_TIMING.lookAheadMs);
    // And only once.
    player.pass(500);
    expect(player.booked).toHaveLength(1);
  });

  it('converts the map\'s time to the audio clock at the speed the narration plays', () => {
    const player = fakePlayer({ moments: [moment('gong', 3_000)], layers: [] });
    player.state.rate = 1.5;
    player.play();
    player.pass(2_000);
    // 3,000 ms of narration takes 2,000 ms at 1.5×.
    expect(player.booked).toHaveLength(1);
    near(player.booked[0].when, 102);
  });

  it('books again at the new speed when the speed changes before a sound begins', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    player.play();
    player.pass(900);
    near(player.booked[0].when, 101);
    // 900 ms in, with 100 ms of narration left before the sound: at 2× that is 50 ms away.
    player.state.rate = 2;
    player.scheduler.rateChanged();
    expect(player.booked[0].cancelled).toBe(true);
    expect(player.live()).toHaveLength(1);
    near(player.live()[0].when, 100.95);
    // A browser reports one change several times over: the sound is not booked again each time.
    player.scheduler.rateChanged();
    player.scheduler.rateChanged();
    expect(player.booked).toHaveLength(2);
    expect(player.reports).toHaveLength(2);
  });

  it('does not book a sound a second time when the speed changes after it was handed to the speakers', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 1_400)], layers: [] });
    // Headphones that take 125 ms: the gong is on its way to them from 125 ms before it is heard.
    player.state.outputDelay = 0.125;
    player.play();
    player.pass(900);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    // 100 ms before the gong is heard it cannot be taken back, so it is left to play, once.
    player.state.rate = 1.5;
    player.scheduler.rateChanged();
    expect(player.booked).toHaveLength(1);
    expect(player.booked[0].cancelled).toBe(false);
    // The bell had not been booked: it is booked at the new speed, 500 ms of narration on.
    player.pass(400);
    expect(player.booked.map(booking => booking.id)).toEqual(['gong', 'bell']);
    near(player.booked[1].when, 100.9 + 0.5 / 1.5, 0.001);
  });

  it('cancels everything on pause and books again from where narration resumes', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 5_000)], layers: [] });
    player.play();
    player.pass(950);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    player.state.playing = false;
    player.scheduler.halt();
    expect(player.live()).toEqual([]);
    expect(player.scheduler.running).toBe(false);
    // Time passes while paused; nothing is booked.
    player.pass(3_000);
    expect(player.live()).toEqual([]);
    player.play();
    // The gong is 50 ms ahead of where the narration stopped, so it is booked again, 50 ms on.
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    near(player.live()[0].when, player.state.context + 0.05);
  });

  it('drops what it booked when the audio clock changes under the narration, and books it once on the clock that runs', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    player.play();
    player.pass(950);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    // The audio clock is interrupted and comes back before the gong is due. The narration played on, so the player starts the scheduler again.
    player.scheduler.start();
    expect(player.booked[0].cancelled).toBe(true);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    near(player.live()[0].when, player.state.context + 0.05);
    // A sound that had begun on a clock that stopped is not left to finish when that clock runs again.
    player.pass(100);
    player.scheduler.start();
    expect(player.live()).toEqual([]);
  });

  it('lets a sound that is already sounding play out through a stall or the end, but not through a pause', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 1_300)], layers: [] });
    player.play();
    player.pass(1_250);
    expect(player.live().map(booking => booking.id)).toEqual(['gong', 'bell']);
    // The gong began 250 ms ago; the bell is still 50 ms away.
    player.state.playing = false;
    player.scheduler.hold();
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    player.play();
    player.scheduler.halt();
    expect(player.live()).toEqual([]);
  });

  it('does not replay a sound that had begun, or was on its way to the speakers, when the narration stalls and comes back', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    player.play();
    player.pass(1_025);
    // The narration stalls 25 ms into the gong and comes back at the same place.
    player.state.playing = false;
    player.scheduler.hold();
    player.pass(400);
    player.play();
    player.pass(200);
    expect(player.booked).toHaveLength(1);
    expect(player.booked[0].cancelled).toBe(false);

    // Headphones that take 200 ms: the stall comes after the gong was handed over and before it is heard.
    const delayed = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    delayed.state.outputDelay = 0.2;
    delayed.play();
    delayed.pass(900);
    delayed.state.playing = false;
    delayed.scheduler.hold();
    delayed.pass(400);
    delayed.play();
    delayed.pass(300);
    expect(delayed.booked).toHaveLength(1);
    expect(delayed.booked[0].cancelled).toBe(false);
  });

  it('skips one-off sounds a jump passes, and brings in the layer the listener lands in', () => {
    const player = fakePlayer({
      moments: [moment('gong', 1_000), moment('bell', 9_000)],
      layers: [layer('wind', 0, 6_000), layer('waves', 6_000, 20_000)],
    });
    player.play();
    expect(player.layerCalls).toEqual([{ ids: ['wind'], offsets: [0] }]);
    player.pass(500);
    // Jump to 8,000 ms: past the gong, into the waves, two seconds in.
    player.state.media = 8;
    player.scheduler.seek();
    expect(player.layerCalls.at(-1)).toEqual({ ids: ['waves'], offsets: [2_000], fadeMs: SCHEDULER_TIMING.seekFadeMs });
    player.pass(1_200);
    expect(player.booked.map(booking => booking.id)).toEqual(['bell']);
    // Jump back before the gong: it is ahead again, so it plays when its time comes.
    player.state.media = 0.5;
    player.scheduler.seek();
    expect(player.layerCalls.at(-1)).toEqual({ ids: ['wind'], offsets: [500], fadeMs: SCHEDULER_TIMING.seekFadeMs });
    player.pass(600);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
  });

  it('changes layers when the narration reaches a change, without a jump\'s fade', () => {
    const player = fakePlayer({ moments: [], layers: [layer('wind', 0, 1_000), layer('waves', 1_000, 3_000)] });
    player.play();
    player.pass(1_100);
    expect(player.layerCalls).toEqual([{ ids: ['wind'], offsets: [0] }, { ids: ['waves'], offsets: [expect.any(Number)] }]);
    expect(player.layerCalls[1].offsets[0]).toBeLessThan(40);
  });

  it('notices a jump it was not told about, and drops what it had booked', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 9_000)], layers: [] });
    player.play();
    player.pass(950);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    player.state.media = 8.95;
    player.pass(25);
    expect(player.live().map(booking => booking.id)).toEqual(['bell']);
  });

  it('looks further ahead when ticks come slowly, as in a background tab', () => {
    const player = fakePlayer({ moments: [moment('gong', 4_300)], layers: [] });
    player.play();
    // One tick a second: the sound falls between two ticks and is still booked for its exact time.
    player.pass(4_000, 1_000);
    expect(player.booked).toHaveLength(1);
    near(player.booked[0].when, 104.3);
    expect(player.reports[0].outcome).toBe('booked');
  });

  it('books further ahead on the last tick before the page goes to the background', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_700)], layers: [] });
    player.play();
    player.pass(1_000);
    expect(player.booked).toEqual([]);
    // The page is hidden: its next tick is a second away, and the gong falls inside that second.
    player.scheduler.tick(true);
    expect(player.booked).toHaveLength(1);
    near(player.booked[0].when, 101.7);
    player.pass(1_000, 1_000);
    expect(player.reports.map(report => report.outcome)).toEqual(['booked']);
  });

  it('plays a sound it finds slightly late at once, and drops one it finds too late', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 3_000)], layers: [] });
    player.play();
    player.pass(875);
    expect(player.booked).toEqual([]);
    // The page freezes while the narration keeps playing.
    const freeze = (ms: number) => { player.state.context += ms / 1000; player.state.media += ms / 1000; player.scheduler.tick(); };
    freeze(200);
    // 75 ms past the gong: within the grace, so it is handed over with its own time, already past, and plays at once.
    expect(player.booked.map(booking => booking.id)).toEqual(['gong']);
    near(player.booked[0].when, 101);
    expect(player.booked[0].when).toBeLessThan(player.state.context);
    expect(player.reports[0].outcome).toBe('late');
    near(player.reports[0].leadMs, -75, 1e-3);
    player.pass(1_775);
    freeze(400);
    // 250 ms past the bell: too late to be worth playing.
    expect(player.reports.map(report => `${report.moment.id}:${report.outcome}`)).toEqual(['gong:late', 'bell:missed']);
    expect(player.booked).toHaveLength(1);
  });

  it('does not replay a sound that is just behind the place narration starts from', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    player.state.media = 1.06;
    player.play();
    player.pass(500);
    expect(player.booked).toEqual([]);
    expect(player.reports).toEqual([]);
  });

  it('plays a sound the listener lands on, but not one a little behind', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    // A jump to the gong's own line can land a few milliseconds past it.
    player.state.media = 1.004;
    player.play();
    expect(player.booked.map(booking => booking.id)).toEqual(['gong']);
    // It could not have been booked ahead: it is reported as landed on, not as late.
    expect(player.reports[0].outcome).toBe('landed');
    near(player.reports[0].leadMs, -4, 1e-3);
  });

  it('counts a sound closer than the output delay to where narration starts as landed on, not late', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 1_400)], layers: [] });
    // Headphones that take 200 ms: starting 100 ms before the gong leaves no room to book it on time.
    player.state.outputDelay = 0.2;
    player.state.media = 0.9;
    player.play();
    expect(player.reports.map(report => `${report.moment.id}:${report.outcome}`)).toEqual(['gong:landed']);
    near(player.reports[0].leadMs, -100, 1e-3);
    // The next sound is far enough ahead to be booked on time.
    player.pass(300);
    expect(player.reports.map(report => `${report.moment.id}:${report.outcome}`)).toEqual(['gong:landed', 'bell:booked']);
  });

  it('plays a sound the narration starts on, or a faster speed brings too close, however long the speakers take', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    // Bluetooth that takes 250 ms: more than the lateness a sound is forgiven when it could have been booked ahead.
    player.state.outputDelay = 0.25;
    player.state.media = 1;
    player.play();
    expect(player.booked.map(booking => booking.id)).toEqual(['gong']);
    expect(player.reports.map(report => `${report.moment.id}:${report.outcome}`)).toEqual(['gong:landed']);
    near(player.reports[0].leadMs, -250, 1e-3);

    // Speakers that take 400 ms. At 2× the gong is 212 ms away, too close to book on time: it plays at once instead of being dropped.
    const faster = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    faster.state.outputDelay = 0.4;
    faster.play();
    faster.pass(575);
    expect(faster.reports.map(report => report.outcome)).toEqual(['booked']);
    faster.state.rate = 2;
    faster.scheduler.rateChanged();
    expect(faster.booked[0].cancelled).toBe(true);
    expect(faster.live().map(booking => booking.id)).toEqual(['gong']);
    expect(faster.reports.map(report => report.outcome)).toEqual(['booked', 'landed']);
    near(faster.reports[1].leadMs, -187.5, 1e-3);
  });

  it('books a sound earlier by the time the speakers take to play it', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    // Bluetooth headphones: what is handed over now is heard 200 ms from now.
    player.state.outputDelay = 0.2;
    player.play();
    player.pass(700);
    expect(player.booked).toEqual([]);
    player.pass(75);
    // Booked more than 200 ms before it is to be heard, for the moment it is to be heard.
    expect(player.booked).toHaveLength(1);
    near(player.booked[0].when, 101);
    expect(player.reports[0].outcome).toBe('booked');
    expect(player.reports[0].leadMs).toBeGreaterThan(0);
    expect(player.reports[0].leadMs).toBeLessThanOrEqual(60);
    expect(player.scheduler.clock.outputDelayMs).toBe(200);
  });

  it('finds the narration\'s true place when the browser reports it stale', () => {
    const player = fakePlayer({ moments: [moment('gong', 2_000)], layers: [] });
    // The place is refreshed every 40 ms and narration starts 13 ms past a refresh.
    player.state.mediaStepMs = 40;
    player.state.media = 0.013;
    player.play();
    player.pass(2_100);
    expect(player.booked).toHaveLength(1);
    // The gong is heard when narration truly reaches 2,000 ms, to within the freshest reading (3 ms here); not up to 40 ms late.
    near(player.booked[0].when, 100 + 2 - 0.013, 0.004);
    expect(player.scheduler.clock.jumps).toBe(0);
  });

  it('notices a jump back it was not told about within a third of a second', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 9_000)], layers: [] });
    player.state.media = 5;
    player.play();
    player.pass(500);
    player.state.media = 0.5;
    player.pass(350);
    expect(player.scheduler.clock.jumps).toBe(1);
    player.pass(300);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    near(player.live()[0].when, player.state.context + (1 - player.state.media), 0.002);
  });

  it('plays a sound again after a jump back past it that it was not told about, and stops the one from before the jump', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 9_000)], layers: [] });
    player.play();
    player.pass(1_500);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    // The narration goes back near its start without the scheduler being told.
    player.state.media = 0.2;
    player.pass(350);
    expect(player.scheduler.clock.jumps).toBe(1);
    expect(player.booked[0].cancelled).toBe(true);
    player.pass(600);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    near(player.live()[0].when, player.state.context + (1 - player.state.media), 0.002);
  });

  it('does not replay a sound that began while the narration had slipped a little behind the audio clock', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000)], layers: [] });
    player.play();
    player.pass(800);
    // The narration falls 100 ms behind. The gong begins on the audio clock's time before the slip is found, a third of a second on.
    player.state.media -= 0.1;
    player.pass(600);
    expect(player.scheduler.clock.jumps).toBe(1);
    expect(player.booked).toHaveLength(1);
    expect(player.booked[0].cancelled).toBe(false);
  });

  it('does not replay a sound that began just before a slip of a fifth of a second was found', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_280)], layers: [] });
    player.play();
    player.pass(1_000);
    // The narration falls 200 ms behind. By the time that is found, the audio clock has passed the gong, which began 20 ms ago, 180 ms ahead of where the narration is.
    player.state.media -= 0.2;
    player.pass(300);
    expect(player.scheduler.clock.jumps).toBe(1);
    near(player.state.media, 1.1);
    player.pass(600);
    // It is not stopped and begun again when the narration reaches it.
    expect(player.booked).toHaveLength(1);
    expect(player.booked[0].cancelled).toBe(false);

    // At double speed the same fifth of a second is 400 ms of narration, and a sound begun that far ahead is kept as well.
    const fast = fakePlayer({ moments: [moment('gong', 2_560)], layers: [] });
    fast.state.rate = 2;
    fast.play();
    fast.pass(1_000);
    fast.state.media -= 0.4;
    fast.pass(300);
    expect(fast.scheduler.clock.jumps).toBe(1);
    near(fast.state.media, 2.2);
    fast.pass(600);
    expect(fast.booked).toHaveLength(1);
    expect(fast.booked[0].cancelled).toBe(false);
  });

  it('does not replay a sound that began before it found the narration had stopped, or was dragging', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_300)], layers: [] });
    player.play();
    player.pass(1_000);
    // The narration stops and the scheduler is not told. Each reading of its place is further behind the audio clock than the last, and the gong begins 300 ms on, before a run of readings shows the narration is behind.
    player.state.playing = false;
    player.pass(1_500);
    expect(player.scheduler.clock.jumps).toBeGreaterThan(0);
    // The gong is not stopped and not begun again: not while the narration stands, and not when it goes on and reaches it.
    player.state.playing = true;
    player.pass(600);
    expect(player.booked).toHaveLength(1);
    expect(player.booked[0].cancelled).toBe(false);

    // The same when the narration only drags: it slows, stops and crawls, and is found 80 ms behind by the freshest of its readings while the newest is 247 ms behind. The gong began 85 ms before, for where the audio clock had the narration.
    const dragging = fakePlayer({ moments: [moment('gong', 1_390)], layers: [] });
    dragging.play();
    dragging.pass(1_000);
    for (const speed of [0.25, 0.25, 0.25, 0.25, 0.4, 0, 0, 0, 0, 0, 0.48, 0.48, 0.48, 0.48, 0.48, 0.48, 0.48, 0.48, 0.48]) {
      dragging.state.media -= 0.025 * (1 - speed);
      dragging.pass(25);
    }
    expect(dragging.scheduler.clock.jumps).toBe(1);
    near(dragging.state.media, 1.143);
    dragging.pass(600);
    expect(dragging.booked).toHaveLength(1);
    expect(dragging.booked[0].cancelled).toBe(false);
  });

  it('does not replay a sound that began before a stall was told, and plays it again when the narration starts from before it', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_180)], layers: [] });
    player.play();
    player.pass(1_000);
    // The narration stops, and the scheduler is told 200 ms later. By then the gong has begun, for a place 180 ms ahead of where the narration stands.
    player.state.playing = false;
    player.pass(200);
    player.scheduler.hold();
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    player.pass(400);
    // It goes on from where it stopped: the gong is not stopped, and not begun again when the narration reaches it.
    player.play();
    player.pass(600);
    expect(player.booked).toHaveLength(1);
    expect(player.booked[0].cancelled).toBe(false);

    // Held again, the narration starts from a second back without a jump being told. The gong is ahead of it once more, and plays at its time.
    player.state.playing = false;
    player.scheduler.hold();
    player.state.media -= 1;
    player.play();
    player.pass(600);
    expect(player.booked[0].cancelled).toBe(true);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    near(player.live()[0].when, player.state.context + (1.18 - player.state.media), 0.002);
  });

  it('plays a sound again after a jump back that lands just short of it', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 9_000)], layers: [] });
    player.play();
    player.pass(1_100);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    // Back half a second without the scheduler being told. By the time it is found, the narration is within a tick's reach of the gong again.
    player.state.media = 0.6;
    player.pass(350);
    expect(player.scheduler.clock.jumps).toBe(1);
    expect(player.state.media).toBeGreaterThan(0.9);
    expect(player.state.media).toBeLessThan(1);
    // The gong heard before the jump stops, and the gong is due again at its own time.
    expect(player.booked[0].cancelled).toBe(true);
    expect(player.live().map(booking => booking.id)).toEqual(['gong']);
    near(player.live()[0].when, player.state.context + (1 - player.state.media), 0.002);
    player.pass(500);
    expect(player.live()).toHaveLength(1);
  });

  it('leaves a sound that is behind the narration alone when it jumps back, however far', () => {
    const player = fakePlayer({ moments: [moment('gong', 1_000), moment('bell', 9_000)], layers: [] });
    player.play();
    player.pass(3_000);
    // Back a second and a half, and still past the gong: it is not stopped and not played again.
    player.state.media = 1.5;
    player.pass(1_000);
    expect(player.scheduler.clock.jumps).toBe(1);
    expect(player.booked).toHaveLength(1);
    expect(player.booked[0].cancelled).toBe(false);
  });

  it('ends a layer that ends with the file when narration reaches the end', () => {
    const player = fakePlayer({ moments: [], layers: [layer('wind', 0, 2_000)] });
    player.play();
    player.pass(1_990);
    player.state.playing = false;
    player.state.media = 2;
    player.scheduler.hold();
    expect(player.layerCalls).toEqual([{ ids: ['wind'], offsets: [0] }, { ids: [], offsets: [] }]);
    // A stall in the middle changes nothing: the layer the listener is in goes on.
    const stalled = fakePlayer({ moments: [], layers: [layer('wind', 0, 2_000)] });
    stalled.play();
    stalled.pass(500);
    stalled.scheduler.hold();
    expect(stalled.layerCalls).toHaveLength(1);
  });

  it('never fires a sound that is already in the file', () => {
    const player = fakePlayer({ moments: [moment('baked-door', 500, 'baked'), moment('gong', 600)], layers: [layer('song', 0, 5_000, 'baked')] });
    player.play();
    player.pass(1_000);
    expect(player.booked.map(booking => booking.id)).toEqual(['gong']);
    expect(player.layerCalls.every(call => call.ids.length === 0)).toBe(true);
  });

  it('reports a sound that could not be booked as missed', () => {
    const player = fakePlayer({ moments: [moment('gong', 300)], layers: [] });
    player.state.bookable = false;
    player.play();
    player.pass(400);
    expect(player.reports.map(report => report.outcome)).toEqual(['missed']);
  });

  it('loads the sounds of the next ten seconds, once each', () => {
    const player = fakePlayer({ moments: [moment('gong', 4_000), moment('bell', 30_000)], layers: [layer('wind', 0, 20_000), layer('waves', 20_000, 40_000)] });
    player.play();
    expect(player.preloads).toEqual([['cue:gong', 'atmosphere:wind']]);
    player.pass(11_000);
    expect(player.preloads.flat()).toEqual(['cue:gong', 'atmosphere:wind', 'atmosphere:waves']);
  });

  it('reads the position off the audio clock while running, and off the file while not', () => {
    const player = fakePlayer({ moments: [], layers: [] });
    player.state.media = 2;
    expect(player.scheduler.positionMs()).toBe(2_000);
    player.play();
    player.state.context += 0.01;
    near(player.scheduler.positionMs(), 2_010, 1e-6);
  });
});
