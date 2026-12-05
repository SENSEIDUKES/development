import type { OverlayPin, TextHighlightBlock } from '@seihouse/sen/highlight-engine';
import type { CodexEntry } from '../../../narrative/holdings';
import { SPEAKER_KIND, findSpokenLines, isSpeakerOnText, speakerAttachmentId, type SpeakerAttachment } from '../../../narrative/speech';
import { normalizeIdentityLabel } from '../shared/canonicalProjection';

/**
 * Create mode's speakers (SENSEI, 2026-12-05): who speaks a line is a small
 * round portrait just above where the line starts, in place of an underline.
 * The portrait is the speaker's own Codex picture, the one their card shows;
 * a speaker with no picture yet is their initial on a color of their own, so
 * two speakers still read apart. A quoted line nobody is recorded as saying
 * gets an empty dashed circle, so a gap is seen. On a chapter that can be
 * changed, a portrait is pressed to choose who speaks its line.
 */

/** The key a speaker's Codex card (and its picture) is kept under, as the Codex works it out. */
export function speakerCardKey(speaker: Pick<SpeakerAttachment['payload'], 'speaker' | 'protagonist'>, entries: readonly CodexEntry[]): { key: string; name: string } {
  const label = normalizeIdentityLabel(speaker.speaker);
  const characters = entries.filter(entry => entry.kind === 'character');
  const entry = characters.find(candidate => [candidate.name, ...candidate.aliases ?? []].some(name => normalizeIdentityLabel(name) === label))
    ?? (speaker.protagonist ? characters.find(candidate => candidate.mainCharacter) : undefined);
  return entry ? { key: entry.id, name: entry.name } : { key: `character:${label}`, name: speaker.speaker };
}

/** A quiet color of the speaker's own, the same every time, for the circle behind an initial. */
export function speakerTone(key: string): string {
  let hash = 0;
  for (const character of key) hash = (hash * 31 + character.codePointAt(0)!) % 360;
  return `hsl(${hash} 42% 34%)`;
}

export const speakerInitial = (name: string) => Array.from(name.replace(/^(?:the|a|an)\s+/iu, '').trim())[0]?.toUpperCase() ?? '?';

/** One spoken line of the page: where it is, its portrait, and its speaker record when it has one. */
export interface SpeakerSpot {
  pin: OverlayPin;
  blockId: string;
  start: number;
  end: number;
  /** The line's words, quotation marks included. */
  text: string;
  record?: SpeakerAttachment;
  /** The Codex card key of whoever speaks it. */
  speakerKey?: string;
}

/** Every spoken line on the page, in reading order: each speaker record, and each quoted line with none. */
export function speakerSpots({ blocks, speakers, entries = [], pictureOf }: {
  blocks: readonly TextHighlightBlock[];
  speakers: readonly SpeakerAttachment[];
  entries?: readonly CodexEntry[];
  /** The host's Codex pictures, by card key. */
  pictureOf?: (key: string) => string | undefined;
}): SpeakerSpot[] {
  return blocks.flatMap(block => {
    const records = speakers.filter(record => isSpeakerOnText(record, block.id, block.text));
    const spoken = records.map((record): SpeakerSpot => {
      const { key, name } = speakerCardKey(record.payload, entries);
      const image = pictureOf?.(key);
      const { startOffset: start, endOffset: end } = record.anchor;
      return { blockId: block.id, start, end, text: block.text.slice(start, end), record, speakerKey: key,
        pin: { id: `portrait:${record.id}`, blockId: block.id, offset: start, label: speakerInitial(name), placement: 'raised',
          portrait: { ...(image ? { image } : { tone: speakerTone(key) }), name: `Speaker: ${name}` } } };
    });
    const unspoken = findSpokenLines(block.text)
      .filter(line => !records.some(record => record.anchor.startOffset < line.end && record.anchor.endOffset > line.start))
      .map((line): SpeakerSpot => ({ blockId: block.id, start: line.start, end: line.end, text: block.text.slice(line.start, line.end),
        pin: { id: `portrait:none:${block.id}:${line.start}`, blockId: block.id, offset: line.start, label: '', placement: 'raised', portrait: { empty: true, name: 'Speaker: nobody yet' } } }));
    return [...spoken, ...unspoken].sort((left, right) => left.start - right.start);
  });
}

/** One portrait per spoken line, above its first character; an empty one above a quoted line with no speaker record. */
export const speakerPortraitPins = (page: Parameters<typeof speakerSpots>[0]): OverlayPin[] => speakerSpots(page).map(spot => spot.pin);

/** Someone a line can be given to: a Codex character, or a figure this chapter already has speaking. */
export interface SpeakerOption {
  /** Their Codex card key: the one their picture is kept under. */
  key: string;
  name: string;
  mainCharacter: boolean;
  picture?: string;
  tone: string;
  initial: string;
}

/**
 * Who a line can be given to: the main character first, then everyone
 * speaking in this chapter (in the order they first speak), then the story's
 * other characters by name. A figure the chapter has speaking with no Codex
 * entry of their own is offered under the name they speak by.
 */
export function speakerOptions({ speakers, entries = [], pictureOf }: Pick<Parameters<typeof speakerSpots>[0], 'speakers' | 'entries' | 'pictureOf'>): SpeakerOption[] {
  const option = (key: string, name: string, mainCharacter: boolean): SpeakerOption =>
    ({ key, name, mainCharacter, picture: pictureOf?.(key), tone: speakerTone(key), initial: speakerInitial(name) });
  const characters = entries.filter(entry => entry.kind === 'character');
  const here = new Map<string, SpeakerOption>();
  for (const record of speakers) {
    const { key, name } = speakerCardKey(record.payload, entries);
    if (!here.has(key)) here.set(key, option(key, name, characters.some(entry => entry.id === key && entry.mainCharacter)));
  }
  const rest = characters.filter(entry => !here.has(entry.id)).map(entry => option(entry.id, entry.name, Boolean(entry.mainCharacter)))
    .sort((left, right) => left.name.localeCompare(right.name));
  const all = [...here.values(), ...rest];
  return [...all.filter(entry => entry.mainCharacter), ...all.filter(entry => !entry.mainCharacter)];
}

/** The page's speaker records with one line given to someone: its record changed, or a new one placed on a line that had none. */
export function giveLineTo(speakers: readonly SpeakerAttachment[], spot: SpeakerSpot, to: Pick<SpeakerOption, 'name' | 'mainCharacter'>): SpeakerAttachment[] {
  const payload = { origin: 'manual' as const, speaker: to.name, protagonist: to.mainCharacter };
  if (spot.record) return speakers.map(record => (record.id === spot.record!.id ? { ...record, payload } : record));
  return [...speakers, {
    id: speakerAttachmentId(spot.blockId, spot.start, spot.end), kind: SPEAKER_KIND,
    anchor: { level: 'span', blockId: spot.blockId, startOffset: spot.start, endOffset: spot.end, selectedText: spot.text }, payload,
  }];
}
