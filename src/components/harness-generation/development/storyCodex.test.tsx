// @vitest-environment jsdom
import { act, useEffect, useState } from 'react';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from '../../../test-utils/createReaderRoot';
import { InMemoryHarnessGenerationRepository } from '../../../test-utils/InMemoryHarnessGenerationRepository';
import { createReplayTagger } from '../../../test-utils/replayTagger';
import { writtenChapterReply } from '../../../test-utils/writtenChapter';
import { installAudioMediaStubs, renderWithDevAudio } from '../../../test-utils/renderWithDevAudio';
import { HarnessGenerationController, HarnessReaderSession, type CodexPictureMaker, type HarnessGenerationModelAdapter } from '@seihouse/sen/harness-generation';
import type { ReaderPreferenceStorage } from '@seihouse/sen/reader-runtime';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const plan = { arcNumber: 1, goals: [{ id: 'arc-1-armory', text: 'Survive the armory trial.', chapters: 30 }] };
const receipt = { provider: 'gemini' as const, model: 'test-model', generatedAt: '2026-10-03T12:00:00.000Z', usage: { source: 'unavailable' as const } };
const replies = [
  {
    paragraphs: [
      'The armory was cold. [[appears: Old Wu | character]] A stooped smith stood by the forge. [[@Old Wu]] "Take what you can carry," the smith said.',
      '[[appears: MC | character]] Ye Chen, lean and dark-haired, came to the racks. [[appears: Rusted Iron Sword | thing]] [[gained: MC | Rusted Iron Sword]] Ye Chen lifted the old blade from the rack. [[equipped: MC | Rusted Iron Sword]] He tested its weight.',
      '[[learning: MC | Cloud Step]] Ye Chen began to practise the footwork. [[improved: MC | Cloud Step | First Stage]] By dusk his feet found the first stage.',
    ],
    mainCharacterHoldings: ['Rusted Iron Sword', 'Cloud Step', 'Silver Bell'],
  },
  {
    paragraphs: ['Morning came. [[@MC]] "Again," Ye Chen said.', '[[lost: MC | Jade Sword]] He dropped a jade sword he had never owned.'],
    mainCharacterHoldings: ['Rusted Iron Sword', 'Cloud Step'],
  },
];
const chapterReply = (n: number) => JSON.stringify({
  title: `Chapter ${n}`, ...replies[n - 1],
  arcCompletion: { goalId: 'arc-1-armory', completed: false, evidence: '' }, recap: `Day ${n} in the armory.`, chapterFunction: 'progression',
  nextProgression: 'Ye Chen trains.', nextWorldBuilding: 'The armory\'s past.', nextConflict: 'A rival arrives.',
});

let container: HTMLDivElement;
let root: Root;
const flush = async (ms = 0) => { await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); }); };
const buttonBy = (predicate: (button: HTMLButtonElement) => boolean) => [...document.querySelectorAll<HTMLButtonElement>('button')].find(predicate);
const click = async (predicate: (button: HTMLButtonElement) => boolean, label: string) => {
  const target = buttonBy(predicate);
  expect(target, `Expected ${label}`).toBeTruthy();
  await act(async () => { target!.click(); });
  await flush();
};
const byLabel = (label: string) => (button: HTMLButtonElement) => button.getAttribute('aria-label') === label;
const codex = () => document.querySelector<HTMLElement>('[data-testid="story-codex"]');
const panel = () => document.querySelector<HTMLElement>('[data-testid="reader-panel-codex"]');
const openCodex = () => click(byLabel('Open Codex'), 'Open Codex');
const tab = (label: string) => click(button => button.getAttribute('role') === 'tab' && Boolean(button.textContent?.startsWith(label)), `the ${label} tab`);

interface HostOptions { codexPictures?: () => CodexPictureMaker; readerPreferences?: ReaderPreferenceStorage }

function Host({ controller, storyId, codexPictures, readerPreferences }: { controller: HarnessGenerationController; storyId: string } & HostOptions) {
  const [state, setState] = useState(controller.snapshot());
  useEffect(() => { const stop = controller.subscribe(setState); return () => { stop(); }; }, [controller]);
  return <HarnessReaderSession state={state} storyId={storyId} controller={controller} onClose={() => undefined}
    codexPictures={codexPictures?.()} readerPreferences={readerPreferences} />;
}

