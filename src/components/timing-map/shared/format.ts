/**
 * The SEIHouse Timing Map (`seihouse.timing/1`): the companion file that says
 * when everything in one audio file happens. An episode builder is its only
 * writer; a player reads it to fire live sounds, show captions, light the line
 * being spoken and list sections.
 *
 * Times are whole milliseconds from the start of the decoded playback
 * timeline: intentional leading silence counts, an encoder's delay and padding
 * do not. Points use `atMs`, spans `startMs`/`endMs`, and every array is
 * sorted by its start. Readers ignore fields and kinds they do not know;
 * additions keep `/1`, a breaking change becomes `/2`.
 */
export const TIMING_MAP_FORMAT = 'seihouse.timing/1';
const FORMAT_FAMILY = 'seihouse.timing/';
/** The major version this code reads. */
export const TIMING_MAP_MAJOR = 1;

/** `baked` sounds are in the audio file; a player fires only `live` ones. */
export type TimingRender = 'baked' | 'live';

export interface TimingMapAudio {
  /** The audio file this map belongs to, by name. A map never works with another file. */
  file: string;
  /** The file's fingerprint: SHA-256 of its bytes, in hex. */
  sha256: string;
  durationMs: number;
  sampleRate: number;
  codec: string;
  bitrate: string;
  /** What the file holds: `voice` (voices only; sounds stay live) or `full` (everything baked). */
  mix: string;
  loudness?: { lufs: number; truePeakDb: number };
}

export interface TimingMapSource {
  app: string;
  work: string;
  unit: string;
  language: string;
}

export interface TimingSpeaker {
  id: string;
  name: string;
  voice?: string;
}

export interface TimingSection {
  id: string;
  kind: string;
  title?: string;
  startMs: number;
  endMs: number;
  /** Whether the section is listed in a table of contents. */
  toc?: boolean;
}

/** Where a line or a change sits in the written text: a span of one block. */
export interface TimingTextAnchor {
  blockId: string;
  start: number;
  end: number;
}

export interface TimingLineClip {
  /** The voice clip's content key (model, voice, hash of its words). */
  key: string;
  /** Where the builder put the clip's first sample. */
  placedMs: number;
  /** How long the clip is silent before its voice begins. */
  leadInMs: number;
}

export interface TimingLine {
  id: string;
  section?: string;
  speaker: string;
  /** Lane 0 lines never overlap; a line spoken over another sits on lane 1 or higher. */
  lane: number;
  /** Where the voice begins. */
  startMs: number;
  /** Where the speech ends. */
  endMs: number;
  text: string;
  anchor?: TimingTextAnchor;
  clip?: TimingLineClip;
}

/** A one-off sound at a point. */
export interface TimingMoment {
  id: string;
  kind: string;
  atMs: number;
  /** The line the moment hangs on. */
  line?: string;
  sound: string;
  render: TimingRender;
  caption?: string;
  /** What a jump past the moment does. `skip` when absent. */
  onSeek?: 'skip' | 'replay-if-close';
  graceMs?: number;
  /** How loud the sound plays, 0 to 1. Full when absent. */
  volume?: number;
}

/** Music, an atmosphere or a song clip over a span. */
export interface TimingLayer {
  id: string;
  kind: string;
  startMs: number;
  endMs: number;
  /** The line the layer begins with. */
  fromLine?: string;
  /** The word the layer was placed on, when it has one. */
  anchor?: TimingTextAnchor;
  /** A layer placed mid-line begins with its line. */
  snap?: 'line-start';
  sound: string;
  loop?: boolean;
  /** Where in the sound playback begins. */
  inMs?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  duckUnderSpeech?: boolean;
  render: TimingRender;
  caption?: string;
  nowPlaying?: { title: string; trackId?: string };
}

