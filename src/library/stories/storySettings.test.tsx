// @vitest-environment jsdom
import { act, useMemo, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryHarnessGenerationRepository } from '../../test-utils/InMemoryHarnessGenerationRepository';
import { writtenChapter } from '../../test-utils/writtenChapter';
import { installAudioMediaStubs, renderWithDevAudio } from '../../test-utils/renderWithDevAudio';
import { findStory, HarnessGenerationController, type HarnessGenerationModelAdapter, type HarnessSkillManifest } from '@seihouse/sen/harness-generation';
import type { ReaderPreferenceStorage } from '@seihouse/sen/reader-runtime';
import {
  applyStorySettingsDraft, readStorySettingsDraft, StoryPages, storyCoverRequest, storyHomeWorlds, useLibraryStories, writeStorySettingsDraft,
  STORY_SETTINGS_DRAFT_KEY, type LibraryStories, type LibraryStoriesOptions, type CodexPictureService, type StoryCoverService,
} from '@seihouse/library/stories';
import { LIBRARY_BASE_MEDIA } from '../../host/media/libraryCatalog';
import { createMemoryDeviceMediaPackStore, DeviceMediaUrls } from '../../host/media/deviceMediaPacks';
import { useDeviceMediaPacks } from '../../host/media/useDeviceMediaPacks';
import { inspectHarnessSkillPackage } from '../../host/generation/capa/sppSkills';
import '../../test-utils/singleByteArray';
import { createPack } from 'seihouse-productions-package';
import { COVER_REVEAL_HOLD_MS } from './StoryCoverManifest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const VERSA = { id: 'versa', name: 'VERSA', logoUrl: '/versa.png', colorClass: 'text-human' };
const GOAL = { arcNumber: 1, goals: [{ id: 'arc-1-name', text: 'Reclaim her name.', chapters: 30 }] };
const receipt = { provider: 'gemini' as const, model: 'fixture', generatedAt: '2026-10-08T12:00:00.000Z', usage: { source: 'unavailable' as const } };

/** A writer whose chapter waits until the test releases it, so a chapter can be "being written". */
const gatedWriter = () => {
  let release = () => undefined as void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const adapter: HarnessGenerationModelAdapter = {
    getServerInfo: async () => ({ provider: 'gemini', configured: true, models: [{ id: 'fixture', label: 'Fixture' }], defaultModel: 'fixture' }),
    generate: (async () => {
      await gate;
      return { rawProviderResponse: JSON.stringify(writtenChapter({
        title: 'Low Tide', paragraphs: ['The tide pulled back from the drowned gate.'],
        arcCompletion: { goalId: 'arc-1-name', completed: false, evidence: '' }, recap: 'Mara returns.', chapterFunction: 'progression',
        nextProgression: 'Mara climbs.', nextWorldBuilding: 'The keeper speaks.', nextConflict: 'The wardens come.',
      })), providerReceipt: receipt };
    }) as unknown as HarnessGenerationModelAdapter['generate'],
    arcOperation: async () => ({ rawProviderResponse: JSON.stringify({ plan: GOAL, destinedEnding: 'Mara reclaims her name.' }), providerReceipt: receipt }),
  };
  return { adapter, release: () => release() };
};

const createStory = async (repository: InMemoryHarnessGenerationRepository, adapter: HarnessGenerationModelAdapter) => {
  const setup = new HarnessGenerationController({ repository, modelAdapter: adapter });
  await setup.hydrate();
  return setup.createStory({
    title: 'The Drowned Name', premise: 'A courier returns to the drowned city that erased her name.', genre: 'Xianxia',
    destinedEnding: 'Mara reclaims her name.', initialArcPlan: GOAL,
    worldAtChapterZero: { cards: [{ key: 'world:character:mara', name: 'Mara', kind: 'character', mainCharacter: true, enteredInChapter: 0, slots: { appearance: 'A young woman in blue robes.', gender: 'female' } }] },
    cast: [{ name: 'Mara', role: 'Main character', isMainCharacter: true, relationshipToMC: 'Self' }],
  });
};

