import { useState, type ReactNode } from 'react';
import { Eye, EyeOff, LoaderCircle, MoreHorizontal, Sparkles } from 'lucide-react';
import { SEIPopover, SEIPopoverContent, SEIPopoverTitle, SEIPopoverTrigger } from '@seihouse/ui';
import { lineTone } from '@seihouse/sen/highlight-engine';
import type { ChapterTaggingAccount } from '../shared/chapterTagging';
import { CREATE_TAG_GROUPS, CREATE_TAG_KINDS, createTagLine, createTagPortrait, createTagStyle, createTagTone, nextLit, type CreateTagGroupId, type CreateTagLit, type CreateTagRow } from './createTags';
import { controlFeedback, pickerHeading, pickerRow, pickerSurface } from './readerPicker';
import './reader-colors.css';
import './create-tag-bar.css';

/**
 * Create mode's tag bar, a quiet legend one line tall (SENSEI, 2026-11-04:
 * "what would Apple do?"; 2026-12-05: a slim bar, so the tags no longer fill
 * the screen): every tag kind as its swatch, name and count in one row, Media
 * then Story info, swiped sideways inside the bar where the page is too
 * narrow for all of them. Tap a kind to see it alone (the others fade; tap
 * again for every tag), and a line opens under the bar saying what it holds.
 * The eye shows or hides every tag (hidden is the page as a reader sees it).
 * The bar says nothing while the page is saved; it speaks only while saving,
 * on a failed save, and on a sealed chapter. Tag this chapter (again), Tag
 * media again, the tagger's record and the one help line live in the ⋯ menu;
 * a media kind lit alone also offers Tag media again right under the legend.
 * The bar stays under the Reader's top bar as the chapter scrolls, so a kind
 * is switched from anywhere in it; the page's notices stay at the chapter's top.
 */