export interface TimingMap {
  format: string;
  id: string;
  revision: number;
  builtAt: string;
  /** `sha256:` and the fingerprint of the running order the build resolved. */
  builtFrom: string;
  audio: TimingMapAudio;
  source: TimingMapSource;
  speakers: TimingSpeaker[];
  sections: TimingSection[];
  lines: TimingLine[];
  moments: TimingMoment[];
  layers: TimingLayer[];
}

export type TimingMapReading = { ok: true; map: TimingMap } | { ok: false; reason: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isMs = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

/**
 * Reads a map a player was handed. It answers `ok: false` for another format
 * or major version, and for a map whose times cannot be trusted (not whole
 * milliseconds, a span that ends before it starts, an array out of order,
 * lane 0 lines that overlap, a moment on a line the map does not hold), or
 * a speaker that has no id or name.
 */
export function parseTimingMap(value: unknown): TimingMapReading {
  const fail = (reason: string): TimingMapReading => ({ ok: false, reason });
  if (!isRecord(value)) return fail('The map is not an object.');
  const format = value.format;
  if (typeof format !== 'string' || !format.startsWith(FORMAT_FAMILY)) return fail('This is not a SEIHouse Timing Map.');
  if (Number(format.slice(FORMAT_FAMILY.length)) !== TIMING_MAP_MAJOR) return fail(`This player reads ${TIMING_MAP_FORMAT}; the map is ${format}.`);
  if (!isText(value.id) || !Number.isInteger(value.revision) || (value.revision as number) < 1) return fail('The map has no id or revision.');
  const audio = value.audio;
  if (!isRecord(audio) || !isText(audio.file) || !isMs(audio.durationMs)) return fail('The map does not name its audio file.');
  if (typeof audio.sha256 !== 'string') return fail('The map does not name its audio file.');
  for (const key of ['speakers', 'sections', 'lines', 'moments', 'layers'] as const) {
    if (!Array.isArray(value[key])) return fail(`The map has no ${key}.`);
  }
  if (!(value.speakers as unknown[]).every(speaker => isRecord(speaker) && isText(speaker.id) && typeof speaker.name === 'string')) return fail('A speaker has no id or name.');
  const duration = audio.durationMs;
  const span = (item: unknown): item is Record<string, unknown> & { startMs: number; endMs: number } =>
    isRecord(item) && isText(item.id) && isMs(item.startMs) && isMs(item.endMs) && item.startMs <= item.endMs && item.endMs <= duration;
  const sorted = (items: readonly Record<string, unknown>[], key: 'startMs' | 'atMs') =>
    items.every((item, index) => index === 0 || (items[index - 1][key] as number) <= (item[key] as number));
  const unique = (items: readonly Record<string, unknown>[]) => new Set(items.map(item => item.id)).size === items.length;

  const sections = value.sections as unknown[];
  if (!sections.every(span) || !sorted(sections as Record<string, unknown>[], 'startMs')) return fail('A section has no trustworthy times.');
  const lines = value.lines as unknown[];
  if (!lines.every(line => span(line) && Number.isInteger(line.lane) && (line.lane as number) >= 0 && typeof line.text === 'string' && isText(line.speaker))) {
    return fail('A line has no trustworthy times.');
  }
  const typedLines = lines as unknown as TimingLine[];
  if (!sorted(lines as Record<string, unknown>[], 'startMs') || !unique(lines as Record<string, unknown>[])) return fail('The lines are out of order.');
  let laneZeroEnd = 0;
  for (const line of typedLines) {
    if (line.lane !== 0) continue;
    if (line.startMs < laneZeroEnd) return fail(`Line ${line.id} overlaps the line before it on lane 0.`);
    laneZeroEnd = line.endMs;
  }
  const lineIds = new Set(typedLines.map(line => line.id));
  const moments = value.moments as unknown[];
  const renders = (item: Record<string, unknown>) => item.render === 'baked' || item.render === 'live';
  if (!moments.every(moment => isRecord(moment) && isText(moment.id) && isMs(moment.atMs) && moment.atMs <= duration && isText(moment.sound) && renders(moment)
    && (moment.line === undefined || lineIds.has(moment.line as string)))) return fail('A moment has no trustworthy time.');
  if (!sorted(moments as Record<string, unknown>[], 'atMs') || !unique(moments as Record<string, unknown>[])) return fail('The moments are out of order.');
  const layers = value.layers as unknown[];
  if (!layers.every(layer => span(layer) && isText(layer.sound) && renders(layer))) return fail('A layer has no trustworthy times.');
  if (!sorted(layers as Record<string, unknown>[], 'startMs') || !unique(layers as Record<string, unknown>[])) return fail('The layers are out of order.');
  return { ok: true, map: value as unknown as TimingMap };
}

/** The last line that has begun by `timeMs`, on any lane: a binary search over the lines. */
function lastStartedIndex(lines: readonly TimingLine[], timeMs: number): number {
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].startMs <= timeMs) { found = middle; low = middle + 1; } else high = middle - 1;
  }
  return found;
}

