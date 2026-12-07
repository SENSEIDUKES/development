import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, SlidersHorizontal, X } from 'lucide-react';
import { useOptionalReaderMixer, type ReaderMixer } from '@seihouse/audio-player';
import { parseTimingMap, timingLineChanges, type TimingLineChange, type TimingMap } from '../shared/format';
import type { TimingPlayerReadout, TimingPlayerSnapshot } from './timingMapPlayback';
import { useTimingMapPlayer } from './useTimingMapPlayer';
import './timingMapStage.css';

/**
 * A Timing Map player as a page, phone first: the scene's lines with the one
 * being spoken lit, the sounds marked on the words they are tied to, and one
 * play button in the thumb's reach. Another build of the same scene is a
 * swipe away and takes over at the listener's place. The narration is the
 * audio file; every other sound is played live from the map, so the reader's
 * own levels still set it.
 */

export interface TimingStagePair {
  revision: number;
  /** Where the map and its audio file are. */
  map: string;
  audio: string;
  /** One line on what this build is. */
  note?: string;
}

const SPEEDS = [1, 1.5] as const;
const SWIPE_DISTANCE = 48;
/** From this width the levels sit beside the script; below it they open over it. */
const WIDE = '(min-width: 900px)';

const ReaderMixerPanel = lazy(() => import('@seihouse/audio-player/reader-ui').then(module => ({ default: module.ReaderMixerPanel })));