const start = async (options: HostOptions = {}) => {
  // Each chapter reply is written as the tagger hands it back; the writer's own
  // reply is it with the tags stripped (SENSEI, 2026-10-24).
  const { tagChapter, teach } = createReplayTagger(receipt);
  const modelAdapter: HarnessGenerationModelAdapter = {
    getServerInfo: async () => ({ provider: 'gemini', configured: true, models: [{ id: 'test-model', label: 'Test' }], defaultModel: 'test-model' }),
    generate: async request => ({ rawProviderResponse: writtenChapterReply(teach(chapterReply(request.immediateChapterRequest.chapterNumber))), providerReceipt: receipt }),
    tagChapter,
    arcOperation: vi.fn(),
    // The look step writes each look down from its passage.
    describeLooks: async request => ({ providerReceipt: receipt, rawProviderResponse: JSON.stringify({ looks: request.subjects.map(subject => (
      subject.name === 'Ye Chen' ? { id: subject.id, summary: 'A lean young man with dark hair.', traits: { build: 'lean', hair: 'dark' } }
        : subject.entity === 'thing' ? { id: subject.id, summary: 'An old iron blade, rusted along its edge.', traits: { material: 'iron', condition: 'rusted' } }
          : { id: subject.id, summary: 'A stooped old smith.', traits: { build: 'stooped' } })) }) }),
  };
  const controller = new HarnessGenerationController({ repository: new InMemoryHarnessGenerationRepository(), modelAdapter });
  await controller.hydrate();
  const story = await controller.createStory({ premise: 'Ye Chen survives the armory trial.', destinedEnding: 'Ye Chen masters the armory.', initialArcPlan: plan,
    cast: [{ name: 'Ye Chen', role: 'Main character', isMainCharacter: true, relationshipToMC: 'Self' }] });
  await controller.generateNextChapter(story.id, 'test-model');
  await controller.generateNextChapter(story.id, 'test-model');
  await act(async () => { root.render(renderWithDevAudio(<Host controller={controller} storyId={story.id} {...options} />)); });
  await flush();
  return { controller, storyId: story.id };
};

// The chapter's overlay measures the page: the Codex names it lights are drawn where their words are.
const rects = Range.prototype.getClientRects;
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Range.prototype.getClientRects = () => [{ left: 100, top: 200, right: 170, bottom: 222, width: 70, height: 22 }] as unknown as DOMRectList;
  installAudioMediaStubs();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); Range.prototype.getClientRects = rects; });

