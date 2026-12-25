// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { findStory, HarnessGenerationController, type HarnessGenerationModelAdapter, type HarnessGenerationRequest, type HarnessSkillManifest } from '@seihouse/sen/harness-generation';
import type { ReaderStateRepository, ReaderStoryState } from '@seihouse/sen/reader-runtime';
import { buildInitialStoryGenerationPayload, createStoryAdministrativeMetadata, type StorySeedRecord } from '@seihouse/sen/story-seed';
import { InMemoryHarnessGenerationRepository } from '../test-utils/InMemoryHarnessGenerationRepository';
import { writtenChapter } from '../test-utils/writtenChapter';
import { installAudioMediaStubs } from '../test-utils/renderWithDevAudio';
import { createMockStorySeedRecord } from '../workshop/previews/story-seed/previewData';
import { createOfficialCapaDefaultLoadout, installOfficialCapaSkillsInMemory, OFFICIAL_CAPA_DEFAULT_REFERENCES } from '../host/generation/capa/officialCapaSkills';
import { HarnessGenerationRequestError } from '../host/generation/httpClient';
import { writeModelPreference, writeTextRolePreference } from '../host/generation/modelPreference';
import { modelRouterStatus } from '../server/model-router/status';
import { recordUsage } from '../host/usage/usageLog';
import { BlueprintRequestError } from '../host/story-seed/blueprintGenerationClient';
import { StoryCoverRequestError } from '../host/media/storyCoverClient';
import { createLocalStorySeedRepository } from '../host/story-seed/localStorySeedRepository';
import { startHarnessStoryFromSeed } from '../host/story-seed/startHarnessStory';
import { createLocalReaderPreferenceStorage } from '../host/reader/readerPreferenceStorage';
import { createHostReaderMixer } from '../host/reader/readerMixer';
import { SEN_SOUNDSCAPES } from '../host/media/soundscapeCatalog';
import { LIBRARY_SOUND_WORDS_PRESET } from '../host/media/soundWordPacks';
import { createMemoryDeviceMediaPackStore, DeviceMediaUrls } from '../host/media/deviceMediaPacks';
import { LIBRARY_BASE_MEDIA } from '../host/media/libraryCatalog';
import { createLibraryMediaPort } from '@seihouse/library/media';
import '../test-utils/singleByteArray';
import { createPack } from 'seihouse-productions-package';
import { piecesForMood, storySoundtrack } from '@seihouse/sen/reader-runtime';
import { MENU_MUSIC_PIECES } from '../host/media/menuMusicCatalog';
import { LIBRARY_SIDEBAR_MODE_KEY, writeMenuMusic } from '@seihouse/library/shell';

import { READER_MUSIC_MOOD } from '../components/harness-generation/development/useReaderSoundtrack';
import { installFakeSpeechSynthesis } from '../test-utils/fakeSpeechSynthesis';
import { NovelExpandedApp } from './NovelExpandedApp';
import { NOVEL_EXPANDED_STORAGE, type NovelExpandedServices } from './services';
import { createKokoroNarration } from '../host/reader/kokoroNarration';
import { createMemoryStoryCoverStore } from '../host/media/storyCovers';
import { readStorySettingsDraft, writeStorySettingsDraft } from '@seihouse/library/stories';
import { NOVEL_EXPANDED_READER_ID } from './storyCreationRuntime';
import { createDeviceProfileStore } from '../host/profile/deviceProfile';
import { createPracticeEconomy } from '../host/economy/practiceEconomy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const receipt = { provider: 'gemini' as const, model: 'fixture', generatedAt: '2026-10-01T12:00:00.000Z', usage: { source: 'unavailable' as const } };

/** A writer whose chapter waits until the test releases it, so the veil can be seen. */
const scriptedWriter = () => {
  let release = () => undefined as void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const generate = vi.fn(async (request: HarnessGenerationRequest) => {
    void request;
    await gate;
    return { rawProviderResponse: JSON.stringify(writtenChapter({
      title: 'Low Tide', paragraphs: ['The tide pulled back from the drowned gate.', 'Mara counted the bells that no longer rang.'],
      arcCompletion: { goalId: 'none', completed: false, evidence: '' }, recap: 'Mara returns.', chapterFunction: 'progression',
      nextProgression: 'Mara climbs the bell tower.', nextWorldBuilding: 'The keeper explains the drowned law.', nextConflict: 'The tide wardens seize the causeway.',
    })), providerReceipt: receipt };
  });
  const recoverMemory = vi.fn(async () => ({ rawProviderResponse: JSON.stringify({ events: [] }), providerReceipt: receipt }));
  const writer: HarnessGenerationModelAdapter = {
    getServerInfo: async () => ({ provider: 'gemini', configured: true, models: [{ id: 'fixture', label: 'Fixture' }, { id: 'remembered', label: 'Remembered' }], defaultModel: 'fixture' }),
    generate: generate as unknown as HarnessGenerationModelAdapter['generate'],
    arcOperation: async () => ({ rawProviderResponse: JSON.stringify({ plan: { arcNumber: 1, goals: [{ id: 'arc-1', text: 'Reach the gate.', chapters: 8 }, { text: 'Hold the line.', chapters: 8 }, { text: 'Turn the tide.', chapters: 7 }, { text: 'Close the arc.', chapters: 7 }] }, destinedEnding: 'Mara reclaims her name.' }), providerReceipt: receipt }),
  };
  return { writer, generate, recoverMemory, release: () => release() };
};

class MemoryReaderStateRepository implements ReaderStateRepository {
  records = new Map<string, ReaderStoryState>();
  async load(storyId: string) { return this.records.has(storyId) ? structuredClone(this.records.get(storyId)) : undefined; }
  async save(state: ReaderStoryState) { this.records.set(state.storyId, structuredClone(state)); }
}

let officialSkills: HarnessSkillManifest[];
beforeAll(async () => {
  // Copied into this realm's Uint8Array: the package checks the type of what it reads.
  officialSkills = await installOfficialCapaSkillsInMemory(async definition =>
    new Uint8Array(await readFile(path.resolve(__dirname, '../host/generation/capa/official-capa', definition.archiveFile))));
});

const appServices = (writer: HarnessGenerationModelAdapter, overrides: Partial<NovelExpandedServices> = {}): NovelExpandedServices => {
  const readerPreferences = overrides.readerPreferences ?? createLocalReaderPreferenceStorage(NOVEL_EXPANDED_STORAGE.readerPreferences);
  return {
    stories: new InMemoryHarnessGenerationRepository(),
    readerState: new MemoryReaderStateRepository(),
    readerPreferences,
    storySeeds: createLocalStorySeedRepository({ storageKey: 'test-novelexpanded-seeds' }),
    writer,
    installSkills: async () => officialSkills,
    saveImportedSkill: vi.fn(() => []),
    mediaPacks: createMemoryDeviceMediaPackStore(),
    deviceMedia: new DeviceMediaUrls(),
    requestWorldBlueprint: vi.fn(),
    requestStorySpark: vi.fn(),
    getStorySparkStatus: vi.fn(async () => ({ configured: false })),
    accessToken: { current: undefined },
    // A reader who has met their Familiar: the first-meeting welcome has its own test.
    profile: overrides.profile ?? metFamiliar(createDeviceProfileStore({ storage: readerPreferences, uid: NOVEL_EXPANDED_READER_ID })),
    economy: createPracticeEconomy({ uid: NOVEL_EXPANDED_READER_ID }).clients,
    storyCovers: createMemoryStoryCoverStore(),
    requestStoryCover: vi.fn(async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })),
    codexPictures: createMemoryStoryCoverStore(),
    requestCodexPicture: vi.fn(async () => new Blob([new Uint8Array([7, 8, 9])], { type: 'image/png' })),
    requestProfilePicture: vi.fn(async () => new Blob([new Uint8Array([4, 5, 6])], { type: 'image/png' })),
    chapterVoices: createMemoryStoryCoverStore(),
    // A server without the voice provider: chapters offer no voices unless a test supplies one.
    chapterVoiceServer: { info: vi.fn(async () => ({ available: false })), cast: vi.fn(async () => ({})), line: vi.fn(async () => new Blob([new Uint8Array([1])], { type: 'audio/mpeg' })) },
    // Off, and never asked to load: no test downloads a voice model.
    kokoroNarration: createKokoroNarration({ requestLine: async () => { throw new Error('no voice server in tests'); } }),
    ...overrides,
  };
};

function metFamiliar(store: ReturnType<typeof createDeviceProfileStore>) {
  store.save({ familiarWelcomed: true });
  return store;
}

/** A Regular Reader story's seed: Next writes the next chapter (Fate Survival waits on the reader's direction). */
const regularSeedRecord = (): StorySeedRecord => {
  const record = createMockStorySeedRecord({ userId: NOVEL_EXPANDED_READER_ID });
  record.seed.story.optional.fateSurvival = { ...record.seed.story.optional.fateSurvival, enabled: false };
  return record;
};

/**
 * A story started from a Story Seed the way Create starts one, then published
 * (as its creator does from Create) so readers find it on Home. `draft` keeps
 * it in Create, unpublished, as a new story is.
 */
const startedStory = async (repository: InMemoryHarnessGenerationRepository, writer: HarnessGenerationModelAdapter, record: StorySeedRecord = regularSeedRecord(), { draft = false } = {}) => {
  const controller = new HarnessGenerationController({ repository, modelAdapter: writer, installedSkills: officialSkills });
  await controller.hydrate();
  const story = await startHarnessStoryFromSeed(controller, buildInitialStoryGenerationPayload(record.seed, createStoryAdministrativeMetadata({
    storyId: 'story-1', creatorId: record.userId, sourceSeedId: record.id, originalLanguage: 'en',
  }), record.blueprint!, 10));
  return draft ? story : controller.setStoryVisibility(story.id, 'public');
};

/**
 * A published story whose creator has already written its first chapters (in
 * their own Reader, before publishing), so a reader opens it from Home; `draft`
 * leaves it unpublished. Written with its own writer, so the app's writer has
 * written nothing yet.
 */
const publishedStoryWithChapter = async (repository: InMemoryHarnessGenerationRepository, { chapters = 1, draft = false } = {}) => {
  const author = scriptedWriter();
  author.release();
  const story = await startedStory(repository, author.writer, regularSeedRecord(), { draft: true });
  // Written with the Library's own media, as the app writes a chapter.
  const controller = new HarnessGenerationController({ repository, modelAdapter: author.writer, installedSkills: officialSkills,
    media: createLibraryMediaPort({ registered: [], entitlements: [], base: LIBRARY_BASE_MEDIA }) });
  await controller.hydrate();
  for (let written = 0; written < chapters; written++) await controller.generateNextChapter(story.id, 'fixture');
  expect(controller.snapshot().chapters.filter(chapter => chapter.storyId === story.id).map(chapter => chapter.chapterNumber))
    .toEqual(Array.from({ length: chapters }, (_, index) => index + 1));
  return draft ? findStory(controller.snapshot(), story.id)! : controller.setStoryVisibility(story.id, 'public');
};
/** The creator's Reader of a world, opened from Create. */
const writeAddress = (storyId: string, chapterNumber?: number) => `/app/?page=create&world=${storyId}&read=1${chapterNumber ? `&chapter=${chapterNumber}` : ''}`;
/** The World Space's Info tab, where Publish and Export live. */
const openWorldInfoTab = async () => {
  const tab = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="world-space-tabs"] [role="tab"]')].find(entry => entry.textContent === 'Info');
  await click(tab, 'Info', 10);
};
/** A book's World Info opened from Create: its creator's. */
const infoAddress = (storyId: string) => `/app/?page=create&world=${storyId}&info=1`;

let container: HTMLDivElement;
let root: Root;
const flush = async (ms = 0) => { await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); }); };
const click = async (element: Element | null | undefined, label: string, wait = 0) => {
  expect(element, `Expected ${label}`).toBeTruthy();
  await act(async () => { (element as HTMLElement).click(); });
  await flush(wait);
};

