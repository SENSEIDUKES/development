import { memo, useMemo, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { HighlightEngine, type OverlayMark, type TextHighlightOverlay } from '@seihouse/sen/highlight-engine';
import { InlineAudioText } from '@seihouse/sen/inline-audio';
import { resolvePlayableSoundCue, splitBySoundCues, type SoundCueAttachment } from '@seihouse/sen/audio';
import type { ReaderNameHighlightStyle } from '@seihouse/sen/reader-runtime';
import { getColorCodeValue, type ColorCodeId } from '../../../narrative/colorCodes';
import { chapterTitleText } from '../../../narrative/chapterTitle';
import { codexNameMentions, type CodexNameCard, type CodexNameMention } from '../shared/codexNames';
import type { ReaderChapterBodyProps, ReaderCodexNames } from './readerChapterBody';
import './reader-colors.css';
import './reader-codex-names.css';

/** The Reader shows chapters; it never edits them. */
const keepProse = () => undefined;

/** Behind the sentence being read aloud; a host theme may set its own. */
export const READ_ALOUD_TONE = 'var(--sen-read-aloud-highlight, color-mix(in srgb, var(--reader-accent-bright) 16%, transparent))';

/**
 * How a Codex name is lit, in the Highlight Engine's own mark styles (the ones
 * Create mode draws its tags with): a highlight behind the words in the name's
 * Color Code, kept translucent so the words stay readable, or a line under
 * them at full strength, solid or dotted.
 */
export function codexNameMark(style: ReaderNameHighlightStyle, colorCode: ColorCodeId): Pick<OverlayMark, 'tone' | 'style' | 'line'> {
  const color = getColorCodeValue(colorCode);
  if (style === 'highlight') return { tone: `color-mix(in srgb, ${color} 32%, transparent)`, style: 'fill' };
  return { tone: color, style: 'underline', line: style === 'dotted' ? 'dotted' : 'solid' };
}

/**
 * The Codex names in one passage, with offsets into its text. A name is found
 * inside each run the page draws (the words of a Sound Cue, and the prose
 * between them), so the light behind a name and the words that open its card
 * are always the same words.
 */
function passageMentions(text: string, cues: readonly SoundCueAttachment[] | undefined, names: ReaderCodexNames): CodexNameMention[] {
  if (!cues?.length) return codexNameMentions(text, names.highlighter);
  const mentions: CodexNameMention[] = [];
  let offset = 0;
  for (const run of splitBySoundCues(text, cues.filter(cue => resolvePlayableSoundCue(cue).ok))) {
    for (const mention of codexNameMentions(run.text, names.highlighter)) mentions.push({ ...mention, start: mention.start + offset, end: mention.end + offset });
    offset += run.text.length;
  }
  return mentions;
}

/** The words of a run, with each Codex name in it opening its card. The words themselves are unchanged, so every offset into the passage still holds. */
function nameRuns(text: string, names: ReaderCodexNames): ReactNode {
  const mentions = codexNameMentions(text, names.highlighter);
  if (!mentions.length) return text;
  const runs: ReactNode[] = [];
  let cursor = 0;
  for (const mention of mentions) {
    if (mention.start > cursor) runs.push(text.slice(cursor, mention.start));
    runs.push(<CodexName key={mention.start} card={mention.card} onOpen={names.onOpen}>{mention.text}</CodexName>);
    cursor = mention.end;
  }
  if (cursor < text.length) runs.push(text.slice(cursor));
  return runs;
}

/**
 * A Codex name in the prose: its words, opening its card on a tap, a click,
 * Enter or Space. It is a span, not a button, so its words stay part of the
 * passage's text for the Highlight Engine; the engine's overlay lights it.
 */
function CodexName({ card, onOpen, children }: { card: CodexNameCard; onOpen: ReaderCodexNames['onOpen']; children: string }) {
  const open = (event: MouseEvent<HTMLSpanElement>) => onOpen(card, event.currentTarget, false);
  const key = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onOpen(card, event.currentTarget, true);
  };
  return <span role="button" tabIndex={0} aria-haspopup="dialog" className="reader-codex-name" data-codex-name={card.key} data-color-code={card.colorCode}
    onClick={open} onKeyDown={key}>{children}</span>;
}

