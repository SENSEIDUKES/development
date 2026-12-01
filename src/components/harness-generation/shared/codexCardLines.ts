import type { CodexAppearance, CodexItem, CodexPassage, CodexPictureCard, CodexWorldFact } from './storyCodex';

/**
 * How a Codex card reads at a glance: the one line under its name, and what
 * its picture is made from. The Codex's gallery and the card a glowing name
 * opens in the chapter read a card the same way, from here.
 */

/** The world a story opened with: its facts came from the Story Seed and the World Blueprint, before any chapter. */
export const AT_THE_START = 'In the world from the start';

/** One of the facts the world opened with, by its slot. */
export const worldFact = (facts: readonly CodexWorldFact[] | undefined, slot: string): string | undefined =>
  facts?.find(fact => fact.slot.id === slot)?.value;

/** How a card's one line reads: where the story met it, or that the world opened with it. */
export const metLine = (card: { firstSeen?: CodexPassage }): string =>
  card.firstSeen ? `Met in Chapter ${card.firstSeen.chapterNumber}` : AT_THE_START;

/** A thing that changed hands and is no longer held: lost, used up, broken or given away. */
export const isArchived = (item: CodexItem) => !item.holder && item.events.length > 0;

/** Who holds a thing now, or where the world left it. */
export const holderLine = (item: CodexItem) => (item.holder
  ? `${item.holder.name} · ${item.equipped ? 'in hand' : 'carried'}`
  : item.events.length ? 'No longer held'
    : worldFact(item.atChapterZero, 'holder') ?? worldFact(item.atChapterZero, 'location') ?? 'Held by no one');

/**
 * What a card's picture is made from, or nothing while the story has not shown
 * how it looks: nothing the story has not shown can be manifested.
 *
 * The world's own look is used only while no chapter has shown this one at
 * all. Once the story has, its passages are the better evidence: the host
 * writes the look from them rather than from the line the world opened with,
 * whether that line's own look is missing or since changed. A current look
 * makes the picture at once; without one the card travels with no look, and
 * the host writes it first, from the story's words.
 */
export function codexPictureCard({ key, subject, name, appearance, atChapterZero }: {
  key: string; subject: CodexPictureCard['subject']; name: string; appearance?: CodexAppearance; atChapterZero?: readonly CodexWorldFact[];
}): CodexPictureCard | undefined {
  const look = appearance?.look;
  const fromTheStart = appearance ? undefined : worldFact(atChapterZero, 'appearance');
  if (!appearance && !fromTheStart) return undefined;
  const current = look && !appearance?.lookStale
    ? { summary: look.summary, traits: look.traits }
    : fromTheStart ? { summary: fromTheStart, traits: {} } : undefined;
  return { key, subject, name, ...(current ? { look: current } : {}) };
}