/** Create's one Create button is on the creator's last step: open that step, then press it. */
const manifestWorldBlueprint = async (wait = 0) => {
  await click(container.querySelector('[data-seed-creator-strip] button[data-step="manifest"]'), 'the Manifest step', 20);
  await click([...container.querySelectorAll<HTMLButtonElement>('[data-seed-creator-footer] button')].find(button => button.getAttribute('aria-label') === 'Create World Blueprint' && !button.disabled), 'Create World Blueprint', wait);
};
/** A control's own words, without the Energy price it carries. */
const wordsOf = (element: Element | null | undefined) => {
  if (!element) return undefined;
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('.energy-action-cost').forEach(cost => cost.remove());
  return copy.textContent?.trim();
};
const buttonByText = (text: string, scope: ParentNode = document) => [...scope.querySelectorAll<HTMLButtonElement>('button')].find(button => wordsOf(button) === text);
const chooseSeedUtility = async (name: string) => {
  await click(document.querySelector('.library-workspace-navigation button'), 'More on Story Seed', 20);
  const menu = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Story Seed sections"]')!;
  expect(menu).toBeTruthy();
  await click(buttonByText(name, menu), `${name} in More`, 50);
};
const worldInfo = () => document.querySelector<HTMLElement>('[data-testid="harness-world-info"]');
const chaptersAction = () => worldInfo()?.querySelector<HTMLElement>('[data-world-info-chapters="action"]');
const address = () => `${window.location.pathname}${window.location.search}`;
const shell = () => document.querySelector<HTMLElement>('[data-testid="novel-expanded-shell"]');
const strip = () => document.querySelector<HTMLElement>('nav[aria-label="Library global navigation"]');
const footer = () => document.querySelector<HTMLElement>('[data-library-footer]');
/** The music note on phones and tablets: floating just above the bottom bar, as in the Reader. */
const floatingNote = () => document.querySelector<HTMLButtonElement>('[data-library-sound-slot] .header-sound-control button');
/** The music note on laptops: in the header. */
const headerNote = () => document.querySelector<HTMLButtonElement>('header .header-sound-control button');
const render = async (services: NovelExpandedServices, url = '/app/', readerMixer = createHostReaderMixer(services.readerPreferences)) => {
  window.history.replaceState(null, '', url);
  await act(async () => root.render(<NovelExpandedApp services={services} readerMixer={readerMixer} />));
  await flush(20);
  return readerMixer;
};
const typeInto = async (input: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

beforeEach(() => {
  installAudioMediaStubs();
  // The Cave measures its name and badges as they change.
  if (!('ResizeObserver' in globalThis)) {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  window.localStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true, writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })),
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('NovelExpanded: Home → Story View → Reader', { timeout: 30_000 }, () => {
  it('writes a story made with CAPA AUTHOR 1.0.1 with the installed 1.0.2, and the chapter\'s own save keeps it (SENSEI, 2026-11-05)', async () => {
    const story = scriptedWriter();
    const made = new InMemoryHarnessGenerationRepository();
    const created = await startedStory(made, story.writer, regularSeedRecord(), { draft: true });
    const saved = await made.load();
    const olderAuthor = { ...OFFICIAL_CAPA_DEFAULT_REFERENCES.author, version: '1.0.1' };
    const stories = new InMemoryHarnessGenerationRepository({ ...saved, stories: saved.stories.map(entry => ({ ...entry, skillLoadout: { ...entry.skillLoadout, author: olderAuthor } })) });
    // The creator's Reader begins Chapter 1 as it opens.
    await render(appServices(story.writer, { stories }), writeAddress(created.id));
    await flush(10);
    expect(story.generate).toHaveBeenCalledTimes(1);
    const sent = (story.generate.mock.calls[0] as unknown as [HarnessGenerationRequest])[0];
    expect(OFFICIAL_CAPA_DEFAULT_REFERENCES.author.version).toBe('1.0.2');
    expect(sent.capaPrompt.skills.find(skill => skill.slot === 'author')?.version).toBe('1.0.2');
    expect(sent.capaPrompt.text).toContain('Open every chapter the same way. Scenery is one way to begin, not a habit.');
    await act(async () => { story.release(); });
    await flush(10);
    // The chapter's own save keeps the move; every other skill stays as it was made.
    const [after] = stories.snapshot().stories;
    expect(after.skillLoadout?.author).toEqual(OFFICIAL_CAPA_DEFAULT_REFERENCES.author);
    const { author: _author, ...rest } = after.skillLoadout!;
    const { author: _made, ...madeRest } = saved.stories[0].skillLoadout!;
    expect(rest).toEqual(madeRest);
  });

  it('starts on an empty Home that says where stories will appear', async () => {
    await render(appServices(scriptedWriter().writer));
    expect(document.querySelector('[data-testid="novel-expanded-home"]')).toBeTruthy();
    expect(container.textContent).toContain('Your stories appear here');
    expect(container.textContent).not.toContain('Curated worlds');
  });

  it.each([undefined, 'phoenix'])('writes a new story\'s Chapter 1 in its creator\'s Reader under the equipped Familiar (%s) and walks back with the app and browser', async equippedFamiliarId => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    // A new story stays in Create, unpublished, until its creator publishes it.
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer, regularSeedRecord(), { draft: true });
    // The Model Router's chapter model is the one choice shared with the Workshop.
    writeModelPreference('chapters', 'remembered');
    // The reader's profile on this device is where the equipped Familiar is kept.
    if (equippedFamiliarId) services.profile.save({ familiarId: equippedFamiliarId });
    await render(services, '/app/?page=create');
    const hub = () => document.querySelector<HTMLElement>('[data-testid="novel-expanded-create-hub"]')!;
    expect(hub().querySelector(`button[aria-label^="Open ${created.title}"]`)).toBeTruthy();

    // Continue opens the creator's Reader, which writes Chapter 1 under the equipped Familiar's veil.
    await click(buttonByText('Continue', hub()), 'Continue', 10);
    expect(address()).toBe(writeAddress(created.id));
    expect(document.querySelector('[data-testid="harness-reader"]')).toBeTruthy();
    const veil = document.querySelector<HTMLElement>('[data-testid="generation-overlay"]')!;
    expect(veil.dataset.familiarId).toBe(equippedFamiliarId ?? 'quill');
    expect(veil.querySelector(`[aria-label="${equippedFamiliarId ? 'Phoenix' : 'Quill'}, Waving"]`)).toBeTruthy();
    expect(veil.textContent).toContain('Chapter 1');
    expect(veil.style.getPropertyValue('--veil-accent')).toBe(equippedFamiliarId ? '#ff6a13' : '#2589ff');
    expect(document.querySelector('img[alt="VERSA"]')).toBeNull();
    expect(story.generate).toHaveBeenCalledTimes(1);
    const request = story.generate.mock.calls[0][0];
    expect(request.model).toBe('remembered');
    // The same official CAPA skills as the Workshop.
    expect(JSON.stringify(request.capaPrompt)).toContain(OFFICIAL_CAPA_DEFAULT_REFERENCES.author.id);

    await act(async () => { story.release(); });
    await flush(10);
    expect(document.querySelector('[data-chapter-number="1"]')!.textContent).toContain('The tide pulled back from the drowned gate.');
    expect(story.recoverMemory).not.toHaveBeenCalled();

    // The Reader's Back returns to the book's World Info, its creator's, in Create.
    await click(buttonByText('Back'), 'Back', 10);
    expect(address()).toBe(infoAddress(created.id));
    expect(worldInfo()).toBeTruthy();
    expect(chaptersAction()!.textContent).toBe('Continue');
    // World Info's Back returns to the book's World Space, whose chapters now hold Chapter 1.
    await click(worldInfo()!.querySelector('button[aria-label="Back to the World Space"]'), 'Back to the World Space', 20);
    expect(address()).toBe(`/app/?page=create&world=${created.id}`);
    const world = () => document.querySelector<HTMLElement>('[data-testid="world-space"]')!;
    expect([...world().querySelectorAll('[data-testid="world-space-chapter"]')].map(row => row.getAttribute('data-chapter-number'))).toEqual(['1']);

    // The World Space's Back goes to the Creator Space, where the world now has its chapter.
    await click(world().querySelector('button[aria-label="Back to the Creator Space"]'), 'Back to the Creator Space', 20);
    expect(address()).toBe('/app/?page=create');
    expect(hub().querySelector(`button[aria-label^="Open ${created.title}"]`)).toBeTruthy();

    // The browser's Back walks the same pages; nothing is written again.
    await act(async () => { window.history.back(); });
    await flush(30);
    expect(address()).toBe(`/app/?page=create&world=${created.id}`);
    expect(world()).toBeTruthy();
    await act(async () => { window.history.back(); });
    await flush(30);
    expect(address()).toBe(infoAddress(created.id));
    await act(async () => { window.history.back(); });
    await flush(30);
    expect(address()).toBe(writeAddress(created.id));
    expect(document.querySelector('[data-chapter-number="1"]')).toBeTruthy();
    expect(story.generate).toHaveBeenCalledTimes(1);
  });

  it('asks for the access token when a chapter in the creator\'s Reader reaches the visitor limit, then writes it with the token', async () => {
    const story = scriptedWriter();
    const accessToken = { current: undefined as string | undefined };
    const sentWith: Array<string | undefined> = [];
    // The server refuses a chapter past the visitor limit unless the owner's token rides with it.
    const writer: HarnessGenerationModelAdapter = {
      ...story.writer,
      generate: async request => {
        sentWith.push(accessToken.current);
        if (!accessToken.current) throw new HarnessGenerationRequestError('This Development action has reached its temporary request limit. Please try again shortly.', 429);
        if (accessToken.current !== 'owner-token') throw new HarnessGenerationRequestError('The access token was not accepted.', 401);
        return story.writer.generate(request);
      },
    };
    const services = appServices(writer, { accessToken });
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer, regularSeedRecord(), { draft: true });
    // The creator's Reader begins Chapter 1 as it opens.
    await render(services, writeAddress(created.id));
    await flush(10);

    const sheet = () => document.querySelector<HTMLFormElement>('[data-testid="access-token-sheet"]');
    expect(sheet(), 'Expected the access token sheet').toBeTruthy();
    expect(sheet()!.textContent).toContain('chapters are limited to 6 every 30 minutes');
    // The writing veil covers the page while the chapter waits; the sheet opens above it.
    expect(sheet()!.closest('.workspace-sheet')!.classList.contains('workspace-sheet--above-veil')).toBe(true);
    await typeInto(sheet()!.querySelector('input[type="password"]')!, 'wrong-token');
    await click(buttonByText('Continue', sheet()!), 'Continue', 20);
    expect(sheet()!.textContent).toContain('That token was not accepted.');
    await typeInto(sheet()!.querySelector('input[type="password"]')!, 'owner-token');
    await click(buttonByText('Continue', sheet()!), 'Continue', 20);
    expect(sheet()).toBeNull();
    await act(async () => { story.release(); });
    await flush(10);
    expect(document.querySelector('[data-chapter-number="1"]')!.textContent).toContain('The tide pulled back from the drowned gate.');
    // One chapter written: the refused tries never reached the model.
    expect(sentWith).toEqual([undefined, 'wrong-token', 'owner-token']);
    expect(story.generate).toHaveBeenCalledTimes(1);
    expect(accessToken.current).toBe('owner-token');
  });

  it('offers the restored reading fonts, keeps Sans as default, and saves the selected face', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository);
    // A reader opens the published story from World Info.
    await render(services, `/app/?story=${created.id}`);
    await click(chaptersAction(), 'Continue', 10);
    expect(address()).toBe(`/app/?story=${created.id}&read=1`);
    const article = () => document.querySelector<HTMLElement>('[data-chapter-number="1"]')!;
    expect(article().style.fontFamily).toContain('SEIHouse Sans');
    await click(document.querySelector('button[aria-label="Reader Settings"]'), 'Reader Settings');
    expect([...document.querySelectorAll<HTMLInputElement>('input[name="reader-text-font"]')].map(input => input.value))
      .toEqual(['seihouse-sans', 'noto-serif', 'literata', 'rubik', 'system-mono']);
    // Font names do not render all the alternate faces just by opening Settings.
    for (const label of document.querySelectorAll<HTMLElement>('[data-control="reader-text-font"] .reader-settings-choice, [data-control="reader-title-font"] .reader-settings-choice')) {
      expect(label.style.fontFamily).toBe('');
    }
    for (const [id, family] of [['literata', 'Literata'], ['rubik', 'Rubik'], ['system-mono', 'ui-monospace']]) {
      await click(document.querySelector(`input[name="reader-text-font"][value="${id}"]`), id);
      expect(article().style.fontFamily).toContain(family);
      expect(JSON.parse(window.localStorage.getItem('novelexpanded-reader-text-settings')!)).toMatchObject({ font: id });
    }
    await click(document.querySelector('button[aria-label="Close Reader Settings"]'), 'Close Settings');
    await click(document.querySelector('button[aria-label="Reader Settings"]'), 'Reader Settings');
    expect(document.querySelector<HTMLInputElement>('input[name="reader-text-font"][value="system-mono"]')!.checked).toBe(true);
    await click(buttonByText('Reset text'), 'Reset text');
    expect(article().style.fontFamily).toContain('SEIHouse Sans');
  });

  it('reads a chapter aloud in the Library\'s voices and keeps the reader\'s speed on this device', async () => {
    const { fake: speech, uninstall } = installFakeSpeechSynthesis();
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    try {
      const story = scriptedWriter();
      const services = appServices(story.writer);
      const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository);
      // A reader opens the published story from World Info.
      await render(services, `/app/?story=${created.id}`);
      await click(chaptersAction(), 'Continue', 10);
      expect(document.querySelector('[data-chapter-number="1"]')).toBeTruthy();

      await click(buttonByText('Listen'), 'Listen');
      expect(speech.spoken.map(utterance => [utterance.text, utterance.voice?.name])).toEqual([['Chapter 1. Low Tide', 'Daniel']]);
      await click(document.querySelector('button[aria-label="Reader Settings"]'), 'Reader Settings');
      await click([...document.querySelectorAll('[role="tab"]')].find(tab => tab.textContent === 'Narration'), 'Narration tab');
      await click(document.querySelector('input[name="read-aloud-rate"][value="1.5"]'), 'Speed 1.5×');
      expect(JSON.parse(window.localStorage.getItem('novelexpanded-reader-read-aloud')!)).toMatchObject({ v: 2, rate: 1.5 });

      // The soundtrack: the note sits with the Reader's bottom bar, and its mute is kept with the reader's other device choices.
      const note = document.querySelector<HTMLButtonElement>('[data-testid="reader-bottom-bar"] [data-testid="story-audio-note"] button');
      expect(note?.getAttribute('aria-label')).toBe('Mute story audio');
      await click(note, 'Mute story audio', 350);
      expect(JSON.parse(window.localStorage.getItem('novelexpanded-reader-audio-mixer')!)).toMatchObject({ masterEnabled: true, masterMuted: true });
      expect(document.querySelector('[data-testid="story-audio-note"]')).not.toBeNull();
    } finally {
      uninstall();
      vi.unstubAllGlobals();
    }
  });

  it('plays the theme songs on its menus, with no model, and never into the Reader', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository);
    const mixer = await render(services);
    const soundtrack = storySoundtrack(mixer);
    const themes = MENU_MUSIC_PIECES.map(piece => piece.id);
    const first = soundtrack.piece();
    expect(themes).toContain(first?.id);
    expect(mixer.getState().layers.soundscapes.requested).toContain(first!.id);

    // The same piece plays on through World Info.
    await click(container.querySelector(`#home-world-${created.id} button[aria-label^="Open ${created.title}"]`), 'the Home card');
    expect(soundtrack.piece()).toBe(first);
    // The Reader never opens to it: Chapter 1, which chose no music, plays the Reader's own.
    await click(chaptersAction(), 'Continue', 10);
    expect(document.querySelector('[data-chapter-number="1"]')).toBeTruthy();
    expect(soundtrack.piece()).not.toBe(first);
    expect(piecesForMood(READER_MUSIC_MOOD, SEN_SOUNDSCAPES).map(piece => piece.id)).toContain(soundtrack.piece()?.id);
    expect(story.generate).not.toHaveBeenCalled();
  });

  it('floats the music note above Home\'s bar while Menu music is on; off, the menus are silent and the note goes', async () => {
    const services = appServices(scriptedWriter().writer);
    const mixer = await render(services);
    const note = () => floatingNote();
    expect(note()?.getAttribute('aria-label')).toBe('Mute sound');
    expect(headerNote()).toBeNull();
    expect(storySoundtrack(mixer).piece()).toBeDefined();
    // One tap silences the app at once.
    await act(async () => { note()!.click(); });
    expect(mixer.getState().preferences).toMatchObject({ masterEnabled: true, masterMuted: true });
    await act(async () => { note()!.click(); });

    // The native header toggle uses the same setting as Profile Settings › Sound.
    await click(document.querySelector('header button[aria-label="Profile and preferences"]'), 'Preferences', 5);
    const musicSwitch = () => document.querySelector<HTMLElement>('[data-testid="workspace-profile-menu"] input[role="switch"]')!;
    expect(musicSwitch()).toBeTruthy();
    await act(async () => { musicSwitch().click(); });
    await flush(5);
    expect(note()).toBeNull();
    expect(storySoundtrack(mixer).piece()).toBeUndefined();
    expect(services.readerPreferences.read('menu-music')).toBe('off');
    await act(async () => { musicSwitch().click(); });
    await flush(5);
    expect(note()).not.toBeNull();
    expect(storySoundtrack(mixer).piece()).toBeDefined();
  });

  it('sends an unknown story home instead of a developer page', async () => {
    await render(appServices(scriptedWriter().writer), '/app/?story=hst_missing&read=1');
    expect(address()).toBe('/app/');
    expect(document.querySelector('[data-testid="novel-expanded-home"]')).toBeTruthy();
  });

  it('says plainly when the writing skills cannot load, and opens on Retry', async () => {
    let fail = true;
    await render(appServices(scriptedWriter().writer, {
      installSkills: async () => {
        if (fail) throw new Error('Official CAPA package CAPA-AUTHOR.spp could not be loaded (503).');
        return officialSkills;
      },
    }));
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('The writing skills could not be loaded.');
    fail = false;
    await click(buttonByText('Retry', container), 'Retry', 20);
    expect(document.querySelector('[data-testid="novel-expanded-home"]')).toBeTruthy();
  });
});