export function CreateTagPanel({ rows, lit, onLight, saving, editable, sealedNote, account, tagging, children }: {
  rows: readonly CreateTagRow[];
  lit: CreateTagLit;
  onLight: (lit: CreateTagLit) => void;
  /** Where the page's saves stand, while it can be changed. */
  saving?: 'saved' | 'saving' | 'failed';
  /** Whether the chapter can be changed here: highlight words to change them or place media. */
  editable: boolean;
  /** Why it cannot, when it cannot. */
  sealedNote?: string;
  /** The tagger's record of the chapter. */
  account: ChapterTaggingAccount;
  /**
   * Tag this chapter (again), and Tag media again, its sound alone: absent
   * where this Reader cannot tag. `onTagMedia` is absent where the media
   * cannot be read on its own (the chapter was never fully read, or has no sound equipped).
   */
  tagging?: {
    /** Which read is running. */
    busy?: 'all' | 'media';
    disabled?: boolean;
    problem?: string;
    onTag: () => void;
    onTagMedia?: () => void;
    /** The host's Energy price for a read (the same for both). */
    cost?: ReactNode;
  };
  /** What the page has to say under the tags: notices, effects waiting for a new spot. */
  children?: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const alone = rows.find(row => row.kind === lit);
  const mediaKinds = CREATE_TAG_GROUPS.find(group => group.id === 'media')!.kinds;
  // A media kind lit alone offers its group read again on its own, right where the author is looking.
  const mediaAction = tagging?.onTagMedia && alone && mediaKinds.includes(alone.kind) ? tagging : undefined;
  const busy = Boolean(tagging?.busy);
  const shown = lit !== 'off';
  const iconButton = `grid h-11 w-11 shrink-0 place-items-center rounded-full text-(--reader-text-dim) hover:bg-(--reader-light)/8 hover:text-(--reader-text) ${controlFeedback}`;
  // One group's kinds, side by side in the bar: its swatch, its name and how many the page holds.
  const legend = (group: CreateTagGroupId) => {
    const { kinds, label } = CREATE_TAG_GROUPS.find(entry => entry.id === group)!;
    return <ul className="flex shrink-0 items-center" role="group" aria-label={label} data-tag-group={group}>
      {kinds.map(kind => {
        const row = rows.find(entry => entry.kind === kind)!;
        const solo = lit === kind;
        // Others fade while one kind is lit alone, and all of them while the tags are hidden.
        const faded = !shown || (alone !== undefined && !solo);
        const name = CREATE_TAG_KINDS[kind].label;
        return <li key={kind} className="shrink-0">
          <button type="button" aria-pressed={solo} onClick={() => onLight(nextLit(lit, kind))} title={row.said}
            data-tag-kind={kind} data-found={row.found || undefined} aria-label={row.count ? `${name}, ${row.count}` : name}
            className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-medium motion-safe:transition-[background-color,opacity] motion-safe:duration-200 motion-safe:ease-out ${controlFeedback} ${solo
              ? 'bg-(--reader-light)/10 text-(--reader-light)' : row.found ? 'text-(--reader-text) hover:bg-(--reader-light)/5' : 'text-(--reader-text-faint) hover:bg-(--reader-light)/5'} ${faded ? 'opacity-45' : ''}`}>
            {/* The swatch is drawn the way the page draws the kind: a dot for a highlight, a short line for an underline,
                a ring for a portrait. A kind with tags is solid; a kind with none, hollow and faint. */}
            {createTagPortrait(kind)
              ? <span aria-hidden="true" data-swatch="portrait" className="h-3 w-3 shrink-0 rounded-full"
                style={{ boxShadow: `inset 0 0 0 1.5px ${lineTone(createTagTone(kind))}`, ...(row.found ? { background: createTagTone(kind) } : { opacity: 0.5 }) }} />
              : createTagStyle(kind) === 'underline'
              ? createTagLine(kind) === 'dotted'
                // A dotted line is three dots, solid with tags and faint without.
                ? <span aria-hidden="true" data-swatch="underline-dotted" className="flex w-3.5 shrink-0 justify-between" style={row.found ? undefined : { opacity: 0.5 }}>
                  {[0, 1, 2].map(dot => <span key={dot} className="h-[3px] w-[3px] rounded-full" style={{ background: lineTone(createTagTone(kind)) }} />)}
                </span>
                : <span aria-hidden="true" data-swatch="underline" className="h-[3px] w-3.5 shrink-0 rounded-full"
                  style={row.found ? { background: lineTone(createTagTone(kind)) } : { boxShadow: `inset 0 0 0 1px ${lineTone(createTagTone(kind))}`, opacity: 0.5 }} />
              : <span aria-hidden="true" data-swatch="fill" className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={row.found ? { background: createTagTone(kind) } : { boxShadow: `inset 0 0 0 1.5px ${createTagTone(kind)}`, opacity: 0.5 }} />}
            {name}
            {row.count > 0 && <span className="tabular-nums text-(--reader-text-dim)">{row.count.toLocaleString()}</span>}
          </button>
        </li>;
      })}
    </ul>;
  };

  const status = !editable ? 'Sealed' : saving === 'saving' ? 'Saving…' : saving === 'failed' ? 'Not saved' : '';
  // One set of controls, at the bar's end: they stay put while the kinds swipe beside them.
  const controls = <div className="flex shrink-0 items-center">
    <span role="status" title={editable ? undefined : sealedNote} data-testid={editable ? 'create-mode-saving' : 'create-mode-sealed'} data-saving={editable ? saving : undefined}
      className={`${status ? 'ms-2 me-1' : ''} text-xs ${saving === 'failed' ? 'text-(--reader-warning-pale)' : 'text-(--reader-text-dim)'}`}>{status}</span>
    <button type="button" aria-pressed={shown} aria-label="Show tags" title={shown ? 'Hide tags' : 'Show tags'} data-testid="create-mode-show-tags"
      onClick={() => onLight(shown ? 'off' : 'all')} className={iconButton}>
      {shown ? <Eye className="h-[18px] w-[18px]" aria-hidden /> : <EyeOff className="h-[18px] w-[18px]" aria-hidden />}
    </button>
    <SEIPopover modal={false} open={menu} onOpenChange={setMenu}>
      <SEIPopoverTrigger aria-label="Chapter options" title="Chapter options" data-testid="create-mode-menu" className={iconButton}>
        <MoreHorizontal className="h-5 w-5" aria-hidden />
      </SEIPopoverTrigger>
      <SEIPopoverContent side="bottom" align="end" sideOffset={6} collisionPadding={12} variant="dark" className={pickerSurface} data-testid="create-mode-options">
        <SEIPopoverTitle className={pickerHeading}>{editable ? 'Select words to edit them or add media.' : sealedNote ?? 'This chapter is sealed.'}</SEIPopoverTitle>
        {tagging && <button type="button" onClick={tagging.onTag} disabled={busy || tagging.disabled} aria-busy={tagging.busy === 'all' || undefined}
          data-testid="create-mode-tag" className={`${pickerRow} disabled:opacity-50`}>
          {tagging.busy === 'all' ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none text-(--reader-accent-soft)" aria-hidden /> : <Sparkles className="h-4 w-4 shrink-0 text-(--reader-accent-soft)" aria-hidden />}
          <span className="min-w-0 flex-1">{tagging.busy === 'all' ? 'Reading the chapter…' : account.status === 'untagged' ? 'Tag this chapter' : 'Tag this chapter again'}</span>
          {tagging.cost}
        </button>}
        {tagging?.onTagMedia && <button type="button" onClick={tagging.onTagMedia} disabled={busy || tagging.disabled} aria-busy={tagging.busy === 'media' || undefined}
          data-testid="create-mode-tag-media" className={`${pickerRow} disabled:opacity-50`}>
          {tagging.busy === 'media' ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none text-(--reader-accent-soft)" aria-hidden /> : <Sparkles className="h-4 w-4 shrink-0 text-(--reader-accent-soft)" aria-hidden />}
          <span className="min-w-0 flex-1">{tagging.busy === 'media' ? 'Reading its media…' : 'Tag media again'}</span>
          {tagging.cost}
        </button>}
        {tagging?.problem && <p role="alert" className="px-3 pb-2 text-xs text-(--reader-warning-pale)">{tagging.problem}</p>}
        <details className="group text-xs text-(--reader-text-dim)" data-testid="create-mode-record">
          <summary className={`${pickerRow} cursor-pointer list-none text-sm text-(--reader-text)`}>Tagger record</summary>
          <div className="space-y-1 px-3 pb-2.5">
            <p>{account.headline}</p>
            {account.notes && <p>{account.notes}</p>}
            {account.problem && <p className="text-(--reader-warning-pale)">{account.problem}</p>}
            {account.problems.length > 0 && <ul className="list-disc space-y-1 ps-4">{account.problems.map((entry, index) => <li key={index}>{entry}</li>)}</ul>}
          </div>
        </details>
      </SEIPopoverContent>
    </SEIPopover>
  </div>;

  return <>
  <section className="create-tag-bar sticky z-20 mb-4 rounded-[22px] border border-(--reader-light)/8 bg-(--reader-surface)/90 px-1 font-sans text-sm backdrop-blur"
    aria-label="Create mode: the chapter's tags" data-testid="create-mode-panel" data-lit={lit}>
    <div className="flex items-center">
      {/* Every kind in one row: it swipes sideways inside the bar where the page is too narrow for all of them. */}
      <div className="create-tag-kinds flex min-w-0 flex-1 items-center overflow-x-auto overscroll-x-contain pe-5" data-testid="create-tags">
        {legend('media')}
        <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-(--reader-light)/12" />
        {legend('info')}
      </div>
      {controls}
    </div>
    {/* The kind lit alone says what it holds; the line opens without moving anything above it. */}
    <div className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-200 motion-safe:ease-out ${alone ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
      <div className="min-h-0 overflow-hidden">
        {alone && <p className="line-clamp-2 px-3 pb-2.5 text-xs leading-relaxed text-(--reader-text-soft)" data-testid="create-tag-said">
          <span className="font-medium text-(--reader-light)">{CREATE_TAG_KINDS[alone.kind].label}</span> · {alone.said}
        </p>}
      </div>
    </div>
    {/* A media kind lit alone: its group read again on its own, the sound tags only. */}
    {mediaAction && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 pb-2">
      <button type="button" onClick={mediaAction.onTagMedia} disabled={busy || mediaAction.disabled} aria-busy={mediaAction.busy === 'media' || undefined}
        data-testid="create-tag-media-inline"
        className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-(--reader-light)/12 px-4 text-xs font-medium text-(--reader-text) hover:bg-(--reader-light)/8 disabled:opacity-50 ${controlFeedback}`}>
        {mediaAction.busy === 'media' ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none text-(--reader-accent-soft)" aria-hidden /> : <Sparkles className="h-4 w-4 text-(--reader-accent-soft)" aria-hidden />}
        {mediaAction.busy === 'media' ? 'Reading its media…' : 'Tag media again'}
        {mediaAction.busy !== 'media' && mediaAction.cost}
      </button>
      <span className="text-xs text-(--reader-text-dim)">Sound only: everything else stays as it is.</span>
    </div>}
    {mediaAction?.problem && <p role="alert" className="px-3 pb-2 text-xs text-(--reader-warning-pale)">{mediaAction.problem}</p>}
  </section>
  {/* What the page has to say stays at the chapter's top; only the bar follows the reader down. */}
  {children && <div className="mb-6 space-y-3 font-sans text-sm">{children}</div>}
  </>;
}
