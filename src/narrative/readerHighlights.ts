import type { ReaderPreferenceStorage } from './readerRuntime';

/**
 * How the Reader lights the names the story's Codex knows: whether they glow
 * in the chapter at all, and how. A device preference, like the text settings
 * and the voices, never part of the story.
 *
 * The styles are the Highlight Engine's own mark styles, the ones Create mode
 * draws its tags with: a full highlight behind the words, or a line under
 * them, solid or dotted.
 */
export const READER_NAME_HIGHLIGHT_STYLES = Object.freeze([
  { id: 'highlight', label: 'Highlight' },
  { id: 'underline', label: 'Underline' },
  { id: 'dotted', label: 'Dotted' },
] as const);
export type ReaderNameHighlightStyle = typeof READER_NAME_HIGHLIGHT_STYLES[number]['id'];

export interface ReaderHighlightSettings {
  /** Whether the names the Codex knows glow in the chapter. */
  names: boolean;
  style: ReaderNameHighlightStyle;
}

export const DEFAULT_READER_HIGHLIGHT_SETTINGS: ReaderHighlightSettings = Object.freeze({ names: true, style: 'highlight' });

/** The device preference's key in the host's `ReaderPreferenceStorage`. */
export const READER_HIGHLIGHT_SETTINGS_KEY = 'highlight-settings';

/** The reader's saved highlight settings; anything missing or unreadable is the default. */
export function readReaderHighlightSettings(storage?: ReaderPreferenceStorage): ReaderHighlightSettings {
  let saved: unknown;
  try {
    const raw = storage?.read(READER_HIGHLIGHT_SETTINGS_KEY);
    saved = raw ? JSON.parse(raw) : undefined;
  } catch {
    return DEFAULT_READER_HIGHLIGHT_SETTINGS;
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return DEFAULT_READER_HIGHLIGHT_SETTINGS;
  const data = saved as Record<string, unknown>;
  return {
    names: typeof data.names === 'boolean' ? data.names : DEFAULT_READER_HIGHLIGHT_SETTINGS.names,
    style: READER_NAME_HIGHLIGHT_STYLES.find(style => style.id === data.style)?.id ?? DEFAULT_READER_HIGHLIGHT_SETTINGS.style,
  };
}

/** Saves the reader's highlight settings on the device. A storage that refuses them changes nothing. */
export function writeReaderHighlightSettings(storage: ReaderPreferenceStorage | undefined, settings: ReaderHighlightSettings): void {
  try {
    storage?.write(READER_HIGHLIGHT_SETTINGS_KEY, JSON.stringify({ v: 1, ...settings }));
  } catch {
    // The settings last for this visit.
  }
}