/**
 * The lines being spoken at `timeMs` (more than one only where lanes overlap),
 * earliest first. Every line that has begun is looked at: a long line can
 * still be speaking under any number of short ones that began after it.
 */
export function linesAt(map: Pick<TimingMap, 'lines'>, timeMs: number): TimingLine[] {
  const last = lastStartedIndex(map.lines, timeMs);
  const active: TimingLine[] = [];
  for (let index = 0; index <= last; index += 1) {
    if (timeMs < map.lines[index].endMs) active.push(map.lines[index]);
  }
  return active;
}

/**
 * The line a reader's eye should be on at `timeMs`: the one being spoken, or,
 * in the pause after a line, the line just spoken, so the highlight never
 * blinks off between lines. Undefined before the first line begins.
 */
export function currentLine(map: Pick<TimingMap, 'lines'>, timeMs: number): TimingLine | undefined {
  const speaking = linesAt(map, timeMs);
  if (speaking.length) return speaking[speaking.length - 1];
  const last = lastStartedIndex(map.lines, timeMs);
  return last < 0 ? undefined : map.lines[last];
}

/** A place in the audio that survives a rebuild: a line and how far into it. */
export interface TimingResumePoint {
  lineId: string;
  /** How far into the line's speech. */
  offsetMs: number;
  /** Set when the place is in the pause after the line: how far into that pause. */
  pauseMs?: number;
  /**
   * The line's voice clip, and which of the lines spoken from that clip it is.
   * A rebuild can rename a line it did not change (a Novel Expanded line's id
   * holds its position in its paragraph, so an edit earlier in the paragraph
   * moves it); its clip is still the same one, and finds it.
   *
   * Two lines with the very same words share a clip and are told apart only
   * by their order, which an identical line added or removed before them
   * changes. A saved place has nothing better to go by. One build taking over
   * from another does: see `placeInRebuild`.
   */
  clip?: { key: string; nth: number };
}

const linesOfClip = (map: Pick<TimingMap, 'lines'>, key: string) => map.lines.filter(line => line.clip?.key === key);

/** Where a listener is, as a line and an offset, so the place holds when the file is rebuilt. */
export function resumePointAt(map: Pick<TimingMap, 'lines'>, timeMs: number): TimingResumePoint | undefined {
  const line = currentLine(map, timeMs);
  if (!line) return undefined;
  const clip = line.clip ? { key: line.clip.key, nth: linesOfClip(map, line.clip.key).indexOf(line) } : undefined;
  const into = Math.max(0, Math.round(timeMs) - line.startMs);
  const speech = Math.max(0, line.endMs - line.startMs);
  return { lineId: line.id, offsetMs: Math.min(into, speech), ...(into > speech ? { pauseMs: into - speech } : {}), ...(clip ? { clip } : {}) };
}

