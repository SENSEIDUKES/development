import type { PassageSelection } from './selection';

/** One tinted range drawn behind the prose, e.g. every placed Sound Cue in an Audio overlay. */
export interface OverlayMark {
  id: string;
  selection: PassageSelection;
  /** Any CSS color; keep it translucent so the words stay readable. */
  tone: string;
  /**
   * The range needs a decision (e.g. a cue whose words changed): it keeps its
   * tone and gains a dashed underline in `--sen-overlay-attention` (amber).
   */
  attention?: boolean;
  /**
   * How the range is drawn: `fill` (the default) tints behind the words, like
   * a highlighter; `underline` draws a line in the tone under them, quieter, so
   * two families of marks read apart on one page. (A third, colored words, is
   * planned.)
   */
  style?: OverlayMarkStyle;
  /**
   * An underline's line: `solid` (the default) or `dotted`, a row of round
   * dots like an e-reader's linked word. A variation inside the underline
   * family, so kinds that share a style still read apart.
   */
  line?: OverlayMarkLine;
}

export type OverlayMarkStyle = 'fill' | 'underline';
export type OverlayMarkLine = 'solid' | 'dotted';

/**
 * A tone at full strength for a line: a tint is kept translucent so words stay
 * readable over it, but a 2px line that faint disappears. An rgba() tone keeps
 * its color and gains opacity; any other color is used as given.
 */
export const lineTone = (tone: string) => tone.replace(/^rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)$/, 'rgba($1,$2,$3, .95)');

/** One quiet number beside the words, never on them: a paragraph's ¶2 or a sentence's 8. */
export interface OverlayPin {
  id: string;
  blockId: string;
  /** UTF-16 offset into the block text of the character the number belongs to. */
  offset: number;
  label: string;
  /**
   * `margin` sits in the start margin, level with the line holding `offset`
   * (paragraph numbers); `raised` sits in the line spacing just above that
   * character, like a verse number (sentence numbers).
   */
  placement: 'margin' | 'raised';
  /**
   * A raised pin drawn as a small round picture instead of a number, in the
   * same place: just above the character it belongs to (who speaks the line
   * that starts there). Without an `image` the circle holds the pin's `label`
   * (an initial); `empty` is a dashed circle with nothing in it, for a place
   * still waiting for someone.
   */
  portrait?: OverlayPortrait;
}

export interface OverlayPortrait {
  /** An address an `<img>` can show. */
  image?: string;
  /** The circle's color behind an initial; any CSS color. */
  tone?: string;
  empty?: boolean;
  /**
   * What the portrait is, in words ("Speaker: Mara"). Where the host listens
   * for presses (`onPinPress`), the portrait is a button under this name.
   */
  name?: string;
}

/**
 * What a host wants drawn with its prose. The engine never interprets marks
 * or pins; it only places them by the words they point at.
 */
export interface TextHighlightOverlay {
  marks?: readonly OverlayMark[];
  pins?: readonly OverlayPin[];
}
