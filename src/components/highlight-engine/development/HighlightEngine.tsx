import { useId, useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { replacePassage, type PassageEdit, type PassageSelection, type TextHighlightBlock } from '../shared/selection';
import type { PassageAction } from '../shared/actions';
import type { TextHighlightOverlay } from '../shared/overlay';
import { useSelectionTracker } from './useSelectionTracker';
import { SelectionHighlight } from './SelectionHighlight';
import { InlineEditor } from './InlineEditor';
import { ActionBar } from './ActionBar';
import { UndoNotice } from './UndoNotice';
import { OverlayLayer } from './OverlayLayer';
import { SelectionHandles } from './SelectionHandles';

export interface HighlightEngineProps {
  blocks: readonly TextHighlightBlock[];
  onBlocksChange: (blocks: TextHighlightBlock[], edit: PassageEdit) => void;
  onSelectionChange?: (selection: PassageSelection | null) => void;
  actions?: readonly PassageAction[];
  /** Remove mode's host actions (e.g. "Remove cue here"). Undo and Delete Passage are always there while the text is editable. */
  removeActions?: readonly PassageAction[];
  renderBlockText?: (block: TextHighlightBlock) => ReactNode;
  /** False once a host's text is fixed (for example a sealed chapter): no Edit, Delete, or Undo. Defaults to true. */
  editable?: boolean;
  /** Tints behind the prose and quiet numbers beside it (for example an Audio overlay). Absent means no overlay work at all. */
  overlay?: TextHighlightOverlay;
  /** A portrait pin was pressed (its id, and its element to anchor a picker on). With this, portraits are buttons. */
  onPinPress?: (id: string, element: HTMLElement) => void;
  /** The prose's language, used to find word edges (the word under a right-click). */
  locale?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Highlight Engine: puts the named parts together over the host's
 * paragraphs — Selection Tracker, Selection Highlight, Inline Editor, Action
 * Bar (Add and Remove), Undo Notice and Overlay Layer — and owns the edit and
 * undo records it reports.
 */
export function HighlightEngine({
  blocks, onBlocksChange, onSelectionChange, actions = [], removeActions = [], renderBlockText, editable = true, overlay, onPinPress, locale,
  className = '', style,
}: HighlightEngineProps) {
  const tracker = useSelectionTracker(blocks, onSelectionChange, { removable: editable, locale });
  const { rootRef, controlsRef, editorRef, selection, sourceText, editing, actionOpen, rectangles, clear } = tracker;
  const [replacement, setReplacement] = useState('');
  const [undo, setUndo] = useState<PassageEdit | null>(null);
  const instructionsId = useId();
  const validUndo = editable && undo && blocks.some(block => block.id === undo.after.id && block.text === undo.after.text) ? undo : null;

  useLayoutEffect(() => { if (undo && !validUndo) setUndo(null); }, [undo, validUndo]);
  // Text that becomes fixed mid-edit cannot keep an unsaveable draft open.
  useLayoutEffect(() => { if (!editable && editing) clear(); }, [editable, editing, clear]);

  const commit = (operation: 'replace' | 'delete') => {
    if (!editable || !selection || (operation === 'replace' && replacement === '')) return;
    const before = blocks.find(block => block.id === selection.blockId);
    if (!before || before.text !== sourceText) { clear(); return; }
    const after = replacePassage(before, selection, operation === 'delete' ? '' : replacement);
    if (!after) { clear(); return; }
    const edit = { operation, selection, before, after };
    setUndo(previous => operation === 'delete' ? edit : previous?.after.id === before.id ? null : previous);
    onBlocksChange(blocks.map(block => block.id === after.id ? after : block), edit);
    tracker.focusBlock();
    clear();
  };
  const restore = () => {
    if (!validUndo) return;
    onBlocksChange(blocks.map(block => block.id === validUndo.before.id ? { ...block, text: validUndo.before.text } : block),
      { operation: 'undo', selection: validUndo.selection, before: validUndo.after, after: validUndo.before });
    setUndo(null);
    clear();
    rootRef.current?.focus({ preventScroll: true });
  };
  const menuSelection = selection ?? tracker.pendingSelection;
  const container = rootRef.current?.ownerDocument.body;

  return <div ref={rootRef} className={`sen-text-highlight sen-text-highlight-root ${className}`} style={style} tabIndex={-1}
    data-selection-mode={editable ? 'owned' : 'native'}>
    {editable && <span id={instructionsId} className="sen-selection-instructions">Hold a word, then tap Select text. With a mouse, drag to select. With a keyboard, press Enter to select a word, Shift and arrow keys to extend, then Tab for actions. Escape clears the selection.</span>}
    {editable && <span role="status" className="sen-selection-instructions">{selection && !tracker.dragging ? `Selected: ${selection.selectedText}` : ''}</span>}
    <OverlayLayer overlay={overlay} blocks={blocks} onPinPress={onPinPress} />
    {selection && !editing && <SelectionHighlight rectangles={rectangles} />}
    {blocks.map(block => <p key={block.id} data-sen-text-block={block.id} tabIndex={editable ? 0 : -1} aria-describedby={editable ? instructionsId : undefined}>
      {editing && selection?.blockId === block.id ? <>
        {block.text.slice(0, selection.startOffset)}
        <InlineEditor editorRef={editorRef} initialText={selection.selectedText} onInput={setReplacement} />
        {block.text.slice(selection.endOffset)}
      </> : renderBlockText?.(block) ?? block.text}
    </p>)}
    {validUndo && container && <UndoNotice container={container} style={style} onUndo={restore} />}
    {editable && selection && !editing && !actionOpen && tracker.handles && container && <SelectionHandles container={container}
      handlesRef={tracker.handlesRef} points={tracker.handles} selection={selection} length={sourceText?.length ?? 0} style={style} />}
    {menuSelection && container && !tracker.dragging && <ActionBar key={tracker.pendingSelection ? 'gate' : 'actions'} container={container} controlsRef={controlsRef} selection={menuSelection} rectangles={rectangles}
      actions={actions} mode={tracker.mode} removeActions={removeActions} canUndo={!!validUndo} focusControls={tracker.focusControls}
      editable={editable} editing={editing} actionOpen={actionOpen} replacement={replacement} style={style}
      onSelectText={tracker.pendingSelection ? tracker.confirmSelection : undefined}
      onModeChange={tracker.setMode} onUndo={restore}
      onEdit={() => { setReplacement(menuSelection.selectedText); tracker.beginEdit(); }}
      onCommit={commit} onPanelOpen={tracker.beginAction} onClose={clear} />}
  </div>;
}