describe('The Codex in the HARNESS Reader', { timeout: 20_000 }, () => {
  it('shows who the story has met, what they carry and can do, and their first words', async () => {
    const { controller, storyId } = await start();
    const entryOf = (name: string) => controller.snapshot().codexEntries.find(entry => entry.name === name)!.id;
    await openCodex();
    const roster = [...codex()!.querySelectorAll<HTMLElement>('[data-testid="codex-character"]')];
    // The main character leads; everyone who stepped onto the page is met.
    expect(roster.map(tile => tile.textContent)).toEqual([
      expect.stringContaining('Ye Chen'),
      expect.stringContaining('Old Wu'),
    ]);
    expect(roster[1].textContent).toContain('Met in Chapter 1');

    await act(async () => { roster[0].click(); });
    const sheet = codex()!.querySelector<HTMLElement>('[data-testid="codex-profile"]')!;
    expect(sheet.querySelector('h3')!.textContent).toBe('Ye Chen');
    expect(sheet.querySelector('header')!.textContent).toContain('Unmanifested');
    expect(sheet.textContent).toContain('Main character');
    expect(sheet.querySelector('[aria-label="Ye Chen: Equipped"]')!.textContent).toContain('Rusted Iron Sword');
    // A stage reached while still learning is shown, and is a change, not a check.
    expect(sheet.querySelector('[aria-label="Ye Chen: Abilities"]')!.textContent).toContain('Learning · First Stage');
    expect(sheet.querySelector('[data-testid="codex-voice"] blockquote')!.textContent).toBe('"Again,"');
    // Before anything asks for a look, the Codex shows the story's own words for it.
    expect(sheet.querySelector('[data-testid="codex-look-description"]')!.textContent).toContain('Ye Chen');
    // A look written on demand, kept on the entry.
    await act(async () => { await controller.describeCodexLook(storyId, entryOf('Ye Chen')); });
    await flush();
    const look = codex()!.querySelector<HTMLElement>('[data-testid="codex-look"]')!;
    expect(look.textContent).toContain('A lean young man with dark hair.');
    expect(codex()!.querySelector('[data-testid="codex-look-description"]')).toBeNull();
    expect(look.textContent).toContain('Buildlean');
    expect(look.querySelector('button')!.textContent).toBe('Look · Ch. 1');
    // The jade sword was never held, so losing it is a check, not a change.
    expect(codex()!.querySelector('[data-testid="codex-profile"]')!.textContent).not.toContain('Jade Sword');
    expect(codex()!.querySelector('[data-testid="codex-chronicle"] summary')!.textContent).toBe('Chronicle (4)');

    await click(button => button.textContent?.trim() === 'All characters', 'All characters');
    expect(codex()!.querySelector('[data-testid="codex-profile"]')).toBeNull();

    await act(async () => { await controller.describeCodexLook(storyId, entryOf('Rusted Iron Sword')); });
    await tab('Items');
    const item = codex()!.querySelector<HTMLElement>('[data-testid="codex-item"]')!;
    expect(item.textContent).toContain('Rusted Iron Sword');
    expect(item.textContent).toContain('Ye Chen · in hand');
    await act(async () => { item.click(); });
    expect(codex()!.querySelector('[data-testid="codex-look"]')!.textContent).toContain('An old iron blade, rusted along its edge.');
    await click(button => button.textContent?.trim() === 'All items', 'All items');
    const checks = codex()!.querySelector<HTMLElement>('[data-testid="codex-checks"]')!;
    expect(checks.querySelector('summary')!.textContent).toBe('Record checks (2)');
    expect(checks.textContent).toContain('Chapter 1: the writer\'s closing list for Ye Chen includes ‘Silver Bell’, which no tag recorded.');
    expect(checks.textContent).toContain('Chapter 2: Ye Chen loses ‘Jade Sword’, which the record does not show them holding.');
  });

  it('moves the chapter behind it to a fact\'s passage and lights it, with the Codex still open', async () => {
    await start();
    await openCodex();
    await act(async () => { codex()!.querySelector<HTMLElement>('[data-testid="codex-character"]')!.click(); });
    expect(panel()!.getAttribute('data-stop')).toBe('full');
    const scrolled = vi.mocked(Element.prototype.scrollIntoView);
    scrolled.mockClear();
    await click(button => button.getAttribute('aria-label')?.startsWith('Ch. 1 · took up') ?? false, 'the took-up link');
    // It asks first: Stay keeps the reader's place, Go moves the chapter.
    expect(codex()!.querySelector('[data-testid="codex-go-confirm"]')!.textContent).toContain('Go to Chapter 1?');
    expect(scrolled).not.toHaveBeenCalled();
    await click(button => button.textContent?.trim() === 'Stay', 'Stay');
    expect(codex()!.querySelector('[data-testid="codex-go-confirm"]')).toBeNull();
    expect(scrolled).not.toHaveBeenCalled();
    await click(button => button.getAttribute('aria-label')?.startsWith('Ch. 1 · took up') ?? false, 'the took-up link');
    await click(button => button.textContent?.trim() === 'Go', 'Go');
    // The Codex stays, lowered so the chapter shows above it.
    expect(codex()).toBeTruthy();
    expect(panel()!.getAttribute('data-stop')).toBe('half');
    expect(document.querySelector('[data-chapter-number="1"]')).toBeTruthy();
    // The paragraph where the sword was taken up is brought into view, and lit.
    const paragraph = document.querySelector<HTMLElement>('[data-sen-text-block="c1-p2"]')!;
    expect(paragraph.textContent).toContain('He tested its weight.');
    expect(scrolled.mock.contexts).toContain(paragraph);
    expect(paragraph.hasAttribute('data-codex-lit')).toBe(true);
  });
});

