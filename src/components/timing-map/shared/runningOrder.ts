import type { TimingRender, TimingSpeaker, TimingTextAnchor } from './format';

/**
 * The running order (`seihouse.order/1`): the plan for one audio file, with no
 * times in it. It lists each line and who says it, the pauses, the song clips,
 * the line each one-off sound hangs on and where each layer begins. The
 * episode builder turns it into the audio file and its Timing Map, so a
 * change to any line moves everything after it without anyone touching a time.
 */
export const RUNNING_ORDER_FORMAT = 'seihouse.order/1';

export interface OrderLine {
  type: 'line';
  id: string;
  speaker: string;
  text: string;
  section?: string;
  anchor?: TimingTextAnchor;
  /** Silence between the item before and this line's clip. */
  gapMs?: number;
  /** This line's voice begins this long before the line before it ends, on the next lane. */
  overlapMs?: number;
}

export interface OrderPause {
  type: 'pause';
  ms: number;
}

/** A stretch of a recording (a song clip) that takes its own time in the file. Always baked. */
export interface OrderClip {
  type: 'clip';
  id: string;
  sound: string;
  /** Where in the recording the clip begins and ends. */
  inMs?: number;
  outMs?: number;
  gapMs?: number;
  section?: string;
  fadeInMs?: number;
  fadeOutMs?: number;
  caption?: string;
  nowPlaying?: { title: string; trackId?: string };
}

export type OrderItem = OrderLine | OrderPause | OrderClip;

/** A one-off sound, hung on a line. In this version it plays as its line begins. */
export interface OrderMoment {
  id: string;
  kind: string;
  line: string;
  /** Where in the line's text the sound belongs, for a later version that times words. */
  offset?: number;
  sound: string;
  render: TimingRender;
  caption?: string;
  volume?: number;
}

/** Music or an atmosphere from one line to another. */
export interface OrderLayer {
  id: string;
  kind: string;
  /** The line it begins with; from the start of the file when absent. */
  fromLine?: string;
  /** The word it was placed on. A word inside a line begins the layer with that line. */
  anchor?: TimingTextAnchor;
  /** The line it ends at; to the end of the file when absent. */
  toLine?: string;
  sound: string;
  loop?: boolean;
  inMs?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  duckUnderSpeech?: boolean;
  render: TimingRender;
  caption?: string;
}

export interface OrderSection {
  id: string;
  kind: string;
  title?: string;
  toc?: boolean;
}

export interface RunningOrder {
  format: typeof RUNNING_ORDER_FORMAT;
  /** The id of the map this order builds, e.g. `ne:book-123:ch-12:en:voice`. */
  id: string;
  source: { app: string; work: string; unit: string; language: string };
  /** What the file holds: `voice` (sounds stay live) or `full` (everything baked). */
  mix: string;
  speakers: TimingSpeaker[];
  sections: OrderSection[];
  items: OrderItem[];
  moments?: OrderMoment[];
  layers?: OrderLayer[];
}

/** What is wrong with a running order, in words; empty when it can be built. */
export function runningOrderProblems(order: RunningOrder): string[] {
  const problems: string[] = [];
  if (order.format !== RUNNING_ORDER_FORMAT) problems.push(`The running order is ${String(order.format)}, not ${RUNNING_ORDER_FORMAT}.`);
  const speakers = new Set(order.speakers.map(speaker => speaker.id));
  const sections = new Set(order.sections.map(section => section.id));
  const ids = new Set<string>();
  const lines = new Map<string, OrderLine>();
  let previous: OrderItem | undefined;
  for (const item of order.items) {
    if (item.type === 'pause') {
      if (!Number.isFinite(item.ms) || item.ms < 0) problems.push('A pause has no length.');
      previous = item;
      continue;
    }
    if (!item.id || ids.has(item.id)) problems.push(`"${item.id}" is used by more than one item.`);
    ids.add(item.id);
    if (item.section && !sections.has(item.section)) problems.push(`"${item.id}" is in a section the order does not list.`);
    if (item.type === 'line') {
      lines.set(item.id, item);
      if (!speakers.has(item.speaker)) problems.push(`Line "${item.id}" has no speaker record.`);
      if (!item.text.trim()) problems.push(`Line "${item.id}" has no words.`);
      if (item.overlapMs !== undefined && previous?.type !== 'line') problems.push(`Line "${item.id}" overlaps something that is not a line.`);
    }
    previous = item;
  }
  for (const moment of order.moments ?? []) {
    if (ids.has(moment.id)) problems.push(`"${moment.id}" is used by more than one item.`);
    ids.add(moment.id);
    if (!lines.has(moment.line)) problems.push(`Sound "${moment.id}" hangs on a line the order does not hold.`);
  }
  for (const layer of order.layers ?? []) {
    if (ids.has(layer.id)) problems.push(`"${layer.id}" is used by more than one item.`);
    ids.add(layer.id);
    if (layer.fromLine && !lines.has(layer.fromLine)) problems.push(`Layer "${layer.id}" begins on a line the order does not hold.`);
    if (layer.toLine && !lines.has(layer.toLine)) problems.push(`Layer "${layer.id}" ends on a line the order does not hold.`);
  }
  return problems;
}

/** A value as JSON with its keys in one order, so the same plan always has the same fingerprint. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
