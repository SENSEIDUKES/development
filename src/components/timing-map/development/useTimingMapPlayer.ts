import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReaderMixer } from '@seihouse/audio-player';
import { IDLE_TIMING_PLAYER, TimingMapPlayback, type TimingPlayerSnapshot } from './timingMapPlayback';
import type { TimingPairAddress } from './timingPlayback';

export interface TimingMapPlayer {
  state: TimingPlayerSnapshot;
  /** Starts the narration. Call it from a tap. */
  play(): void;
  pause(): void;
  toggle(): void;
  seekTo(ms: number): void;
  setRate(rate: number): void;
  /** Loads the pair again, after a failure. */
  reload(): void;
}

const idle = () => IDLE_TIMING_PLAYER;
const never = () => () => undefined;

/**
 * A Timing Map player for a page: one audio file and its map, played together.
 * Changing the address loads another pair into the same player, so another
 * build of the same scene takes over at the listener's place.
 */
export function useTimingMapPlayer(address: TimingPairAddress, mixer?: ReaderMixer | null): TimingMapPlayer {
  const [playback, setPlayback] = useState<TimingMapPlayback | null>(null);
  useEffect(() => {
    const created = new TimingMapPlayback({ mixer });
    setPlayback(created);
    return () => created.dispose();
  }, [mixer]);
  const { map, audio } = address;
  useEffect(() => {
    void playback?.load({ map, audio });
  }, [playback, map, audio]);
  const state = useSyncExternalStore(playback?.subscribe ?? never, playback?.getSnapshot ?? idle);
  return useMemo(() => ({
    state,
    play: () => playback?.play(),
    pause: () => playback?.pause(),
    toggle: () => playback?.toggle(),
    seekTo: (ms: number) => playback?.seekTo(ms),
    setRate: (rate: number) => playback?.setRate(rate),
    reload: () => { void playback?.load({ map, audio }); },
  }), [playback, state, map, audio]);
}
