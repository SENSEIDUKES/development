import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useOptionalReaderMixer } from '@seihouse/audio-player';
import { soundCueVolume } from '@seihouse/sen/inline-audio';
import { ReaderAudioNote } from './ReaderAudioNote';
import { useSoundtrackChanges } from './useSoundtrackChanges';
import { useReaderDocumentScrollbar } from './useReaderDocumentScrollbar';
import { resolveSpokenSoundCue, type SpokenCueTarget, type SpokenSoundCueResult, type TextHighlightBlock } from '@seihouse/sen/highlight-engine';
import { resolvePlayableSoundCue, soundVocabulary, type SceneAudioTrack, type SoundCueAttachment } from '@seihouse/sen/audio';
import { getSenTextDirection } from '@seihouse/sen/contracts';
import {
  DEFAULT_READER_FONTS,
  READ_ALOUD_SCRIPT_VERSION,
  applyReaderStatePatch,
  createClipSpeechEngine,
  createWebSpeechEngine,
  createReaderStoryState,
  readReaderHighlightSettings,
  readReaderTextSettings,
  readSoundtrackChoice,
  resolveReaderOpeningChapter,
  setReaderChapterRead,
  resolveReaderText,
  useReadAloud,
  writeReaderHighlightSettings,
  writeReaderTextSettings,
  writeSoundtrackChoice,
  type ReadAloudLine,
  type ReadAloudScript,
  type ReadAloudVoicePicks,
  type ReaderFonts,
  type ReaderHighlightSettings,
  type ReaderPreferenceStorage,
  type ReaderStateRepository,
  type ReaderStoryState,
  type ReaderTextSettings,
  type SoundtrackChoice,
} from '@seihouse/sen/reader-runtime';
import { chapterReadAloudBlocks, chapterReadAloudScript } from '../shared/chapterReadAloud';
import { chapterTitleText } from '../../../narrative/chapterTitle';
import { harnessStoryMode, nextArcStep } from '../shared/arcState';
import { pendingChapterDirection } from '../shared/chapterDirection';
import { chapterRewriteGap, latestStoryChapter } from '../shared/chapterRewrite';
import { type CodexPictureMaker, type CodexPictures } from '../shared/storyCodex';
import { storyCodexOf } from '../shared/storyKnowledge';
import { codexNameCards, codexNameHighlighter, type CodexNameCard } from '../shared/codexNames';
import { BlueprintArcPage } from './BlueprintArcPage';
import { ChapterAuthoring, type ChapterAuthoringHandle } from './ChapterAuthoring';
import type { CreateTagLit } from './createTags';
import { ChapterRewrite } from './ChapterRewrite';
import { FatePage } from './FatePage';
import { ProseChapterBody } from './ProseChapterBody';
import { ReaderBottomBar } from './ReaderBottomBar';
import type { ReaderChapter, ReaderChapterBody, ReaderCodexNames } from './readerChapterBody';
import type { CodexCardManifest } from './codexCardParts';
import { ReaderNameCard } from './ReaderNameCard';
import { useCodexManifest } from './useCodexManifest';
import { ReaderPanel } from './ReaderPanel';
import { ReaderSettingsSheet, type ReaderDeviceNarration } from './ReaderSettingsSheet';
import { ReaderTopBar } from './ReaderTopBar';
import { StoryCodex } from './StoryCodex';
import { useFollowNarration, type NarrationHighlight } from './useFollowNarration';
import { useNextChapterWriter } from './useNextChapterWriter';
import { readingScene, useReaderSoundtrack } from './useReaderSoundtrack';
import { useChapterFinished } from './useChapterFinished';
import './reader-frame.css';
import type { HarnessGenerationController } from '../shared/controller';
import type { HarnessChapter, HarnessWorkspaceState } from '../../../narrative/generation';
import './reader-colors.css';

/** What the host's writing screen shows. */
export interface HarnessReaderWriting {
  /** True while the next chapter is being written. */
  active: boolean;
  /** The chapter being written. It keeps its number while the screen closes. */
  chapterNumber: number;
}

/** Optional host tools can coordinate playback without importing a host's helper into SEN. */
export interface ReaderHostTools {
  chapterId: string;
  busy: boolean;
  interruptPlayback(): (resume: boolean) => void;
  /** Create mode's tools, only while Create mode is open on the newest chapter. */
  createMode?: { sounds: ReaderSoundAuthoring };
  /** Opens a chapter of this story by its number; false when the story has no such chapter. */
  openChapter?(chapterNumber: number): boolean;
}

/**
 * Sound Cues asked for in words (a voice or a typed request) rather than by
 * highlighting: the same record Create mode places, on the same chapter.
 */
export interface ReaderSoundAuthoring {
  chapterNumber: number;
  /** The story's sound words, the only sounds a cue may name. */
  soundWords: readonly string[];
  /** The cue a request makes on the chapter as it is now, with what Listen is reading. */
  resolve(sound: string, target: SpokenCueTarget): SpokenSoundCueResult;
  /** Saves a resolved cue on the chapter, with everything else on it unchanged. */
  place(cue: SoundCueAttachment): Promise<void>;
}

/**
 * What is open over the chapter. One at a time, so opening one closes the
 * others, and the chapter itself never leaves:
 * - a **panel** (Fate, the Codex, Reader Settings) leaves it visible and
 *   scrollable beside or under it, so the reader can look back at what they
 *   just read (or watch their text settings change it, or check the Codex
 *   against the passage it points at);
 * - a **page** (an arc's goals) takes the screen; the chapter waits
 *   underneath, and the reader comes back to their place.
 */
export type ReaderLayer =
  | { kind: 'panel'; id: 'fate'; focusDirection?: boolean }
  | { kind: 'panel'; id: 'codex' }
  | { kind: 'panel'; id: 'settings'; section?: 'audio' | 'narration' }
  | { kind: 'page'; id: 'arc' };

const navButton = 'min-h-11 rounded-full border px-4 text-sm disabled:cursor-not-allowed disabled:opacity-40';