describe('NovelExpanded: the Library Shell', { timeout: 30_000 }, () => {
  it('holds Home and World Info with the app\'s places, and leaves the Reader full-screen', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository);
    await render(services);

    // Home: the Library header, the navigation and the footer around the reader's stories.
    const header = shell()!.querySelector('header')!;
    expect(header.querySelector('.novel-expanded-emblem [data-slot="novel-expanded-icon"]')).not.toBeNull();
    expect(header.querySelector('.novel-expanded-wordmark')).toBeNull();
    expect(header.querySelector('[data-slot="library-header-badge-title"]')).toBeNull();
    expect(header.querySelector('button[aria-label="Profile and preferences"]')).toBeTruthy();
    expect(header.querySelector('button[aria-label="Search for stories"]')).toBeTruthy();
    // On a phone the music note floats above the bar, not in the header.
    expect(floatingNote()).toBeTruthy();
    expect(headerNote()).toBeNull();
    expect([...strip()!.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Home', 'Create', 'Discover', 'Profile']);
    expect(strip()!.querySelector('[aria-current="page"]')?.textContent).toBe('Home');
    // Only places the app has built. Settings sits beside Profile in the laptop sidebar.
    const sidebar = document.querySelector('[data-slot="app-shell-sidebar"]')!;
    expect(sidebar.textContent).toContain('Create');
    expect(sidebar.textContent).toContain('Discover');
    expect(sidebar.textContent).toContain('Settings');
    expect(footer()!.querySelector('.novel-expanded-footer-wordmark')?.getAttribute('alt')).toBe('NovelExpanded');
    expect(footer()!.querySelector('.library-footer-statement')?.textContent).toBe('An Experience by SEIHouse');
    expect([...footer()!.querySelectorAll('.library-footer-legal-link')].map(link => link.textContent)).toEqual(['Terms', 'Privacy', 'Cookies']);
    // No channel is published yet, so the footer shows none.
    expect(footer()!.querySelector('.library-footer-social')).toBeNull();
    expect(document.querySelectorAll('main')).toHaveLength(1);

    // World Info: the same shell, with Home selected.
    await click(container.querySelector(`#home-world-${created.id} button[aria-label^="Open ${created.title}"]`), 'the Home card');
    expect(worldInfo()!.closest('[data-testid="novel-expanded-shell"]')).toBeTruthy();
    expect(strip()!.querySelector('[aria-current="page"]')?.textContent).toBe('Home');
    expect(floatingNote()).toBeTruthy();
    expect(footer()).toBeTruthy();
    expect(document.querySelectorAll('main')).toHaveLength(1);

    // The Reader: immersive, outside the shell, opened at Chapter 1; a reader's Reader writes nothing.
    await click(chaptersAction(), 'Continue', 10);
    expect(document.querySelector('[data-testid="harness-reader"]')).toBeTruthy();
    expect(document.querySelector('[data-chapter-number="1"]')).toBeTruthy();
    expect(shell()).toBeNull();
    expect(strip()).toBeNull();
    expect(footer()).toBeNull();
    // The Reader keeps its own note above its Listen bar.
    expect(floatingNote()).toBeNull();
    expect(story.generate).not.toHaveBeenCalled();

    // Back in World Info, Home in the navigation goes Home.
    await click(buttonByText('Back'), 'Back', 10);
    expect(address()).toBe(`/app/?story=${created.id}`);
    await click(buttonByText('Home', strip()!), 'Home in the navigation');
    expect(address()).toBe('/app/');
    expect(document.querySelector('[data-testid="novel-expanded-home"]')).toBeTruthy();
  });

  it('the Creator Space lists the reader\'s worlds, drafts too: Continue opens the creator\'s Reader, the card and Edit both open the world\'s World Space, Energy opens the Cave', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    // Not yet published: Create still lists it, though Home does not.
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer, regularSeedRecord(), { draft: true });
    await render(services, '/app/?page=create');
    const hub = () => document.querySelector<HTMLElement>('[data-testid="novel-expanded-create-hub"]')!;
    expect(hub().textContent).toContain('1 world');
    expect(hub().querySelector(`button[aria-label^="Open ${created.title}"]`)).toBeTruthy();
    // The browser's Back returns to the Creator Space each time.
    const back = async () => { await act(async () => { window.history.back(); window.dispatchEvent(new PopStateEvent('popstate')); }); await flush(20); };
    // Continue: the creator's Reader, Fate and Create together, which begins the world's Chapter 1.
    await click(buttonByText('Continue', hub()), 'Continue', 20);
    expect(address()).toBe(writeAddress(created.id));
    expect(document.querySelector('[data-testid="harness-reader"]')).toBeTruthy();
    expect(story.generate).toHaveBeenCalledTimes(1);
    await back();
    expect(address()).toBe('/app/?page=create');
    await click(buttonByText('Edit', hub()), 'Edit', 20);
    // Edit: the world's World Space, never its World Info.
    expect(address()).toBe(`/app/?page=create&world=${created.id}`);
    expect(document.querySelector('[data-testid="world-space"] h1')!.textContent).toBe('World Space');
    expect(worldInfo()).toBeNull();
    await back();
    // The card opens the same World Space: the one world, its chapters, inside Create.
    await click(hub().querySelector(`button[aria-label^="Open ${created.title}"]`), 'the world card', 40);
    expect(address()).toBe(`/app/?page=create&world=${created.id}`);
    const world = document.querySelector<HTMLElement>('[data-testid="world-space"]')!;
    expect(world.querySelector('h1')!.textContent).toBe('World Space');
    expect(world.querySelector('[data-testid="world-space-hero"] .world-card-banner-title')!.textContent).toBe(created.title);
    expect(world.querySelector('.world-card-banner-eyebrow')!.textContent).toBe('Your World');
    // One world at a time: the World Space lists no other worlds.
    expect(world.querySelector('[data-world-card="compact"]')).toBeNull();
    expect([...world.querySelectorAll('[role="tab"]')].map(entry => entry.textContent)).toEqual(['Blueprint', 'Chapters', 'Codex', 'Assets', 'Info']);
    // Chapter 1 is still being written, so the world has no chapters yet.
    expect(world.querySelector('[data-testid="world-space-no-chapters"]')).toBeTruthy();
    await click(world.querySelector('button[aria-label="Back to the Creator Space"]'), 'Back to the Creator Space', 20);
    expect(address()).toBe('/app/?page=create');
    await click(hub().querySelector('button.creator-space-stat'), 'Energy', 20);
    expect(address()).toBe('/app/?page=profile&cave=%2Fhome%2Fenergy');
    // Nothing above wrote Chapter 1 a second time.
    expect(story.generate).toHaveBeenCalledTimes(1);
    await act(async () => { story.release(); });
    await flush(20);
  });

  it('Create in the navigation opens the Creator Space; its Create opens Story Seed in the shell\'s workspace mode, with the music note', async () => {
    await render(appServices(scriptedWriter().writer));
    await click(buttonByText('Create', strip()!), 'Create in the navigation', 20);
    expect(address()).toBe('/app/?page=create');
    const hub = document.querySelector<HTMLElement>('[data-testid="novel-expanded-create-hub"]')!;
    expect(hub).toBeTruthy();
    expect(hub.textContent).toContain('Creator Space');
    expect(hub.textContent).toContain('No worlds yet');
    await click(buttonByText('Create', hub), 'Create on the Creator Space', 20);
    expect(address()).toBe('/app/?page=create&seed=new');
    expect(document.querySelector('[data-testid="novel-expanded-create"]')).toBeTruthy();
    await click(document.querySelector('[data-seed-creator-strip] button[data-step="manifest"]'), 'the Manifest step', 20);
    const blueprintCost = () => document.querySelector('.seed-manifest-price .energy-badge, [data-seed-creator-footer] .energy-badge')?.textContent;
    expect(blueprintCost()).toBe('2');
    await act(async () => writeModelPreference('chapters', 'anthropic/claude-opus-5-5'));
    expect(blueprintCost()).toBe('2');
    await act(async () => writeTextRolePreference('blueprint', { model: 'anthropic/claude-opus-5-5' }));
    expect(blueprintCost()).toBe('8');
    // Story Seed's own task bar stands where the global strip was; the note floats above it.
    expect(strip()).toBeNull();
    const bar = document.querySelector<HTMLElement>('nav[aria-label="Story Seed navigation"]')!;
    expect(bar.querySelectorAll('button')).toHaveLength(5);
    expect(bar.querySelector('.seed-creator-footer-back')).toBeNull();
    expect(bar.querySelector('.seed-creator-footer-create')).toBeNull();
    expect(bar.querySelector('.library-workspace-navigation button')).not.toBeNull();
    expect(floatingNote()).toBeTruthy();
    expect(headerNote()).toBeNull();
    // More's Home leaves the creator; Back now walks to the previous seed tab.
    await chooseSeedUtility('Home');
    expect(address()).toBe('/app/?page=create');
    expect(document.querySelector('[data-testid="novel-expanded-create-hub"]')).toBeTruthy();
  });

  it('Search opens the reader\'s stories; the footer opens Help and the draft legal pages', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer);
    await render(services);

    await click(shell()!.querySelector('header button[aria-label="Search for stories"]'), 'Search', 20);
    const results = document.querySelector<HTMLElement>('[role="dialog"]')!;
    for (const label of ['Your stories', 'Create a story', created.title]) expect(results.querySelector(`button[aria-label="${label}"]`)).toBeTruthy();
    await click(results.querySelector(`button[aria-label="${created.title}"]`), 'the story in Search', 60);
    expect(address()).toBe(`/app/?story=${created.id}`);
    expect(worldInfo()).toBeTruthy();

    const menus = footer()!;
    expect(document.body.textContent).not.toContain('Library Help');
    await click(buttonByText('Support', menus), 'Support');
    await click(buttonByText('Help', menus), 'Help in the footer', 60);
    expect(document.body.textContent).toContain('Library Help');
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(30);

    await click(buttonByText('Privacy', footer()!), 'Privacy', 30);
    const page = document.querySelector('[data-legal-document="privacy"]');
    expect(page?.getAttribute('data-legal-status')).toBe('placeholder');
    expect(page?.querySelector('[role="note"]')?.textContent).toContain('Draft placeholder');
  });

  it('keeps the music note in the header on laptops, where the sidebar and the rail replace the bars', async () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(min-width: 1024px)', media: query, onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    }));
    await render(appServices(scriptedWriter().writer));
    expect(headerNote()).toBeTruthy();
    expect(floatingNote()).toBeNull();
    await click(buttonByText('Create', document.querySelector<HTMLElement>('nav[aria-label="Library pathways"]')!), 'Create in the sidebar', 20);
    expect(address()).toBe('/app/?page=create');
    expect(headerNote()).toBeTruthy();
    expect(floatingNote()).toBeNull();
  });

  it('shows the saved reader in the header Portrait and the landscape in the sidebar, with no reader card in the sidebar', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer);
    services.profile.save({ displayName: 'Saved Reader', avatarUrl: '/saved-portrait.png' });
    await render(services);
    const portrait = () => shell()!.querySelector<HTMLButtonElement>('header button[aria-label="Profile and preferences"]')!;
    // The reader is the header's Profile Portrait; the sidebar starts at its pathways.
    expect(shell()!.querySelector('[data-slot="navigation-account-top"], [data-slot="navigation-account"]')).toBeNull();
    expect(portrait().querySelector('img')?.getAttribute('src')).toBe('/saved-portrait.png');
    expect(shell()!.querySelector('[data-slot="navigation-artwork"] img')?.getAttribute('src')).toBe('/manifest-backdrops/immortal-land-4.jpg');

    // Profile changes are read from the same subscribed record, without a reload.
    await act(async () => { services.profile.save({ displayName: 'Renamed Reader', avatarUrl: '/new-portrait.png' }); });
    expect(portrait().querySelector('img')?.getAttribute('src')).toBe('/new-portrait.png');
    await click(container.querySelector(`#home-world-${created.id} button[aria-label^="Open ${created.title}"]`), 'the Home card');
    expect(worldInfo()).toBeTruthy();
    expect(shell()!.querySelector('[data-slot="navigation-artwork"] img')).toBeTruthy();
    // The Portrait opens its menu, not the Cave; Your profile opens the Cave.
    await click(portrait(), 'the Profile Portrait', 20);
    const menu = document.querySelector<HTMLElement>('[data-testid="workspace-profile-menu"]')!;
    expect(menu.querySelector('.workspace-profile-name')?.textContent).toBe('Renamed Reader');
    expect(menu.querySelector('.workspace-profile-badge img')?.getAttribute('src')).toBe('/new-portrait.png');
    expect(address()).not.toBe('/app/?page=profile');
    await click(buttonByText('Your profile', menu), 'Your profile in the menu', 20);
    expect(address()).toBe('/app/?page=profile');
    expect(document.querySelector('[data-testid="novel-expanded-profile"]')).toBeTruthy();
  });

  it('gives a new reader the Profile figure, their name and cultivation rank in the Portrait', async () => {
    await render(appServices(scriptedWriter().writer));
    const portrait = shell()!.querySelector<HTMLButtonElement>('header button[aria-label="Profile and preferences"]')!;
    expect(portrait.querySelector('[data-sen-icon="header-profile"]')).toBeTruthy();
    await click(portrait, 'the Profile Portrait', 20);
    const menu = document.querySelector<HTMLElement>('[data-testid="workspace-profile-menu"]')!;
    expect(menu.querySelector('.workspace-profile-name')?.textContent).toBe('Cultivator');
    expect(menu.querySelector('.workspace-profile-detail')?.textContent).toBe('Reader');
  });

  it('opens the laptop sidebar the way the reader left it on this device', async () => {
    const services = appServices(scriptedWriter().writer);
    services.readerPreferences.write(LIBRARY_SIDEBAR_MODE_KEY, 'compact');
    await render(services);
    expect(document.querySelector('[data-sidebar-mode]')?.getAttribute('data-sidebar-mode')).toBe('compact');
    expect(window.localStorage.getItem(`${NOVEL_EXPANDED_STORAGE.readerPreferences}${LIBRARY_SIDEBAR_MODE_KEY}`)).toBe('compact');
  });

  it('keeps Logo | Search | Familiar | Profile Portrait invariant across tabs, moves page titles below the header, and updates Preferred Language immediately', async () => {
    const services = appServices(scriptedWriter().writer);
    // The reader keeps the Familiar in the header (Settings → Familiar).
    services.profile.save({ familiarInHeader: true });
    await render(services);
    const assertHeaderOrder = () => {
      const header = document.querySelector<HTMLElement>('.workspace-header')!;
      expect(header).toBeTruthy();
      expect(header.querySelector('[data-slot="library-header-badge-title"]')).toBeNull();
      expect(header.querySelector('[data-slot="novel-expanded-icon"]')).not.toBeNull();
      // Sparks lives in Create, never in the header.
      expect(header.querySelector('.dao-sparks-trigger')).toBeNull();
      expect(
        Array.from(header.querySelectorAll('button')).map(button => button.getAttribute('aria-label')),
      ).toEqual(['Search for stories', 'Show Quill actions', 'Profile and preferences']);
    };

    // Home
    assertHeaderOrder();

    // Create: the Creator Space title sits at the top of the page below the header; so does Story Seed's.
    await click(buttonByText('Create', strip()!), 'Create in the navigation', 20);
    assertHeaderOrder();
    expect(document.querySelector('[data-testid="novel-expanded-create-hub"] #creator-space-title')?.textContent).toBe('Creator Space');
    await click(buttonByText('Create', document.querySelector<HTMLElement>('[data-testid="novel-expanded-create-hub"]')!), 'Create on the Creator Space', 20);
    assertHeaderOrder();
    expect(document.querySelector('[data-story-seed-page-heading] [data-page-title]')?.textContent).toBe('Story Seed');
    await chooseSeedUtility('Home');
    expect(document.querySelector('[data-testid="novel-expanded-create-hub"]')).toBeTruthy();

    // Discover: Discover heading sits at the top of the page below the header.
    await click(buttonByText('Discover', strip()!), 'Discover in the navigation', 20);
    assertHeaderOrder();
    expect(document.querySelector('.discover-header h1')?.textContent).toBe('Discover');

    // Profile: Profile title sits at the top of the page below the header.
    await click(buttonByText('Profile', strip()!), 'Profile in the navigation', 50);
    assertHeaderOrder();
    expect(document.querySelector('[data-cave-page-heading] [data-page-title]')?.textContent).toBe('Profile');

    // Preferences compact card changes both interfaceLanguage and defaultReadingLanguage immediately.
    await click(document.querySelector('header button[aria-label="Profile and preferences"]'), 'Preferences in the header', 20);
    const card = document.querySelector<HTMLElement>('[data-testid="workspace-profile-menu"]')!;
    expect(card).toBeTruthy();
    const select = card.querySelector<HTMLSelectElement>('#header-preferred-language')!;
    expect(select.value).toBe('en');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'es');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flush(20);
    expect(document.body.querySelector('[data-cave-language-confirm]')).toBeNull();
    expect(services.profile.read().interfaceLanguage).toBe('es');
    expect(services.profile.read().defaultReadingLanguage).toBe('es');
    expect(document.documentElement.dataset.interfaceLanguage).toBe('es');
  });
});