/** A place on one line, in its map's time: so far into its speech, or into the pause after it. */
function timeOnLine(map: Pick<TimingMap, 'lines' | 'audio'>, line: TimingLine, point: Pick<TimingResumePoint, 'offsetMs' | 'pauseMs'>): number {
  const end = Math.max(line.endMs, line.startMs);
  // Past the end of a line that got shorter, the place is the end of that line.
  if (!point.pauseMs) return Math.min(line.startMs + Math.max(0, point.offsetMs), end, map.audio.durationMs);
  // In the pause after the line, the place holds for as long as that pause still runs: no further than where the next line begins.
  const next = map.lines[map.lines.indexOf(line) + 1];
  return Math.min(end + point.pauseMs, Math.max(end, next ? next.startMs : map.audio.durationMs), map.audio.durationMs);
}

/** A saved place in this map's time, or undefined when the map no longer holds its line. */
export function resumeTime(map: Pick<TimingMap, 'lines' | 'audio'>, point: TimingResumePoint): number | undefined {
  const line = map.lines.find(candidate => candidate.id === point.lineId && (!point.clip || !candidate.clip || candidate.clip.key === point.clip.key))
    ?? (point.clip ? linesOfClip(map, point.clip.key)[point.clip.nth] : undefined);
  return line && timeOnLine(map, line, point);
}

/** How much of two builds is compared line against line, as lines of one times lines of the other: far more than any edit changes. */
const PAIRING_CELLS = 1_000_000;

/** What makes two lines the same line to a listener: the same words by the same speaker. */
const wordsOf = (line: TimingLine) => `${line.speaker}\n${line.text}`;
const sameWords = (a: TimingLine, b: TimingLine) => a.speaker === b.speaker && a.text === b.text;

/**
 * For two stretches too long to compare line against line: the lines that are
 * said once in each, which are surely the same line, as places in the two
 * builds. Only the longest run of them that keeps its order in both is given;
 * a line that moved is left out.
 */
function linesSaidOnce(from: readonly TimingLine[], fromStart: number, fromEnd: number, to: readonly TimingLine[], toStart: number, toEnd: number): [number, number][] {
  // Where each line of the new stretch is, or -1 once it has been said twice.
  const places = new Map<string, number>();
  for (let index = toStart; index < toEnd; index += 1) places.set(wordsOf(to[index]), places.has(wordsOf(to[index])) ? -1 : index);
  const said = new Map<string, number>();
  for (let index = fromStart; index < fromEnd; index += 1) said.set(wordsOf(from[index]), (said.get(wordsOf(from[index])) ?? 0) + 1);
  const once: [number, number][] = [];
  for (let index = fromStart; index < fromEnd; index += 1) {
    const place = places.get(wordsOf(from[index])) ?? -1;
    if (place >= 0 && said.get(wordsOf(from[index])) === 1) once.push([index, place]);
  }
  // The longest run whose places in the new build rise as well. `ends[n]` is the run of n + 1 lines that ends earliest in the new build.
  const ends: number[] = [];
  const cameFrom = once.map(() => -1);
  once.forEach(([, place], at) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (once[ends[middle]][1] < place) low = middle + 1;
      else high = middle;
    }
    if (low > 0) cameFrom[at] = ends[low - 1];
    ends[low] = at;
  });
  const run: [number, number][] = [];
  for (let at = ends.length ? ends[ends.length - 1] : -1; at >= 0; at = cameFrom[at]) run.push(once[at]);
  return run.reverse();
}

/**
 * Pairs the lines that two builds of the same thing both hold: the same words
 * by the same speaker, in the order they are spoken. Neither a line's id nor
 * its voice clip names it on its own (a rebuild renames lines it did not
 * change, and two lines can be word for word the same), so a line is known by
 * its place among the lines around it. The pairing keeps as many lines as it
 * can, in order.
 */
