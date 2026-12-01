import { describe, expect, it } from 'vitest';
import { codexNameCards, codexNameHighlighter, codexNameMentions } from './codexNames';
import type { CodexCharacter, CodexWorldFact, StoryCodexRecord } from './storyCodex';

const passage = { chapterNumber: 1, blockId: 'c1-p1', text: 'Then.' };
const fact = (id: string, value: string): CodexWorldFact => ({ slot: { id, label: id, test: 'both', changes: false, asks: id }, value });
const character = (more: Partial<CodexCharacter> & Pick<CodexCharacter, 'key' | 'name'>): CodexCharacter =>
  ({ mainCharacter: false, firstSeen: passage, things: [], abilities: [], chronicle: [], ...more });
const look = { summary: 'A heavy black-iron broadsword veined with red.', traits: { material: 'black iron' }, passage };

const codex: StoryCodexRecord = {
  characters: [
    character({ key: 'e-ye', name: 'Ye Chen', mainCharacter: true, rank: { text: 'Qi Condensation', events: [] } }),
    // The story's latest stated stance outranks the one the card opened with.
    character({ key: 'e-zuo', name: 'Elder Zuo', ties: [{ with: 'Ye Chen', text: 'sworn enemies', stance: 'hostile', passage }], atChapterZero: [fact('role', 'elder'), fact('stance', 'ally'), fact('bio', 'An arrogant elder who enforces the purity laws.')] }),
    character({ key: 'e-lan', name: 'Lan', atChapterZero: [fact('stance', 'ally')] }),
    // Words that sound like a side state none: nothing is guessed from them.
    character({ key: 'e-wu', name: 'Old Wu', ties: [{ with: 'Ye Chen', text: 'bitter enemies', passage }], atChapterZero: [fact('connectionToMC', 'his oldest friend'), fact('stance', 'friendly enough')] }),
  ],
  items: [{ key: 'e-sword', name: 'Crimson Broadsword', count: 1, equipped: true, events: [], firstSeen: passage, holder: { key: 'e-ye', name: 'Ye Chen', mainCharacter: true }, appearance: { first: passage, look, changes: [] } }],
  places: [{ key: 'p-peak', name: 'Cloud Peak', aliases: ['the Peak'], firstSeen: passage, atChapterZero: [fact('appearance', 'A sacred terraced mountain.'), fact('within', 'The Eastern Reach')], here: [] }],
  factions: [{ key: 'faction:cloud peak sect', name: 'Cloud Peak Sect', firstSeen: passage, atChapterZero: [fact('factionKind', 'sect'), fact('stance', 'Hostile'), fact('alignment', 'righteous')] }],
  abilities: [{ key: 'ability:cloud-step', name: 'Cloud Step', firstSeen: passage, atChapterZero: [] }],
  species: [{ key: 'species:frost-wolf', name: 'Frost Wolf', atChapterZero: [fact('habitat', 'The northern passes')] }],
  minor: [{ key: 'm-guard', name: 'Gate Guard', kind: 'character', introduced: passage, chapters: [1], promotable: false }],
  checks: [],
};
const entries = [{ id: 'e-ye', aliases: ['Brother Ye'] }, { id: 'e-wu', aliases: ['Wu'] }];
const cards = codexNameCards(codex, entries);
const cardOf = (name: string) => cards.find(card => card.name === name)!;