describe('NovelExpanded: Create', { timeout: 30_000 }, () => {
  it('manifests a local LM Studio Blueprint without opening the access-token sheet', async () => {
    const record = createMockStorySeedRecord({ userId: NOVEL_EXPANDED_READER_ID });
    const { blueprint, ...withoutBlueprint } = record;
    const seeds = createLocalStorySeedRepository({ storageKey: 'test-novelexpanded-seeds' });
    seeds.reset([withoutBlueprint]);
    const requestWorldBlueprint = vi.fn(async () => blueprint!);
    writeTextRolePreference('blueprint', { model: 'lmstudio/loaded' });
    const services = appServices(scriptedWriter().writer, { storySeeds: seeds, requestWorldBlueprint });
    await render(services, '/app/?page=create&seed=new');
    await click(buttonByText('Story Bank', container), 'Story Bank', 200);
    await click(buttonByText('Use Seed', container), 'Use Seed', 200);
    await click(buttonByText('Refine Details', container), 'Refine Details', 200);
    await manifestWorldBlueprint(300);
    expect(document.querySelector('[data-testid="access-token-sheet"]')).toBeNull();
    expect(requestWorldBlueprint).toHaveBeenCalledOnce();
    expect((requestWorldBlueprint.mock.calls[0] as unknown[])[1]).toBe('');
    expect((requestWorldBlueprint.mock.calls[0] as unknown[])[3]).toBe('lmstudio/loaded');
    expect(services.accessToken.current).toBeUndefined();
  });

  it('keeps the access token on this device: leaving Create and coming back does not ask again', async () => {
    const record = createMockStorySeedRecord({ userId: NOVEL_EXPANDED_READER_ID });
    const { blueprint, ...withoutBlueprint } = record;
    const seeds = createLocalStorySeedRepository({ storageKey: 'test-novelexpanded-seeds' });
    seeds.reset([withoutBlueprint]);
    const requestWorldBlueprint = vi.fn(async (_payload: unknown, _accessToken: string) => blueprint!);
    const services = appServices(scriptedWriter().writer, { storySeeds: seeds, requestWorldBlueprint: requestWorldBlueprint as unknown as NovelExpandedServices['requestWorldBlueprint'] });
    await render(services, '/app/');
    const sheet = () => document.querySelector<HTMLFormElement>('[data-testid="access-token-sheet"]');
    const blueprintFromTheBank = async () => {
      await click(buttonByText('Create A World', container), 'Create A World', 20);
      await click(buttonByText('Story Bank', container), 'Story Bank', 200);
      await click(buttonByText('Use Seed', container), 'Use Seed', 200);
      await click(buttonByText('Refine Details', container), 'Refine Details', 200);
      await manifestWorldBlueprint(20);
    };

    await blueprintFromTheBank();
    await typeInto(sheet()!.querySelector('input[type="password"]')!, 'visit-token');
    await click(buttonByText('Continue', sheet()!), 'Continue', 300);
    expect(requestWorldBlueprint).toHaveBeenCalledTimes(1);
    // An unset Blueprint choice uses the Blueprint endpoint's default.
    expect((requestWorldBlueprint.mock.calls[0] as unknown[])[3]).toBeUndefined();

    // Leave Create for Home, then come back for another Blueprint.
    await act(async () => { window.history.back(); });
    await flush(30);
    expect(address()).toBe('/app/');
    await blueprintFromTheBank();
    await flush(300);
    expect(sheet()).toBeNull();
    expect(requestWorldBlueprint.mock.calls.map(call => call[1])).toEqual(['visit-token', 'visit-token']);
    // Kept in the app's saved token, which chapters carry too.
    expect(services.accessToken.current).toBe('visit-token');
  });

  it('asks for the access token before a Blueprint, asks again when it is refused, and starts the story, unpublished, in its creator\'s Reader', async () => {
    const record = createMockStorySeedRecord({ userId: NOVEL_EXPANDED_READER_ID });
    const { blueprint, ...withoutBlueprint } = record;
    const seeds = createLocalStorySeedRepository({ storageKey: 'test-novelexpanded-seeds' });
    seeds.reset([withoutBlueprint]);
    const requestWorldBlueprint = vi.fn(async (_payload: unknown, accessToken: string) => {
      if (accessToken !== 'right-token') throw new BlueprintRequestError('A valid Development Story Seed access token is required.', 401);
      return blueprint!;
    });
    const writer = scriptedWriter();
    const services = appServices(writer.writer, { storySeeds: seeds, requestWorldBlueprint: requestWorldBlueprint as unknown as NovelExpandedServices['requestWorldBlueprint'] });
    await render(services, '/app/');
    // Home's Create A World opens Create.
    await click(buttonByText('Create A World', container), 'Create A World', 20);
    expect(address()).toBe('/app/?page=create&seed=new');

    // The banked seed goes back into Story Seed, then on to a World Blueprint.
    await click(buttonByText('Story Bank', container), 'Story Bank', 200);
    await click(buttonByText('Use Seed', container), 'Use Seed', 200);
    await click(buttonByText('Refine Details', container), 'Refine Details', 200);
    await manifestWorldBlueprint(20);

    const sheet = () => document.querySelector<HTMLFormElement>('[data-testid="access-token-sheet"]');
    expect(sheet(), 'Expected the access token sheet').toBeTruthy();
    expect(requestWorldBlueprint).not.toHaveBeenCalled();
    await typeInto(sheet()!.querySelector('input[type="password"]')!, 'wrong-token');
    await click(buttonByText('Continue', sheet()!), 'Continue', 20);
    expect(sheet()!.textContent).toContain('That token was not accepted.');
    await typeInto(sheet()!.querySelector('input[type="password"]')!, 'right-token');
    await click(buttonByText('Continue', sheet()!), 'Continue', 300);
    expect(requestWorldBlueprint.mock.calls.map(call => call[1])).toEqual(['wrong-token', 'right-token']);
    expect(sheet()).toBeNull();

    // Create Story starts it with the official CAPA skills, unpublished, and opens its World Info, its creator's.
    await click(buttonByText('Create Story', container), 'Create Story', 50);
    const [started] = (services.stories as InMemoryHarnessGenerationRepository).snapshot().stories;
    expect(started.skillLoadout).toEqual(createOfficialCapaDefaultLoadout(record.seed.story.required.style));
    expect(started.visibility ?? 'private').toBe('private');
    expect(address()).toBe(infoAddress(started.id));
    expect(worldInfo()).toBeTruthy();
    // Start Story opens the creator's Reader.
    await click(chaptersAction(), 'Start Story', 20);
    expect(address()).toBe(writeAddress(started.id));
    expect(document.querySelector('[data-testid="harness-reader"]')).toBeTruthy();
    // The creator's Reader: Fate and Create together.
    expect(document.querySelector('[data-testid="reader-actions-button"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="reader-fate-button"]')).toBeNull();
    // A Fate Survival story's Chapter 1 waits on the reader's direction, so nothing is written early.
    await flush(20);
    expect(writer.generate).not.toHaveBeenCalled();

    // The started story's World Info replaced Create, so the browser's Back walks to it, then Home.
    await act(async () => { window.history.back(); });
    await flush(30);
    expect(address()).toBe(infoAddress(started.id));
    await act(async () => { window.history.back(); });
    await flush(30);
    expect(address()).toBe('/app/');
    // Home offers readers only published stories: the new one is not there yet.
    expect(container.querySelector(`#home-world-${started.id}`)).toBeNull();
  });

  it('a Regular story: Create Story begins Chapter 1 at once, opens its World Info, and Start Story opens it in the creator\'s Reader without writing it twice', async () => {
    const record = createMockStorySeedRecord({ userId: NOVEL_EXPANDED_READER_ID });
    record.seed.story.optional.fateSurvival = { ...record.seed.story.optional.fateSurvival, enabled: false };
    const { blueprint, ...withoutBlueprint } = record;
    const seeds = createLocalStorySeedRepository({ storageKey: 'test-novelexpanded-seeds' });
    seeds.reset([withoutBlueprint]);
    const writer = scriptedWriter();
    const services = appServices(writer.writer, { storySeeds: seeds, requestWorldBlueprint: (async () => blueprint!) as unknown as NovelExpandedServices['requestWorldBlueprint'] });
    services.accessToken.current = 'owner-token';
    await render(services, '/app/');
    await click(buttonByText('Create A World', container), 'Create A World', 20);
    await click(buttonByText('Story Bank', container), 'Story Bank', 200);
    await click(buttonByText('Use Seed', container), 'Use Seed', 200);
    await click(buttonByText('Refine Details', container), 'Refine Details', 200);
    await manifestWorldBlueprint(300);
    await click(buttonByText('Create Story', container), 'Create Story', 50);
    const [started] = (services.stories as InMemoryHarnessGenerationRepository).snapshot().stories;
    expect(address()).toBe(infoAddress(started.id));
    // Chapter 1 is already being written while the creator looks over World Info.
    expect(writer.generate).toHaveBeenCalledTimes(1);
    await click(chaptersAction(), 'Start Story', 10);
    expect(address()).toBe(writeAddress(started.id));

    // The Reader, which begins a story with no chapters, finds it still being written:
    // the veil, never a second write; it opens when saved.
    await flush(10);
    expect(document.querySelector('[data-testid="generation-overlay"]')?.textContent).toContain('Chapter 1');
    expect(writer.generate).toHaveBeenCalledTimes(1);
    await act(async () => { writer.release(); });
    await flush(20);
    expect(document.querySelector('[data-chapter-number="1"]')!.textContent).toContain('The tide pulled back from the drowned gate.');
    expect(writer.generate).toHaveBeenCalledTimes(1);
  });

  it('the Blueprint row sits above Portal on the creator\'s World Info and opens the creator\'s Blueprint; a reader\'s World Info has none until it is shared', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer);
    const navigateTo = async (url: string) => { await act(async () => { window.history.pushState({}, '', url); window.dispatchEvent(new PopStateEvent('popstate')); }); await flush(20); };
    // The creator's World Info, opened from Create.
    await render(services, infoAddress(created.id));
    const titles = () => [...worldInfo()!.querySelectorAll('.world-card-info-tools .world-card-info-tool-title')].map(title => title.textContent);
    expect(titles().slice(0, 2)).toEqual(['Blueprint', 'Portal']);
    await click(worldInfo()!.querySelector('[data-testid="world-info-blueprint"]'), 'Blueprint', 20);
    expect(address()).toBe(`/app/?page=create&world=${created.id}&blueprint=1`);
    expect(document.querySelector('[data-testid="harness-story-blueprint"] [data-blueprint-view="creator"]')).toBeTruthy();
    // Its Back returns to the creator's World Info.
    await click(document.querySelector('[data-testid="harness-story-blueprint"] button[aria-label="Back to World Info"]'), 'Back to World Info', 20);
    expect(address()).toBe(infoAddress(created.id));
    // A reader's World Info of the published book: no Blueprint row, since its creator has not shared it.
    await navigateTo(`/app/?story=${created.id}`);
    expect(titles()).not.toContain('Blueprint');
    // A reader's Blueprint address shows the world's page, never the Blueprint.
    await navigateTo(`/app/?story=${created.id}&blueprint=1`);
    expect(document.querySelector('[data-testid="harness-story-blueprint"]')).toBeNull();
    expect(worldInfo()).toBeTruthy();
  });

  it('a chapter keeps writing when the reader leaves the Reader, and is there when they come back', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer, regularSeedRecord(), { draft: true });
    await render(services, '/app/?page=create');
    // Continue opens the creator's Reader, which begins Chapter 1.
    await click(buttonByText('Continue', document.querySelector<HTMLElement>('[data-testid="novel-expanded-create-hub"]')!), 'Continue', 10);
    expect(address()).toBe(writeAddress(created.id));
    expect(story.generate).toHaveBeenCalledTimes(1);

    // Back out mid-write, to its World Info and then the book in Create: the chapter is still being written.
    await click(buttonByText('Back'), 'Back', 10);
    expect(address()).toBe(infoAddress(created.id));
    await click(worldInfo()!.querySelector('button[aria-label="Back to the World Space"]'), 'Back to the World Space', 10);
    expect(address()).toBe(`/app/?page=create&world=${created.id}`);
    expect(document.querySelector('[data-testid="world-space-no-chapters"]')).toBeTruthy();
    await act(async () => { story.release(); });
    await flush(20);
    expect(document.querySelector('[data-testid="world-space-chapter"][data-chapter-number="1"]')).toBeTruthy();
    // Come back through the world's Read (its World Info) and Continue: Chapter 1 is there, written once.
    await click(document.querySelector('[data-testid="world-space-hero"] .world-card-banner-open'), 'the world card', 10);
    expect(address()).toBe(infoAddress(created.id));
    await click(chaptersAction(), 'Continue', 10);
    expect(address()).toBe(writeAddress(created.id));
    expect(document.querySelector('[data-chapter-number="1"]')!.textContent).toContain('The tide pulled back from the drowned gate.');
    expect(story.generate).toHaveBeenCalledTimes(1);
  });
});

