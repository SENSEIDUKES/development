import { Check, UserX } from 'lucide-react';
import { SEIPopover, SEIPopoverContent, SEIPopoverTitle, SEIPopoverTrigger } from '@seihouse/ui';
import { pickerHeading, pickerList, pickerRow, pickerSelected, pickerSurface } from './readerPicker';
import type { SpeakerOption } from './speakerPortraits';

/**
 * Create mode's speaker picker (SENSEI, 2026-12-05): press a line's portrait
 * and choose who speaks it. It opens beside the portrait, each choice with the
 * face the Codex shows for them, the line's speaker ticked. "Nobody" takes
 * the speaker off a line that is not speech (a sign, a remembered phrase).
 */
export function SpeakerPicker({ at, line, options, chosen, onChoose, onClear, onClose }: {
  /** The pressed portrait's place inside the nearest positioned box. */
  at: { left: number; top: number; size: number };
  /** The line's words. */
  line: string;
  options: readonly SpeakerOption[];
  /** The card key of whoever speaks the line now. */
  chosen?: string;
  onChoose: (option: SpeakerOption) => void;
  /** Takes the speaker off the line; absent on a line with none. */
  onClear?: () => void;
  onClose: () => void;
}) {
  return <SEIPopover open onOpenChange={open => { if (!open) onClose(); }}>
    {/* The picker hangs from where the portrait is: an unseen anchor in its place, so it scrolls with the page. */}
    <SEIPopoverTrigger tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute opacity-0"
      style={{ left: at.left, top: at.top, width: at.size, height: at.size }} />
    <SEIPopoverContent side="bottom" align="start" sideOffset={8} collisionPadding={12} variant="dark" className={pickerSurface} data-testid="speaker-picker">
      <SEIPopoverTitle className={pickerHeading}>Who says <span className="text-(--reader-text)">{line.length > 60 ? `${line.slice(0, 57)}…` : line}</span></SEIPopoverTitle>
      <ul className={pickerList}>
        {options.map(option => {
          const selected = option.key === chosen;
          return <li key={option.key}>
            <button type="button" aria-pressed={selected} onClick={() => onChoose(option)} data-speaker-key={option.key}
              className={`${pickerRow} ${selected ? pickerSelected : ''}`}>
              <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full text-xs font-semibold text-white" style={{ background: option.tone }}>
                {option.picture ? <img src={option.picture} alt="" className="h-full w-full object-cover object-[50%_20%]" /> : option.initial}
              </span>
              <span className="min-w-0 flex-1 truncate">{option.name}</span>
              {option.mainCharacter && <span className="shrink-0 text-[11px] text-(--reader-text-dim)">Main</span>}
              {selected && <Check className="h-4 w-4 shrink-0 text-(--reader-accent-soft)" aria-hidden />}
            </button>
          </li>;
        })}
        {onClear && <li>
          <button type="button" onClick={onClear} data-testid="speaker-picker-clear" className={`${pickerRow} text-(--reader-text-dim)`}>
            <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-dashed border-(--reader-light)/30"><UserX className="h-3.5 w-3.5" /></span>
            <span className="min-w-0 flex-1">Nobody: this is not speech</span>
          </button>
        </li>}
      </ul>
    </SEIPopoverContent>
  </SEIPopover>;
}