describe('Codex names in the HARNESS Reader', { timeout: 20_000 }, () => {
  const names = () => [...document.querySelectorAll<HTMLElement>('[data-testid="harness-reader"] .reader-codex-name')];
  const nameMarks = () => [...document.querySelectorAll<HTMLElement>('[data-testid="harness-reader"] .sen-overlay-mark[data-overlay-id^="codex-name:"]')];
  const card = () => document.querySelector<HTMLElement>('[data-testid="reader-name-card"]');
  const open = async (name: HTMLElement) => { await act(async () => { name.click(); }); await flush(); };
  // A name has a place on the screen, inside the reading area, so its card has somewhere to sit.
  const bounds = HTMLElement.prototype.getBoundingClientRect;
  beforeEach(() => {
    HTMLElement.prototype.getBoundingClientRect = function place(this: HTMLElement) {
      return (this.classList.contains('reader-codex-name')
        ? { left: 100, top: 200, right: 170, bottom: 222, width: 70, height: 22, x: 100, y: 200 }
        : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }) as DOMRect;
    };
  });
  afterEach(() => { HTMLElement.prototype.getBoundingClientRect = bounds; });
  const memory = (): ReaderPreferenceStorage & { values: Map<string, string> } => {
    const values = new Map<string, string>();
    return { values, read: key => values.get(key) ?? null, write: (key, value) => { values.set(key, value); }, remove: key => { values.delete(key); } };
  };

  it('lights each name the story has met, in its Color Code, and opens the Codex card over the chapter from one', async () => {
    await start();
    const chapter = document.querySelector<HTMLElement>('[data-chapter-number]')!;
    // The names are the chapter's own words: the passage reads exactly as it did.
    expect(names().length).toBeGreaterThan(0);
    names().forEach(name => expect([name.textContent, name.dataset.colorCode, name.getAttribute('role')]).toEqual(['Ye Chen', 'mainCharacter', 'button']));
    expect(chapter.querySelector('[data-sen-text-block]')!.textContent).not.toContain('[[');
    // Each is lit by the Highlight Engine: a highlight behind its words, until the reader chooses another style.
    expect(nameMarks().length).toBe(names().length);
    nameMarks().forEach(mark => expect(mark.dataset.style).toBeUndefined());
    expect(nameMarks()[0].style.background).toContain('--color-entity-mc');

    expect(card()).toBeNull();
    await open(names()[0]);
    // The card is the Codex's own card for them. With no host pictures there is nothing to manifest.
    expect(card()!.getAttribute('aria-label')).toBe('Ye Chen: Codex card');
    expect(card()!.textContent).toContain('Ye Chen');
    expect(card()!.textContent).toContain('Main character');
    expect(card()!.querySelector('[data-testid="codex-manifest"]')).toBeNull();
    // The chapter stays as it was behind it; the same name again closes it.
    expect(chapter.isConnected).toBe(true);
    await open(names()[0]);
    expect(card()).toBeNull();
    // From the keyboard: Enter opens it and moves into it, Escape closes it and gives the name back its place.
    await act(async () => { names()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await flush();
    expect(document.activeElement).toBe(card());
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(names()[0]);
    // A press anywhere else closes it too.
    await open(names()[0]);
    await act(async () => { chapter.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(card()).toBeNull();
  });

  it('manifests from the card over the chapter: the look is written first, then the picture is made and the card wears it', async () => {
    const kept: Record<string, string> = {};
    const manifest = vi.fn<CodexPictureMaker['manifest']>(async made => { kept[made.key] = 'blob:ye-chen'; });
    const { controller } = await start({ codexPictures: () => ({ pictureOf: key => kept[key], manifest }) });
    const yeChen = controller.snapshot().codexEntries.find(entry => entry.name === 'Ye Chen')!.id;
    await open(names()[0]);
    const button = () => card()!.querySelector<HTMLButtonElement>('[data-testid="codex-manifest"] button')!;
    expect(button().textContent).toBe('Manifest');
    expect(card()!.querySelector('img')).toBeNull();
    await act(async () => { button().click(); });
    await flush(20);
    // The host is handed a written look, never asked to picture someone the story has not described.
    expect(manifest).toHaveBeenCalledWith({ key: yeChen, subject: 'character', name: 'Ye Chen', look: { summary: 'A lean young man with dark hair.', traits: { build: 'lean', hair: 'dark' } } });
    expect(card()!.querySelector<HTMLImageElement>('img')!.src).toBe('blob:ye-chen');
    expect(button().textContent).toBe('Manifest again');
    // The Codex's own card wears the same picture.
    await openCodex();
    expect(codex()!.querySelector<HTMLImageElement>('[data-testid="codex-character"] img')!.src).toBe('blob:ye-chen');
  });

  it('Reader Settings → Highlights chooses how names are lit, or turns them off, and keeps the choice on the device', async () => {
    const preferences = memory();
    await start({ readerPreferences: preferences });
    await click(byLabel('Reader Settings'), 'Reader Settings');
    await tab('Highlights');
    const choose = async (name: string, value: string) => {
      await act(async () => { document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.click(); });
      await flush();
    };
    await choose('reader-name-highlight-style', 'underline');
    expect(nameMarks().length).toBeGreaterThan(0);
    nameMarks().forEach(mark => expect([mark.dataset.style, mark.dataset.line]).toEqual(['underline', 'solid']));
    await choose('reader-name-highlight-style', 'dotted');
    nameMarks().forEach(mark => expect([mark.dataset.style, mark.dataset.line]).toEqual(['underline', 'dotted']));
    expect(JSON.parse(preferences.values.get('highlight-settings')!)).toMatchObject({ names: true, style: 'dotted' });
    // Off: the chapter is plain prose again, with nothing to open.
    await choose('reader-name-highlights', 'off');
    expect(names()).toEqual([]);
    expect(nameMarks()).toEqual([]);
    expect(document.querySelector('input[name="reader-name-highlight-style"]')).toBeNull();
    expect(JSON.parse(preferences.values.get('highlight-settings')!)).toMatchObject({ names: false });
    await click(button => button.textContent?.trim() === 'Reset highlights', 'Reset highlights');
    expect(names().length).toBeGreaterThan(0);
    nameMarks().forEach(mark => expect(mark.dataset.style).toBeUndefined());
  });
});