describe('NovelExpanded: publishing, and the creator\'s and the reader\'s Readers', { timeout: 30_000 }, () => {
  const searchResults = async () => {
    await click(shell()!.querySelector('header button[aria-label="Search for stories"]'), 'Search', 20);
    return document.querySelector<HTMLElement>('[role="dialog"]')!;
  };
  const closeSearch = async () => {
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await flush(30);
  };

  it('a draft with no chapter yet cannot be published: readers could not begin it', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer, regularSeedRecord(), { draft: true });
    await render(services, `/app/?page=create&world=${created.id}`);
    // Publish lives in Info, never by Read.
    expect(document.querySelector('[data-testid="world-space-header"] [data-testid="world-space-publish"]')).toBeNull();
    await openWorldInfoTab();
    await click(document.querySelector('[data-testid="world-space-publish"]'), 'Publish', 20);
    const sheet = document.querySelector<HTMLElement>('[data-testid="world-space-publish-sheet"]')!;
    expect(sheet.textContent).toContain('Write Chapter 1 first');
    expect(buttonByText('Publish', sheet)!.disabled).toBe(true);
    expect(findStory((services.stories as InMemoryHarnessGenerationRepository).snapshot(), created.id)!.visibility ?? 'private').toBe('private');
  });

  it('Home and Search offer only published stories: a draft appears there once its creator publishes it from Create', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository, { draft: true });
    await render(services);

    // Home: the draft is not offered, so Home is still empty.
    expect(container.querySelector(`#home-world-${created.id}`)).toBeNull();
    expect(container.textContent).toContain('Your stories appear here');
    // Search: its places, but not the draft.
    let results = await searchResults();
    expect(results.querySelector('button[aria-label="Your stories"]')).toBeTruthy();
    expect(results.querySelector(`button[aria-label="${created.title}"]`)).toBeNull();
    await closeSearch();

    // Create lists it; its world view publishes it, asking once.
    await click(buttonByText('Create', strip()!), 'Create in the navigation', 20);
    const hub = document.querySelector<HTMLElement>('[data-testid="novel-expanded-create-hub"]')!;
    await click(hub.querySelector(`button[aria-label^="Open ${created.title}"]`), 'the world card', 40);
    expect(address()).toBe(`/app/?page=create&world=${created.id}`);
    await openWorldInfoTab();
    const publish = () => document.querySelector<HTMLElement>('[data-testid="world-space-publish"]')!;
    expect(publish().getAttribute('data-published')).toBeNull();
    expect(publish().textContent).toBe('Publish');
    await click(publish(), 'Publish', 20);
    const confirm = () => document.querySelector<HTMLElement>('[data-testid="world-space-publish-sheet"]');
    expect(confirm(), 'Expected Publish to ask first').toBeTruthy();
    expect(confirm()!.textContent).toContain('Publish this world?');
    expect(confirm()!.textContent).toContain('Readers will find it on Home and in Search.');
    // Nothing is published until the creator confirms.
    expect(findStory((services.stories as InMemoryHarnessGenerationRepository).snapshot(), created.id)!.visibility ?? 'private').toBe('private');
    expect(container.querySelector('[data-testid="world-space-standing"]')?.textContent).toContain('Draft');
    await click(buttonByText('Publish', confirm()!), 'Publish in the confirmation', 20);
    expect(confirm()).toBeNull();
    expect(publish().getAttribute('data-published')).toBe('true');
    expect(publish().textContent).toBe('Published');
    expect(container.querySelector('[data-testid="world-space-standing"]')?.textContent).toContain('Published');
    expect(findStory((services.stories as InMemoryHarnessGenerationRepository).snapshot(), created.id)!.visibility).toBe('public');

    // Search, from here, now offers it; so does Home.
    results = await searchResults();
    expect(results.querySelector(`button[aria-label="${created.title}"]`)).toBeTruthy();
    await closeSearch();
    await click(buttonByText('Home', strip()!), 'Home in the navigation', 20);
    expect(address()).toBe('/app/');
    expect(container.querySelector(`#home-world-${created.id} button[aria-label^="Open ${created.title}"]`)).toBeTruthy();
    // Publishing changed who may read it, nothing else: no chapter was written.
    expect(story.generate).not.toHaveBeenCalled();
  });

  it('a published story\'s Reader is Fate alone and never writes; the creator\'s Reader from Create keeps Fate and Create', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    // Published before its creator wrote a chapter: a reader's Start Story must not write one.
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer);
    await render(services, `/app/?story=${created.id}`);
    await click(chaptersAction(), 'Start Story', 20);
    expect(address()).toBe(`/app/?story=${created.id}&read=1`);
    expect(document.querySelector('[data-testid="harness-reader"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="generation-overlay"]')).toBeNull();
    expect(story.generate).not.toHaveBeenCalled();
    // Its rightmost action is Fate alone: no Fate and Create, no Create.
    const fate = document.querySelector<HTMLButtonElement>('[data-testid="reader-fate-button"]')!;
    expect(fate).toBeTruthy();
    expect(fate.getAttribute('aria-label')).toBe('Open Fate');
    expect(document.querySelector('[data-testid="reader-actions-button"]')).toBeNull();
    expect(document.querySelector('[aria-label="Fate and Create"]')).toBeNull();
    expect(buttonByText('Create')).toBeUndefined();

    // The creator's Reader of the same world, from Create's Continue: Fate and Create together.
    await click(buttonByText('Back'), 'Back', 10);
    await click(buttonByText('Create', strip()!), 'Create in the navigation', 20);
    await click(buttonByText('Continue', document.querySelector<HTMLElement>('[data-testid="novel-expanded-create-hub"]')!), 'Continue', 20);
    expect(address()).toBe(writeAddress(created.id));
    expect(document.querySelector('[data-testid="reader-actions-button"]')?.getAttribute('aria-label')).toBe('Fate and Create');
    expect(document.querySelector('[data-testid="reader-fate-button"]')).toBeNull();
    // The creator's Reader is where the story's Chapter 1 is written.
    expect(story.generate).toHaveBeenCalledTimes(1);
    await act(async () => { story.release(); });
    await flush(20);
    expect(document.querySelector('[data-chapter-number="1"]')).toBeTruthy();
    // Its creator may rewrite the newest chapter, and Fate and Create offers Create mode.
    await click(buttonByText('Rewrite this chapter'), 'Rewrite this chapter', 10);
    expect(document.querySelector('form[aria-label="Rewrite Chapter 1"]')).toBeTruthy();
    await click(document.querySelector('[data-testid="reader-actions-button"]'), 'Fate and Create', 20);
    expect(document.querySelector('[data-testid="reader-actions-picker"] [data-testid="reader-create-button"]')).toBeTruthy();

    // A reader of the published story, from Home, reads that chapter with Fate alone: no Rewrite, no Create.
    await click(buttonByText('Back'), 'Back', 20);
    expect(address()).toBe(infoAddress(created.id));
    await click(buttonByText('Home', strip()!), 'Home in the navigation', 20);
    await click(container.querySelector(`#home-world-${created.id} button[aria-label^="Open ${created.title}"]`), 'the Home card', 20);
    await click(chaptersAction(), 'Continue', 20);
    expect(address()).toBe(`/app/?story=${created.id}&read=1`);
    expect(document.querySelector('[data-chapter-number="1"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="reader-fate-button"]')?.getAttribute('aria-label')).toBe('Open Fate');
    expect(document.querySelector('[data-testid="reader-actions-button"]')).toBeNull();
    expect(document.querySelector('[data-testid="reader-create-button"]')).toBeNull();
    expect(buttonByText('Rewrite this chapter')).toBeUndefined();
    expect(document.querySelector('form[aria-label^="Rewrite Chapter"]')).toBeNull();
    expect(story.generate).toHaveBeenCalledTimes(1);
  });

  it('the world view\'s Info holds when the book was created and last updated, and Export saves the whole book', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository, { draft: true });
    await render(services, `/app/?page=create&world=${created.id}`);
    const world = () => document.querySelector<HTMLElement>('[data-testid="world-space"]')!;
    await click([...world().querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(tab => tab.textContent === 'Info'), 'Info', 10);
    const info = world().querySelector<HTMLElement>('[data-testid="world-space-info"]')!;
    const saved = findStory((services.stories as InMemoryHarnessGenerationRepository).snapshot(), created.id)!;
    expect(info.querySelector('[data-testid="world-space-created"] time')!.getAttribute('datetime')).toBe(saved.createdAt);
    expect(info.querySelector('[data-testid="world-space-updated"] time')!.getAttribute('datetime')).toBe(saved.updatedAt);
    const createObjectURL = vi.fn(() => 'blob:book');
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await click(info.querySelector('[data-testid="world-space-export"]'), 'Export book', 10);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clicked).toHaveBeenCalledTimes(1);
    clicked.mockRestore();
    expect(info.querySelector('[role="alert"]')).toBeNull();
  });

  it('the world view\'s Read opens the book\'s World Info, its creator\'s, whose Start or Continue opens the creator\'s Reader', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository);
    await render(services, `/app/?page=create&world=${created.id}`);
    await click(document.querySelector('[data-testid="world-space-hero"] .world-card-banner-open'), 'the world card', 20);
    expect(address()).toBe(infoAddress(created.id));
    expect(worldInfo()).toBeTruthy();
    // Even a published book's World Info, opened from Create, is its creator's.
    await click(chaptersAction(), 'Continue', 20);
    expect(address()).toBe(writeAddress(created.id));
    expect(document.querySelector('[data-testid="reader-actions-button"]')).toBeTruthy();
    await click(buttonByText('Back'), 'Back', 20);
    expect(address()).toBe(infoAddress(created.id));
    await click(worldInfo()!.querySelector('button[aria-label="Back to the World Space"]'), 'Back to the World Space', 20);
    expect(address()).toBe(`/app/?page=create&world=${created.id}`);
  });

  it('a reader\'s link to a draft opens its creator\'s Reader in its place', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository, { draft: true });
    await render(services, '/app/');
    const entries = window.history.length;
    await act(async () => {
      window.history.pushState(null, '', `/app/?story=${created.id}&read=1`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await flush(30);
    // Replaced, not added to: the draft's reader address is gone from the history.
    expect(address()).toBe(writeAddress(created.id));
    expect(window.history.length).toBe(entries + 1);
    expect(document.querySelector('[data-testid="reader-actions-button"]')?.getAttribute('aria-label')).toBe('Fate and Create');
    expect(document.querySelector('[data-testid="reader-fate-button"]')).toBeNull();
    expect(document.querySelector('[data-chapter-number="1"]')).toBeTruthy();
    expect(story.generate).not.toHaveBeenCalled();
    await act(async () => { window.history.back(); });
    await flush(30);
    expect(address()).toBe('/app/');
  });

  it('a chapter from the world\'s Chapters opens in the creator\'s Reader in Create mode, whose Back returns to Chapters', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository, { chapters: 2, draft: true });
    await render(services, `/app/?page=create&world=${created.id}`);
    await click(document.querySelector('[data-testid="world-space"] button[aria-label="Open Chapter 2"]'), 'Open Chapter 2', 20);
    expect(address()).toBe(`${writeAddress(created.id, 2)}&create=1`);
    expect(document.querySelector('[data-testid="harness-reader"]')).toBeTruthy();
    // It opens at that chapter, not where the reader left off, in Create mode with every tag lit.
    const authoring = document.querySelector('[data-testid="chapter-authoring"]');
    expect(authoring?.getAttribute('data-chapter-number')).toBe('2');
    expect(document.querySelector('[data-testid="create-mode-panel"]')?.getAttribute('data-lit')).toBe('all');
    expect(document.querySelector('[data-testid="reader-actions-button"]')?.getAttribute('aria-label')).toBe('Fate and Create');

    await click(buttonByText('Back'), 'Back', 20);
    expect(address()).toBe(`/app/?page=create&world=${created.id}`);
    expect(document.querySelector('[data-testid="world-space-chapter"][data-chapter-number="2"]')).toBeTruthy();
    expect(story.generate).not.toHaveBeenCalled();
  });
});