/** How many lines after the one being read the host is told about, to make their voices ahead. */
const CLIPS_AHEAD = 4;

const NO_SCRIPT: ReadAloudScript = { version: READ_ALOUD_SCRIPT_VERSION, lines: [] };

/** The engine blocks of one chapter, under the ids its Sound Cues and speaker records use. */
const chapterBlocks = (chapter: ReaderChapter): TextHighlightBlock[] => chapterReadAloudBlocks(chapter);

/**
 * The first line to read when the reader taps Listen: the chapter title while
 * it is on screen, otherwise the first paragraph still in view. `top` is where
 * the visible area begins, below the top bar.
 */
function lineWhereTheReaderIs(script: ReadAloudScript, article: HTMLElement | null, top = 0): number {
  if (!article || typeof article.getBoundingClientRect !== 'function') return 0;
  const title = article.querySelector<HTMLElement>('[data-read-aloud-title]');
  if (!title || title.getBoundingClientRect().bottom > top) return 0;
  for (const block of article.querySelectorAll<HTMLElement>('[data-sen-text-block]')) {
    if (block.getBoundingClientRect().bottom <= top) continue;
    const index = script.lines.findIndex(line => line.blockId === block.getAttribute('data-sen-text-block'));
    if (index >= 0) return index;
  }
  return 0;
}

/**
 * The Reader for a HARNESS story: a frame around a swappable chapter body.
 * The frame fills the screen: the top bar (Back, the story and chapter, which
 * open the chapter list, and Reader Settings) and the bottom bar (Listen,
 * Codex, the chapter arrows with Fate between them) run edge to edge, and on a
 * wide screen the chapter grows with it, so it never sits small in the middle.
 * A panel shrinks the frame beside it. What opens over the chapter (`ReaderLayer`:
 * the Fate, Codex and Reader Settings panels; an arc's goals as a page). The chapter
 * never leaves the page for them, so the reader keeps their place; the body shows the
 * chapter on screen (`chapterBody`, prose by default: the paragraphs on the
 * Highlight Engine, read-only, with Sound Cues as the only active layer).
 * Listen reads the chapter aloud in three voices with the spoken sentence lit,
 * and Reader Settings sets its text: font, title font, size, line spacing and
 * weight, from the host's fonts. At the newest chapter, Next writes the next
 * one; the Fate page is one tap away. In Fate Survival every chapter goes
 * through Fate: at the newest chapter Fate opens once the reader reaches its
 * last paragraph, and Next waits until Fate has the next chapter's direction.
 * With the host's reader mixer, the story's soundtrack (the reader's
 * atmosphere and the chapter's Sound Cues) plays through the SEIHouse audio
 * player: a story audio note mutes it, and Reader Settings holds Audio and
 * Narration. At the end of the newest chapter, until the next one is written,
 * the reader may have it written again. The Codex shows what the story's record
 * knows, and each fact in it moves the chapter to its passage. Mind Palace is
 * not part of it.
 */
/** A generation action whose Energy price the host shows on its button. */
export type ReaderGenerationCost = 'chapter' | 'tag' | 'picture';