function pairLines(from: readonly TimingLine[], to: readonly TimingLine[]): Map<TimingLine, TimingLine> {
  const pairs = new Map<TimingLine, TimingLine>();
  const pair = (fromStart: number, fromEnd: number, toStart: number, toEnd: number): void => {
    // Most of a rebuild is unchanged: the lines both stretches begin with, and end with, pair off as they stand.
    while (fromStart < fromEnd && toStart < toEnd && sameWords(from[fromStart], to[toStart])) {
      pairs.set(from[fromStart], to[toStart]);
      fromStart += 1;
      toStart += 1;
    }
    while (fromEnd > fromStart && toEnd > toStart && sameWords(from[fromEnd - 1], to[toEnd - 1])) {
      fromEnd -= 1;
      toEnd -= 1;
      pairs.set(from[fromEnd], to[toEnd]);
    }
    const rows = fromEnd - fromStart;
    const columns = toEnd - toStart;
    if (!rows || !columns) return;
    if (rows * columns > PAIRING_CELLS) {
      // Too much to compare line against line. The lines said once on each side cut it into shorter stretches, each paired in its turn. With no such line, the stretch is left unpaired.
      let fromAt = fromStart;
      let toAt = toStart;
      for (const [fromLine, toLine] of linesSaidOnce(from, fromStart, fromEnd, to, toStart, toEnd)) {
        pair(fromAt, fromLine, toAt, toLine);
        pairs.set(from[fromLine], to[toLine]);
        fromAt = fromLine + 1;
        toAt = toLine + 1;
      }
      if (fromAt > fromStart) pair(fromAt, fromEnd, toAt, toEnd);
      return;
    }
    // Between them, the longest run of lines that both hold, in order.
    const width = columns + 1;
    const run = new Uint16Array((rows + 1) * width);
    for (let row = rows - 1; row >= 0; row -= 1) {
      for (let column = columns - 1; column >= 0; column -= 1) {
        run[row * width + column] = sameWords(from[fromStart + row], to[toStart + column])
          ? run[(row + 1) * width + column + 1] + 1
          : Math.max(run[(row + 1) * width + column], run[row * width + column + 1]);
      }
    }
    for (let row = 0, column = 0; row < rows && column < columns;) {
      if (sameWords(from[fromStart + row], to[toStart + column])) {
        pairs.set(from[fromStart + row], to[toStart + column]);
        row += 1;
        column += 1;
      } else if (run[(row + 1) * width + column] >= run[row * width + column + 1]) {
        row += 1;
      } else {
        column += 1;
      }
    }
  };
  pair(0, from.length, 0, to.length);
  return pairs;
}

/**
 * Where a place in one build is in another build of the same thing. With both
 * builds to hand, their lines are paired in order (`pairLines`), so the line
 * being spoken is found again whatever its id became, and among lines with the
 * very same words it is the right one. In the same voice, the place is the
 * same place in the line; in another voice, the line's beginning.
 *
 * A line the pairing left out was rewritten or dropped. Rewritten, the place
 * is the start of what follows the last line before it that both builds hold:
 * the rewritten line is heard from its beginning. Dropped, the place stays in
 * the line's words when the nearest line both builds hold, before it or after
 * it, has the very same words. The order cannot say which of two identical
 * lines a build dropped, whether they stood side by side or what stood
 * between them was dropped with one of them, and the listener goes on in the
 * same sentence either way; sent on to what follows instead, a listener whose
 * line was the one kept would lose the rest of it.
 */