describe('NovelExpanded: Story Settings and cover art', { timeout: 30_000 }, () => {
  it('Create\'s Plugins holds the story\'s CAPA skills and Settings its media; what the reader changes there is the new story\'s', async () => {
    const record = createMockStorySeedRecord({ userId: NOVEL_EXPANDED_READER_ID });
    record.seed.story.optional.fateSurvival = { ...record.seed.story.optional.fateSurvival, enabled: false };
    const { blueprint, ...withoutBlueprint } = record;
    const seeds = createLocalStorySeedRepository({ storageKey: 'test-novelexpanded-seeds' });
    seeds.reset([withoutBlueprint]);
    const writer = scriptedWriter();
    const services = appServices(writer.writer, { storySeeds: seeds, requestWorldBlueprint: (async () => blueprint!) as unknown as NovelExpandedServices['requestWorldBlueprint'] });
    services.accessToken.current = 'owner-token';
    await render(services, '/app/?page=create&seed=new');

    // Story Seed's Plugins: the Writer skills the story starts with.
    await chooseSeedUtility('Plugins');
    const plugins = document.querySelector<HTMLElement>('[data-testid="create-story-plugins"]');
    expect(plugins, 'Expected the Writer plugins in Create').toBeTruthy();
    const pacing = plugins!.querySelector<HTMLSelectElement>('#harness-skill-pacing')!;
    expect(pacing.value).not.toBe('');
    // The reader takes Pacing off; the choice waits on this device until Manifest.
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(pacing, '');
      pacing.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flush(20);
    expect(readStorySettingsDraft(services.readerPreferences)).toEqual({ skills: { pacing: null } });
    await click(document.querySelector('button[aria-label="Close plugins"]'), 'Close plugins', 50);
    // Story Seed's Settings: the language and Reading Mode, then the media the story starts with.
    await chooseSeedUtility('Settings');
    const settings = document.querySelector<HTMLElement>('[data-testid="create-story-settings"]');
    expect(settings, 'Expected Story Settings in Create').toBeTruthy();
    // The story's Sound Words start from the Library's preset; the reader takes one away.
    const soundWords = settings!.querySelector<HTMLElement>('[data-testid="story-settings-sound-words"]')!;
    expect(soundWords.querySelector('[data-testid="sound-words-count"]')?.textContent).toBe('30/30');
    await click(soundWords.querySelector('button[aria-label="Remove chime"]'), 'Remove chime', 20);
    const chosenWords = LIBRARY_SOUND_WORDS_PRESET.words.filter(word => word !== 'chime');
    expect(readStorySettingsDraft(services.readerPreferences)).toEqual({ skills: { pacing: null }, soundWords: chosenWords });
    await click(document.querySelector('button[aria-label="Close settings"]'), 'Close settings', 50);

    await click(buttonByText('Story Bank', container), 'Story Bank', 200);
    await click(buttonByText('Use Seed', container), 'Use Seed', 200);
    await click(buttonByText('Refine Details', container), 'Refine Details', 200);
    await manifestWorldBlueprint(300);
    await click(buttonByText('Create Story', container), 'Create Story', 50);
    const [started] = (services.stories as InMemoryHarnessGenerationRepository).snapshot().stories;
    const { pacing: _pacing, ...withoutPacing } = createOfficialCapaDefaultLoadout(record.seed.story.required.style);
    expect(started.skillLoadout).toEqual(withoutPacing);
    expect(started.soundWords).toEqual(chosenWords);
    // The draft became the story's; the next story starts from its own defaults.
    expect(readStorySettingsDraft(services.readerPreferences)).toEqual({});
  });

  it('Create\'s Plugins installs a skill package into a slot and keeps it on the device for the new story', async () => {
    const services = appServices(scriptedWriter().writer);
    await render(services, '/app/?page=create&seed=new');
    await chooseSeedUtility('Settings');
    const settings = document.querySelector<HTMLElement>('[data-testid="create-story-settings"]')!;
    // The Library's own media counts as equipped.
    expect(settings.querySelector('[data-testid="media-loadout-count"]')?.textContent).toBe('3/3 equipped');
    await click(document.querySelector('button[aria-label="Close settings"]'), 'Close settings', 50);
    await chooseSeedUtility('Plugins');
    const plugins = document.querySelector<HTMLElement>('[data-testid="create-story-plugins"]')!;
    const styleImport = [...plugins.querySelectorAll('details')].find(details => details.querySelector('summary')?.textContent === 'Upload SPP to Style')!;
    expect(styleImport, 'Expected an upload on the Style slot').toBeTruthy();
    const bytes = new Uint8Array(await createPack({
      name: 'Grand Style', description: 'Test-only style.',
      files: [{ path: 'assets/style.md', mediaType: 'text/markdown', data: new Uint8Array(new TextEncoder().encode('Write with grandeur.')) }],
      extensions: { 'seihouse.capa': { slot: 'style' } } as never,
    }));
    const input = styleImport.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [new File([bytes], 'Grand Style v1.0.0.spp')], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await flush(100);
    await click([...styleImport.querySelectorAll('button')].find(button => button.textContent === 'Install and equip in Style') ?? null, 'Install and equip', 100);
    const draft = readStorySettingsDraft(services.readerPreferences);
    expect(draft.skills?.style?.id).toMatch(/^spp:/);
    expect(services.saveImportedSkill).toHaveBeenCalledWith(expect.objectContaining({ id: draft.skills!.style!.id, slot: 'style', instructions: 'Write with grandeur.' }));
    expect(plugins.querySelector<HTMLSelectElement>('#harness-skill-style')!.value).toContain(draft.skills!.style!.id);
  });

  it('a Create draft naming a pack no longer unlocked starts the story with the Library\'s own sounds', async () => {
    const services = appServices(scriptedWriter().writer);
    writeStorySettingsDraft(services.readerPreferences, { media: { soundCues: { id: 'gone-pack', version: '1.0.0' } } });
    const controller = new HarnessGenerationController({ repository: services.stories, modelAdapter: services.writer, installedSkills: officialSkills });
    await controller.hydrate();
    const record = regularSeedRecord();
    const story = await startHarnessStoryFromSeed(controller, buildInitialStoryGenerationPayload(record.seed, createStoryAdministrativeMetadata({
      storyId: 'story-1', creatorId: record.userId, sourceSeedId: record.id, originalLanguage: 'en',
    }), record.blueprint!, 10), { draft: readStorySettingsDraft(services.readerPreferences), installedSkills: officialSkills });
    expect(story.mediaLoadout).toBeUndefined();
    expect(story.skillLoadout).toEqual(createOfficialCapaDefaultLoadout(record.seed.story.required.style));
    // A host with no presets leaves the words to the story's recordings.
    expect(story.soundWords).toBeUndefined();
  });

  it('a story started without changing its Sound Words keeps the first preset\'s as its own', async () => {
    const services = appServices(scriptedWriter().writer);
    const controller = new HarnessGenerationController({ repository: services.stories, modelAdapter: services.writer, installedSkills: officialSkills });
    await controller.hydrate();
    const record = regularSeedRecord();
    const story = await startHarnessStoryFromSeed(controller, buildInitialStoryGenerationPayload(record.seed, createStoryAdministrativeMetadata({
      storyId: 'story-1', creatorId: record.userId, sourceSeedId: record.id, originalLanguage: 'en',
    }), record.blueprint!, 10), { draft: {}, installedSkills: officialSkills, soundWordPresets: [LIBRARY_SOUND_WORDS_PRESET] });
    expect(story.soundWords).toEqual(LIBRARY_SOUND_WORDS_PRESET.words);
    expect(story.soundWords).not.toBe(LIBRARY_SOUND_WORDS_PRESET.words);
  });

  it('Story View makes a cover with the Router\'s image model, keeps it on the device, and Home wears it', async () => {
    // jsdom has no object URLs; a browser shows the kept image through one.
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:cover-1'), revokeObjectURL: vi.fn() });
    writeModelPreference('images', 'google/gemini-3-pro-image');
    writeModelPreference('codex-images', 'minimax/MiniMax-H3-Image-Highspeed');
    const storyCovers = createMemoryStoryCoverStore();
    const requestStoryCover = vi.fn(async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }));
    const writer = scriptedWriter();
    const services = appServices(writer.writer, { storyCovers, requestStoryCover });
    const record = regularSeedRecord();
    record.seed.world.optional.worldFoundations.mainCharacter!.appearance = 'A lean young man with black hair and pale blue robes.';
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, writer.writer, record);
    await render(services, `/app/?story=${created.id}`);

    // The cover itself says Manifest; one cover is made and worn.
    await click(worldInfo()!.querySelector('[aria-label="Manifest cover art"]'), 'Manifest on the cover', 20);
    expect(document.querySelector<HTMLButtonElement>('.story-cover-option[data-count="1"]')?.disabled).toBe(true);
    await click(document.querySelector('button[aria-label^="Manifest "][aria-label$=" portrait"]'), 'Manifest protagonist', 40);
    expect(services.requestCodexPicture).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ card: expect.anything() }),
      { model: 'minimax/MiniMax-H3-Image-Highspeed', accessToken: undefined });
    expect(document.querySelector<HTMLButtonElement>('.story-cover-option[data-count="1"]')?.disabled, document.querySelector('[role="dialog"]')?.textContent).toBe(false);


    await click(document.querySelector('.story-cover-option[data-count="1"]'), 'One cover', 20);
    expect(requestStoryCover).toHaveBeenCalledTimes(1);
    expect(requestStoryCover).toHaveBeenCalledWith(expect.objectContaining({ title: created.title }), { model: 'google/gemini-3-pro-image', accessToken: undefined });
    // The cover, and beside it the one chance the story has used.
    expect((await storyCovers.loadAll()).map(cover => cover.storyId).sort()).toEqual([created.id, `${created.id}#cover-makings`]);
    expect(worldInfo()!.querySelector('[data-world-card="info-cover"] img')?.getAttribute('src')).toBe('blob:cover-1');

    await click(document.querySelector('button[aria-label="Back to your stories"]'), 'Back to your stories', 20);
    expect(container.querySelector(`#home-world-${created.id} img`)?.getAttribute('src')).toBe('blob:cover-1');
  });

  it('asks for the access token once when three covers reach the visitor limit, then makes all three with it', async () => {
    let made = 0;
    Object.assign(URL, { createObjectURL: vi.fn(() => `blob:cover-${++made}`), revokeObjectURL: vi.fn() });
    const requestStoryCover = vi.fn(async (_story: unknown, options?: { accessToken?: string }) => {
      if (!options?.accessToken) throw new StoryCoverRequestError('This Development action has reached its temporary request limit.', 429);
      return new Blob([new Uint8Array([1])], { type: 'image/png' });
    });
    const writer = scriptedWriter();
    const services = appServices(writer.writer, { requestStoryCover: requestStoryCover as unknown as NovelExpandedServices['requestStoryCover'] });
    const record = regularSeedRecord();
    record.seed.world.optional.worldFoundations.mainCharacter!.appearance = 'A lean young man with black hair and pale blue robes.';
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, writer.writer, record);
    await render(services, `/app/?story=${created.id}`);
    await click(worldInfo()!.querySelector('[aria-label="Manifest cover art"]'), 'Manifest on the cover', 20);
    expect(document.querySelector<HTMLButtonElement>('.story-cover-option[data-count="1"]')?.disabled).toBe(true);
    await click(document.querySelector('button[aria-label^="Manifest "][aria-label$=" portrait"]'), 'Manifest protagonist', 40);
    expect(services.requestCodexPicture).toHaveBeenCalledTimes(1);
    expect(document.querySelector<HTMLButtonElement>('.story-cover-option[data-count="1"]')?.disabled, document.querySelector('[role="dialog"]')?.textContent).toBe(false);


    await click(document.querySelector('.story-cover-option[data-count="3"]'), 'Three to choose from', 20);
    const sheet = document.querySelector<HTMLFormElement>('[data-testid="access-token-sheet"]')!;
    expect(sheet.textContent).toContain('covers are limited to 3 every 30 minutes');
    await typeInto(sheet.querySelector('input[type="password"]')!, 'owner-token');
    await click(buttonByText('Continue', sheet), 'Continue', 50);
    // Asked for once; the three refused are asked for again with the token.
    expect(requestStoryCover.mock.calls.map(call => call[1]?.accessToken)).toEqual([undefined, undefined, undefined, 'owner-token', 'owner-token', 'owner-token']);
    expect(services.accessToken.current).toBe('owner-token');
    expect(document.querySelector('[data-testid="story-cover-stage"]')?.textContent).toContain('Cover 1 of 3');
  });
});