export function HarnessReaderSession({
  state, storyId, onClose, controller, readerStateRepository, onGenerateNextChapter, onRewriteChapter, onPlanArc, renderWriting, renderWriteAside, startOnOpen = false,
  readerPreferences, readAloudVoices, readAloudClip, deviceNarration, soundscapes, readerFonts = DEFAULT_READER_FONTS, chapterBody: ChapterBody = ProseChapterBody, companion, codexPictures, renderHostTools,
  creator = true, openAtChapter, openInCreate = false, onTagChapter, onTagChapterMedia, renderCost,
}: {
  state: HarnessWorkspaceState; storyId: string; onClose: () => void; controller: HarnessGenerationController;
  /**
   * Writes the story's next chapter with the host's model: from Next at the
   * newest chapter, and from the Fate page. Absent when the host cannot generate here.
   */
  onGenerateNextChapter?: () => Promise<void>;
  /**
   * Writes the newest chapter again with the host's model, with the reader's
   * optional note on what to change. Offered at the end of the newest chapter
   * only, until the next one is written. Absent when the host cannot generate here.
   */
  onRewriteChapter?: (note?: string) => Promise<void>;
  /**
   * Plans the goals of the arc the next chapter begins, with the host's model.
   * When a new arc begins, the World Blueprint's goal section reappears for
   * the reader to review them before its first chapter.
   */
  onPlanArc?: () => Promise<void>;
  /** Host-owned durable Reader state. Without it, the reading place lasts for this session only. */
  readerStateRepository?: ReaderStateRepository;
  /**
   * The host's screen while a chapter is being written (for example the
   * Library's Aura Veil). It is rendered on every pass so it can animate in
   * and out. Without it, the Next button says the chapter is being written.
   */
  renderWriting?: (writing: HarnessReaderWriting) => ReactNode;
  /**
   * Shown beside the button that writes the next chapter, such as the host's
   * price for a chapter. `chaptersWritten` counts the story's chapters, so a
   * host can mark each new one as it arrives.
   */
  renderWriteAside?: (chaptersWritten: number) => ReactNode;
  /**
   * Begins a story that has no chapters yet as soon as the Reader opens:
   * Chapter 1 is written (Regular Reader) or its direction is asked for
   * first (Fate Survival). The host sets it from Start Story; it runs once.
   */
  startOnOpen?: boolean;
  /** Host-owned storage for the reader's device preferences (narration voices and speed). */
  readerPreferences?: ReaderPreferenceStorage;
  /** The host's preferred narration voices, by story language and role. SEN prefers none. */
  readAloudVoices?: ReadAloudVoicePicks;
  /** The host's saved voice clip for a spoken line of a chapter, as an address to play; without one the device reads the line. */
  readAloudClip?: (chapterId: string, line: ReadAloudLine, upcoming: readonly ReadAloudLine[]) => string | Promise<string | undefined> | undefined;
  /** The host's own narration voice, when it has one: its switch in Reader Settings' Narration. */
  deviceNarration?: ReaderDeviceNarration;
  /**
   * The host's soundscapes: the Reader's own music before the story has a
   * chapter to take its pieces from (Chapter 1 being written). Without them,
   * the Reader is silent until then.
   */
  soundscapes?: readonly SceneAudioTrack[];
  /**
   * The fonts Reader Settings offers for chapter text and titles, first ones
   * first; the host loads their faces. Without them, SEN's own serif, sans and
   * display fonts.
   */
  readerFonts?: ReaderFonts;
  /** How a chapter is shown inside the frame. Prose by default; any body keeps the marks `ReaderChapterBodyProps` names. */
  chapterBody?: ReaderChapterBody;
  /** The host's companion in the top bar, beside Reader Settings (the Library puts its Familiar there). */
  companion?: ReactNode;
  /** Mount host-owned contextual tools alongside the Reader, using its actual playback lifecycle. */
  renderHostTools?: (tools: ReaderHostTools) => ReactNode;
  /** The host's pictures for this story's Codex cards, with Manifest. Without them, cards show their aura. */
  /** The host's picture maker. The Reader writes a card's look first when it has none, so the host only pictures a written look. */
  codexPictures?: CodexPictureMaker;
  /**
   * Whether the person reading is in control of the novel. The creator's Reader
   * keeps Fate and Create together in its rightmost action; anyone else's
   * Reader has Fate alone: no Create mode and no Rewrite. The host decides who
   * is the creator. Defaults to the creator, so a host that owns every story
   * keeps both.
   */
  creator?: boolean;
  /**
   * Opens at this chapter instead of where the reader left off, when the story has it (a chapter
   * opened from Create, or chosen on World Info's chapter map). It becomes the reader's place,
   * with or without durable storage.
   */
  openAtChapter?: number;
  /** Opens in Create mode, the chapter's tags lit (a chapter opened from the world's Chapters in Create). */
  openInCreate?: boolean;
  /**
   * Tags a chapter again with the host's tagger, from Create mode. Absent when
   * the host cannot tag here; Create mode then shows the tags without Tag this chapter.
   */
  onTagChapter?: (chapterId: string) => Promise<void>;
  /**
   * Reads a chapter's media again on its own (Tag media again): its sound
   * replaced, every other tag and the Codex untouched. Its own capability, so a
   * host that has not taken it up never offers it; with only `onTagChapter`
   * the Reader offers the whole read alone.
   */
  onTagChapterMedia?: (chapterId: string) => Promise<void>;
  /**
   * The host's Energy price for a generation action, shown on its button: a
   * chapter (Rewrite, Fate's Write, Accept and write), tagging a chapter with
   * the tagger (never tagging by hand, which is free), or a Codex picture.
   * Without it, no price is shown. Write at the chapter's end keeps `renderWriteAside`.
   */
  renderCost?: (action: ReaderGenerationCost) => ReactNode;
}) {
  const story = state.stories.find(entry => entry.id === storyId);
  const chapters = useMemo(() => state.chapters
    .filter(chapter => chapter.storyId === storyId)
    .sort((left, right) => left.chapterNumber - right.chapterNumber), [state.chapters, storyId]);
  // The story's Codex entries, so Create mode's tags read by the names the Codex knows.
  const entries = useMemo(() => state.codexEntries.filter(entry => entry.storyId === storyId), [state.codexEntries, storyId]);
  const [readerState, setReaderState] = useState<ReaderStoryState>();
  const [selectedChapter, setSelectedChapter] = useState(1);
  useReaderDocumentScrollbar();
  const [layer, setLayer] = useState<ReaderLayer>();
  const closeLayer = useCallback(() => setLayer(undefined), []);
  /** A paragraph to bring into view once its chapter is on screen: the passage a Codex fact came from. */
  const [passageTarget, setPassageTarget] = useState<string>();
  /** Counts the Codex's trips to a passage; each one lowers its sheet so the chapter shows. */
  const [codexPeek, setCodexPeek] = useState(0);
  const writer = useNextChapterWriter(controller, storyId, onGenerateNextChapter, onRewriteChapter);
  const [storageError, setStorageError] = useState('');
  const readerStateRef = useRef<ReaderStoryState | undefined>(undefined);
  const persistEnabled = useRef(Boolean(readerStateRepository));
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const topRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  // The chapter's own navigation, held as state so the soundtrack sees it whenever it appears.
  const [chapterEnd, setChapterEnd] = useState<HTMLElement | null>(null);
  const openSettings = useCallback((section?: 'audio' | 'narration') => setLayer({ kind: 'panel', id: 'settings', section }), []);
  // The reader's text settings: kept on the device, applied by the chapter body.
  const [textSettings, setTextSettings] = useState<ReaderTextSettings>(() => readReaderTextSettings(readerPreferences));
  const changeText = useCallback((next: ReaderTextSettings) => {
    setTextSettings(next);
    writeReaderTextSettings(readerPreferences, next);
  }, [readerPreferences]);
  const text = useMemo(() => resolveReaderText(textSettings, readerFonts), [textSettings, readerFonts]);
  // Whether the Codex's names glow in the chapter, and how: kept on the device.
  const [highlightSettings, setHighlightSettings] = useState<ReaderHighlightSettings>(() => readReaderHighlightSettings(readerPreferences));
  const changeHighlights = useCallback((next: ReaderHighlightSettings) => {
    setHighlightSettings(next);
    writeReaderHighlightSettings(readerPreferences, next);
  }, [readerPreferences]);
  const chaptersRef = useRef(chapters);
  chaptersRef.current = chapters;

  // Load once per story: the Reader opens where the reader left off.
  useEffect(() => {
    let active = true;
    const open = (saved: ReaderStoryState | undefined) => {
      if (!active) return;
      const initial = saved ?? createReaderStoryState(storyId);
      readerStateRef.current = initial;
      setReaderState(initial);
      const numbers = chaptersRef.current.map(chapter => chapter.chapterNumber);
      const chosen = openAtChapter !== undefined && numbers.includes(openAtChapter);
      setSelectedChapter(chosen ? openAtChapter : resolveReaderOpeningChapter(initial, numbers));
      // A chosen chapter becomes the reader's place.
      if (chosen && initial.lastReadChapter !== openAtChapter) keepReaderState(applyReaderStatePatch(initial, { lastReadChapter: openAtChapter }));
    };
    if (!readerStateRepository) { open(undefined); return () => { active = false; }; }
    readerStateRepository.load(storyId).then(open, () => {
      persistEnabled.current = false;
      setStorageError('Your saved reading place could not be loaded. You can keep reading, but changes in this visit will not be saved.');
      open(undefined);
    });
    return () => { active = false; };
    // The opening chapter is read once, as the story opens; keepReaderState is stable for a repository.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId, readerStateRepository]);

  const keepReaderState = useCallback((next: ReaderStoryState) => {
    readerStateRef.current = next;
    setReaderState(next);
    if (!readerStateRepository || !persistEnabled.current) return;
    // Serialized so an older place can never land after a newer one.
    saveQueue.current = saveQueue.current.then(() => readerStateRepository.save(next)).then(
      () => setStorageError(''),
      () => setStorageError('Your reading place could not be saved. It will be retried when you turn the page.'),
    );
  }, [readerStateRepository]);

  const openChapter = useCallback((chapterNumber: number) => {
    // Create mode stays on from chapter to chapter, so an author goes through the chapters' tags one after another.
    setSelectedChapter(chapterNumber);
    topRef.current?.scrollIntoView?.({ block: 'start' });
    const current = readerStateRef.current;
    if (!current) return;
    keepReaderState(applyReaderStatePatch(current, { lastReadChapter: chapterNumber }));
  }, [keepReaderState]);

  const upcoming = story?.head.nextChapterNumber ?? 1;
  // A page takes the screen, so the reader's place is kept and given back when it closes.
  const placeBeforePage = useRef(0);
  const openPage = (id: 'arc') => {
    if (layer?.kind !== 'page') placeBeforePage.current = window.scrollY;
    setLayer({ kind: 'page', id });
  };
  const openFate = (focusDirection = false) => { writer.reset(); setLayer({ kind: 'panel', id: 'fate', focusDirection }); };
  const openArc = () => { writer.reset(); openPage('arc'); };
  const openCodex = () => setLayer({ kind: 'panel', id: 'codex' });
  // Reading another chapter from a page or panel opens it at its top, not at the old place.
  const readChapter = (chapterNumber: number) => { placeBeforePage.current = 0; setLayer(undefined); openChapter(chapterNumber); };
  // The Codex stays open while the chapter behind it moves to a fact's passage, so the two can be read together.
  const revealChapter = (chapterNumber: number) => {
    if (chapterNumber !== chapter?.chapterNumber) openChapter(chapterNumber);
    setCodexPeek(count => count + 1);
  };
  const revealPassage = (chapterNumber: number, blockId: string) => {
    revealChapter(chapterNumber);
    setPassageTarget(blockId);
  };
  const pageOpen = layer?.kind === 'page';
  // Create mode: the reader authors the chapter on screen in place. It closes when another chapter opens.
  const [creating, setCreating] = useState(openInCreate && creator);
  // What Create mode lights outlives its page: from chapter to chapter, and through a chapter tagged again.
  const [createLit, setCreateLit] = useState<CreateTagLit>('all');
  // Create mode's page, for Sound Cues asked for in words: they read and join it, never a separate save.
  const authoringHandle = useRef<ChapterAuthoringHandle>(null);
  useLayoutEffect(() => {
    if (!pageOpen) return undefined;
    window.scrollTo?.({ top: 0 });
    return () => window.scrollTo?.({ top: placeBeforePage.current });
  }, [pageOpen]);
  // At the start of an arc, the next chapter waits for the arc's goals: planned, then reviewed in the World Blueprint.
  const arcStep = nextArcStep(state, storyId);
  // Next at the newest chapter. Regular Reader: write the next chapter (through
  // Rhythm, or the reader's one-chapter choice when they made one) and open it.
  // Fate Survival: the chapter waits on the reader's direction, so Next goes to
  // that step first. An ended story sends the reader to how it ended.
  const mode = harnessStoryMode(state.foundations.find(item => item.id === story?.activeFoundationRevisionId)?.input);
  const writeNext = async () => {
    const written = await writer.write();
    if (written) openChapter(written);
  };
  const continueAfterLatest: { label: string; run: () => void; busy?: boolean; writes?: boolean; direct?: boolean } | undefined = !story ? undefined
    : story.conclusion
      ? { label: 'See how the story ended', run: () => openFate() }
      : arcStep
        ? { label: `Arc ${arcStep.arcNumber} begins`, run: openArc }
        : mode === 'survival' && !pendingChapterDirection(story)
        ? { label: `Direct Chapter ${upcoming}`, run: () => openFate(true), direct: true }
        : onGenerateNextChapter
          ? { label: writer.writing ? `Writing Chapter ${upcoming}…` : `Write Chapter ${upcoming}`, run: () => void writeNext(), busy: writer.writing, writes: true }
          : undefined;

  // Start Story: the first chapter begins once, as soon as the Reader can begin it.
  // One already being written (begun as the story was made) is that start.
  const continueRef = useRef(continueAfterLatest);
  continueRef.current = continueAfterLatest;
  const started = useRef(false);
  const readyToStart = startOnOpen && Boolean(readerState) && chapters.length === 0 && Boolean(continueAfterLatest);
  useEffect(() => {
    if (!readyToStart || started.current) return;
    started.current = true;
    if (!writer.writing) continueRef.current?.run();
  }, [readyToStart, writer.writing]);
  // A chapter written while the reader waited opens when it is saved, wherever its write began.
  useEffect(() => {
    if (writer.written) openChapter(writer.written);
  }, [writer.written, openChapter]);

  // Read Aloud follows the chapter on screen: a panel leaves the chapter there, so
  // it reads on; a page or the writing screen in its place pauses it until the
  // chapter is back. The soundtrack plays on under all of them; only leaving the
  // Reader stops it.
  const chapter = chapters.find(entry => entry.chapterNumber === selectedChapter) ?? chapters.at(-1);
  // A chapter the Reader has shown counts as read: World Info's chapter map marks it, and reveals
  // what the story reached in it. However the reader got here (opening, a page turn, a jump).
  const shownChapter = chapter?.chapterNumber;
  useEffect(() => {
    const current = readerStateRef.current;
    if (shownChapter === undefined || !current || current.readChapters.includes(shownChapter)) return;
    keepReaderState(setReaderChapterRead(current, shownChapter, true));
  }, [shownChapter, readerState, keepReaderState]);
  const covered = pageOpen || writer.writing;
  const language = story?.originalLanguage ?? 'en';
  // The story's language sets the frame's direction: a right-to-left story reads, and is steered, right to left.
  const direction = getSenTextDirection(language);
  const blocks = useMemo(() => (chapter ? chapterBlocks(chapter) : []), [chapter]);
  // The names the chapter lights: every card the Codex holds as of this chapter, so a name glows
  // only once the story has met it, and nothing a later chapter brings is given away. Create mode
  // lights the chapter's tags instead.
  const namesLit = highlightSettings.names && !(creating && creator);
  const shownChapterNumber = chapter?.chapterNumber;
  const nameCards = useMemo((): CodexNameCard[] => {
    if (!namesLit || shownChapterNumber === undefined) return [];
    const reached = chapters.filter(entry => entry.chapterNumber <= shownChapterNumber);
    return codexNameCards(storyCodexOf(state, storyId, reached, { reachedOnly: reached.length < chapters.length }), entries);
  }, [namesLit, shownChapterNumber, chapters, state, storyId, entries]);
  // The card open over the chapter: whose it is, and the name it was opened from.
  const [openName, setOpenName] = useState<{ key: string; anchor: HTMLElement; byKeyboard: boolean }>();
  const closeName = useCallback(() => setOpenName(undefined), []);
  const nameStyle = highlightSettings.style;
  const codexNames = useMemo((): ReaderCodexNames | undefined => (nameCards.length ? {
    highlighter: codexNameHighlighter(nameCards), style: nameStyle,
    // The same name again closes its card.
    onOpen: (card, name, byKeyboard) => setOpenName(current => (current?.anchor === name ? undefined : { key: card.key, anchor: name, byKeyboard })),
  } : undefined), [nameCards, nameStyle]);
  // The card belongs to the chapter on screen: another chapter, a page or panel over it, or the writing screen closes it.
  useEffect(() => setOpenName(undefined), [chapter?.id, layer, writer.writing, namesLit]);
  // A card without a current look has it written first, from the story's own words, then pictured.
  const pictures = useMemo((): CodexPictures | undefined => codexPictures && {
    pictureOf: codexPictures.pictureOf,
    manifest: async card => codexPictures.manifest({ ...card, look: card.look ?? await controller.describeCodexLook(storyId, card.key) }),
  }, [codexPictures, controller, storyId]);
  const nameManifest = useCodexManifest(pictures);
  const mixer = useOptionalReaderMixer();
  // A spoken line the host has a saved clip for plays that clip; every other line is read by the device.
  // The host is also told the lines that follow, so a voice made on the device can be made ahead of the reader.
  const clipSource = useRef<{ chapterId?: string; clip?: typeof readAloudClip; lines?: () => readonly ReadAloudLine[] }>({});
  clipSource.current = { ...clipSource.current, chapterId: chapter?.id, clip: readAloudClip };
  const hasClips = Boolean(readAloudClip);
  const speech = useMemo(() => (hasClips ? createClipSpeechEngine(createWebSpeechEngine(), line => {
    const { chapterId, clip, lines } = clipSource.current;
    if (!chapterId || !clip) return undefined;
    const script = lines?.() ?? [];
    const at = script.indexOf(line);
    return clip(chapterId, line, at < 0 ? [] : script.slice(at + 1, at + 1 + CLIPS_AHEAD));
  }) : undefined), [hasClips]);
  const scriptRevision = useMemo(() => JSON.stringify([chapter?.paragraphs, chapter?.speakers, chapter?.soundCues]),
    [chapter?.paragraphs, chapter?.speakers, chapter?.soundCues]);
  const readAloud = useReadAloud({
    scriptKey: chapter?.id ?? 'no-chapter',
    scriptRevision,
    buildScript: () => (chapter ? chapterReadAloudScript(state, chapter) : NO_SCRIPT),
    language, preferences: readerPreferences, picks: readAloudVoices, engine: speech,
    suspended: covered,
    onSoundCue: cue => {
      const playable = resolvePlayableSoundCue(cue);
      if (playable.ok) mixer?.playCue(playable.publicUrl, { volume: soundCueVolume(cue.payload.energy) });
    },
    onStopSoundCues: () => mixer?.stopCues(),
  });
  clipSource.current.lines = () => readAloud.script().lines;
  const reading = readAloud.status === 'playing' || readAloud.status === 'paused';
  const spoken = reading ? readAloud.line : undefined;
  // One highlight per sentence: a voice change mid-sentence keeps the same light.
  const spokenBlock = spoken ? spoken.blockId ?? 'title' : undefined;
  const sentenceStart = spoken?.sentence.start;
  const sentenceEnd = spoken?.sentence.end;
  const highlight = useMemo((): NarrationHighlight | undefined => {
    if (!spokenBlock || sentenceStart === undefined || sentenceEnd === undefined) return undefined;
    if (spokenBlock === 'title') return 'title';
    const block = blocks.find(entry => entry.id === spokenBlock);
    return block && { blockId: block.id, startOffset: sentenceStart, endOffset: sentenceEnd, selectedText: block.text.slice(sentenceStart, sentenceEnd) };
  }, [blocks, spokenBlock, sentenceStart, sentenceEnd]);
  const follow = useFollowNarration({ article: articleRef, highlight, active: reading, player: playerRef, header: barRef });
  // The chapter's scene (its music and atmosphere), unless the reader chose their own.
  const [soundtrackChoice, setSoundtrackChoice] = useState<SoundtrackChoice>(() => readSoundtrackChoice(readerPreferences));
  const chooseSoundtrack = useCallback((choice: SoundtrackChoice) => {
    setSoundtrackChoice(choice);
    writeSoundtrackChoice(readerPreferences, choice);
  }, [readerPreferences]);
  const writerScene = useMemo(() => (chapter ? readingScene(chapters, chapter.chapterNumber) : undefined), [chapters, chapter]);
  const blockOrder = useMemo(() => blocks.map(block => block.id), [blocks]);
  const listening = useMemo(() => (spokenBlock && spokenBlock !== 'title' && sentenceStart !== undefined
    ? { blockId: spokenBlock, offset: sentenceStart, order: blockOrder } : undefined), [blockOrder, sentenceStart, spokenBlock]);
  // The reader's own opening and changes (Create mode) over the writer's scene, as the reader reaches them.
  const scene = useSoundtrackChanges({ chapter, scene: writerScene, article: articleRef, listening });
  // The chapter's soundscapes; before the story has a chapter, the newest one's or the host's.
  const loadout = chapter?.mediaLoadout ?? chapters.at(-1)?.mediaLoadout;
  const pieces = useMemo(() => loadout?.soundscapes.map(entry => entry.track) ?? soundscapes, [loadout, soundscapes]);
  useReaderSoundtrack({
    active: Boolean(story && readerState),
    chapterId: chapter?.id, soundCues: chapter?.soundCues, scene, pieces, atmospheres: loadout?.atmospheres, choice: soundtrackChoice,
    speaking: readAloud.status === 'playing', listenEnded: readAloud.status === 'ended',
    onSleep: readAloud.stop, chapterEnd,
  });
  // Fate Survival goes through Fate every chapter: at the newest one, Fate opens once the reader
  // reaches its last paragraph (scrolling to it, or Listen reading it), and Next waits for Fate.
  const survivalAtNewest = mode === 'survival' && Boolean(chapter) && chapter === chapters.at(-1) && !story?.conclusion
    && !(story && pendingChapterDirection(story));
  const finished = useChapterFinished({ article: articleRef, chapterEnd, chapterId: chapter?.id, watch: survivalAtNewest, listened: readAloud.status === 'ended' });
  const fateLocked = survivalAtNewest && !finished;
  const fateCalls = survivalAtNewest && finished && Boolean(continueAfterLatest?.direct);
  const listen = () => readAloud.play(lineWhereTheReaderIs(readAloud.script(), articleRef.current, barRef.current?.getBoundingClientRect?.().bottom ?? 0));
  // After a Codex fact points at a passage, its paragraph comes into view just under the top bar
  // (above the half-height Codex on a phone) and lights up for a moment.
  useEffect(() => {
    if (!passageTarget || pageOpen) return undefined;
    // Paragraph ids are `c{n}-p{i}`; anything else is never put into a selector.
    const block = /^[\w-]+$/.test(passageTarget) ? articleRef.current?.querySelector<HTMLElement>(`[data-sen-text-block="${passageTarget}"]`) : undefined;
    if (!block) return undefined;
    block.style.scrollMarginTop = `${Math.round((barRef.current?.getBoundingClientRect?.().bottom ?? 0) + 16)}px`;
    block.scrollIntoView?.({ block: 'start' });
    block.removeAttribute('data-codex-lit');
    void block.offsetWidth;
    block.setAttribute('data-codex-lit', '');
    setPassageTarget(undefined);
    const dim = window.setTimeout(() => block.removeAttribute('data-codex-lit'), 2_600);
    return () => window.clearTimeout(dim);
  }, [passageTarget, pageOpen, chapter?.id]);

  const chapterWriting = writer.writing;
  // A cue placed in words: from the chapter as saved and what Listen is reading now, never a stale render.
  const listenedLine = useRef(readAloud.line);
  listenedLine.current = reading ? readAloud.line : undefined;
  const sounds = useMemo((): ReaderSoundAuthoring | undefined => {
    // Only in Create mode, on the newest chapter before anything is built on it.
    if (!creating || !chapter || chapterWriting || latestStoryChapter(state, storyId)?.id !== chapter.id || chapterRewriteGap(state, storyId)) return undefined;
    const media = chapter.mediaLoadout.soundCues.length ? chapter.mediaLoadout : controller.describeStoryMedia(chapter.storyId) ?? chapter.mediaLoadout;
    const page = () => authoringHandle.current;
    return {
      chapterNumber: chapter.chapterNumber,
      soundWords: soundVocabulary(media).map(sound => sound.word),
      resolve: (sound, target) => {
        const authoring = page();
        if (!authoring) return { ok: false, problem: 'Open Create mode to add sounds.' };
        const line = listenedLine.current;
        return resolveSpokenSoundCue({
          blocks: authoring.blocks(), soundCues: authoring.soundCues(), media, chapterNumber: chapter.chapterNumber, sound, target,
          listening: line?.blockId ? { blockId: line.blockId, start: line.start, end: line.end } : undefined, locale: language,
        });
      },
      place: async cue => {
        const authoring = page();
        if (!authoring) throw new Error('Open Create mode to add sounds.');
        await authoring.addSoundCue(cue);
      },
    };
  }, [chapter, chapterWriting, controller, creating, language, state, storyId]);

  if (!story) return <p role="alert" className="p-4 text-sm text-(--reader-warning-soft)">This story is no longer available.</p>;
  if (!readerState) return <main className="mx-auto w-full max-w-3xl px-4 py-6"><p role="status" className="text-sm text-(--reader-text-dim)">Opening your place in the story…</p></main>;

  // One position for the writing screen in both views, so it can close smoothly.
  const writing = renderWriting?.({ active: writer.writing, chapterNumber: writer.writingChapter ?? upcoming });
  const index = chapter ? chapters.indexOf(chapter) : -1;
  const previous = index > 0 ? chapters[index - 1] : undefined;
  const later = index >= 0 && index < chapters.length - 1 ? chapters[index + 1] : undefined;
  // Rewrite this chapter: only the newest chapter, and only while nothing is built on it yet. It
  // stays in place while its own rewrite is written, so a failed one keeps the reader's note.
  const rewritable = Boolean(creator && onRewriteChapter && chapter && !later && latestStoryChapter(state, storyId)?.id === chapter.id
    && (writer.writing || !chapterRewriteGap(state, storyId)));
  // Only the newest chapter, before anything is built on it, can be changed: moving on seals it.
  const authorable = Boolean(creator && chapter && !later && latestStoryChapter(state, storyId)?.id === chapter.id && !writer.writing && !chapterRewriteGap(state, storyId));
  // Create mode opens on any chapter: the newest, before anything is built on it, can be changed;
  // any other shows its tags and nothing changes.
  const authoring = creating && creator && chapter;
  const sealedNote = later ? 'The story has moved on from this chapter, so it is sealed: its tags show here, and nothing on it changes.'
    : writer.writing ? 'A chapter is being written. Changes wait until it is done.'
    : 'This chapter cannot be changed right now.';
  const tagGap = chapter && onTagChapter ? controller.retagChapterGap(storyId, chapter.id) : undefined;
  const mediaTagGap = chapter && onTagChapterMedia ? controller.retagChapterGap(storyId, chapter.id, 'media') : undefined;
  const rewriteChapter = async (note?: string) => {
    const rewritten = await writer.rewrite(note);
    if (rewritten) openChapter(rewritten);
    return Boolean(rewritten);
  };

  // The card a glowing name opened, and Manifest on it when its kind has a picture and the host makes them.
  const openCard = openName && nameCards.find(card => card.key === openName.key);
  const picturedAs = openCard?.picture?.card;
  const nameArt: CodexCardManifest | undefined = openCard?.picture && pictures ? {
    picture: pictures.pictureOf(openCard.key), making: Boolean(nameManifest.making[openCard.key]), problem: nameManifest.problems[openCard.key], cost: renderCost?.('picture'),
    ...(picturedAs ? { onManifest: () => nameManifest.manifest(picturedAs) } : {}),
  } : undefined;

  const panel = layer?.kind === 'panel' ? layer.id : undefined;
  return <>
    {renderHostTools?.({ chapterId: chapter?.id ?? 'no-chapter', busy: covered, interruptPlayback: readAloud.interrupt, createMode: sounds && { sounds },
      openChapter: number => { if (!chapters.some(entry => entry.chapterNumber === number)) return false; openChapter(number); return true; } })}
    {/* The frame fills the screen; on laptops a panel sits at the right and the frame shrinks beside it.
        A right-to-left story mirrors the frame: its text, the chapter arrows and the bars' ends. */}
    <div dir={direction} className={`reader-frame transition-[padding] duration-200 motion-reduce:transition-none ${panel ? 'lg:pr-[28rem]' : ''}`} data-panel={panel}>
    <main hidden={pageOpen} className="w-full min-w-0 px-4 pb-12" data-testid="harness-reader">
      {/* A new chapter returns here and reveals its top bar. */}
      <div ref={topRef} aria-hidden />
      <ReaderTopBar barRef={barRef} storyTitle={story.title} place={chapter ? `Chapter ${chapter.chapterNumber} · ${chapterTitleText(chapter.title) || chapter.title}` : 'Story start'}
        onBack={onClose} onOpenSettings={() => openSettings()} companion={companion} pinned={Boolean(panel) || pageOpen} />
      <div className="reader-column">
      {storageError && <p role="alert" className="mt-3 text-sm text-(--reader-warning-bright)">{storageError}</p>}

      {authoring
        // Keyed by its tagging too (a full read and a media-only read alike), so a chapter tagged again
        // opens with its new tags and no edit saves the tags it had before over them.
        ? <ChapterAuthoring key={`${chapter.id}:${chapter.tagging?.at ?? ''}:${chapter.tagging?.media?.at ?? ''}:${authorable}`} handle={authorable ? authoringHandle : undefined} chapter={chapter} controller={controller}
            locale={story.originalLanguage} text={text} articleRef={articleRef} editable={authorable} sealedNote={authorable ? undefined : sealedNote}
            entries={entries} pictureOf={pictures?.pictureOf} tagging={onTagChapter && {
              gap: tagGap, run: () => onTagChapter(chapter.id), cost: renderCost?.('tag'),
              ...(onTagChapterMedia ? { media: { gap: mediaTagGap, run: () => onTagChapterMedia(chapter.id) } } : {}),
            }}
            highlight={highlight} reading={reading} lit={createLit} onLight={setCreateLit} />
        : chapter
        ? <ChapterBody chapter={chapter} blocks={blocks} locale={story.originalLanguage} articleRef={articleRef}
            highlight={highlight} reading={reading} text={text} codexNames={codexNames} />
        : <section className="py-16 text-center" aria-label="Story start">
            <h1 className="font-display text-3xl text-(--reader-light)">{story.title}</h1>
            <p className="mt-3 text-sm text-(--reader-text-dim)">
              {continueAfterLatest ? 'Your story begins here.' : 'The first chapter can’t be written here yet.'}
            </p>
          </section>}

      {writer.error && <p role="alert" className="mt-6 text-sm text-(--reader-warning-soft)">{writer.error}</p>}
      {/* The chapter's end: at the newest chapter, the story's next step (write, direct, or see how it ended). */}
      <div ref={setChapterEnd} className="mt-8 flex min-h-11 items-center justify-end gap-3" data-testid="reader-chapter-end">
        {!later && continueAfterLatest && <span className="relative inline-flex items-center gap-2">
          {continueAfterLatest.writes && renderWriteAside?.(chapters.length)}
          <button type="button" disabled={continueAfterLatest.busy} aria-busy={continueAfterLatest.busy || undefined} onClick={continueAfterLatest.run}
            className={`${navButton} border-(--reader-accent-bright)/50 bg-(--reader-accent)/15 font-semibold text-(--reader-accent-mist) hover:bg-(--reader-accent)/25`}>{continueAfterLatest.label}</button>
        </span>}
      </div>
      {rewritable && chapter && !authoring && <ChapterRewrite key={chapter.id} chapterNumber={chapter.chapterNumber} disabled={writer.writing} onRewrite={rewriteChapter} cost={renderCost?.('chapter')} />}
      </div>
      <ReaderBottomBar readAloud={readAloud} onListen={chapter ? listen : undefined} offscreen={follow.offscreen} direction={direction}
        onBackToNarration={follow.backToNarration} barRef={playerRef}
        note={mixer && <ReaderAudioNote mixer={mixer} />}
        onOpenCodex={openCodex} fateOnly={!creator} fate={{ run: () => openFate(fateCalls), disabled: fateLocked, attention: fateCalls }}
        chapterSelection={chapter ? { current: chapter.chapterNumber, entries: chapters.map(entry => ({ number: entry.chapterNumber, title: entry.title })), onSelect: openChapter } : undefined}
        create={creator && chapter ? { active: Boolean(authoring), onToggle: () => setCreating(!authoring) } : undefined}
        previous={previous ? { label: 'Previous Chapter', run: () => openChapter(previous.chapterNumber) } : undefined}
        next={later ? { label: 'Next Chapter', run: () => openChapter(later.chapterNumber) }
          : continueAfterLatest ? {
              label: `Next Chapter: ${continueAfterLatest.label}`, run: continueAfterLatest.run, busy: continueAfterLatest.busy,
              disabled: fateLocked || fateCalls,
            } : undefined} />
    </main>
    </div>
    {layer?.id === 'arc' && <main className="mx-auto w-full min-w-0 max-w-6xl">
      <BlueprintArcPage state={state} storyId={storyId} controller={controller} onBack={closeLayer} onPlanArc={onPlanArc} writeCost={renderCost?.('chapter')}
        onContinue={() => {
          setLayer(undefined);
          if (mode === 'survival') openFate(true);
          else if (onGenerateNextChapter) void writeNext();
        }} />
    </main>}
    <ReaderPanel open={panel === 'fate'} onClose={closeLayer} labelledBy="fate-page-title" testId="reader-panel-fate">
      <FatePage state={state} storyId={storyId} controller={controller} onBack={closeLayer} onOpenArc={openArc} writeCost={renderCost?.('chapter')}
        onGenerateNextChapter={onGenerateNextChapter} writer={writer} focusDirection={layer?.id === 'fate' && layer.focusDirection}
        onReadChapter={readChapter} />
    </ReaderPanel>
    <ReaderPanel open={panel === 'codex'} onClose={closeLayer} labelledBy="codex-panel-title" testId="reader-panel-codex" peek={codexPeek}>
      <ReaderCodex state={state} storyId={storyId} chapters={chapters} storyTitle={story.title} onBack={closeLayer} manifestCost={renderCost?.('picture')} pictures={pictures}
        onReadPassage={revealPassage} onReadChapter={revealChapter}
        // A reader's own story: they may promote a minor figure to a card and fill it in.
        onPromote={creator ? async key => (await controller.promoteCodexEntry(storyId, key)).entryId : undefined}
        onFillCard={creator ? async (cardKey, slots) => { await controller.fillPromotedCard(storyId, cardKey, slots); } : undefined} />
    </ReaderPanel>
    <ReaderSettingsSheet open={layer?.id === 'settings'} onClose={closeLayer} readAloud={readAloud} language={language}
      mixer={mixer} section={layer?.id === 'settings' ? layer.section : undefined} soundtrack={{ choice: soundtrackChoice, onChoice: chooseSoundtrack, pieces: pieces ?? [] }}
      text={{ settings: textSettings, onChange: changeText, fonts: readerFonts }} highlights={{ settings: highlightSettings, onChange: changeHighlights }}
      deviceNarration={deviceNarration} />
    {openName && openCard && <ReaderNameCard key={openCard.key} card={openCard} anchor={openName.anchor} byKeyboard={openName.byKeyboard} direction={direction}
      topBar={barRef} bottomBar={playerRef} onClose={closeName} art={nameArt} picture={pictures?.pictureOf(openCard.key)} />}
    {writing}
  </>;
}

/**
 * The Codex inside the Reader: the story's record worked out from the world it
 * opened with and its chapters as they are now. It is worked out only while
 * the Codex is open.
 */
function ReaderCodex({ state, storyId, chapters, storyTitle, pictures, manifestCost, onBack, onReadPassage, onReadChapter, onPromote, onFillCard }: {
  onPromote?: (key: string) => Promise<string | void>;
  onFillCard?: (cardKey: string, slots: Record<string, string>) => Promise<void>;
  state: HarnessWorkspaceState;
  pictures?: CodexPictures;
  /** The host's Energy price beside Manifest. */
  manifestCost?: ReactNode;
  storyId: string;
  chapters: readonly HarnessChapter[];
  storyTitle: string;
  onBack: () => void;
  onReadPassage: (chapterNumber: number, blockId: string) => void;
  onReadChapter: (chapterNumber: number) => void;
}) {
  // The same record the Familiar looks the story up in, worked out the same way.
  const codex = useMemo(() => storyCodexOf(state, storyId, chapters), [state, storyId, chapters]);
  return <StoryCodex codex={codex} storyTitle={storyTitle} pictures={pictures} manifestCost={manifestCost} onBack={onBack} onReadPassage={onReadPassage} onReadChapter={onReadChapter} onPromote={onPromote} onFillCard={onFillCard} />;
}
