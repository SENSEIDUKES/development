import { resolveArtifactColorCode, resolveLocationColorCode, type ColorCodeId } from '../../../narrative/colorCodes';
import { readTieStance, type TieStance } from '../../../narrative/ties';
import { STANCE_SLOT } from '../../../narrative/worldRecord';
import { UNSPACED_SCRIPT, createCodexHighlighter, splitByCodexTerms, type CodexHighlighter, type CodexTerm } from '../../../narrative/codexHighlighting';
import type { CodexEntry } from '../../../narrative/holdings';
import { normalizeIdentityLabel } from './canonicalProjection';
import { codexPictureCard, holderLine, metLine, worldFact } from './codexCardLines';
import type { CodexAppearance, CodexPictureCard, CodexWorldFact, StoryCodexRecord } from './storyCodex';

/**
 * The names a chapter lights (SENSEI, 2026-10-13: "manifesting happens while
 * reading"): a name the story has met glows in the chapter, and the reader
 * taps it to open its card over the text.
 *
 * Nothing here is stored or new. It reads the Codex, the very record the
 * Codex panel shows, so a name glows only once that record holds its card, and
 * its card says only what the Codex would.
 */

/** The Codex's card kinds a name can belong to. */
export type CodexNameCategory = 'characters' | 'items' | 'abilities' | 'places' | 'factions' | 'species';

/** One Codex card as the chapter needs it: the names the prose writes it by, and its card at a glance. */
export interface CodexNameCard {
  /** The card's key in the Codex: its picture is kept under it. */
  key: string;
  category: CodexNameCategory;
  name: string;
  /** Every name the prose may write it by: its own first, then its other names. */
  names: string[];
  mainCharacter?: true;
  /** A character's or a faction's stance toward the main character, as the record states it. Absent when it states none. */
  stance?: TieStance;
  /** The one line under its name, as the Codex's own card reads. */
  line: string;
  /** What the record says about it, in a sentence or two. */
  description?: string;
  /** Its Color Code: what the name's light and its card's accent are painted with. */
  colorCode: ColorCodeId;
  /**
   * Its picture, for the kinds that have one (characters and items today):
   * `card` is what the picture is made from, absent while the story has not
   * shown how it looks.
   */
  picture?: { card?: CodexPictureCard };
}

/** A name of a card, as the chapter's matcher carries it. */
export type CodexNameTerm = CodexTerm<CodexNameCard, CodexNameCategory>;

/** One name in a paragraph: where its words are, and whose they are. */
export interface CodexNameMention {
  /** UTF-16 offsets into the paragraph's text: start inclusive, end exclusive. */
  start: number;
  end: number;
  text: string;
  card: CodexNameCard;
}

/**
 * The Color Code each stance wears. The record states the stance (a tie tag's
 * standard word, or the card's own when the story opened), so a name's color
 * is read, never guessed from prose: no stated stance is unknown.
 */
const STANCE_COLOR_CODES: Record<TieStance, ColorCodeId> = { ally: 'ally', hostile: 'enemy', neutral: 'unknown', unknown: 'unknown' };
const stanceColor = (stance: TieStance | undefined): ColorCodeId => (stance ? STANCE_COLOR_CODES[stance] : 'unknown');

/** A name shorter than this is too easily an ordinary word; a script written without spaces names people in two characters. */
const longEnough = (name: string) => name.length >= 3 || (name.length >= 2 && UNSPACED_SCRIPT.test(name));

/** How it looks, in the record's own words: the look written down, else the world's line, else the story's first description. */
const lookLine = (appearance: CodexAppearance | undefined, atChapterZero: readonly CodexWorldFact[] | undefined) =>
  appearance?.look?.summary ?? worldFact(atChapterZero, 'appearance') ?? appearance?.description;

/**
 * Every card the Codex shows, as the chapter lights it. `entries` are the
 * story's Codex entries, whose other names (a declared character's aliases)
 * light the same card.
 */