describe('NovelExpanded: the Profile', { timeout: 30_000 }, () => {
  const cave = () => document.querySelector<HTMLElement>('[data-testid="novel-expanded-profile"]');
  const recall = (name = 'Quill') => document.querySelector<HTMLButtonElement>(`.workspace-header [aria-label="Show ${name} actions"]`);
  const companion = () => document.querySelector<HTMLElement>('.familiar-companion');
  const summon = async (name = 'Quill') => {
    await click(recall(name), `the ${name} recall`);
    await click(document.querySelector('[aria-label="Expand Familiar"]'), 'Expand Familiar');
  };

  it('does not have the Familiar greet a new reader by itself; its Guides, beside its microphone, play guides right there', async () => {
    const readerPreferences = createLocalReaderPreferenceStorage(NOVEL_EXPANDED_STORAGE.readerPreferences);
    const profile = createDeviceProfileStore({ storage: readerPreferences, uid: NOVEL_EXPANDED_READER_ID });
    await render(appServices(scriptedWriter().writer, { readerPreferences, profile }));
    const card = () => document.querySelector<HTMLElement>('[data-front-desk-greeting]');
    for (let tries = 0; !recall() && tries < 20; tries++) await flush(20);
    // The app's own welcome comes first (to be built); the Familiar waits its turn, in the header.
    await flush(100);
    expect(card()).toBeNull();
    expect(companion()).toBeNull();
    await summon();
    await click(document.querySelector('.familiar-companion .familiar-trigger'), 'the Familiar');
    await click(document.querySelector('.familiar-companion [aria-label="Talk to Familiar"]'), 'Talk to Familiar', 20);
    await click(document.querySelector('[data-front-desk-guides-open]'), 'Guides', 20);
    // The guide plays in the Familiar's own card, with its microphone under it.
    const playing = () => document.querySelector<HTMLElement>('[data-front-desk-guides-playing]');
    expect(playing()?.querySelector('[data-front-desk-guide-open]')?.getAttribute('data-front-desk-guide-open')).toBe('meet-your-familiar');
    expect(playing()?.closest('.front-desk-card')?.querySelector('.front-desk-card-mic')).toBeTruthy();
    // The guide takes the place of Home's action buttons; closing it brings them back.
    expect(document.querySelector('.front-desk-card-actions')).toBeNull();
    await click(playing()!.querySelector('[data-front-desk-guides-close]'), 'Close guides', 20);
    expect(playing()).toBeNull();
    expect(document.querySelector('.front-desk-card-actions')).toBeTruthy();
    expect(card()).toBeNull();
    expect(address()).toBe('/app/');
  });

  it('opens Discover from navigation without mock catalogue content', async () => {
    await render(appServices(scriptedWriter().writer));
    await click(buttonByText('Discover', strip()!), 'Discover in the navigation', 20);
    expect(address()).toBe('/app/?page=discover');
    expect(document.querySelector('[data-testid="novel-expanded-discover"]')).toBeTruthy();
    expect(strip()!.querySelector('[aria-current="page"]')?.textContent).toBe('Discover');
    expect(document.querySelector('.discover-sample-notice')).toBeNull();
    expect(document.querySelector('.discover-fate')).toBeNull();
    expect(document.querySelector('[data-testid="discover-sample-note"]')).toBeNull();
    expect(document.querySelector('ul[aria-label="Stories"]')).toBeNull();
    expect(document.body.textContent).not.toContain('The Last Lotus of the Jade Empire');
    // Selecting Discover again on Discover adds no history entry.
    const entries = window.history.length;
    await click(buttonByText('Discover', strip()!), 'Discover again', 20);
    expect(window.history.length).toBe(entries);
  });

  it('shows event announcements only in the Discover Events tab', async () => {
    await render(appServices(scriptedWriter().writer));
    expect(document.querySelector('[data-discover-events]')).toBeNull();
    await click(buttonByText('Discover', strip()!), 'Discover');
    await click(buttonByText('Rankings', document.querySelector('.discover-view-rail')!), 'Rankings');
    expect(document.querySelector('[data-discover-events]')).toBeNull();
    await click(document.querySelector('.discover-navigation a[href*="section=events"]'), 'Events');
    expect(address()).toBe('/app/?page=discover&section=events');
    const events = document.querySelector('[data-discover-events]')!;
    expect(events.textContent).toContain('Mystery Week');
    expect(events.textContent).toContain('Coming soon');
    expect(document.querySelector('.discover-view-rail')).toBeNull();
  });

  it('discovers published stories and opens their real World Info, keeping drafts private', async () => {
    const services = appServices(scriptedWriter().writer);
    const repository = services.stories as InMemoryHarnessGenerationRepository;
    const published = await startedStory(repository, services.writer);
    const draftSeed = regularSeedRecord();
    draftSeed.seed.world.optional.worldIdentity.title = 'Unpublished book';
    draftSeed.blueprint!.title = 'Unpublished book';
    const draft = await startedStory(repository, services.writer, draftSeed, { draft: true });
    await render(services, '/app/?page=discover');
    const catalogue = document.querySelector('ul[aria-label="Stories"]')!;
    expect(catalogue.textContent).toContain(published.title);
    expect(catalogue.textContent).not.toContain(draft.title);
    expect(catalogue.querySelectorAll('[data-world-card="compact-tile"]')).toHaveLength(1);
    await click(catalogue.querySelector('button'), 'Published story');
    expect(address()).toBe(`/app/?story=${published.id}`);
    expect(worldInfo()).toBeTruthy();
    expect(document.querySelector('[data-testid="discover-sample-note"]')).toBeNull();
  });

  it('keeps encyclopedia articles, alias searches and reading defaults inside Discover', async () => {
    const services = appServices(scriptedWriter().writer);
    services.profile.save({ defaultReadingLanguage: 'ja', defaultChapterWritingStyle: 'Easy Read' });
    await render(services, '/app/?page=discover&section=events');
    await click(document.querySelector('.discover-navigation a[href*="lore=index"]'), 'Lore in Discover navigation', 20);
    await act(async () => { await import('../components/discover/shared/loreLocales').then(module => module.loadLoreLocale('ja')); });
    expect(address()).toBe('/app/?page=discover&lore=index');
    const encyclopedia = () => document.querySelector<HTMLElement>('[data-encyclopedia]')!;
    const preferences = encyclopedia().querySelectorAll<HTMLSelectElement>('select');
    expect([...preferences].map(select => select.value)).toEqual(['ja', 'Easy Read']);
    expect(strip()!.querySelector('[aria-current="page"]')?.textContent).toBe('Discover');
    const historyLength = window.history.length;
    await typeInto(encyclopedia().querySelector('input')!, 'Origin Infant');
    expect(window.history.length).toBe(historyLength);
    expect(encyclopedia().querySelectorAll('.encyclopedia-result')).toHaveLength(1);
    await click(encyclopedia().querySelector('.encyclopedia-result'), 'Nascent Soul');
    expect(new URLSearchParams(window.location.search).get('lore')).toBe('nascent-soul');
    expect(new URLSearchParams(window.location.search).get('q')).toBe('Origin Infant');
    expect(encyclopedia().querySelector('[data-reading-mode]')?.getAttribute('data-reading-mode')).toBe('Easy Read');
    expect(encyclopedia().textContent).toContain('元婴');
    expect(encyclopedia().querySelector('.encyclopedia-prose div[lang="ja"]')?.textContent).toMatch(/[ぁ-ゖァ-ヺ]/u);
    await click(encyclopedia().querySelectorAll('.encyclopedia-breadcrumb a')[1], 'back to the directory');
    expect(encyclopedia().querySelector<HTMLInputElement>('input')?.value).toBe('Origin Infant');
    await click(document.querySelector('.discover-navigation a[href="/app/?page=discover"]'), 'back to Discover stories');
    expect(address()).toBe('/app/?page=discover');
    expect(document.querySelector('.discover-fate')).toBeNull();
    expect(services.profile.read()).toMatchObject({ defaultReadingLanguage: 'ja', defaultChapterWritingStyle: 'Easy Read' });
    expect(services.writer.generate).not.toHaveBeenCalled();
  });

  it('navigates Discover creators and Codex while keeping Lore a direct encyclopedia link', async () => {
    await render(appServices(scriptedWriter().writer), '/app/?page=discover&section=creators');
    expect(document.querySelector('.discover-navigation [aria-current="page"]')?.textContent).toBe('Creators');
    expect(document.querySelector('ul[aria-label="Creators"]')).toBeNull();
    await click(document.querySelector('.discover-navigation a[href*="section=codex"]'), 'Codex');
    expect(address()).toBe('/app/?page=discover&section=codex');
    expect(document.querySelector('ul[aria-label="Codex characters"]')).toBeNull();
    await click(buttonByText('Items', document.querySelector('.discover-view-rail')!), 'Items');
    expect(document.querySelector('ul[aria-label="Codex items"]')).toBeNull();
    await click(document.querySelector('.discover-navigation a[href*="lore=index"]'), 'Lore');
    expect(address()).toBe('/app/?page=discover&lore=index');
    expect(document.querySelector('[data-encyclopedia]')).toBeTruthy();
    expect(document.querySelector('.discover-genre-select')).toBeNull();
    expect(document.querySelector('[data-testid="novel-expanded-discover"]')?.textContent).not.toContain('Heavenly Rankings');
  });

  it('opens the Cave from the navigation, on the practice account, inside the app\'s places', async () => {
    await render(appServices(scriptedWriter().writer));
    await click(buttonByText('Profile', strip()!), 'Profile in the navigation', 100);
    expect(address()).toBe('/app/?page=profile&cave=%2Fhome');
    expect(cave()).toBeTruthy();
    // The Cave draws the Library's navigation itself, with the app's places.
    expect([...strip()!.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Home', 'Create', 'Discover', 'Profile']);
    expect(strip()!.querySelector('[aria-current="page"]')?.textContent).toBe('Profile');
    // The practice account opens with the most QI a tester could want.
    expect(cave()!.querySelector('[data-cave-qi]')?.textContent).toBe('1,000,000 to spend');
    // The music note floats above the Cave's bar on a phone, and the Familiar waits in the header.
    expect(floatingNote()).toBeTruthy();
    expect(companion()).toBeNull();
    expect(recall()).toBeTruthy();
    // The Cave's logo goes Home, and so does Home in the navigation.
    expect(document.querySelector<HTMLAnchorElement>('.workspace-header a[aria-label="Return to Library"]')?.getAttribute('href')).toBe('/app/');
    await click(buttonByText('Home', strip()!), 'Home in the navigation');
    expect(address()).toBe('/app/');
    expect(document.querySelector('[data-testid="novel-expanded-home"]')).toBeTruthy();
  });

  it('Settings keeps the reader\'s choices on the device; what needs a server says it is not in the app yet', async () => {
    const services = appServices(scriptedWriter().writer);
    await render(services, '/app/?page=profile&cave=/settings', undefined);
    await flush(100);
    expect(cave()!.querySelector('[data-cave-settings]')).toBeTruthy();
    // Account and server pieces still show, each disabled with the note.
    const notes = [...cave()!.querySelectorAll('[data-cave-not-yet-built]')].map(note => note.textContent);
    expect(notes.length).toBeGreaterThanOrEqual(5);
    expect(new Set(notes)).toEqual(new Set(['Not in the app yet.']));
    for (const name of ['Sever Link', 'Redeem Code', 'Shortcuts', 'Import Scroll']) {
      expect(buttonByText(name, cave()!)?.disabled, name).toBe(true);
    }
    // Advanced Tools › Model Router opens the Router itself, over the Cave.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(modelRouterStatus({ GEMINI_API_KEY: 'g', OPENAI_API_KEY: 'o' })), { status: 200 })));
    await click(buttonByText('Model Router', cave()!), 'Model Router', 20);
    const router = document.body.querySelector('[role="dialog"][aria-modal="true"]')!;
    expect(router.textContent).toContain('Live speech');
    expect(router.textContent).toContain('Text to speech');
    await click(router.querySelector('[aria-label="Close Model Router"]'), 'Close Model Router', 10);
    expect(document.body.querySelector('[aria-label="Close Model Router"]')).toBeNull();
    // Usage beside it: what this device made, in Energy.
    recordUsage({ kind: 'chapter', model: 'google/gemini-3.8-flash' });
    await click(buttonByText('Usage', cave()!), 'Usage', 20);
    const usage = document.body.querySelector('[role="dialog"][aria-modal="true"]')!;
    expect(usage.querySelector('[data-usage-group="chapters"]')?.textContent).toBe('1 chapter written4 Energy');
    await click(usage.querySelector('[aria-label="Close Usage"]'), 'Close Usage', 10);
    expect(document.body.querySelector('[aria-label="Close Usage"]')).toBeNull();
    // Familiar settings live on the Familiar page; Settings leads there.
    await click(buttonByText('Open the Familiar page', cave()!), 'Open the Familiar page', 20);
    expect(cave()!.querySelector('[data-familiar-stage]')).toBeTruthy();
    // Every Familiar is unlocked on the practice account; making one active equips it everywhere at once.
    const slide = () => cave()!.querySelector('[data-familiar-slide]')?.getAttribute('data-familiar-slide');
    for (let step = 0; step < 13 && slide() !== 'phoenix'; step++) {
      await click(cave()!.querySelector('[aria-label="Next Familiar"]'), 'Next Familiar', 5);
    }
    expect(slide()).toBe('phoenix');
    await click(cave()!.querySelector('[data-familiar-activate]'), 'Make active', 20);
    expect(services.profile.read().familiarId).toBe('phoenix');
    expect(recall('Phoenix')).toBeTruthy();
    // The companion's settings open from the page's settings button, over the whole app.
    await click(cave()!.querySelector('[data-familiar-settings-open]'), 'Familiar settings', 10);
    const setting = (label: string) => document.body.querySelector<HTMLButtonElement>(`[data-familiar-settings] [role="switch"][aria-label="${label}"]`)!;
    // Keep in the header: on by default, the Familiar waits in the header until called; off, it floats.
    expect(setting('Keep in the header').getAttribute('aria-checked')).toBe('true');
    expect(companion()).toBeNull();
    expect(recall('Phoenix')).toBeTruthy();
    await act(async () => { setting('Keep in the header').click(); });
    await flush(10);
    expect(services.profile.read().familiarInHeader).toBe(false);
    expect(setting('Keep in the header').getAttribute('aria-checked')).toBe('false');
    expect(companion()).toBeTruthy();
    expect(recall('Phoenix')).toBeNull();
    await act(async () => { setting('Keep in the header').click(); });
    await flush(10);
    expect(services.profile.read().familiarInHeader).toBeUndefined();
    expect(companion()).toBeNull();
    expect(recall('Phoenix')).toBeTruthy();
    expect(recall('Quill')).toBeNull();
    // Live talk (beta): off by default, so the Familiar listens the usual way; on, it is kept on the device.
    expect(setting('Live talk').closest('[data-familiar-setting]')!.textContent).toContain('Beta');
    expect(setting('Live talk').getAttribute('aria-checked')).toBe('false');
    await act(async () => { setting('Live talk').click(); });
    await flush(10);
    expect(services.profile.read().familiarLiveTalk).toBe(true);
    // Say "Familiar" (beta): off by default; on, it is kept on the device.
    expect(setting('Say “Familiar”').getAttribute('aria-checked')).toBe('false');
    await act(async () => { setting('Say “Familiar”').click(); });
    await flush(10);
    expect(services.profile.read().familiarWakeWord).toBe(true);
  });

  it('translates the interface across all 30 languages in Settings, previews during confirmation, reverts on cancel, and persists when kept', async () => {
    const services = appServices(scriptedWriter().writer);
    services.profile.save({ displayName: 'Home' });
    await render(services, '/app/?page=profile&cave=/settings', undefined);
    await flush(100);
    const select = () => cave()!.querySelector<HTMLSelectElement>('#cave-interface-language')!;
    const confirmDialog = () => document.body.querySelector<HTMLElement>('[data-cave-language-confirm]');
    expect(select()).toBeTruthy();
    const optionCodes = [...select().querySelectorAll('option')].map(option => option.value);
    expect(optionCodes).toHaveLength(30);

    const chooseInterfaceLanguage = async (code: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select(), code);
        select().dispatchEvent(new Event('change', { bubbles: true }));
      });
      await flush(15);
    };

    for (const code of optionCodes.filter(code => code !== 'en')) {
      await chooseInterfaceLanguage(code);
      expect(confirmDialog(), `Expected confirmation dialog for ${code}`).toBeTruthy();
      expect(document.documentElement.dataset.interfaceLanguage).toBe(code);
      expect(document.documentElement.dir).toBe(['ar', 'he', 'fa', 'ur'].includes(code) ? 'rtl' : 'ltr');
      expect(confirmDialog()!.textContent).not.toContain('Confirm Language Change');
      expect(cave()!.textContent).not.toContain('Interface Language');
    }

    const revertButton = confirmDialog()!.querySelectorAll<HTMLButtonElement>('button')[1]!;
    await click(revertButton, 'No, Revert Back', 20);
    expect(confirmDialog()).toBeNull();
    expect(document.documentElement.dataset.interfaceLanguage).toBe('en');
    expect(cave()!.textContent).toContain('Interface Language');
    expect(document.querySelector('.workspace-header .workspace-search-field')?.getAttribute('aria-label')).toBe('Search for stories');

    await chooseInterfaceLanguage('zh-CN');
    expect(confirmDialog()!.textContent).toContain('确认更改语言');
    expect(cave()!.textContent).toContain('界面语言');
    expect(cave()!.querySelector('[data-cave-aura-preview]')?.textContent).toBe('Home');
    expect(document.querySelector('.workspace-header .workspace-search-field')?.getAttribute('aria-label')).toBe('搜索故事');
    const keepButton = confirmDialog()!.querySelectorAll<HTMLButtonElement>('button')[0]!;
    await click(keepButton, 'Yes, Keep Changes (zh-CN)', 20);
    expect(confirmDialog()).toBeNull();
    expect(services.profile.read().interfaceLanguage).toBe('zh-CN');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(cave()!.textContent).toContain('界面语言');
    expect(cave()!.querySelector('[data-cave-aura-preview]')?.textContent).toBe('Home');
    expect(document.querySelector('.workspace-header .workspace-search-field')?.getAttribute('aria-label')).toBe('搜索故事');

    await click(strip()!.querySelectorAll<HTMLButtonElement>('button')[0], 'Home in the navigation', 20);
    expect(address()).toBe('/app/');
    expect(container.textContent).toContain('您的故事将显示在这里');
    expect(footer()!.querySelector('.library-footer-language')?.textContent).toContain('中文');
  });

  it('makes the profile picture from the reader\'s photo: three to choose from, the chosen one kept on the device', async () => {
    let n = 0;
    const requestProfilePicture = vi.fn(async () => new Blob([new Uint8Array([++n])], { type: 'image/png' }));
    const services = appServices(scriptedWriter().writer, { requestProfilePicture, accessToken: { current: 'owner-token' } });
    await render(services, '/app/?page=profile&cave=/home', undefined);
    await flush(100);
    await click(cave()!.querySelector('[data-cave-portrait] button'), 'the portrait', 20);
    const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog().textContent).toContain('Profile picture');
    expect(dialog().textContent).not.toContain('Divine Mirror');
    const make = () => [...dialog().querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.startsWith('Make my portraits'));
    // A photo first; the cost shows beside the button.
    expect(make()?.disabled).toBe(true);
    expect(dialog().querySelector('.energy-action-cost')?.textContent).toBe('30');
    const input = dialog().querySelector<HTMLInputElement>('[data-portrait-photo]')!;
    Object.defineProperty(input, 'files', { value: [new File(['me'], 'me.jpg', { type: 'image/jpeg' })], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await flush(20);
    await click(make(), 'Make my portraits', 50);
    expect(requestProfilePicture).toHaveBeenCalledTimes(3);
    expect(requestProfilePicture).toHaveBeenCalledWith({ data: btoa('me'), mimeType: 'image/jpeg' }, expect.objectContaining({ accessToken: 'owner-token' }));
    const choices = [...dialog().querySelectorAll<HTMLButtonElement>('.portrait-builder-choice')];
    expect(choices).toHaveLength(3);
    expect(dialog().querySelectorAll('.portrait-builder-download')).toHaveLength(3);
    expect(dialog().querySelector('[data-energy-spend]')?.getAttribute('data-energy-spend')).toBe('30');
    await click(choices[1], 'the second portrait');
    await click(buttonByText('Use this portrait', dialog()), 'Use this portrait', 50);
    expect(services.profile.read().avatarUrl).toBe(`data:image/png;base64,${btoa(String.fromCharCode(2))}`);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(cave()!.querySelector('[data-cave-portrait] img')?.getAttribute('src')).toBe(services.profile.read().avatarUrl);
  });

  it('World Info\'s chapter selector shows the whole book and opens the Reader at the chosen chapter', async () => {
    const story = scriptedWriter();
    story.release();
    const services = appServices(story.writer);
    const repository = services.stories as InMemoryHarnessGenerationRepository;
    const created = await startedStory(repository, story.writer);
    const controller = new HarnessGenerationController({ repository, modelAdapter: story.writer, installedSkills: officialSkills });
    await controller.hydrate();
    await controller.generateNextChapter(created.id, 'fixture');
    await controller.generateNextChapter(created.id, 'fixture');
    await render(services, `/app/?story=${created.id}`);
    // The Blueprint lives in Create; World Info offers the book instead.
    expect(worldInfo()!.querySelector('.world-card-info-blueprint')).toBeNull();
    await click(worldInfo()!.querySelector('button.world-card-info-chapters-button'), 'Chapters', 20);
    const rows = [...document.querySelectorAll<HTMLButtonElement>('.world-card-chapters-row')];
    expect(rows.map(row => row.getAttribute('aria-label'))).toEqual(['Chapter 1: Low Tide', 'Chapter 2: Low Tide']);
    await click(rows[1], 'Chapter 2', 50);
    expect(address()).toBe(`/app/?story=${created.id}&read=1`);
    expect((await services.readerState.load(created.id))?.lastReadChapter).toBe(2);
    // The choice is for that one visit: read back to Chapter 1, leave by the browser's Back, and
    // Continue opens at Chapter 1, the latest place, not the chapter chosen before.
    await click(document.querySelector('button[aria-label="Previous Chapter"]'), 'Previous Chapter', 20);
    expect((await services.readerState.load(created.id))?.lastReadChapter).toBe(1);
    await act(async () => { window.history.back(); window.dispatchEvent(new PopStateEvent('popstate')); });
    await flush(20);
    expect(address()).toBe(`/app/?story=${created.id}`);
    await click(worldInfo()!.querySelector('[data-world-info-chapters="action"]'), 'Continue', 50);
    expect(address()).toBe(`/app/?story=${created.id}&read=1`);
    expect((await services.readerState.load(created.id))?.lastReadChapter).toBe(1);
  });

  it('A story\'s Blueprint still opens at its own address; its creator edits and saves it, and Back returns', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    // Unpublished: its creator may still edit its Blueprint.
    const created = await startedStory(services.stories as InMemoryHarnessGenerationRepository, story.writer, regularSeedRecord(), { draft: true });
    await render(services, `/app/?story=${created.id}&blueprint=1`);
    await flush(20);
    const page = document.querySelector<HTMLElement>('[data-story-blueprint]')!;
    expect(page.getAttribute('data-blueprint-view')).toBe('creator');
    expect(page.getAttribute('data-blueprint-editable')).toBe('true');
    expect(page.querySelector('h1')?.textContent).toBe(created.title);
    // The creator changes a field and saves: a new Foundation revision.
    const before = (await services.stories.load()).foundations.filter(revision => revision.storyId === created.id).length;
    const outline = page.querySelector<HTMLTextAreaElement>('textarea')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => { setter.call(outline, `${outline.value} Edited by its creator.`); outline.dispatchEvent(new Event('input', { bubbles: true })); });
    await click(buttonByText('Save Blueprint', page), 'Save Blueprint', 50);
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Blueprint saved');
    const after = (await services.stories.load()).foundations.filter(revision => revision.storyId === created.id).length;
    expect(after).toBe(before + 1);
    await click(document.querySelector('[aria-label="Back to World Info"]'), 'Back to World Info', 20);
    // A draft's World Info is its creator's, in Create.
    expect(address()).toBe(infoAddress(created.id));
    expect(worldInfo()).toBeTruthy();
  });

  it('Sparks in the Creator Space: a spark kept goes to the Story Bank, and one begun opens in Create with its whole Origin', async () => {
    const requestStorySpark = vi.fn(async () => ({ premise: 'A sword writes letters to its first owner.', genre: 'Xianxia', title: 'Letters From the Blade', style: 'chinese' as const, survival: false, inventedGenre: false, aside: 'Hm.', voice: 'Elder' }));
    const services = appServices(scriptedWriter().writer, { requestStorySpark, getStorySparkStatus: vi.fn(async () => ({ configured: true })) });
    services.profile.save({ defaultReadingLanguage: 'ja', defaultChapterWritingStyle: 'Easy Read' });
    // jsdom never finishes exit animations, which would hold the previous spark.
    MotionGlobalConfig.skipAnimations = true;
    onTestFinished(() => { MotionGlobalConfig.skipAnimations = false; });
    await render(services);
    // Not on Home and not in the header: Sparks lives in Create.
    expect(document.querySelector('.dao-sparks-trigger')).toBeNull();
    await click(buttonByText('Create', strip()!), 'Create in the navigation', 20);
    const hub = document.querySelector<HTMLElement>('[data-testid="novel-expanded-create-hub"]')!;
    expect(hub.querySelectorAll('.dao-sparks-trigger')).toHaveLength(1);
    expect(document.querySelector('header .dao-sparks-trigger')).toBeNull();
    await click(hub.querySelector('button[aria-label="Sparks: story ideas"]'), 'Sparks', 20);
    const panel = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Sparks"]')!;
    expect(panel().querySelector('[role="switch"][aria-label="Fate Survival"]')).toBeNull();
    await click([...panel().querySelectorAll('button')].find(button => /Seek a spark/.test(button.textContent ?? '')), 'Seek a spark', 1100);
    expect(requestStorySpark).toHaveBeenCalledTimes(1);
    expect(requestStorySpark).toHaveBeenCalledWith(expect.not.objectContaining({ fateSurvival: true }), undefined, expect.any(AbortSignal), expect.any(Function));
    expect(panel().textContent).toContain('A sword writes letters to its first owner.');
    await click(panel().querySelector('[aria-label="Keep in Story Bank"]'), 'Keep', 20);
    expect((await services.storySeeds.list(NOVEL_EXPANDED_READER_ID)).map(record => [record.seed.story.required.premise, record.seed.story.required.genre, record.originalLanguage]))
      .toEqual([['A sword writes letters to its first owner.', 'Xianxia', 'ja']]);
    await click(buttonByText('Use this spark', panel()), 'Use this spark', 200);
    const saved = await services.storySeeds.list(NOVEL_EXPANDED_READER_ID);
    expect(saved).toHaveLength(2);
    expect(address()).toBe(`/app/?page=create&seed=${saved[0].id}`);
    expect(document.querySelector('[data-testid="novel-expanded-create"]')).not.toBeNull();
    expect(document.querySelector<HTMLTextAreaElement>('#core-premise-input')?.value).toBe('A sword writes letters to its first owner.');
    expect(document.querySelector<HTMLInputElement>('#origin-story-title-input')?.value).toBe('Letters From the Blade');
    expect(saved[0].seed.story.required.style).toBe('chinese');
    expect(saved[0].seed.story.required.storyTags.length).toBeGreaterThan(0);
    expect(saved[0].seed.story.optional).toMatchObject({ fateSurvival: { enabled: false, pressure: 'immortal' }, startedFrom: 'story-spark' });
  });

  it('Sparks inside an open Story Seed fills that seed\'s Origin instead of starting a new one', async () => {
    const requestStorySpark = vi.fn(async () => ({ premise: 'A lantern keeper hears the dead bargain.', genre: 'Xianxia', title: 'The Lantern Debt', style: 'chinese' as const, survival: false, inventedGenre: false }));
    const services = appServices(scriptedWriter().writer, { requestStorySpark, getStorySparkStatus: vi.fn(async () => ({ configured: true })) });
    MotionGlobalConfig.skipAnimations = true;
    onTestFinished(() => { MotionGlobalConfig.skipAnimations = false; });
    await render(services, '/app/?page=create&seed=new');
    const origin = document.querySelector('#seed-workspace-origin-title')!.parentElement!;
    await click(origin.querySelector('button[aria-label="Sparks: story ideas"]'), 'Sparks in the Origin', 20);
    const panel = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Sparks"]');
    // No Keep here: the spark is for this seed.
    expect(panel()!.querySelector('[aria-label="Keep in Story Bank"]')).toBeNull();
    await click([...panel()!.querySelectorAll('button')].find(button => /Seek a spark/.test(button.textContent ?? '')), 'Seek a spark', 1100);
    await click([...panel()!.querySelectorAll('button')].find(button => /Use this spark/.test(button.textContent ?? '')), 'Use this spark', 50);
    expect(panel()).toBeNull();
    expect(address()).toBe('/app/?page=create&seed=new');
    expect(document.querySelector<HTMLTextAreaElement>('#core-premise-input')?.value).toBe('A lantern keeper hears the dead bargain.');
    expect(document.querySelector<HTMLInputElement>('#origin-story-title-input')?.value).toBe('The Lantern Debt');
    expect(await services.storySeeds.list(NOVEL_EXPANDED_READER_ID)).toHaveLength(0);
  });

  it('Store in the Profile Portrait menu opens the official Celestial Store, not a creator shop', async () => {
    await render(appServices(scriptedWriter().writer));
    await click(shell()!.querySelector('header button[aria-label="Profile and preferences"]'), 'the Profile Portrait', 20);
    const menu = document.querySelector<HTMLElement>('[data-testid="workspace-profile-menu"]')!;
    await click([...menu.querySelectorAll('button')].find(button => button.textContent === 'Store'), 'Store', 100);
    expect(address()).toBe(`/app/?page=profile&cave=${encodeURIComponent('/home/store')}`);
    const store = document.querySelector<HTMLElement>('[data-cave-destination="store"]')!;
    expect(store).toBeTruthy();
    expect(store.querySelector('.celestial-store-title')?.textContent).toContain('Celestial Store');
    expect(store.querySelector('[data-store-shelf="familiars"]')).toBeTruthy();
    expect(document.querySelector('[data-cave-destination="storefront"]')).toBeNull();
  });

  it('Sign in in the Profile Portrait menu shows the sign-in screen, marked not connected, with nothing to send', async () => {
    await render(appServices(scriptedWriter().writer));
    await click(shell()!.querySelector('header button[aria-label="Profile and preferences"]'), 'the Profile Portrait', 20);
    const menu = document.querySelector<HTMLElement>('[data-testid="workspace-profile-menu"]')!;
    expect(menu.querySelector('.workspace-profile-name')?.textContent).toBe('Cultivator');
    expect(menu.textContent).toContain('Not connected yet');
    await click([...menu.querySelectorAll('button')].find(button => button.textContent?.startsWith('Sign in')), 'Sign in', 20);
    const signIn = document.querySelector<HTMLElement>('[data-testid="novel-expanded-sign-in"]')!;
    expect(signIn).toBeTruthy();
    expect(signIn.querySelector('[data-sign-in-unavailable]')?.textContent).toContain('not connected yet');
    for (const label of ['Continue with Google', 'Continue with Apple', 'Continue with Email']) {
      expect(buttonByText(label, signIn)?.disabled).toBe(true);
    }
    await click(signIn.querySelector('button[aria-label="Close sign in"]'), 'Close sign in', 20);
    expect(document.querySelector('[data-testid="novel-expanded-sign-in"]')).toBeNull();
  });

  it('a new Story Seed in Create starts from the profile\'s reading language and Reading Mode', async () => {
    const services = appServices(scriptedWriter().writer);
    services.profile.save({ defaultReadingLanguage: 'ja', defaultChapterWritingStyle: 'Easy Read' });
    await render(services, '/app/?page=create&seed=new');
    await click(buttonByText('Save Draft') ?? buttonByText('Saved'), 'Save Draft', 200);
    const saved = await services.storySeeds.list(NOVEL_EXPANDED_READER_ID);
    expect(saved.map(record => [record.originalLanguage, record.seed.story.optional.chapterWritingStyle])).toEqual([['ja', 'Easy Read']]);
  });

  it('one Familiar for the app: summoned once, it stays from page to page, into the Reader, whose top bar holds its recall', async () => {
    const story = scriptedWriter();
    const services = appServices(story.writer);
    const created = await publishedStoryWithChapter(services.stories as InMemoryHarnessGenerationRepository);
    services.profile.save({ familiarInHeader: true });
    await render(services);
    // Kept in the header, it starts minimized, its recall in the header.
    expect(companion()).toBeNull();
    await summon();
    expect(companion()).toBeTruthy();
    expect(recall()).toBeNull();
    // Profile and Create keep the same companion.
    const summoned = companion();
    await click(buttonByText('Profile', strip()!), 'Profile in the navigation', 50);
    expect(companion()).toBe(summoned);
    await click(buttonByText('Home', strip()!), 'Home in the navigation');
    // The Reader keeps the same Familiar; minimized, its recall sits in the Reader's top bar beside Reader Settings.
    await click(container.querySelector(`#home-world-${created.id} button[aria-label^="Open ${created.title}"]`), 'the Home card');
    await click(chaptersAction(), 'Continue', 10);
    expect(document.querySelector('[data-testid="harness-reader"]')).toBeTruthy();
    expect(companion()).toBe(summoned);
    await click(document.querySelector('[aria-label="Minimize Familiar"]'), 'Minimize Familiar');
    expect(companion()).toBeNull();
    const bar = document.querySelector<HTMLElement>('[data-testid="reader-top-bar"]')!;
    expect(bar.querySelector('[data-testid="reader-companion"] [aria-label="Show Quill actions"]')).toBeTruthy();
  });
});
