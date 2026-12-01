import { describe, expect, it } from 'vitest';
import {
  DEFAULT_READER_HIGHLIGHT_SETTINGS,
  READER_HIGHLIGHT_SETTINGS_KEY,
  readReaderHighlightSettings,
  writeReaderHighlightSettings,
} from './readerHighlights';
import type { ReaderPreferenceStorage } from './readerRuntime';

const memory = (seed?: string): ReaderPreferenceStorage & { values: Map<string, string> } => {
  const values = new Map<string, string>(seed === undefined ? [] : [[READER_HIGHLIGHT_SETTINGS_KEY, seed]]);
  return { values, read: key => values.get(key) ?? null, write: (key, value) => { values.set(key, value); }, remove: key => { values.delete(key); } };
};

describe('The reader\'s highlight settings', () => {
  it('lights Codex names with a highlight until the reader says otherwise', () => {
    expect(readReaderHighlightSettings()).toEqual({ names: true, style: 'highlight' });
    expect(readReaderHighlightSettings(memory())).toEqual(DEFAULT_READER_HIGHLIGHT_SETTINGS);
  });

  it('keeps the reader\'s choice on the device', () => {
    const storage = memory();
    writeReaderHighlightSettings(storage, { names: false, style: 'dotted' });
    expect(readReaderHighlightSettings(storage)).toEqual({ names: false, style: 'dotted' });
  });

  it('falls back to the default for anything unreadable, one setting at a time', () => {
    expect(readReaderHighlightSettings(memory('not json'))).toEqual(DEFAULT_READER_HIGHLIGHT_SETTINGS);
    expect(readReaderHighlightSettings(memory('[]'))).toEqual(DEFAULT_READER_HIGHLIGHT_SETTINGS);
    expect(readReaderHighlightSettings(memory(JSON.stringify({ names: 'yes', style: 'underline' })))).toEqual({ names: true, style: 'underline' });
    expect(readReaderHighlightSettings(memory(JSON.stringify({ names: false, style: 'neon' })))).toEqual({ names: false, style: 'highlight' });
  });

  it('changes nothing when the device refuses to save', () => {
    const refusing: ReaderPreferenceStorage = { read: () => null, write: () => { throw new Error('full'); }, remove: () => undefined };
    expect(() => writeReaderHighlightSettings(refusing, { names: false, style: 'underline' })).not.toThrow();
  });
});