describe('The names a chapter lights', () => {
  it('reads every card the Codex shows, with the names the prose writes it by, and never a minor figure', () => {
    expect(cards.map(card => [card.category, card.name])).toEqual([
      ['characters', 'Ye Chen'], ['characters', 'Elder Zuo'], ['characters', 'Lan'], ['characters', 'Old Wu'],
      ['items', 'Crimson Broadsword'], ['places', 'Cloud Peak'], ['factions', 'Cloud Peak Sect'], ['abilities', 'Cloud Step'], ['species', 'Frost Wolf'],
    ]);
    expect(cardOf('Ye Chen').names).toEqual(['Ye Chen', 'Brother Ye']);
    expect(cardOf('Cloud Peak').names).toEqual(['Cloud Peak', 'the Peak']);
    // A name of two letters is too easily an ordinary word.
    expect(cardOf('Old Wu').names).toEqual(['Old Wu']);
  });

  it('reads a card at a glance the way the Codex does', () => {
    expect(cardOf('Ye Chen')).toMatchObject({ key: 'e-ye', mainCharacter: true, line: 'Qi Condensation' });
    expect(cardOf('Elder Zuo')).toMatchObject({ line: 'elder', description: 'An arrogant elder who enforces the purity laws.' });
    expect(cardOf('Old Wu').line).toBe('Met in Chapter 1');
    expect(cardOf('Crimson Broadsword')).toMatchObject({ line: 'Ye Chen · in hand', description: look.summary });
    expect(cardOf('Cloud Peak')).toMatchObject({ line: 'The Eastern Reach', description: 'A sacred terraced mountain.' });
    expect(cardOf('Cloud Peak Sect').line).toBe('sect');
    expect(cardOf('Frost Wolf').line).toBe('The northern passes');
  });

  it('paints a character or a faction by the stance the record states, and never guesses one from words', () => {
    expect(cardOf('Ye Chen')).toMatchObject({ colorCode: 'mainCharacter' });
    expect(cardOf('Ye Chen').stance).toBeUndefined();
    expect(cardOf('Elder Zuo')).toMatchObject({ stance: 'hostile', colorCode: 'enemy' });
    expect(cardOf('Lan')).toMatchObject({ stance: 'ally', colorCode: 'ally' });
    expect(cardOf('Old Wu').stance).toBeUndefined();
    expect(cardOf('Old Wu').colorCode).toBe('unknown');
    expect(cardOf('Cloud Peak Sect')).toMatchObject({ stance: 'hostile', colorCode: 'enemy' });
    expect(cardOf('Crimson Broadsword').colorCode).toBe('itemBasic');
    expect(cardOf('Cloud Peak').colorCode).toBe('specialLocation');
    expect(cardOf('Cloud Step').colorCode).toBe('mentor');
    expect(cardOf('Frost Wolf').colorCode).toBe('nonHuman');
  });

  it('offers a picture only for the kinds that have one, made only from a look the story has shown', () => {
    expect(cardOf('Crimson Broadsword').picture).toEqual({ card: { key: 'e-sword', subject: 'thing', name: 'Crimson Broadsword', look: { summary: look.summary, traits: look.traits } } });
    // A character the story has not described has a picture to make, and nothing to make it from yet.
    expect(cardOf('Old Wu').picture).toEqual({ card: undefined });
    expect(cardOf('Cloud Peak').picture).toBeUndefined();
    expect(cardOf('Cloud Step').picture).toBeUndefined();
  });

  it('finds each name in a paragraph by its exact words, the longer name first', () => {
    const highlighter = codexNameHighlighter(cards);
    const text = 'Brother Ye left Cloud Peak Sect at dawn; Cloud Peak rang behind him, and the Peaks beyond stayed silent.';
    const mentions = codexNameMentions(text, highlighter);
    expect(mentions.map(mention => [mention.text, mention.card.name])).toEqual([
      ['Brother Ye', 'Ye Chen'], ['Cloud Peak Sect', 'Cloud Peak Sect'], ['Cloud Peak', 'Cloud Peak'],
    ]);
    // Offsets are into the paragraph's own text, so the Highlight Engine lights exactly those words.
    for (const mention of mentions) expect(text.slice(mention.start, mention.end)).toBe(mention.text);
    expect(codexNameMentions('Nothing here is named.', highlighter)).toEqual([]);
  });

  it('gives a name two cards share to the card it is the real name of', () => {
    const shared: StoryCodexRecord = { ...codex, characters: [character({ key: 'a', name: 'Raven' })],
      items: [], factions: [], abilities: [], species: [], places: [{ key: 'p', name: 'Raven Hall', aliases: ['Raven'], atChapterZero: [], here: [] }] };
    const mentions = codexNameMentions('Raven walked into Raven Hall.', codexNameHighlighter(codexNameCards(shared)));
    expect(mentions.map(mention => [mention.text, mention.card.category])).toEqual([['Raven', 'characters'], ['Raven Hall', 'places']]);
  });

  it('lights a two-character name in a script written without spaces', () => {
    const hanzi: StoryCodexRecord = { ...codex, characters: [character({ key: 'c', name: '叶辰', mainCharacter: true })], items: [], places: [], factions: [], abilities: [], species: [] };
    expect(codexNameMentions('那天叶辰走进了废墟。', codexNameHighlighter(codexNameCards(hanzi))).map(mention => mention.text)).toEqual(['叶辰']);
  });
});
