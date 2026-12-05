import { expect, it } from 'vitest';
import type { CodexEntry } from '../../../narrative/holdings';
import { SPEAKER_KIND, speakerAttachmentId, type SpeakerAttachment } from '../../../narrative/speech';
import { giveLineTo, speakerCardKey, speakerOptions, speakerPortraitPins, speakerSpots } from './speakerPortraits';

const text = '“Go back,” Lin Qingshan said. “He is only twelve,” the man said. The sign read “Keep out.”';
const block = { id: 'c1-p0', text };
const speaker = (quote: string, name: string, protagonist = false): SpeakerAttachment => {
  const start = text.indexOf(quote);
  return {
    id: speakerAttachmentId(block.id, start, start + quote.length), kind: SPEAKER_KIND,
    anchor: { level: 'span', blockId: block.id, startOffset: start, endOffset: start + quote.length, selectedText: quote },
    payload: { origin: 'harness', speaker: name, protagonist },
  } as SpeakerAttachment;
};
const entries = [
  { id: 'entry-lin', storyId: 's', kind: 'character', name: 'Lin Qingshan', aliases: ['Qingshan'], mainCharacter: true, origin: { source: 'world' }, createdAt: '' },
] as CodexEntry[];

it('finds a speaker by the Codex card their picture is kept under', () => {
  expect(speakerCardKey({ speaker: 'qingshan', protagonist: false }, entries)).toEqual({ key: 'entry-lin', name: 'Lin Qingshan' });
  // The main character's own tag, whatever name the prose used.
  expect(speakerCardKey({ speaker: 'the hunter', protagonist: true }, entries).key).toBe('entry-lin');
  expect(speakerCardKey({ speaker: 'The Man', protagonist: false }, entries)).toEqual({ key: 'character:the man', name: 'The Man' });
});

it('puts a portrait above each spoken line: the Codex picture, an initial, or an empty circle where nobody is recorded', () => {
  const pins = speakerPortraitPins({
    blocks: [block], entries, pictureOf: key => (key === 'entry-lin' ? 'lin.webp' : undefined),
    speakers: [speaker('“Go back,”', 'Lin Qingshan', true), speaker('“He is only twelve,”', 'the man')],
  });
  expect(pins.map(pin => [pin.offset, pin.label, pin.placement])).toEqual([
    [0, 'L', 'raised'], [text.indexOf('“He'), 'M', 'raised'], [text.indexOf('“Keep'), '', 'raised'],
  ]);
  expect(pins[0].portrait).toEqual({ image: 'lin.webp', name: 'Speaker: Lin Qingshan' });
  expect(pins[1].portrait?.image).toBeUndefined();
  expect(pins[1].portrait?.tone).toMatch(/^hsl\(/);
  expect(pins[2].portrait).toEqual({ empty: true, name: 'Speaker: nobody yet' });
});

it('offers the main character, then who speaks here, then the rest of the cast', () => {
  const cast = [...entries, { id: 'entry-shen', storyId: 's', kind: 'character', name: 'Shen Mei', origin: { source: 'world' }, createdAt: '' }] as CodexEntry[];
  const options = speakerOptions({ speakers: [speaker('“He is only twelve,”', 'the man'), speaker('“Go back,”', 'Lin Qingshan', true)], entries: cast });
  expect(options.map(option => [option.key, option.name, option.mainCharacter])).toEqual([
    ['entry-lin', 'Lin Qingshan', true], ['character:the man', 'the man', false], ['entry-shen', 'Shen Mei', false],
  ]);
});

it('gives a line to someone: its record changed, or a new one on a line that had none', () => {
  const records = [speaker('“Go back,”', 'Lin Qingshan', true)];
  const [spoken, , sign] = speakerSpots({ blocks: [block], speakers: records, entries });
  expect(giveLineTo(records, spoken, { name: 'the man', mainCharacter: false })[0].payload).toEqual({ origin: 'manual', speaker: 'the man', protagonist: false });
  const placed = giveLineTo(records, sign, { name: 'Lin Qingshan', mainCharacter: true });
  expect(placed).toHaveLength(2);
  expect(placed[1].anchor).toMatchObject({ level: 'span', blockId: block.id, selectedText: '“Keep out.”' });
  expect(placed[1].payload).toEqual({ origin: 'manual', speaker: 'Lin Qingshan', protagonist: true });
});