let latest: LibraryStories | undefined;
let latestCovers: StoryCoverService | undefined;
const portraitBytes = new Blob(['portrait'], { type: 'image/png' });
const portraits: CodexPictureService = {
  pictureOf: () => 'blob:protagonist', imageOf: async () => portraitBytes,
  referenceOf: async () => ({ data: btoa('portrait'), mimeType: 'image/png' }),
  keep: async () => undefined, manifest: async () => undefined,
};
const keep = vi.fn();
const letGo = vi.fn();
function Host({ repository, adapter, storyId, makeCover, options = {} }: {
  repository: InMemoryHarnessGenerationRepository; adapter: HarnessGenerationModelAdapter; storyId: string;
  /** The host's cover maker; the host keeps the one chosen, as the app does. */
  makeCover?: StoryCoverService['make'];
  /** The host's media and installers. */
  options?: Partial<LibraryStoriesOptions>;
}) {
  const stories = useLibraryStories({ repository, modelAdapter: adapter, ...options });
  latest = stories;
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [madeCounts, setMadeCounts] = useState<Record<string, number>>({});
  const covers = useMemo<StoryCoverService | undefined>(() => makeCover && {
    coverUrl: id => urls[id],
    madeCount: id => madeCounts[id] ?? 0,
    make: async (id, request, count) => {
      const result = await makeCover(id, request, count);
      if (result.urls.length) setMadeCounts(current => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
      return result;
    },
    keep: async (id, url) => { keep(id, url); setUrls(current => ({ ...current, [id]: url })); },
    letGo,
  }, [makeCover, urls, madeCounts]);
  latestCovers = covers;
  return <StoryPages stories={stories} storyId={storyId} page="info" writingAgent={VERSA} covers={covers} codexPictures={makeCover ? portraits : undefined}
    onOpenReader={() => undefined} onCloseReader={() => undefined} onBack={() => undefined} />;
}

let container: HTMLDivElement;
let root: Root;
const flush = async (ms = 0) => { await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); }); };
const click = async (element: HTMLElement | null | undefined, label: string) => {
  expect(element, `Expected ${label}`).toBeTruthy();
  await act(async () => { element!.click(); });
  await flush();
};
const settings = () => container.querySelector<HTMLElement>('[data-testid="story-view-settings"]');
/** World Info's Settings card, which holds Story Settings. */
const settingsCard = () => container.querySelector<HTMLButtonElement>('button.world-card-info-settings-card');
const buttonByText = (text: string) => [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === text);
const select = async (element: HTMLSelectElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await flush();
};

beforeEach(() => {
  installAudioMediaStubs();
  latest = undefined;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });

describe('Story Settings in World Info\'s Settings card', () => {
  it('opens to the story\'s language, Reading Mode, CAPA skills and media, and saves a Reading Mode for the chapters to come', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    await act(async () => root.render(renderWithDevAudio(<Host repository={repository} adapter={writer.adapter} storyId={story.id} options={{ baseMedia: LIBRARY_BASE_MEDIA }} />)));
    await flush();

    // Closed until the reader opens it, so World Info stays about the story.
    const toggle = settingsCard()!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[data-testid="story-settings"]')).toBeNull();
    await click(toggle, 'Story Settings');

    expect(container.querySelector('[data-testid="story-settings-language"]')!.textContent).toBe('English');
    // Hand-equipped slots offer the installed skills; managed slots say what fills them.
    expect(container.querySelector('#harness-skill-author')).toBeTruthy();
    expect(container.querySelector('[data-testid="harness-fate-slot"]')!.getAttribute('data-status')).toBe('Not used');
    // The developer page's inspection stays there.
    expect(container.querySelector('[data-testid="harness-official-requirements"]')).toBeNull();
    expect(settings()!.textContent).not.toContain('View skill instructions');
    // No other packs: the Library's own sounds play, and count as equipped.
    expect(container.querySelector('[data-testid="story-media-soundCues-default"]')!.textContent).toBe('The Library’s own Sound Cues');
    expect(container.querySelector('[data-testid="story-media-soundscapes-default"]')!.textContent).toBe('The Library’s own Soundscapes');
    expect(container.querySelector('[data-testid="media-loadout-count"]')!.textContent).toBe('3/3 equipped');
    expect(settings()!.textContent).not.toContain('Not used by new chapters yet');

    await select(container.querySelector<HTMLSelectElement>('[data-testid="story-settings"] select')!, 'Easy Read');
    expect(findStory(latest!.state!, story.id)!.chapterWritingStyle).toBe('Easy Read');
  });

  it('saves Author\'s notes for the bottom of the world\'s Information', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    await act(async () => root.render(renderWithDevAudio(<Host repository={repository} adapter={writer.adapter} storyId={story.id} />)));
    await flush();
    await click(settingsCard(), 'Settings');
    const panel = container.querySelector<HTMLElement>('[data-testid="story-settings-author-notes"]')!;

    const notes = panel.querySelector<HTMLTextAreaElement>('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(notes, '  Arc 2 lands this month.  ');
      notes.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(buttonByText('Save notes'), 'Save notes');
    expect(findStory(latest!.state!, story.id)!.authorNotes).toBe('Arc 2 lands this month.');
    expect(buttonByText('Save notes')!.disabled).toBe(true);
    await click(container.querySelector<HTMLButtonElement>('button.world-card-info-information:not(.world-card-info-expanding)'), 'Information');
    expect(document.body.querySelector('[data-testid="world-information-notes"]')!.textContent).toContain('Arc 2 lands this month.');
    // There is no Shop on World Info.
    expect(container.querySelector('[aria-label^="Shop:"]')).toBeNull();
  });

  it('waits while a chapter is being written, and says so', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    await act(async () => root.render(renderWithDevAudio(<Host repository={repository} adapter={writer.adapter} storyId={story.id} />)));
    await flush();
    await click(settingsCard(), 'Settings');

    let writing: Promise<void> | undefined;
    await act(async () => { writing = latest!.generateNextChapter(story.id); });
    await flush();
    expect(container.querySelector('[data-testid="story-settings-writing"]')!.textContent).toContain('A chapter is being written');
    expect(container.querySelector<HTMLSelectElement>('[data-testid="story-settings"] select')!.disabled).toBe(true);

    await act(async () => { writer.release(); await writing; });
    await flush();
    expect(container.querySelector('[data-testid="story-settings-writing"]')).toBeNull();
    expect(container.querySelector<HTMLSelectElement>('[data-testid="story-settings"] select')!.disabled).toBe(false);
  });
});

const encode = (value: unknown) => new Uint8Array(new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)));
/** A style skill package, as `npm run spp` makes one. */
const stylePackage = async () => new Uint8Array(await createPack({
  name: 'Grand Style', description: 'Test-only style.', version: '1.0.0',
  files: [{ path: 'assets/style.md', mediaType: 'text/markdown', data: encode('Write with grandeur.') }],
  extensions: { 'seihouse.capa': { slot: 'style' } } as never,
}));
/** A Sound Cue package: one recording that answers "temple bell". */
const soundCuePackage = async () => new Uint8Array(await createPack({
  name: 'Temple Sounds', description: 'Test-only recordings.', version: '1.0.0',
  files: [
    { path: 'assets/temple bell/bell.mp3', mediaType: 'audio/mpeg', data: new Uint8Array([73, 68, 51, 4]) },
    { path: 'assets/media-pack.json', mediaType: 'application/json', data: encode({ recordings: [{ path: 'assets/temple bell/bell.mp3', sound: 'temple bell' }] }) },
  ],
  extensions: { 'seihouse.media-pack': { type: 'sound-cue', catalog: 'assets/media-pack.json' } } as never,
}));
const upload = async (input: HTMLInputElement | null, bytes: Uint8Array, name: string) => {
  expect(input, `Expected the file field for ${name}`).toBeTruthy();
  Object.defineProperty(input, 'files', { value: [new File([new Uint8Array(bytes)], name)], configurable: true });
  await act(async () => { input!.dispatchEvent(new Event('change', { bubbles: true })); });
  await flush(50);
  await flush(50);
};