export function placeInRebuild(from: Pick<TimingMap, 'lines'>, to: Pick<TimingMap, 'lines' | 'audio'>, timeMs: number): number {
  const line = currentLine(from, timeMs);
  const point = resumePointAt(from, timeMs);
  if (!line || !point) return 0;
  const pairs = pairLines(from.lines, to.lines);
  // How far into a line's speech only holds for the same recording of it; the pause after it holds for any.
  const placeIn = (twin: TimingLine) => (point.pauseMs || twin.clip?.key === line.clip?.key ? timeOnLine(to, twin, point) : twin.startMs);
  const same = pairs.get(line);
  if (same) return placeIn(same);
  // The nearest lines on either side that both builds hold, as the new build has them.
  const at = from.lines.indexOf(line);
  const held = (step: 1 | -1) => {
    for (let index = at + step; index >= 0 && index < from.lines.length; index += step) {
      const twin = pairs.get(from.lines[index]);
      if (twin) return twin;
    }
    return undefined;
  };
  const before = held(-1);
  const after = held(1);
  // Nothing new stands between them: the line was dropped, not rewritten.
  const dropped = (before ? to.lines.indexOf(before) + 1 : 0) === (after ? to.lines.indexOf(after) : to.lines.length);
  const beside = dropped ? [before, after].find(twin => twin && sameWords(twin, line)) : undefined;
  if (beside) return placeIn(beside);
  if (!before) return 0;
  const next = to.lines.find(candidate => candidate.startMs > before.startMs);
  return next ? next.startMs : before.startMs;
}

/** One caption: a spoken line, or the short label of a sound. */
export interface TimingCaption {
  id: string;
  kind: 'line' | 'sound';
  startMs: number;
  endMs: number;
  text: string;
  speaker?: string;
}

/** How long a one-off sound's label stays up. */
export const SOUND_CAPTION_MS = 2_000;

/** The map as captions: every line, and a label for each sound that has one. */
export function timingCaptions(map: TimingMap): TimingCaption[] {
  const captions: TimingCaption[] = [
    ...map.lines.map(line => ({ id: line.id, kind: 'line' as const, startMs: line.startMs, endMs: line.endMs, text: line.text, speaker: line.speaker })),
    ...map.moments.filter(moment => moment.caption).map(moment => ({
      id: moment.id, kind: 'sound' as const, startMs: moment.atMs, endMs: Math.min(map.audio.durationMs, moment.atMs + SOUND_CAPTION_MS), text: moment.caption!,
    })),
    ...map.layers.filter(layer => layer.caption).map(layer => ({
      id: layer.id, kind: 'sound' as const, startMs: layer.startMs, endMs: Math.min(layer.endMs, layer.startMs + SOUND_CAPTION_MS), text: layer.caption!,
    })),
  ];
  return captions.sort((left, right) => left.startMs - right.startMs);
}

/** The file names of one build: an immutable pair that carries its revision in both names. */
export function timingPairNames(baseName: string, revision: number, extension = 'mp3'): { audio: string; map: string } {
  const stem = `${baseName}.r${revision}`;
  return { audio: `${stem}.${extension}`, map: `${stem}.timing.json` };
}

/** One line of a rebuild, against the build before it. */
export interface TimingLineChange {
  id: string;
  speaker: string;
  text: string;
  /** Where the line began before, when the build before held the same words by the same speaker. */
  wasMs?: number;
  nowMs: number;
  /** The words it replaced, for a line that was rewritten. */
  wasText?: string;
}

/**
 * What a rebuild did to each line: the same words by the same speaker are the
 * same line (wherever its key moved to), and a line with no such match is the
 * one that was rewritten.
 */
export function timingLineChanges(previous: Pick<TimingMap, 'lines'>, next: Pick<TimingMap, 'lines'>): TimingLineChange[] {
  const waiting = new Map<string, TimingLine[]>();
  for (const line of previous.lines) waiting.set(wordsOf(line), [...(waiting.get(wordsOf(line)) ?? []), line]);
  const changes = next.lines.map(line => {
    const was = waiting.get(wordsOf(line))?.shift();
    return { id: line.id, speaker: line.speaker, text: line.text, nowMs: line.startMs, ...(was ? { wasMs: was.startMs } : {}) } as TimingLineChange;
  });
  // What is left on each side, in order, pairs up as rewritten lines.
  const dropped = previous.lines.filter(line => waiting.get(wordsOf(line))?.includes(line));
  let index = 0;
  for (const change of changes) {
    if (change.wasMs !== undefined) continue;
    const was = dropped[index];
    index += 1;
    if (was) { change.wasMs = was.startMs; change.wasText = was.text; }
  }
  return changes;
}