export function codexNameCards(codex: StoryCodexRecord, entries: readonly Pick<CodexEntry, 'id' | 'aliases'>[] = []): CodexNameCard[] {
  const aliasesOf = (key: string, own?: readonly string[]) => [...(own ?? []), ...(entries.find(entry => entry.id === key)?.aliases ?? [])];
  const namesOf = (name: string, aliases: readonly string[]) => {
    const seen = new Set<string>();
    return [name, ...aliases].map(other => other.trim()).filter(other => {
      const label = other.toLowerCase();
      if (!longEnough(other) || seen.has(label)) return false;
      seen.add(label);
      return true;
    });
  };
  const main = codex.characters.find(character => character.mainCharacter);
  const mainLabel = main ? normalizeIdentityLabel(main.name) : undefined;

  const cards: CodexNameCard[] = [
    ...codex.characters.map((character): CodexNameCard => {
      // Their stance toward the main character: the story's latest stated one, else the one their card opened with.
      const tied = mainLabel ? character.ties?.find(entry => normalizeIdentityLabel(entry.with) === mainLabel)?.stance : undefined;
      const stance = character.mainCharacter ? undefined : tied ?? readTieStance(worldFact(character.atChapterZero, STANCE_SLOT));
      return {
        key: character.key, category: 'characters', name: character.name, names: namesOf(character.name, aliasesOf(character.key)),
        ...(character.mainCharacter ? { mainCharacter: true as const } : {}),
        ...(stance ? { stance } : {}),
        line: character.rank?.text ?? worldFact(character.atChapterZero, 'role') ?? metLine(character),
        description: worldFact(character.atChapterZero, 'bio') ?? lookLine(character.appearance, character.atChapterZero),
        colorCode: character.mainCharacter ? 'mainCharacter' : stanceColor(stance),
        picture: { card: codexPictureCard({ key: character.key, subject: 'character', name: character.name, appearance: character.appearance, atChapterZero: character.atChapterZero }) },
      };
    }),
    ...codex.items.map((item): CodexNameCard => {
      const description = lookLine(item.appearance, item.atChapterZero);
      return {
        key: item.key, category: 'items', name: item.name, names: namesOf(item.name, aliasesOf(item.key)),
        line: holderLine(item), description, colorCode: resolveArtifactColorCode({ description }),
        picture: { card: codexPictureCard({ key: item.key, subject: 'thing', name: item.name, appearance: item.appearance, atChapterZero: item.atChapterZero }) },
      };
    }),
    ...codex.places.map((place): CodexNameCard => {
      const description = lookLine(place.appearance, place.atChapterZero);
      return {
        key: place.key, category: 'places', name: place.name, names: namesOf(place.name, aliasesOf(place.key, place.aliases)),
        line: worldFact(place.atChapterZero, 'within') ?? metLine(place), description,
        colorCode: resolveLocationColorCode({ description: [description, worldFact(place.atChapterZero, 'condition')].filter(Boolean).join(' ') }),
      };
    }),
    ...codex.factions.map((faction): CodexNameCard => {
      // A faction's stance is its card's own for now: a tie tag names two beings, not a body of them.
      const stance = readTieStance(worldFact(faction.atChapterZero, STANCE_SLOT));
      return {
        key: faction.key, category: 'factions', name: faction.name, names: namesOf(faction.name, aliasesOf(faction.key, faction.aliases)),
        ...(stance ? { stance } : {}),
        line: worldFact(faction.atChapterZero, 'factionKind') ?? metLine(faction),
        description: worldFact(faction.atChapterZero, 'description') ?? worldFact(faction.atChapterZero, 'appearance'),
        colorCode: stanceColor(stance),
      };
    }),
    // An ability is something attained; a species wears the accent kept for species.
    ...codex.abilities.map((ability): CodexNameCard => ({
      key: ability.key, category: 'abilities', name: ability.name, names: namesOf(ability.name, aliasesOf(ability.key, ability.aliases)),
      line: metLine(ability), description: worldFact(ability.atChapterZero, 'appearance'), colorCode: 'mentor',
    })),
    ...codex.species.map((species): CodexNameCard => ({
      key: species.key, category: 'species', name: species.name, names: namesOf(species.name, aliasesOf(species.key, species.aliases)),
      line: worldFact(species.atChapterZero, 'habitat') ?? metLine(species), description: worldFact(species.atChapterZero, 'appearance'), colorCode: 'nonHuman',
    })),
  ];
  return cards.filter(card => card.names.length > 0);
}

/**
 * The matcher for a chapter's paragraphs. A card's own name claims its words
 * before any other name does, so another card's alias never takes it, and a
 * longer name wins over a shorter one inside it ("Cloud Peak Sect" over
 * "Cloud Peak").
 */
export function codexNameHighlighter(cards: readonly CodexNameCard[]): CodexHighlighter<CodexNameTerm> {
  const terms: CodexNameTerm[] = [];
  const taken = new Set<string>();
  const claim = (card: CodexNameCard, term: string, isCanonicalName: boolean) => {
    const label = term.toLowerCase();
    if (taken.has(label)) return;
    taken.add(label);
    terms.push({ term, type: card.category, entry: card, isCanonicalName });
  };
  for (const card of cards) claim(card, card.names[0], true);
  for (const card of cards) for (const alias of card.names.slice(1)) claim(card, alias, false);
  return createCodexHighlighter(terms.sort((left, right) => right.term.length - left.term.length));
}

/** Every Codex name in one paragraph, in reading order. */
export function codexNameMentions(text: string, highlighter: CodexHighlighter<CodexNameTerm>): CodexNameMention[] {
  const mentions: CodexNameMention[] = [];
  let offset = 0;
  for (const segment of splitByCodexTerms(text, highlighter)) {
    if (segment.match) mentions.push({ start: offset, end: offset + segment.text.length, text: segment.text, card: segment.match.entry });
    offset += segment.text.length;
  }
  return mentions;
}