/** A host that installs skills and media packs the way the app does: kept by the host, offered back. */
function InstallingHost({ repository, adapter, storyId }: { repository: InMemoryHarnessGenerationRepository; adapter: HarnessGenerationModelAdapter; storyId: string }) {
  const [skills, setSkills] = useState<HarnessSkillManifest[]>([]);
  const [store] = useState(() => createMemoryDeviceMediaPackStore());
  const [urls] = useState(() => new DeviceMediaUrls());
  const media = useDeviceMediaPacks(store, urls);
  return <Host repository={repository} adapter={adapter} storyId={storyId} options={{
    baseMedia: LIBRARY_BASE_MEDIA, installedSkills: skills,
    skillIntake: inspectHarnessSkillPackage, installSkill: skill => setSkills(current => [...current, skill]),
    registeredMediaPacks: media.packs, mediaPackEntitlements: media.entitlements, importMediaPack: media.importPack,
  }} />;
}

describe('Installing skills and media from Story Settings', () => {
  it('installs a skill package into its slot and a Sound Cue package into the Media Loadout, each equipped at once', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    await act(async () => root.render(renderWithDevAudio(<InstallingHost repository={repository} adapter={writer.adapter} storyId={story.id} />)));
    await flush();
    await click(settingsCard(), 'Settings');

    // Each hand-equipped slot takes a package.
    const styleImport = [...container.querySelectorAll('details')].find(details => details.querySelector('summary')?.textContent === 'Upload SPP to Style')!;
    expect(styleImport).toBeTruthy();
    await upload(styleImport.querySelector('input[type="file"]'), await stylePackage(), 'Grand Style v1.0.0.spp');
    expect(styleImport.textContent).toContain('Write with grandeur.');
    await click([...styleImport.querySelectorAll('button')].find(button => button.textContent === 'Install and equip in Style'), 'Install and equip');
    await flush(50);
    const equipped = findStory(latest!.state!, story.id)!.skillLoadout?.style;
    expect(equipped?.id).toMatch(/^spp:/);
    expect(latest!.skills.some(skill => skill.id === equipped!.id)).toBe(true);
    expect(container.querySelector<HTMLSelectElement>('#harness-skill-style')!.value).toContain(equipped!.id);

    // A Sound Cue package is installed, unlocked and equipped in its slot; the Soundscapes stay the Library's.
    await upload(container.querySelector('[data-testid="media-pack-import-file"]'), await soundCuePackage(), 'Temple Sounds v1.0.0.spp');
    const cues = findStory(latest!.state!, story.id)!.mediaLoadout?.soundCues;
    expect(cues?.id).toMatch(/^spp\./);
    expect(container.querySelector('[data-testid="media-loadout-count"]')!.textContent).toBe('3/3 equipped');
    expect(container.querySelector<HTMLSelectElement>('#harness-media-soundCues')!.value).toBe(`${cues!.id}@1.0.0`);
    expect([...container.querySelectorAll('[aria-label="Sounds Temple Sounds plays"] li')].map(item => item.textContent)).toEqual(['temple bell']);
    // The pack's recording answers a word the story can now use.
    expect(latest!.controller.describeSoundWords(story.id).answered).toEqual(['temple bell']);

    // Not a media package: refused with a reason, nothing changed.
    await upload(container.querySelector('[data-testid="media-pack-import-file"]'), await stylePackage(), 'Grand Style v1.0.0.spp');
    expect(container.querySelector('[data-testid="story-view-settings"] [role="alert"]')?.textContent).toContain('is not a Soundscape, Sound Cue or Atmosphere package');
    expect(findStory(latest!.state!, story.id)!.mediaLoadout?.soundCues).toEqual(cues);
  });
});

