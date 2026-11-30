import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { getColorCodeValue } from '../../../narrative/colorCodes';
import type { CodexNameCard } from '../shared/codexNames';
import { CodexManifestControl, CodexProfileHeader, type CodexCardManifest } from './codexCardParts';
import './reader-colors.css';
import './reader-codex-names.css';

/** The room kept between the card and the screen's edges, and between the card and its name. */
const GUTTER = 12;
const GAP = 8;

interface Placement { left: number; top: number; maxHeight: number }

/**
 * The card a glowing name opens over the chapter (SENSEI, 2026-10-13:
 * "manifesting happens while reading"): the Codex's own card, as the Codex
 * shows it opened, with what the record says about it and Manifest, which
 * makes its picture right there. The card the Codex's gallery then wears is
 * this same one.
 *
 * It sits beside its name, below it or above, inside the room between the
 * Reader's bars, and follows the name as the chapter scrolls. It is not
 * modal: the chapter stays readable and scrollable behind it. A press
 * anywhere else, Escape, or the name leaving the screen closes it.
 */
export function ReaderNameCard({ card, anchor, art, picture, byKeyboard, direction, topBar, bottomBar, onClose }: {
  card: CodexNameCard;
  /** The name's own element in the chapter. */
  anchor: HTMLElement;
  /** Manifest, for a card whose kind has a picture and a host that makes them. */
  art?: CodexCardManifest;
  /** The card's picture, when it has one. */
  picture?: string;
  /** Opened from the keyboard: focus moves into the card, and comes back to the name when it closes. */
  byKeyboard: boolean;
  /** The story's direction; the card renders outside the Reader's frame. */
  direction?: 'ltr' | 'rtl';
  /** The Reader's bars, which the card stays clear of. */
  topBar?: RefObject<HTMLElement | null>;
  bottomBar?: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement>();
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return undefined;
    const place = () => {
      if (!anchor.isConnected) { close.current(); return; }
      const viewport = window.visualViewport;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      // A bar that is not on the page (hidden with its frame) has no box, and holds no room.
      const boxOf = (bar?: RefObject<HTMLElement | null>) => {
        const rect = bar?.current?.getBoundingClientRect();
        return rect && (rect.width || rect.height) ? rect : undefined;
      };
      const safeTop = Math.max(GUTTER, (boxOf(topBar)?.bottom ?? 0) + GAP);
      const safeBottom = Math.min(height - GUTTER, (boxOf(bottomBar)?.top ?? height) - GAP);
      const name = anchor.getBoundingClientRect();
      // A name that wraps is two boxes: the card centres on the first.
      const first = anchor.getClientRects()[0] ?? name;
      // The name scrolled out of the reading area: its card goes with it.
      if (name.bottom < safeTop || name.top > safeBottom) { close.current(); return; }
      const cardWidth = element.offsetWidth;
      const cardHeight = Math.min(element.scrollHeight, Math.max(0, safeBottom - safeTop));
      const left = Math.max(GUTTER, Math.min(first.left + first.width / 2 - cardWidth / 2, width - GUTTER - cardWidth));
      const below = name.bottom + GAP;
      const above = name.top - GAP - cardHeight;
      const top = below + cardHeight <= safeBottom ? below
        : above >= safeTop ? above
        // Neither side holds it whole: it takes the side with more room, kept on screen.
        : Math.max(safeTop, Math.min(safeBottom - name.bottom >= name.top - safeTop ? below : above, safeBottom - cardHeight));
      const next = { left: Math.round(left), top: Math.round(top), maxHeight: Math.round(Math.max(0, safeBottom - safeTop)) };
      setPlacement(current => (current && current.left === next.left && current.top === next.top && current.maxHeight === next.maxHeight ? current : next));
    };
    let frame = 0;
    const later = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => { frame = 0; place(); });
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(later);
    observer?.observe(element);
    window.addEventListener('resize', later);
    window.addEventListener('scroll', later, { capture: true, passive: true });
    window.visualViewport?.addEventListener('resize', later);
    window.visualViewport?.addEventListener('scroll', later);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', later);
      window.removeEventListener('scroll', later, true);
      window.visualViewport?.removeEventListener('resize', later);
      window.visualViewport?.removeEventListener('scroll', later);
    };
  }, [anchor, topBar, bottomBar]);

  useEffect(() => {
    const press = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : undefined;
      // A press on a name is that name's to answer: it opens its own card, or closes this one.
      if (!target || box.current?.contains(target) || target.closest('.reader-codex-name')) return;
      close.current();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (box.current?.contains(document.activeElement)) anchor.focus({ preventScroll: true });
      close.current();
    };
    document.addEventListener('pointerdown', press);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', press);
      document.removeEventListener('keydown', key, true);
    };
  }, [anchor]);

  // Focus waits until the card has its place: a hidden element cannot take it.
  const placed = Boolean(placement);
  useEffect(() => {
    if (byKeyboard && placed) box.current?.focus({ preventScroll: true });
  }, [byKeyboard, placed]);

  const accent = getColorCodeValue(card.colorCode);
  return createPortal(<div ref={box} role="dialog" aria-label={`${card.name}: Codex card`} tabIndex={-1} dir={direction}
    data-testid="reader-name-card" data-card={card.key} data-color-code={card.colorCode}
    className="reader-codex-name-card fixed z-[240] w-[min(16rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-[1.25rem] border bg-(--reader-surface)/95 p-2.5 text-(--reader-text) shadow-[0_18px_48px_color-mix(in_srgb,var(--reader-shade)_75%,transparent)] backdrop-blur-md focus:outline-none"
    style={{
      left: placement?.left ?? 0, top: placement?.top ?? 0, maxHeight: placement?.maxHeight, visibility: placement ? 'visible' : 'hidden',
      borderColor: `color-mix(in srgb, ${accent} 40%, color-mix(in srgb, var(--reader-light) 14%, transparent))`,
    } as CSSProperties}>
    <CodexProfileHeader category={card.category} name={card.name} line={card.line} badges={card.mainCharacter ? ['Main character'] : []}
      picture={art?.picture ?? picture} making={art?.making} />
    {card.description && <p className="mt-2.5 line-clamp-4 px-1 text-xs leading-relaxed text-(--reader-text-dim)" data-testid="reader-name-card-description">{card.description}</p>}
    {art && <div className="mt-2.5 pb-0.5"><CodexManifestControl art={art} name={card.name} /></div>}
  </div>, document.body);
}