/** 6588 → "0:06"; with tenths, "0:06.6". */
function clock(ms: number, tenths = false): string {
  const total = Math.max(0, tenths ? Math.round(ms / 100) : Math.floor(ms / 1000) * 10);
  const minutes = Math.floor(total / 600);
  const seconds = Math.floor((total % 600) / 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}${tenths ? `.${total % 10}` : ''}`;
}
const seconds = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;
const speedLabel = (rate: number): string => `${rate}×`;

function useWide(): boolean {
  return useSyncExternalStore(
    listener => {
      const query = window.matchMedia(WIDE);
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/** Another build's map, read only to show what a rebuild moved. */
function useTimingMapFile(address: string | undefined): TimingMap | undefined {
  const [loaded, setLoaded] = useState<{ address: string; map: TimingMap }>();
  useEffect(() => {
    if (!address) return undefined;
    const stop = new AbortController();
    fetch(address, { signal: stop.signal })
      .then(response => (response.ok ? response.json() : undefined))
      .then(value => {
        const reading = parseTimingMap(value);
        if (reading.ok) setLoaded({ address, map: reading.map });
      })
      .catch(() => undefined);
    return () => stop.abort();
  }, [address]);
  return address && loaded?.address === address ? loaded.map : undefined;
}

interface SoundMark {
  id: string;
  kind: 'moment' | 'layer';
  text: string;
}

const SoundChips = ({ marks }: { marks: readonly SoundMark[] }) => (
  <>{marks.map(mark => <span key={mark.id} className="timing-stage-chip" data-kind={mark.kind}>{mark.text}</span>)}</>
);

/** The scene as its lines. Tapping a line plays from it. */
const Script = memo(function Script({ map, lineId, changes, onJump }: {
  map: TimingMap;
  lineId: string | undefined;
  changes: ReadonlyMap<string, TimingLineChange> | undefined;
  onJump: (ms: number) => void;
}) {
  const speakers = useMemo(() => new Map(map.speakers.map(speaker => [speaker.id, speaker.name])), [map]);
  const marks = useMemo(() => {
    const byLine = new Map<string, SoundMark[]>();
    const opening: SoundMark[] = [];
    const add = (line: string | undefined, mark: SoundMark) => {
      if (line) byLine.set(line, [...(byLine.get(line) ?? []), mark]); else opening.push(mark);
    };
    for (const moment of map.moments) if (moment.caption) add(moment.line, { id: moment.id, kind: 'moment', text: moment.caption });
    for (const layer of map.layers) if (layer.caption) add(layer.fromLine, { id: layer.id, kind: 'layer', text: layer.caption });
    return { byLine, opening };
  }, [map]);
  const current = map.lines.findIndex(line => line.id === lineId);
  return (
    <ol className="timing-stage-lines">
      {marks.opening.length ? (
        <li className="timing-stage-opening"><SoundChips marks={marks.opening} /><span>from the start</span></li>
      ) : null}
      {map.lines.map((line, index) => {
        const change = changes?.get(line.id);
        const movedMs = change?.wasMs === undefined ? 0 : change.nowMs - change.wasMs;
        const sounds = marks.byLine.get(line.id);
        return (
          <li key={line.id} data-current={index === current || undefined} data-past={index < current || undefined}>
            <button type="button" className="timing-stage-line" aria-current={index === current ? 'true' : undefined}
              data-timing-line={line.id} onClick={() => onJump(line.startMs)}>
              <span className="timing-stage-line-meta">
                <span className="timing-stage-who" data-role={line.speaker === 'narrator' ? 'narrator' : 'character'}>{speakers.get(line.speaker) ?? line.speaker}</span>
                <span className="timing-stage-when">{clock(line.startMs, true)}</span>
                {change?.wasText ? <span className="timing-stage-badge" data-change="rewritten">rewritten</span>
                  : change && change.wasMs === undefined ? <span className="timing-stage-badge" data-change="rewritten">new</span>
                    : movedMs ? <span className="timing-stage-badge" data-change="moved">{movedMs > 0 ? '+' : '−'}{seconds(Math.abs(movedMs))}</span> : null}
              </span>
              <span className="timing-stage-line-text">{line.text}</span>
              {change?.wasText ? <span className="timing-stage-was">Was: {change.wasText}</span> : null}
              {sounds ? <span className="timing-stage-line-sounds"><SoundChips marks={sounds} /></span> : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
});

/** The reader's own levels: the audio player's mixer view, as the Reader's settings show it. */
const Levels = memo(function Levels({ mixer }: { mixer: ReaderMixer | null }) {
  if (!mixer) return <p className="timing-stage-help">There is no reader mixer on this page, so one-off sounds play at full level and atmospheres stay silent.</p>;
  return (
    <Suspense fallback={<p role="status" className="timing-stage-help">Opening the levels…</p>}>
      <ReaderMixerPanel mixer={mixer} showTitle={false} showPresets={false} showAtmospherePicker={false} />
    </Suspense>
  );
});

const SOUND_CLOCK: Record<string, string> = {
  none: 'Starts when you press play',
  running: 'Running',
  suspended: 'Stopped by the browser',
  interrupted: 'Interrupted by the device',
  closed: 'Closed',
};
const DELAY_SOURCE: Record<TimingPlayerReadout['delaySource'], string> = {
  'output-timestamp': 'measured',
  'output-latency': 'the browser’s estimate',
  none: 'not reported',
};

function lastSound(last: NonNullable<TimingPlayerReadout['last']>): string {
  if (last.outcome === 'booked') return `${last.label} booked ${Math.max(0, last.leadMs)} ms ahead`;
  if (last.outcome === 'landed') return `${last.label} played at once: you started on it`;
  if (last.outcome === 'late') return `${last.label} began ${Math.abs(last.leadMs)} ms late`;
  return `${last.label} could not be played`;
}

/** What the device is doing, for the phone test: is every sound booked ahead of time, and on which clock? */
function DeviceCheck({ state }: { state: TimingPlayerSnapshot }) {
  const { readout, check } = state;
  const rows: [string, string][] = [
    ['File', state.file ?? '…'],
    ['Map', !check ? '…' : check.ok ? 'Belongs to this file' : 'Not used'],
    ['Sound clock', SOUND_CLOCK[readout.soundClock] ?? readout.soundClock],
    ['Output delay', readout.soundClock === 'running' ? `${readout.outputDelayMs} ms (${DELAY_SOURCE[readout.delaySource]})` : '…'],
    ['Clock gap', `${readout.gapMs} ms now · ${readout.largestGapMs} ms most`],
    ['Clock jumps', String(readout.jumps)],
    ['Sounds', `${readout.sounds.booked} on time${readout.sounds.landed ? ` · ${readout.sounds.landed} started on` : ''} · ${readout.sounds.late} late · ${readout.sounds.missed} missed`],
    ['Last sound', readout.last ? lastSound(readout.last) : 'None yet'],
    ['Length', state.map
      ? `${(state.map.audio.durationMs / 1000).toFixed(3)} s in the map${readout.fileMs === undefined ? '' : ` · ${(readout.fileMs / 1000).toFixed(3)} s here`}`
      : readout.fileMs === undefined ? '…' : `${(readout.fileMs / 1000).toFixed(3)} s`],
  ];
  return (
    <dl className="timing-stage-check" data-timing-check>
      {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}

export function TimingMapStage({ title, pairs, initialRevision }: {
  /** The scene's name, shown until its map says its own. */
  title: string;
  /** The builds on offer, oldest first. */
  pairs: readonly TimingStagePair[];
  initialRevision?: number;
}) {
  const mixer = useOptionalReaderMixer();
  const wide = useWide();
  const [index, setIndex] = useState(() => Math.max(0, pairs.findIndex(pair => pair.revision === initialRevision)));
  const at = Math.min(index, pairs.length - 1);
  const pair = pairs[at];
  const player = useTimingMapPlayer(pair, mixer);
  const { state } = player;
  const [sheet, setSheet] = useState(false);
  const script = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  // What the build before this one held, to show what the rebuild moved.
  const before = useTimingMapFile(at > 0 ? pairs[at - 1].map : undefined);
  const map = state.map;
  const changes = useMemo(() => {
    if (!map || !before || map.revision !== pair.revision || before.id !== map.id) return undefined;
    return new Map(timingLineChanges(before, map).map(change => [change.id, change]));
  }, [before, map, pair.revision]);

  const go = (step: 1 | -1) => setIndex(Math.min(pairs.length - 1, Math.max(0, at + step)));
  const onBuildKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') { event.preventDefault(); go(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); }
  };
  const onPointerDown = (event: PointerEvent) => {
    pointer.current = { x: event.clientX, y: event.clientY };
    swiped.current = false;
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start || pairs.length < 2) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) <= Math.abs(dy)) return;
    swiped.current = true;
    go(dx < 0 ? 1 : -1);
  };
  const jump = (ms: number) => {
    // A swipe that ends on a line is a change of build, not a tap on the line.
    if (swiped.current) { swiped.current = false; return; }
    player.seekTo(ms);
    if (!state.playing) player.play();
  };

  // The line being spoken stays in view, inside the script only: the page itself is never scrolled.
  const lineId = state.lineId;
  useEffect(() => {
    const box = script.current;
    const line = box?.querySelector<HTMLElement>('[data-current]');
    if (!box || !line) return;
    const top = line.offsetTop;
    if (top >= box.scrollTop + 8 && top + line.offsetHeight <= box.scrollTop + box.clientHeight - 8) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: calm ? 'auto' : 'smooth' });
  }, [lineId, map]);

  const trusted = Boolean(map);
  const ready = state.status === 'ready';
  const duration = state.durationMs;
  const played = duration > 0 ? Math.min(100, (state.positionMs / duration) * 100) : 0;
  const ticks = useMemo(() => (map ? [
    ...map.moments.filter(moment => moment.render === 'live').map(moment => ({ id: moment.id, atMs: moment.atMs, kind: 'moment' })),
    ...map.layers.filter(layer => layer.render === 'live' && layer.startMs > 0).map(layer => ({ id: layer.id, atMs: layer.startMs, kind: 'layer' })),
  ] : []), [map]);
  const nextSpeed = SPEEDS[(SPEEDS.findIndex(speed => speed === state.rate) + 1) % SPEEDS.length];
  const heading = map?.sections.find(section => section.title)?.title ?? title;
  const status = state.status === 'failed' ? state.problem ?? 'The audio file could not be loaded.'
    : !state.check ? 'Loading the file and its map…'
      : state.check.ok ? 'The map belongs to this file · sounds play live'
        : 'Audio only · the map is not used';
  const sheetOpen = sheet && !wide;

  return (
    <section className="timing-stage" aria-label={`${heading}: Timing Map player`} data-sheet-open={sheetOpen || undefined} data-trusted={trusted || undefined}
      data-status={state.status} data-timing-stage
      onKeyDown={event => { if (event.key === 'Escape' && sheetOpen) { event.stopPropagation(); setSheet(false); } }}>
      <header className="timing-stage-top">
        <p className="timing-stage-kicker">SEIHouse Timing Map</p>
        <h2 className="timing-stage-title">{heading}</h2>
        {pairs.length > 1 ? (
          <div className="timing-stage-builds" role="group" aria-label="Revisions" onKeyDown={onBuildKey}>
            <button type="button" className="timing-stage-icon" aria-label="Earlier revision" disabled={at === 0} onClick={() => go(-1)}><ChevronLeft size={20} aria-hidden /></button>
            <div className="timing-stage-build" aria-live="polite" data-timing-revision={pair.revision}>
              <p className="timing-stage-build-name">Revision {pair.revision}<span> · {at + 1} of {pairs.length}</span></p>
              {pair.note ? <p className="timing-stage-build-note">{pair.note}</p> : null}
            </div>
            <button type="button" className="timing-stage-icon" aria-label="Later revision" disabled={at === pairs.length - 1} onClick={() => go(1)}><ChevronRight size={20} aria-hidden /></button>
          </div>
        ) : pair.note ? <p className="timing-stage-build-note">{pair.note}</p> : null}
      </header>

      <div ref={script} className="timing-stage-script" data-busy={state.status === 'loading' || undefined}
        aria-hidden={sheetOpen || undefined} inert={sheetOpen || undefined}
        onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => { pointer.current = null; }}>
        {/* A failure comes first: nothing of a build that did not load is shown in its place. */}
        {state.status === 'failed' ? (
          <div className="timing-stage-notice" role="alert">
            <h3>The file did not load</h3>
            <p>{state.problem}</p>
            <button type="button" className="timing-stage-pill" onClick={player.reload}>Try again</button>
          </div>
        ) : map ? <Script map={map} lineId={lineId} changes={changes} onJump={jump} />
          : state.check && !state.check.ok ? (
            <div className="timing-stage-notice" data-timing-audio-only>
              <h3>Audio only</h3>
              <p>{state.check.detail}</p>
              <p>A map is used only with the exact file it was built for. The file still plays; no line is lit and no sound is played over it.</p>
            </div>
          ) : <p className="timing-stage-notice" role="status">Loading the file and its map…</p>}
      </div>

      <aside className="timing-stage-side" aria-label="Levels and device check" hidden={!sheetOpen && !wide}>
        <div className="timing-stage-side-head">
          <h3>Levels</h3>
          <button type="button" className="timing-stage-icon timing-stage-side-close" aria-label="Close levels" onClick={() => setSheet(false)}><X size={20} aria-hidden /></button>
        </div>
        <p className="timing-stage-help">The voices are in the audio file. Sound cues and the atmosphere are played live at the times the map gives, so these levels still set them.</p>
        {sheetOpen || wide ? <Levels mixer={mixer} /> : null}
        <h3>Device check</h3>
        <p className="timing-stage-help">For the phone test: play at 1× and 1.5×, lock the screen, come back. Every sound should be on time.</p>
        <DeviceCheck state={state} />
      </aside>

      <footer className="timing-stage-dock">
        <div className="timing-stage-captions" aria-live="polite" data-timing-captions>
          {state.captions.map(caption => <span key={caption.id} className="timing-stage-chip" data-live>{caption.text}</span>)}
        </div>
        <div className="timing-stage-scrub">
          <div className="timing-stage-ticks" aria-hidden>
            {duration > 0 ? ticks.map(tick => <span key={tick.id} data-kind={tick.kind} style={{ left: `${(tick.atMs / duration) * 100}%` }} />) : null}
          </div>
          <input type="range" aria-label="Place in the scene" min={0} max={Math.max(1, Math.round(duration))} step={100}
            value={Math.round(state.positionMs)} disabled={!ready || duration <= 0}
            aria-valuetext={`${clock(state.positionMs)} of ${clock(duration)}`}
            style={{ '--timing-played': `${played}%` } as CSSProperties}
            onChange={event => player.seekTo(Number(event.target.value))}
            onKeyDown={event => {
              const step = event.key === 'ArrowRight' ? 5_000 : event.key === 'ArrowLeft' ? -5_000 : 0;
              if (!step) return;
              event.preventDefault();
              event.stopPropagation();
              player.seekTo(state.positionMs + step);
            }} />
        </div>
        <div className="timing-stage-times" aria-hidden><span>{clock(state.positionMs)}</span><span>{clock(duration)}</span></div>
        <div className="timing-stage-transport">
          <button type="button" className="timing-stage-pill timing-stage-speed" disabled={!ready}
            aria-label={`Speed ${speedLabel(state.rate)}. Change to ${speedLabel(nextSpeed)}`} onClick={() => player.setRate(nextSpeed)} data-timing-speed>
            {speedLabel(state.rate)}
          </button>
          {/* A build that is playing while another loads can always be paused. */}
          <button type="button" className="timing-stage-play" disabled={!ready && !state.playing} aria-label={state.playing ? 'Pause' : state.ended ? 'Play again' : 'Play'}
            data-waiting={state.waiting || undefined} onClick={player.toggle} data-timing-play>
            {state.playing ? <Pause size={28} aria-hidden /> : <Play size={28} aria-hidden />}
          </button>
          <button type="button" className="timing-stage-icon timing-stage-levels" aria-label="Levels and device check" aria-expanded={sheetOpen}
            onClick={() => setSheet(open => !open)} data-timing-levels>
            <SlidersHorizontal size={20} aria-hidden />
          </button>
        </div>
        <p className="timing-stage-status" role="status" data-timing-status>{status}</p>
      </footer>
    </section>
  );
}