describe('Cover art on Story View', () => {
  const manifestOnCover = () => container.querySelector<HTMLButtonElement>('[aria-label="Manifest cover art"]');
  const option = (count: number) => document.querySelector<HTMLButtonElement>(`.story-cover-option[data-count="${count}"]`);
  const chances = () => document.querySelector('[data-testid="story-cover-chances"]');
  const recast = () => container.querySelector<HTMLButtonElement>('.world-card-base-format[aria-label="Manifest a new cover"]');
  const titleSwitch = () => document.querySelector<HTMLButtonElement>('[role="switch"][aria-label="Title on the cover"]');

  it('Manifest on the cover offers one cover or three, at each image\'s Energy; one is revealed and worn on World Info and Home', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    let finish: (urls: string[]) => void = () => undefined;
    const make = vi.fn((_storyId: string, _request: unknown, _count: number) => new Promise<{ urls: string[] }>(resolve => { finish = urls => resolve({ urls }); }));
    await act(async () => root.render(renderWithDevAudio(<Host repository={repository} adapter={writer.adapter} storyId={story.id} makeCover={make} />)));
    await flush();

    // No cover yet: the cover itself says Manifest, replacing "Cover unavailable"; there is no button beneath it.
    expect(manifestOnCover()!.textContent).toContain('Manifest');
    expect(container.textContent).not.toContain('Cover unavailable');
    expect(container.querySelector('.world-card-cover-fallback')).toBeNull();
    expect(container.querySelector('[data-world-card="info"] [data-testid="story-cover"]')).toBeTruthy();
    expect(buttonByText('Manifest cover')).toBeUndefined();
    await click(manifestOnCover(), 'Manifest on the cover');
    // The sheet asks only what the cover needs: no portrait is shown once the main character has one.
    expect(chances()!.textContent).toContain('3 of 3 chances left');
    expect(chances()!.textContent).toContain('You get 3 chances to make cover art for this novel.');
    expect(document.querySelector('.story-cover-reference')).toBeNull();
    expect(titleSwitch()!.getAttribute('aria-checked')).toBe('false');
    expect(option(1)!.textContent).toContain('One cover');
    expect(option(1)!.querySelector('.energy-action-cost')!.textContent).toContain('5');
    expect(option(3)!.textContent).toContain('Three to choose from');
    expect(option(3)!.querySelector('.energy-action-cost')!.textContent).toContain('15');

    await click(option(1), 'One cover');
    // The cover is made from the story's own words.
    expect(make).toHaveBeenCalledWith(story.id, expect.objectContaining({ title: 'The Drowned Name', genre: 'Xianxia', mainCharacter: 'Mara' }), 1);
    expect(make.mock.calls[0][1]).not.toHaveProperty('titled');
    // The media reveal: the scroll unseals while the cover is made.
    expect(container.querySelector('[data-testid="generation-overlay"]')).toBeTruthy();
    expect(container.querySelector('[data-reveal-state="unsealing"], [data-state="unsealing"]')).toBeTruthy();

    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => { finish(['blob:cover-1']); });
    await flush();
    // One cover is kept as it is revealed: the scroll opens on it.
    expect(keep).toHaveBeenCalledWith(story.id, 'blob:cover-1');
    expect(container.querySelector('image[href="blob:cover-1"]')).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(COVER_REVEAL_HOLD_MS + 2_000); });
    await flush(50);
    vi.useRealTimers();

    expect(container.querySelector<HTMLImageElement>('[data-world-card="info"] img')?.getAttribute('src')).toBe('blob:cover-1');
    // With chances left, a kept cover keeps a small Manifest in the hero's ghost glass; no download sits on the cover.
    expect(recast()).toBeTruthy();
    expect(container.querySelector('[data-testid="story-cover"] a[download]')).toBeNull();
    expect(storyHomeWorlds(latest!.state!, latestCovers)[0].imageUrl).toBe('blob:cover-1');
  });

  it('the title is the reader\'s choice when the cover is made, whether or not the story has ended', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    const ended = repository.snapshot();
    findStory(ended, story.id)!.conclusion = { outcome: 'destined-ending-reached', reason: 'story-ended', chapterNumber: 1, evidence: 'The tide closed over the city.', recordedAt: '2026-10-12T00:00:00.000Z' };
    await repository.save(ended);
    const make = vi.fn(async () => ({ urls: ['blob:titled'] }));
    await act(async () => root.render(renderWithDevAudio(<Host repository={repository} adapter={writer.adapter} storyId={story.id} makeCover={make} />)));
    await flush();
    // An ending no longer asks for the title by itself.
    expect(storyCoverRequest(latest!.state!, story.id)).not.toHaveProperty('titled');
    await click(manifestOnCover(), 'Manifest on the cover');
    await click(titleSwitch(), 'Title on the cover');
    expect(titleSwitch()!.getAttribute('aria-checked')).toBe('true');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await click(option(1), 'One cover');
    await flush();
    await act(async () => { vi.advanceTimersByTime(COVER_REVEAL_HOLD_MS + 2_000); });
    await flush(50);
    vi.useRealTimers();
    expect(make).toHaveBeenLastCalledWith(story.id, expect.objectContaining({ title: 'The Drowned Name', titled: true }), 1);
  });

  it('a novel has three chances to make cover art; the sheet counts them down and the cover locks after the third', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    let made = 0;
    const make = vi.fn(async () => ({ urls: [`blob:chance-${++made}`] }));
    await act(async () => root.render(renderWithDevAudio(<Host repository={repository} adapter={writer.adapter} storyId={story.id} makeCover={make} />)));
    await flush();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    for (const left of ['3 of 3 chances left', '2 of 3 chances left', 'Last chance']) {
      await click(made ? recast() : manifestOnCover(), 'Manifest');
      expect(chances()!.textContent).toContain(left);
      await click(option(1), 'One cover');
      await flush();
      await act(async () => { vi.advanceTimersByTime(COVER_REVEAL_HOLD_MS + 2_000); });
      await flush(50);
    }
    vi.useRealTimers();
    expect(make).toHaveBeenCalledTimes(3);
    expect(container.querySelector<HTMLImageElement>('[data-world-card="info"] img')?.getAttribute('src')).toBe('blob:chance-3');
    // All three used: the cover is locked and carries no Manifest.
    expect(container.querySelector('[data-testid="story-cover"] button')).toBeNull();
  });

  it('three covers open a picker: the reader keeps one and the others are let go', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    const make = vi.fn(async () => ({ urls: ['blob:a', 'blob:b', 'blob:c'] }));
    keep.mockClear();
    letGo.mockClear();
    await act(async () => root.render(renderWithDevAudio(<Host repository={repository} adapter={writer.adapter} storyId={story.id} makeCover={make} />)));
    await flush();
    await click(manifestOnCover(), 'Manifest on the cover');
    await click(option(3), 'Three to choose from');
    expect(make).toHaveBeenCalledWith(story.id, expect.anything(), 3);

    // One cover at a time, large, with its own download; arrows (and swipe or keys) cycle through all three.
    const stage = () => document.querySelector('[data-testid="story-cover-stage"]')!;
    const shown = () => stage().querySelector('img')!.getAttribute('src');
    const arrow = (name: string) => document.querySelector<HTMLButtonElement>(`.story-cover-cycle[aria-label="${name}"]`);
    expect(document.querySelectorAll('.story-cover-picker img')).toHaveLength(1);
    expect(shown()).toBe('blob:a');
    expect(stage().querySelector('a[download]')!.getAttribute('href')).toBe('blob:a');
    await click(arrow('Previous cover'), 'Previous cover');
    expect(shown()).toBe('blob:c');
    await click(arrow('Next cover'), 'Next cover');
    await click(arrow('Next cover'), 'Next cover');
    expect(shown()).toBe('blob:b');
    expect(stage().textContent).toContain('Cover 2 of 3');
    expect(stage().querySelector('a[download]')!.getAttribute('href')).toBe('blob:b');
    await click([...document.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Use this cover'), 'Use this cover');

    expect(keep).toHaveBeenCalledWith(story.id, 'blob:b');
    expect(letGo).toHaveBeenCalledWith(['blob:a', 'blob:c']);
    expect(document.querySelector('[data-testid="story-cover-stage"]')).toBeNull();
    expect(container.querySelector<HTMLImageElement>('[data-world-card="info"] img')?.getAttribute('src')).toBe('blob:b');
  });

  it('says why a cover could not be made, and World Info keeps going without one', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    const failing = vi.fn(async () => ({ urls: [], problem: 'The cover could not be made. Nothing was changed; please try again.' }));
    await act(async () => root.render(renderWithDevAudio(<Host repository={repository} adapter={writer.adapter} storyId={story.id} makeCover={failing} />)));
    await flush();
    await click(manifestOnCover(), 'Manifest on the cover');
    await click(option(1), 'One cover');
    await flush();
    expect(container.querySelector('[data-testid="story-cover"] [role="alert"]')!.textContent).toContain('Nothing was changed');
    expect(manifestOnCover()!.disabled).toBe(false);
    expect(keep).not.toHaveBeenCalledWith(story.id, expect.anything());
  });

  it('builds the request from the story alone: title, genre, premise and main character', async () => {
    const writer = gatedWriter();
    const repository = new InMemoryHarnessGenerationRepository();
    const story = await createStory(repository, writer.adapter);
    const controller = new HarnessGenerationController({ repository, modelAdapter: writer.adapter });
    await controller.hydrate();
    expect(storyCoverRequest(controller.snapshot(), story.id)).toEqual({
      title: 'The Drowned Name', genre: 'Xianxia', synopsis: 'A courier returns to the drowned city that erased her name.', mainCharacter: 'Mara',
    });
    expect(storyCoverRequest(controller.snapshot(), 'gone')).toBeUndefined();
  });

  it('describes the world from the World card, and an older story\'s world text only once', () => {
    const stateWith = (seed: unknown, worldFacts?: string) => ({
      stories: [{ id: 'story', title: 'The Drowned Name', activeFoundationRevisionId: 'rev' }],
      foundations: [{ id: 'rev', input: { premise: 'p', worldFacts, sourceSnapshot: { kind: 'story-seed', seed } } }],
    }) as unknown as Parameters<typeof storyCoverRequest>[0];
    const onCard = { world: { optional: { worldFoundations: { powerSystem: { kindOfWorld: 'A drowned city', whoRules: 'The tide courts' } } } } };
    expect(storyCoverRequest(stateWith(onCard), 'story')?.world).toBe('A drowned city The tide courts');
    // A story begun before the world moved onto its card carries it in its world facts already.
    const older = { world: { optional: { worldIdentity: { worldType: 'A drowned city', societyStructure: 'The tide courts' } } } };
    const facts = 'World: A drowned city\nSociety: The tide courts';
    expect(storyCoverRequest(stateWith(older, facts), 'story')?.world).toBe('World: A drowned city Society: The tide courts');
  });
});

