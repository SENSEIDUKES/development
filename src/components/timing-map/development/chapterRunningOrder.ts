import { ATMOSPHERE_CHANGE_KIND, resolvePlayableSoundCue, type SoundtrackChangeAttachment } from '@seihouse/sen/audio';
import { soundCueVolume } from '@seihouse/sen/inline-audio';
import type { ReadAloudLine, ReadAloudScript } from '@seihouse/sen/reader-runtime';
import type { TimingRender, TimingSpeaker } from '../shared/format';
import { RUNNING_ORDER_FORMAT, type OrderItem, type OrderLayer, type OrderMoment, type RunningOrder } from '../shared/runningOrder';
import { atmosphereSound, cueSound } from './soundNames';

/**
 * A Novel Expanded chapter as a running order. The chapter's own records
 * become the plan, unchanged:
 *
 * - each Read Aloud line is a line, under its Read Aloud key;
 * - each Sound Cue is a one-off sound on the line that begins at its words
 *   (Read Aloud starts a new line wherever a cue begins), under the cue's id;
 * - the opening atmosphere and its one change are layers; a change placed on a
 *   word begins with the line that word is in.
 *
 * In the reader's file the voices are in the audio and every sound stays live,
 * so the reader's own sliders still set them.
 */

/**
 * How the narration is paced. Each Kokoro clip carries nearly half a second
 * of silence at both ends, so lines laid end to end as made stand about a
 * second apart, even inside one sentence. The builder keeps a little of that
 * silence (`edges`) and the running order sets the rest, by where a line
 * falls: the pause between two lines is the kept tail, the gap, and the kept
 * lead-in.
 */
export const CHAPTER_PACING = Object.freeze({
  edges: Object.freeze({ leadInMs: 60, tailMs: 120 }),
  /** After a line of the same sentence (a spoken line and its "she said"): 0.18 s in all. */
  sameSentenceMs: 0,
  /** After a sentence of the same paragraph: 0.45 s in all. */
  nextSentenceMs: 270,
  /** After a paragraph: 0.7 s in all. */
  nextParagraphMs: 520,
  /** After the chapter's title: 0.9 s in all. */
  afterTitleMs: 720,
  /** Silence after the last line. */
  closingMs: 600,
});

/** How live music and atmospheres come and go. */
const LAYER_FADE_IN_MS = 1_500;
const LAYER_FADE_OUT_MS = 3_000;

export interface ChapterTimingInput {
  /** The story and the chapter, as ids, and the language being read. */
  work: string;
  unit: string;
  language: string;
  title?: string;
  /** The chapter as Read Aloud speaks it. */
  script: ReadAloudScript;
  /** Who speaks a line: their Codex card key (`narrator` for narration), their name, and their voice. */
  cast(line: ReadAloudLine): TimingSpeaker;
  /** The atmosphere the chapter opens with, as the reader mixer knows it. */
  openingAtmosphere?: string;
  /** The chapter's soundtrack changes. Only an atmosphere change becomes a layer in this build. */
  changes?: readonly SoundtrackChangeAttachment[];
  /** A short label for an atmosphere, for captions. */
  atmosphereCaption?(atmosphereId: string): string | undefined;
  /** `voice`: sounds stay live. The full mix, with every sound baked, is not built yet. */
  mix?: 'voice';
}

const gapAfter = (previous: ReadAloudLine | undefined, line: ReadAloudLine): number | undefined => {
  if (!previous) return undefined;
  if (!previous.blockId) return CHAPTER_PACING.afterTitleMs;
  if (previous.blockId !== line.blockId) return CHAPTER_PACING.nextParagraphMs;
  return previous.sentence.start === line.sentence.start ? CHAPTER_PACING.sameSentenceMs : CHAPTER_PACING.nextSentenceMs;
};

export function chapterRunningOrder(input: ChapterTimingInput): RunningOrder {
  const render: TimingRender = 'live';
  const speakers = new Map<string, TimingSpeaker>();
  const items: OrderItem[] = [];
  const moments: OrderMoment[] = [];
  let previous: ReadAloudLine | undefined;
  for (const line of input.script.lines) {
    const speaker = input.cast(line);
    if (!speakers.has(speaker.id)) speakers.set(speaker.id, speaker);
    const gapMs = gapAfter(previous, line);
    items.push({
      type: 'line',
      id: line.key,
      speaker: speaker.id,
      text: line.text,
      section: input.unit,
      ...(line.blockId ? { anchor: { blockId: line.blockId, start: line.start, end: line.end } } : {}),
      ...(gapMs ? { gapMs } : {}),
    });
    for (const cue of line.soundCues ?? []) {
      const playable = resolvePlayableSoundCue(cue);
      if (!playable.ok) continue;
      moments.push({
        id: cue.id,
        kind: 'sound-cue',
        line: line.key,
        sound: cueSound(playable.publicUrl.trim()),
        render,
        caption: `[${cue.payload.sound}]`,
        volume: soundCueVolume(cue.payload.energy),
      });
    }
    previous = line;
  }
  if (items.length) items.push({ type: 'pause', ms: CHAPTER_PACING.closingMs });

  // The atmosphere: its opening, and its one change on the line that holds the change's word.
  const layers: OrderLayer[] = [];
  const change = (input.changes ?? []).find(candidate => candidate.kind === ATMOSPHERE_CHANGE_KIND && !candidate.anchor.detached);
  const changeLine = change && input.script.lines.find(line => line.blockId === change.anchor.blockId
    && line.start <= change.anchor.startOffset && change.anchor.startOffset < line.end);
  const layer = (id: string, atmosphereId: string): OrderLayer => {
    const caption = input.atmosphereCaption?.(atmosphereId);
    return {
      id, kind: 'atmosphere', sound: atmosphereSound(atmosphereId), loop: true,
      fadeInMs: LAYER_FADE_IN_MS, fadeOutMs: LAYER_FADE_OUT_MS, duckUnderSpeech: true, render,
      ...(caption ? { caption: `[${caption}]` } : {}),
    };
  };
  if (input.openingAtmosphere) {
    layers.push({ ...layer('atmosphere:opening', input.openingAtmosphere), ...(changeLine ? { toLine: changeLine.key } : {}) });
  }
  if (change && changeLine && change.kind === ATMOSPHERE_CHANGE_KIND) {
    layers.push({
      ...layer(change.id, change.payload.atmosphereId),
      fromLine: changeLine.key,
      anchor: { blockId: change.anchor.blockId, start: change.anchor.startOffset, end: change.anchor.endOffset },
    });
  }

  return {
    format: RUNNING_ORDER_FORMAT,
    id: `ne:${input.work}:${input.unit}:${input.language}:voice`,
    source: { app: 'novel-expanded', work: input.work, unit: input.unit, language: input.language },
    mix: input.mix ?? 'voice',
    speakers: [...speakers.values()],
    sections: [{ id: input.unit, kind: 'chapter', ...(input.title ? { title: input.title } : {}), toc: true }],
    items,
    moments,
    layers,
  };
}