/**
 * The chapter as prose: its title and its paragraphs on the Highlight
 * Engine, with the Sound Cues placed on their words, the Codex names lit and
 * the sentence being read aloud lit, in the reader's font, size, spacing and
 * weight. The column is 34em wide, about 60 characters a line in any font. On
 * a wide screen the frame's `--reader-scale` enlarges the text and title and
 * `--reader-measure` lets the lines run to 38em, so the chapter fills the
 * page. The overlay stays mounted while Read Aloud is active, so moving from
 * sentence to sentence never replays its fade.
 */
export const ProseChapterBody = memo(function ProseChapterBody({ chapter, blocks, locale, articleRef, highlight, reading, text, codexNames }: ReaderChapterBodyProps) {
  const cuesByBlock = useMemo(() => {
    const byBlock = new Map<string, SoundCueAttachment[]>();
    for (const cue of chapter.soundCues ?? []) byBlock.set(cue.anchor.blockId, [...(byBlock.get(cue.anchor.blockId) ?? []), cue]);
    return byBlock;
  }, [chapter]);
  // Every Codex name on the page, as a mark behind or under its words.
  const nameMarks = useMemo((): OverlayMark[] => (codexNames ? blocks.flatMap(block => passageMentions(block.text, cuesByBlock.get(block.id), codexNames)
    .map(mention => ({
      id: `codex-name:${block.id}:${mention.start}`,
      selection: { blockId: block.id, startOffset: mention.start, endOffset: mention.end, selectedText: mention.text },
      ...codexNameMark(codexNames.style, mention.card.colorCode),
    }))) : []), [blocks, cuesByBlock, codexNames]);
  const overlay = useMemo((): TextHighlightOverlay | undefined => {
    const spoken: OverlayMark[] = reading && highlight && highlight !== 'title' ? [{ id: 'read-aloud', selection: highlight, tone: READ_ALOUD_TONE }] : [];
    if (!reading && !nameMarks.length) return undefined;
    return { marks: [...nameMarks, ...spoken] };
  }, [reading, highlight, nameMarks]);
  // Set on the article, so the column's `em` follows the reader's size. Measured in em, not ch:
  // a ch is the font's own "0", so each font would set a different width.
  const prose = useMemo((): CSSProperties => ({
    fontFamily: text.font.family, fontSize: `calc(${text.fontSize} * var(--reader-scale, 1))`, fontWeight: text.fontWeight,
    fontSynthesis: 'none', fontKerning: 'normal', '--sen-text-line-height': text.lineHeight,
  } as CSSProperties), [text]);
  const words = (run: string) => (codexNames ? nameRuns(run, codexNames) : run);
  return <article ref={articleRef} className="mx-auto mt-6 max-w-[var(--reader-measure,34em)]" style={prose} data-chapter-number={chapter.chapterNumber} lang={locale}
    aria-labelledby={`harness-reader-chapter-${chapter.chapterNumber}`}>
    {/* The word count is a testing aid while chapter length is being tuned. */}
    <p className="font-mono text-[10px] font-normal uppercase tracking-[0.2em] text-(--reader-text-faint)">Chapter {chapter.chapterNumber}
      <span data-testid="harness-reader-word-count"> · {chapter.metrics.wordCount.toLocaleString(locale)} words</span></p>
    <h1 id={`harness-reader-chapter-${chapter.chapterNumber}`} data-read-aloud-title="" data-speaking={highlight === 'title' ? '' : undefined}
      style={{ fontFamily: text.titleFont.family }}
      className={`mt-1 rounded text-[length:calc(1.5rem*var(--reader-scale,1))] font-normal text-(--reader-light) transition-colors sm:text-[length:calc(1.875rem*var(--reader-scale,1))] ${highlight === 'title' ? 'bg-(--reader-accent-bright)/15' : ''}`}>{chapterTitleText(chapter.title) || chapter.title}</h1>
    <HighlightEngine blocks={blocks} onBlocksChange={keepProse} editable={false} locale={locale} overlay={overlay}
      className="mt-6 text-(--reader-text-soft)"
      renderBlockText={block => {
        const cues = cuesByBlock.get(block.id);
        return cues?.length ? <InlineAudioText text={block.text} cues={cues} renderText={words} /> : words(block.text);
      }} />
  </article>;
});