describe('The Create draft of Story Settings', () => {
  const memory = (): ReaderPreferenceStorage & { values: Map<string, string> } => {
    const values = new Map<string, string>();
    return { values, read: key => values.get(key) ?? null, write: (key, value) => { values.set(key, value); }, remove: key => { values.delete(key); } };
  };
  const AUTHOR = { id: 'author', version: '1.0.0' };
  const PACING = { id: 'pacing', version: '1.0.0' };
  const BRISK = { id: 'brisk', version: '2.0.0' };

  it('keeps only what the reader changed, on the device, and an empty draft leaves nothing behind', () => {
    const storage = memory();
    writeStorySettingsDraft(storage, { skills: { pacing: BRISK, continuity: null }, media: { soundCues: { id: 'tower', version: '1.0.0' } } });
    expect(readStorySettingsDraft(storage)).toEqual({ skills: { pacing: BRISK, continuity: null }, media: { soundCues: { id: 'tower', version: '1.0.0' } } });
    writeStorySettingsDraft(storage, {});
    expect(storage.values.has(STORY_SETTINGS_DRAFT_KEY)).toBe(false);
  });

  it('reads a damaged or hand-edited draft as no change', () => {
    const storage = memory();
    storage.write(STORY_SETTINGS_DRAFT_KEY, '{not json');
    expect(readStorySettingsDraft(storage)).toEqual({});
    storage.write(STORY_SETTINGS_DRAFT_KEY, JSON.stringify({ skills: { pacing: { id: 7 } }, media: { soundscapes: 'tower' } }));
    expect(readStorySettingsDraft(storage)).toEqual({});
  });

  it('puts the reader\'s changes over the story\'s defaults, never empties Author, and skips a skill no longer installed', () => {
    const defaults = { author: AUTHOR, pacing: PACING, continuity: { id: 'continuity', version: '1.0.0' } };
    expect(applyStorySettingsDraft(defaults, { skills: { pacing: BRISK, continuity: null, author: null } }, [AUTHOR, PACING, BRISK]))
      .toEqual({ author: AUTHOR, pacing: BRISK });
    expect(applyStorySettingsDraft(defaults, { skills: { pacing: BRISK } }, [AUTHOR, PACING])).toEqual(defaults);
  });
});
