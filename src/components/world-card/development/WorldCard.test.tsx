// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CreatorWorld } from '../../creator-space/shared/creatorSpaceContracts';
import type { HomeWorld } from '../../light-novels-home/shared/homeContracts';
import type { StoryDetailDisplay } from '../../light-novels-home/shared/storyDetailContracts';
import { WorldCard } from './WorldCard';
import { WorldCardInfo } from './WorldCardInfo';
import { WorldCardFeature } from './WorldCardFeature';
import { WorldCardMenu } from './WorldCardMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

const world: HomeWorld = {
  id: 'lotus', title: 'The Last Lotus', genre: 'Xianxia', createdAt: '2026-09-09',
  reads: 1280, imageUrl: '/lotus.png', chapterCount: 24, chapterWritingStyle: 'Standard',
  mcName: 'Ye Chen', powerStage: 'Foundation', creatorName: 'SENSEI', format: 'Novel', acquired: true,
};

it('keeps the 2:3 art clean but for the SEN sash, with the title and genre | creator | status beneath', () => {
  const onOpen = vi.fn();
  act(() => root.render(<WorldCard world={world} senSash onOpen={onOpen} />));

  const tile = container.querySelector<HTMLElement>('[data-world-card-tile="full"]')!;
  const card = tile.querySelector('[data-world-card="full"]')!;
  expect((card as HTMLElement).style.getPropertyValue('--world-card-glow')).not.toBe('');
  const open = card.querySelector<HTMLButtonElement>('.world-card-base-open')!;
  expect(open.getAttribute('aria-label')).toBe('Open The Last Lotus, 24 chapters, creator SENSEI, format Novel. Press and hold for story information');
  const media = card.querySelector('.world-card-base-media')!;
  // On the art: the SEN sash; no creator name and no words.
  expect(media.textContent).not.toContain('SENSEI');
  // A Novel's information control is the keyboard's; it is quiet on the art.
  expect(media.querySelector(':scope > .world-card-base-format')?.classList.contains('world-card-base-format-quiet')).toBe(true);
  expect(card.querySelector('[data-sen-icon="story-scroll"]')).toBeNull();
  expect(media.querySelector('.world-card-ribbon')?.textContent).toBe('SEN');
  expect(media.querySelectorAll('.world-card-ribbon-star')).toHaveLength(2);
  expect(media.querySelector('.world-card-ribbon')?.getAttribute('aria-hidden')).toBe('true');
  expect(media.textContent).not.toContain('The Last Lotus');
  expect(media.textContent).not.toContain('Ch. 24');

  const caption = tile.querySelector('.world-card-caption')!;
  expect(caption.querySelector('h3')?.textContent).toBe('The Last Lotus');
  // The creator sits in the middle of the line, as on Compact.
  expect(caption.querySelector('.world-card-caption-details')?.textContent).toBe('Xianxia | SENSEI');
  expect(caption.querySelector('.world-card-caption-details .world-card-caption-creator')?.textContent).toBe('SENSEI');
  for (const value of ['Standard', 'Creator', 'Format', 'Manga', 'Ye Chen', 'Foundation', '1,280', 'Sealed', 'Draft', 'Unacquired', 'Recently read']) {
    expect(tile.textContent).not.toContain(value);
  }
  act(() => open.click());
  act(() => (caption as HTMLElement).click());
  expect(onOpen).toHaveBeenCalledTimes(2);

  // The sash is the host's award: without it, no card wears one.
  act(() => root.render(<WorldCard world={world} onOpen={onOpen} />));
  expect(container.querySelector('.world-card-ribbon')).toBeNull();
});

it('ends the details line with a small branch mark only when the creator has enabled branching', () => {
  act(() => root.render(<WorldCard world={{ ...world, branchingEnabled: true }} onOpen={() => {}} />));
  const mark = () => container.querySelector('.world-card-caption-details .world-card-caption-branching');
  expect(mark()?.textContent).toBe(', Branching');
  expect(mark()?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  act(() => root.render(<WorldCard world={{ ...world, branchingEnabled: false }} onOpen={() => {}} />));
  expect(mark()).toBeNull();
  act(() => root.render(<WorldCard world={world} onOpen={() => {}} />));
  expect(mark()).toBeNull();
});

it('wears host-supplied creator lettering, alive, in its line without assigning an element to other creators', () => {
  act(() => root.render(<WorldCard world={{ ...world, creatorTitle: { element: 'lightning', intensity: 'rare' } }} onOpen={() => {}} />));
  expect(container.querySelector('.world-card-caption-details .world-card-caption-creator [data-element="lightning"]')?.textContent).toContain('SENSEI');

  act(() => root.render(<WorldCard world={world} onOpen={() => {}} />));
  expect(container.querySelector('.world-card-caption-creator')?.textContent).toBe('SENSEI');
  expect(container.querySelector('.world-card-caption-creator [data-element]')).toBeNull();
});

it('keeps activity off every card face', () => {
  const busy = { ...world, activityStatus: 'active-now' as const };
  act(() => root.render(<>
    <WorldCard world={busy} onOpen={() => {}} />
    <WorldCardFeature world={busy} onOpen={() => {}} />
    <WorldCardMenu world={busy} onOpen={() => {}} />
  </>));
  expect(container.querySelectorAll('[data-world-card]')).toHaveLength(3);
  expect(container.querySelector('[data-activity], [title^="Active"], .world-card-activity-dot')).toBeNull();
  expect(container.innerHTML).not.toContain('Active now');
});

it('shows one of the creator’s own worlds, holding the glow of the chosen one', () => {
  const mine: CreatorWorld = { id: 'mine', title: 'Garden Ship', chapterCount: 2, status: 'draft', updatedAt: '2026-12-27', genre: 'Interstellar', imageUrl: '/own.png' };
  act(() => root.render(<WorldCard world={mine} displayStatus={{ view: 'library', value: mine.status }} selected onOpen={() => {}} />));
  const card = container.querySelector<HTMLElement>('#creator-world-mine')!;
  expect(card.getAttribute('data-selected')).toBe('true');
  expect(card.querySelector('.world-card-base-open')?.getAttribute('aria-pressed')).toBe('true');
  expect(container.querySelector('.world-card-caption-details')?.textContent).toBe('Interstellar | Draft');
  expect(card.querySelector('.world-card-cover-image')?.hasAttribute('data-fallback-cover')).toBe(false);

  act(() => root.render(<WorldCard world={mine} fallbackCover selected={false} onOpen={() => {}} />));
  expect(container.querySelector('.world-card-cover-image')?.getAttribute('data-fallback-cover')).toBe('true');
  expect(container.querySelector('[data-world-card="full"]')?.hasAttribute('data-selected')).toBe(false);
});

it('opens the story information with a press and hold on the cover, never entering the world', async () => {
  vi.useFakeTimers();
  const onOpen = vi.fn();
  await act(async () => root.render(<WorldCard world={{ ...world, synopsis: 'A lotus blooms.' }} onOpen={onOpen} />));
  const open = container.querySelector<HTMLButtonElement>('.world-card-base-open')!;
  await act(async () => {
    open.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }));
    vi.advanceTimersByTime(500);
  });
  expect(document.querySelector('.world-card-story-panel')?.textContent).toContain('A lotus blooms.');
  // The click that ends the hold is the hold's.
  await act(async () => { open.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); open.click(); });
  expect(onOpen).not.toHaveBeenCalled();
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Close dialog"]')!.click());
  // A finger that moves is a scroll, not a hold; a tap still enters.
  await act(async () => {
    open.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }));
    open.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 50, clientY: 80 }));
    vi.advanceTimersByTime(600);
  });
  expect(document.querySelector('.world-card-story-panel')).toBeNull();
  await act(async () => open.click());
  expect(onOpen).toHaveBeenCalledOnce();
  vi.useRealTimers();
});

it('opens authorized story information without navigating or playing motion', async () => {
  const onOpen = vi.fn();
  await act(async () => root.render(<WorldCard world={{ ...world, synopsis: 'A lotus blooms.',
    tags: ['FoundFamily'], activityStatus: 'active-this-week', branchingEnabled: false,
  }} onOpen={onOpen} />));
  const trigger = container.querySelector<HTMLButtonElement>('.world-card-base-format')!;
  await act(async () => trigger.click());
  const panel = document.querySelector('.world-card-story-panel')!;
  expect(panel.querySelector('h2')?.classList.contains('sr-only')).toBe(true);
  expect(panel.querySelector('h2')?.textContent).toBe(`Story information for ${world.title}`);
  expect(panel.textContent).toContain('A lotus blooms.');
  expect(panel.querySelector('.world-card-story-panel-views')?.getAttribute('aria-label')).toBe(`${world.reads.toLocaleString()} views`);
  expect(panel.querySelector('.world-card-story-panel-views')?.getAttribute('data-slot')).toBe('badge');
  expect(panel.querySelector('.world-card-story-panel-views')?.textContent).toContain(world.reads.toLocaleString());
  expect(panel.querySelector('.world-card-story-panel-verified')).toBeNull();
  expect(panel.querySelector('[aria-label="World standing"]')?.contains(panel.querySelector('.world-card-story-panel-views'))).toBe(true);
  expect(panel.textContent).toContain('Active this week');
  expect(panel.textContent).toContain('BranchingDisabled');
  expect(panel.textContent).toContain('#FoundFamily');
  expect(panel.getAttribute('role')).toBe('dialog');
  expect(panel.getAttribute('aria-modal')).toBe('true');
  expect(document.querySelector('.world-card-story-backdrop')).not.toBeNull();
  expect(onOpen).not.toHaveBeenCalled();
  expect(container.querySelector('video')).toBeNull();
  await act(async () => panel.querySelector<HTMLButtonElement>('[aria-label="Close dialog"]')!.click());
  expect(document.querySelector('.world-card-story-panel')).toBeNull();
});

it('shows the official SEN mark only for a host-verified world', async () => {
  await act(async () => root.render(<WorldCard world={{ ...world, senVerified: true }} onOpen={() => {}} />));
  expect(container.querySelector('.world-card-story-panel-verified')).toBeNull();
  await act(async () => container.querySelector<HTMLButtonElement>('.world-card-base-format')!.click());
  const panel = document.querySelector('.world-card-story-panel')!;
  const verified = panel.querySelector('.world-card-story-panel-verified')!;
  expect(verified.textContent).toContain('SEN Verified');
  expect(verified.getAttribute('aria-label')).toBe('SEN verified world');
  expect(verified.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(panel.querySelector('[aria-label="World standing"]')?.contains(verified)).toBe(true);
});

it('does not infer hidden activity or branching permission from missing data', async () => {
  await act(async () => root.render(<WorldCard world={{ ...world, format: undefined }} onOpen={() => {}} />));
  await act(async () => container.querySelector<HTMLButtonElement>('.world-card-base-format')!.click());
  const panel = document.querySelector('.world-card-story-panel')!;
  expect(panel.textContent).toContain('Synopsis unavailable.');
  expect(panel.textContent).toContain('No story tags supplied.');
  expect(panel.textContent).not.toContain('Activity');
  expect(panel.textContent).not.toContain('Branching');
  expect(panel.textContent).not.toContain('Quiet');
});

it('puts the host-selected status in the caption details, and no chapter count: a reader may begin anywhere', () => {
  act(() => root.render(<WorldCard world={world} displayStatus={{ view: 'public', value: 'ongoing' }} onOpen={() => {}} />));
  const details = () => container.querySelector('.world-card-caption-details')?.textContent;
  expect(details()).toBe('Xianxia | SENSEI | On Going');
  expect(container.querySelector('.world-card-base-open')?.getAttribute('aria-label')).toContain('On Going');

  act(() => root.render(<WorldCard world={world} displayStatus={{ view: 'public', value: 'completed' }} onOpen={() => {}} />));
  expect(details()).toBe('Xianxia | SENSEI | Completed');

  act(() => root.render(<WorldCard world={{ ...world, draft: false }} displayStatus={{ view: 'library', value: 'draft' }} onOpen={() => {}} />));
  expect(details()).toBe('Xianxia | SENSEI | Draft');

  act(() => root.render(<WorldCard world={world} displayStatus={{ view: 'library', value: 'complete' }} onOpen={() => {}} />));
  expect(details()).toBe('Xianxia | SENSEI | Complete');
});

it('plays only this world’s supplied motion clip without opening the world', () => {
  const onOpen = vi.fn();
  const videoUrl = 'https://media.seihouse.org/SEN/VIDEO/Motion%20Pictures/ye_chen_MP.mp4';
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
  act(() => root.render(<WorldCard world={{ ...world, videoUrl }} onOpen={onOpen} />));
  const card = container.querySelector('[data-world-card="full"]')!;
  const play = card.querySelector<HTMLButtonElement>('.motion-picture-control')!;
  expect(card.querySelector('video')).toBeNull();
  expect(play.getAttribute('aria-label')).toBe('Play motion for The Last Lotus cover');
  expect(card.getAttribute('data-motion-playing')).toBeNull();
  act(() => play.click());
  expect(card.getAttribute('data-motion-playing')).toBe('true');
  expect(card.querySelector('video')?.getAttribute('src')).toBe(videoUrl);
  expect(play.getAttribute('aria-pressed')).toBe('true');
  expect(onOpen).not.toHaveBeenCalled();
  act(() => card.querySelector('video')!.dispatchEvent(new Event('ended')));
  expect(play.getAttribute('aria-pressed')).toBe('false');
  expect(card.getAttribute('data-motion-playing')).toBeNull();
  act(() => card.querySelector<HTMLButtonElement>('.world-card-base-open')!.click());
  expect(onOpen).toHaveBeenCalledOnce();
  vi.restoreAllMocks();
});

it('keeps acquisition and reading states off the card and handles missing covers without inventing a writing style', () => {
  const draft = { ...world, acquired: false, draft: true, recentlyRead: true, chapterWritingStyle: undefined, imageUrl: '' };
  act(() => root.render(<WorldCard world={draft} onOpen={() => {}} />));
  const card = container.querySelector('[data-world-card="full"]')!;
  expect(card.textContent).toContain('Cover unavailable');
  expect(card.textContent).not.toContain('Draft');
  expect(card.textContent).not.toContain('Recently read');
  expect(card.textContent).not.toContain('Unacquired');
  expect(card.textContent).not.toContain('Standard');
  expect(card.querySelector('img')).toBeNull();

  act(() => root.render(<WorldCard world={{ ...world, imageUrl: '/broken.png' }} onOpen={() => {}} />));
  const image = container.querySelector('img')!;
  act(() => image.dispatchEvent(new Event('error')));
  expect(container.textContent).toContain('Cover unavailable');

  act(() => root.render(<WorldCard world={{ ...world, creatorName: undefined, format: undefined, genre: '' }} onOpen={() => {}} />));
  expect(container.querySelector('.world-card-caption-creator')).toBeNull();
  expect(container.querySelector('.world-card-caption-details')?.textContent).toBe('');

  act(() => root.render(<WorldCard world={{ ...world, format: 'Manga' }} onOpen={() => {}} />));
  expect(container.textContent).toContain('MANGA');
  expect(container.querySelector('[data-sen-icon="story-scroll"]')).toBeNull();
});

it('keeps the Info overview and shows cultivation rate only from data', () => {
  const story: StoryDetailDisplay = {
    ...world, author: 'SENSEI', synopsis: 'A lotus blooms.', currentArc: 'Silent Pavilion',
    status: 'Manifesting', tags: ['FoundFamily'], cultivationRate: 'Heaven',
    branchCount: 12, activityStatus: 'active-this-week',
  };
  act(() => root.render(<WorldCardInfo story={story} />));
  // Cultivation Rate is not shown: the tag slot holds story tags only.
  expect(container.textContent).not.toContain('Cultivation Rate');
  // Views, branches and activity are placeholders with no real source yet, so the Info page shows none of them.
  expect(container.querySelector('[aria-label="World information"]')).toBeNull();
  for (const placeholder of ['Views', '1,280', 'Branches', 'Activity', 'Active this week']) {
    expect(container.textContent).not.toContain(placeholder);
  }
  expect(container.textContent).toContain('A lotus blooms.');

  act(() => root.render(<WorldCardInfo story={{ ...story, cultivationRate: undefined, imageUrl: '' }} />));
  expect(container.textContent).not.toContain('Cultivation Rate');
  expect(container.textContent).toContain('Cover unavailable');
  expect(container.querySelector('[data-world-card="info"]')).not.toBeNull();

  // When the host supplies a cover action for an empty cover (such as Manifest), "Cover unavailable" leaves the cover.
  act(() => root.render(<WorldCardInfo story={{ ...story, imageUrl: '' }} coverAction={<button type="button">Manifest</button>} />));
  expect(container.textContent).toContain('Manifest');
  expect(container.textContent).not.toContain('Cover unavailable');
  expect(container.querySelector('.world-card-cover-fallback')).toBeNull();

  // The public Info view shows no owner or acquisition states; only the viewer's own Recently read.
  for (const variant of [{ acquired: true }, { acquired: false }, { draft: true }]) {
    act(() => root.render(<WorldCardInfo story={{ ...story, ...variant }} />));
    for (const ownerState of ['Sealed', 'Unacquired', 'Draft']) expect(container.textContent).not.toContain(ownerState);
  }
  act(() => root.render(<WorldCardInfo story={{ ...story, acquired: false, draft: true, recentlyRead: true }} />));
  const status = container.querySelector('[aria-label="Story status"]')?.textContent;
  expect(status).toContain('Recently read');
  expect(status).not.toContain('Draft');
});

it('uses the artwork-only WorldCard on Info while keeping creator and progress on the page', () => {
  const story: StoryDetailDisplay = {
    ...world, author: 'SENSEI', synopsis: 'A lotus blooms.', currentArc: 'Silent Pavilion',
    status: 'Manifesting', tags: [], publicationStatus: 'ongoing',
    creatorTitle: { element: 'lightning', intensity: 'rare' },
    videoUrl: 'https://media.seihouse.org/SEN/VIDEO/Motion%20Pictures/ye_chen_MP.mp4',
  };
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  HTMLMediaElement.prototype.pause = vi.fn();
  act(() => root.render(<WorldCardInfo story={story} />));

  const page = container.querySelector('[data-world-card="info"]')!;
  const cover = page.querySelector<HTMLElement>('[data-world-card="info-cover"]')!;
  expect(cover.classList.contains('world-card-base')).toBe(true);
  expect(cover.style.getPropertyValue('--world-card-glow')).not.toBe('');
  expect(cover.querySelector('.world-card-base-overlay')).toBeNull();
  expect(cover.querySelector('.world-card-base-details')).toBeNull();
  // The format mark is off the Info cover: it marks the Information card under the synopsis instead.
  expect(cover.querySelector('.world-card-base-format')).toBeNull();
  expect(page.querySelector('.world-card-info-cover .world-card-info-format')).toBeNull();
  const information = page.querySelector<HTMLButtonElement>('button.world-card-info-information:not(.world-card-info-expanding)')!;
  expect(information.getAttribute('aria-label')).toBe(`Information about ${story.title}, Novel`);
  expect(information.querySelector('[data-sen-icon="story-scroll"]')).not.toBeNull();
  expect(cover.querySelector('.world-card-base-open')).toBeNull();
  expect(page.querySelector('h1')?.textContent).toBe(story.title);
  expect(page.querySelector('[data-element="lightning"]')?.textContent).toContain('SENSEI');
  expect(page.querySelector('[data-world-info-meta]')?.textContent).toContain('24 Chapters');
  expect(page.querySelector('[data-world-info-meta]')?.textContent).toContain('Current arc · Silent Pavilion');
  // The motion picture also loops, muted and hidden from assistive technology, behind the page.
  const backdropVideo = page.querySelector<HTMLVideoElement>('.world-card-info-backdrop video')!;
  expect(backdropVideo.getAttribute('src')).toBe(story.videoUrl);
  expect(backdropVideo.muted).toBe(true);
  expect(backdropVideo.loop).toBe(true);
  expect(backdropVideo.closest('[aria-hidden="true"]')).not.toBeNull();
  expect(page.querySelector('[aria-label="Story status: On Going"]')).not.toBeNull();
  // The clip already plays behind the page, so the cover is a still with no motion control.
  expect(cover.querySelector('video')).toBeNull();
  expect(page.querySelector('.motion-picture-control')).toBeNull();
  vi.restoreAllMocks();
});

const infoStory: StoryDetailDisplay = {
  ...world, author: 'SENSEI', synopsis: 'A lotus blooms.', currentArc: 'Silent Pavilion',
  status: 'Manifesting', tags: ['found family'], branchCount: 12,
};

it('puts the single reading action in a pill under the cover and names the known reading position', () => {
  const onRead = vi.fn();
  act(() => root.render(<WorldCardInfo story={infoStory} onRead={onRead} />));
  const readingActions = container.querySelectorAll<HTMLButtonElement>('button[data-world-info-chapters="action"]');
  expect(readingActions).toHaveLength(1);
  expect(container.querySelectorAll('[role="button"], button:not(.world-card-info-format):not(.world-card-info-information)')).toHaveLength(1);
  const chapters = readingActions[0];
  expect(chapters.textContent).toBe('Continue');
  expect(chapters.getAttribute('aria-label')).toBe('Continue: The Last Lotus, 24 Chapters, current arc Silent Pavilion');
  // The pill sits in the hero, right after the cover.
  expect(chapters.closest('.world-card-info-hero')).not.toBeNull();
  act(() => chapters.click());
  expect(onRead).toHaveBeenCalledTimes(1);

  act(() => root.render(<WorldCardInfo story={infoStory} onRead={onRead} readingPosition={{ chapterNumber: 7 }} />));
  // The pill still says only Continue; the chapter it continues at is spoken, not shown.
  const resume = container.querySelector('[data-world-info-chapters]')!;
  expect(resume.textContent).toBe('Continue');
  expect(resume.getAttribute('aria-label')).toBe('Continue at Chapter 7: The Last Lotus, 24 Chapters, current arc Silent Pavilion');

  act(() => root.render(<WorldCardInfo story={{ ...infoStory, currentArc: '' }} />));
  const staticCard = container.querySelector<HTMLElement>('[data-world-info-chapters]')!;
  expect(staticCard.getAttribute('data-world-info-chapters')).toBe('static');
  expect(staticCard.tagName).toBe('P');
  expect(staticCard.textContent).toBe('Reading isn’t available here yet');
  expect(container.querySelector('[data-world-info-meta]')?.textContent).not.toContain('Current arc');

  // No chapters and nothing to start: no action at all, and the meta line says so.
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, chapterCount: 0 }} onRead={onRead} />));
  expect(container.querySelector('[data-world-info-chapters]')).toBeNull();
  expect(container.querySelector('[data-world-info-meta]')?.textContent).toContain('No chapters yet');
});

it('turns the reading pill into Begin Story for a story with no chapters that the host can start', () => {
  const onRead = vi.fn();
  const onStart = vi.fn();
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, chapterCount: 0, currentArc: '' }} onRead={onRead} onStart={onStart} />));
  const start = container.querySelector<HTMLElement>('button[data-world-info-chapters="action"]')!;
  expect(container.querySelector('[data-world-info-meta]')?.textContent).toContain('No chapters yet');
  expect(start.textContent).toBe('Begin Story');
  expect(start.getAttribute('aria-label')).toBe('Begin Story: The Last Lotus, No chapters yet');
  act(() => start.click());
  expect(onStart).toHaveBeenCalledTimes(1);
  expect(onRead).not.toHaveBeenCalled();

  // Once the story has chapters, the same pill reads them; Begin Story is gone.
  act(() => root.render(<WorldCardInfo story={infoStory} onRead={onRead} onStart={onStart} />));
  const read = container.querySelector<HTMLElement>('button[data-world-info-chapters="action"]')!;
  expect(read.textContent).toBe('Continue');
  act(() => read.click());
  expect(onRead).toHaveBeenCalledTimes(1);
  expect(onStart).toHaveBeenCalledTimes(1);
});

const informationCard = () => container.querySelector<HTMLButtonElement>('button.world-card-info-information:not(.world-card-info-expanding)');
const settingsCard = () => container.querySelector<HTMLButtonElement>('button.world-card-info-settings-card');

it('lays out Codex, Portal, Information and Settings, each only when it has somewhere to go', async () => {
  const onOpenCodex = vi.fn();
  act(() => root.render(<WorldCardInfo story={infoStory} onOpenCodex={onOpenCodex} portal={{ expansions: [] }}
    settings={<p>Reading Mode</p>} />));
  const titles = [...container.querySelectorAll('.world-card-info-tools .world-card-info-tool-title')].map(title => title.textContent);
  expect(titles).toEqual(['Codex', 'Portal', 'Information', 'Settings']);
  const codex = container.querySelector<HTMLElement>('[role="button"][aria-label^="Codex"]')!;
  act(() => codex.click());
  expect(onOpenCodex).toHaveBeenCalledTimes(1);
  expect(container.textContent).not.toContain('Fate Timeline');

  // Information alone, when the host supplies nothing else.
  act(() => root.render(<WorldCardInfo story={infoStory} />));
  expect([...container.querySelectorAll('.world-card-info-tools .world-card-info-tool-title')].map(title => title.textContent)).toEqual(['Information']);
  expect(container.querySelector('button:disabled')).toBeNull();
  expect(informationCard()!.querySelector('.world-card-info-tool-description')?.textContent).toBe('Novel');
  await act(async () => informationCard()!.click());
  const panel = document.body.querySelector('.world-card-information-panel')!;
  expect(panel.querySelector('h2, [class*="information-title"]')?.textContent).toBe('Information');
  expect(panel.textContent).toContain('The creator has not written notes for this world yet.');
  expect(panel.textContent).not.toContain('A lotus blooms.');

  act(() => root.render(<WorldCardInfo story={{ id: 'ashes', title: 'Ashes', chapterCount: 3, status: 'draft', updatedAt: '2026-09-01' }} />));
  expect(container.querySelector('.world-card-info-tools')).toBeNull();
});

it('opens the world\'s Portal under the cards: its connected media, or the novel alone so far', async () => {
  const expansions = [
    { medium: 'manga' as const, title: 'The Last Lotus: Ink', description: 'A manga adaptation.', imageUrl: '/manga.png' },
    { medium: 'game' as const, title: 'Lotus Duels', description: 'A duel game in this world.', imageUrl: '/game.png' },
  ];
  // Without the host's Portal there is no card.
  act(() => root.render(<WorldCardInfo story={infoStory} />));
  expect(container.querySelector('.world-card-info-portal')).toBeNull();

  act(() => root.render(<WorldCardInfo story={infoStory} portal={{ expansions }} />));
  const portal = container.querySelector<HTMLButtonElement>('button.world-card-info-portal')!;
  expect(portal.querySelector('.world-card-info-tool-title')?.textContent).toBe('Portal');
  expect(portal.querySelector('.world-card-info-tool-description')?.textContent).toBe('Novel · Manga · Game');
  expect(portal.getAttribute('aria-expanded')).toBe('false');
  expect(container.querySelector('[data-testid="world-info-portal"]')).toBeNull();
  act(() => portal.click());
  expect(portal.getAttribute('aria-expanded')).toBe('true');
  const media = container.querySelector<HTMLElement>('[data-testid="world-info-portal"]')!;
  expect([...media.querySelectorAll('h3')].map(title => title.textContent)).toEqual([infoStory.title, 'The Last Lotus: Ink', 'Lotus Duels']);
  act(() => portal.click());
  expect(container.querySelector('[data-testid="world-info-portal"]')).toBeNull();

  act(() => root.render(<WorldCardInfo story={{ ...infoStory, id: 'alone' }} portal={{ expansions: [] }} />));
  const alone = container.querySelector<HTMLButtonElement>('button.world-card-info-portal')!;
  expect(alone.querySelector('.world-card-info-tool-description')?.textContent).toBe('This world’s other media');
  act(() => alone.click());
  expect(container.querySelector('[data-testid="world-info-portal"]')?.textContent).toContain('is a novel so far');
});

it('Information holds everything about the world: creator, activity, views, dates, verification, language, rating, permissions, provenance and notes', async () => {
  const story: StoryDetailDisplay = {
    ...infoStory, senVerified: true, provenanceUrl: 'https://example.test/provenance/lotus',
    activityStatus: 'active-this-week', reads: 1280, createdAt: '2026-09-09T12:00:00Z', updatedAt: '2026-10-08T12:00:00Z',
    authorNotes: 'Arc 2 lands this month.', originalLanguage: 'en', readingLanguages: ['ja'], matureContent: true,
    permissions: { visibility: 'public', branching: false, blueprint: 'copy' },
  };
  act(() => root.render(<WorldCardInfo story={story} />));
  expect(informationCard()!.querySelector('.world-card-info-tool-description')?.textContent).toBe('Novel · English · Rated 18+');
  await act(async () => informationCard()!.click());
  const panel = document.body.querySelector<HTMLElement>('.world-card-information-panel')!;
  expect(panel.textContent).toContain('SENSEI');
  expect(panel.querySelector('[data-testid="world-information-activity"]')?.textContent).toContain('Active this week');
  expect(panel.querySelector('[data-testid="world-information-views"]')?.textContent).toContain('1,280');
  const dates = panel.querySelector('[data-testid="world-information-dates"]')!;
  expect(dates.textContent).toContain('Began');
  expect(dates.textContent).toContain('Last updated');
  expect(panel.querySelector('[data-testid="world-information-verification"]')?.textContent).toContain('SEN Verified');
  expect(panel.textContent).toContain('Written in');
  expect(panel.textContent).toContain('English');
  expect(panel.textContent).toContain('Also readable in');
  expect(panel.textContent).toContain('Japanese');
  expect(panel.querySelector('[data-rating="mature"]')?.textContent).toBe('Rated 18+');
  expect(panel.textContent).toContain('Public · anyone can find it');
  expect(panel.textContent).toContain('Not allowed');
  expect(panel.textContent).toContain('Readers can view and copy it');
  const link = panel.querySelector<HTMLAnchorElement>('[data-testid="world-information-provenance"]')!;
  expect(link.getAttribute('href')).toBe('https://example.test/provenance/lotus');
  expect(link.getAttribute('target')).toBe('_blank');
  expect(panel.querySelector('[data-testid="world-information-notes"]')?.textContent).toBe('Author’s notesArc 2 lands this month.');
  // What the reader changes is in Settings, not here.
  expect(panel.querySelector('select')).toBeNull();
  await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));

  act(() => root.render(<WorldCardInfo story={{ ...infoStory, id: 'plain', senVerified: false, matureContent: false }} />));
  await act(async () => informationCard()!.click());
  const plain = [...document.body.querySelectorAll<HTMLElement>('.world-card-information-panel')].at(-1)!;
  expect(plain.querySelector('[data-testid="world-information-verification"]')?.textContent).toContain('Not verified yet');
  expect(plain.querySelector('[data-rating="all-ages"]')?.textContent).toBe('All ages');
  expect(plain.querySelector('[data-testid="world-information-provenance"]')).toBeNull();
  expect(plain.textContent).toContain('Provenance records will be linked here once this world has them.');
});

it('Settings opens below the cards with Read it in, a first translation in a new language, and the host\'s story settings', async () => {
  const onChange = vi.fn();
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, originalLanguage: 'en', readingLanguages: ['ja'] }}
    readingLanguage={{ onChange }} settings={<p data-testid="host-settings">Reading Mode</p>} />));
  const card = settingsCard()!;
  expect(card.getAttribute('aria-expanded')).toBe('false');
  expect(container.querySelector('[data-testid="world-info-settings"]')).toBeNull();
  act(() => card.click());
  const settings = container.querySelector<HTMLElement>('[data-testid="world-info-settings"]')!;
  expect(settings.querySelector('[data-testid="host-settings"]')).not.toBeNull();
  const select = settings.querySelector<HTMLSelectElement>('select')!;
  expect(select.value).toBe('en');
  await act(async () => { select.value = 'ja'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(onChange).toHaveBeenLastCalledWith('ja');
  expect(settings.querySelector('[data-testid="world-settings-first-reader"]')).toBeNull();
  await act(async () => { select.value = 'es'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(onChange).toHaveBeenLastCalledWith('es');
  expect(settings.querySelector('[data-testid="world-settings-first-reader"]')?.textContent).toContain('No one has read this world in Spanish yet. You will be the first');

  // Opening Portal closes Settings: one part opens below the cards at a time.
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, originalLanguage: 'en' }} readingLanguage={{ onChange }}
    portal={{ expansions: [] }} />));
  act(() => settingsCard()!.click());
  act(() => container.querySelector<HTMLButtonElement>('button.world-card-info-portal')!.click());
  expect(container.querySelector('[data-testid="world-info-settings"]')).toBeNull();
  expect(container.querySelector('[data-testid="world-info-portal"]')).not.toBeNull();

  // No language switch and no host settings: no Settings card.
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, id: 'none' }} />));
  expect(settingsCard()).toBeNull();
});

it('paints story tags in their Story Seed catalog colors and leaves unknown tags neutral', () => {
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, tags: ['sect politics', 'found family', 'lost history', 'Moon Bridge'] }} />));
  const chips = [...container.querySelectorAll<HTMLElement>('[aria-label="Story tags"] li > *')];
  expect(chips.map(chip => chip.textContent)).toEqual(['sect politics', 'found family', 'lost history', 'Moon Bridge']);
  expect(chips.map(chip => chip.getAttribute('data-tag-color'))).toEqual(['purple', 'gold', 'black', null]);
  expect(chips[0].style.getPropertyValue('--world-info-tag-accent')).toBe('#A78BFA');
  expect(chips[0].getAttribute('title')).toBe('Politics & War');
  expect(chips[3].querySelector('.world-card-info-tag-dot')).toBeNull();
  expect(container.textContent).not.toContain('#');
});

it('offers More only when the synopsis overflows its four lines', () => {
  act(() => root.render(<WorldCardInfo story={infoStory} />));
  expect(container.querySelector('.world-card-info-more')).toBeNull();

  const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(240);
  const clientHeight = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(120);
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, id: 'long-synopsis', synopsis: 'A lotus blooms. '.repeat(60) }} />));
  const more = container.querySelector<HTMLButtonElement>('.world-card-info-more')!;
  const synopsis = container.querySelector<HTMLElement>(`#${more.getAttribute('aria-controls')}`)!;
  expect(more.textContent).toContain('More');
  expect(more.getAttribute('aria-expanded')).toBe('false');
  expect(synopsis.classList.contains('world-card-info-synopsis-clamped')).toBe(true);
  act(() => more.click());
  expect(more.getAttribute('aria-expanded')).toBe('true');
  expect(more.textContent).toContain('Less');
  expect(synopsis.classList.contains('world-card-info-synopsis-clamped')).toBe(false);
  scrollHeight.mockRestore();
  clientHeight.mockRestore();
});

it('backs the page with only this world’s own cover and omits metrics and connected media', () => {
  act(() => root.render(<WorldCardInfo story={infoStory} />));
  const backdrop = container.querySelector<HTMLElement>('.world-card-info-backdrop')!;
  expect(backdrop.getAttribute('aria-hidden')).toBe('true');
  expect(backdrop.querySelector<HTMLElement>('.world-card-info-backdrop-art')!.style.backgroundImage).toContain('/lotus.png');
  // No motion picture, no backdrop video.
  expect(backdrop.querySelector('video')).toBeNull();
  expect(container.querySelector('.world-expression-card, [aria-label^="Connected media for"]')).toBeNull();

  act(() => root.render(<WorldCardInfo story={{ ...infoStory, imageUrl: '  ' }} />));
  expect(container.querySelector('.world-card-info-backdrop-art')).toBeNull();

  act(() => root.render(<WorldCardInfo story={{ id: 'ashes', title: 'Ashes', chapterCount: 3, status: 'draft', updatedAt: '2026-09-01' }} />));
  expect(container.querySelector('[aria-label="World information"]')).toBeNull();
  expect(container.textContent).not.toContain('aren’t shared');
  expect(container.textContent).not.toContain('—');
  expect(container.textContent).not.toContain('Draft');
  expect(container.textContent).toContain('Synopsis is not available yet.');
});

it('orders the hero as Audible does: cover, reading pill with states, title, byline, meta, tags', () => {
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, publicationStatus: 'ongoing', cultivationRate: 'Heaven' }} onRead={() => {}} />));
  const hero = container.querySelector('.world-card-info-hero')!;
  expect(hero.children).toHaveLength(2);
  expect(hero.children[0].querySelector('[data-world-card="info-cover"]')).not.toBeNull();
  const identity = hero.children[1];
  expect([...identity.children].map(child => child.className.split(' ').find(name => name.startsWith('world-card-info-')) ?? child.tagName))
    .toEqual(['world-card-info-actions', 'HEADER', 'world-card-info-meta', 'world-card-info-pills']);
  // The reading pill and the story's states share one row.
  const actions = identity.querySelector('.world-card-info-actions')!;
  expect(actions.querySelector('[data-world-info-chapters="action"]')).not.toBeNull();
  expect(actions.querySelector('[aria-label="Story status"]')).not.toBeNull();
  expect(identity.querySelector('h1')?.textContent).toBe('The Last Lotus');
  expect(identity.textContent).toContain('SENSEI');
  expect(identity.textContent).not.toContain('Sealed');
  expect(identity.querySelector('[aria-label="Story status: On Going"]')).not.toBeNull();
  // The meta line carries the status too; a phone shows it there, a laptop shows the badge instead.
  expect(identity.querySelector('[data-world-info-meta]')?.textContent).toBe('Genre: Xianxia24 ChaptersOn GoingCurrent arc · Silent Pavilion');
  const tags = identity.querySelector('[aria-label="Story tags"]')!;
  expect(tags.getAttribute('aria-label')).toBe('Story tags');
  expect(tags.textContent).toBe('found family');
  expect(tags.textContent).not.toContain('Cultivation Rate');
});

it('shows the backdrop clip once it plays, even when autoplay began before React listened', async () => {
  const paused = vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  await act(async () => root.render(<WorldCardInfo story={{ ...infoStory, videoUrl: '/clip.mp4' }} />));
  // No playing event ever arrived; the resolved play() alone reveals the clip.
  expect(container.querySelector('.world-card-info-backdrop video')?.getAttribute('data-playing')).toBe('true');
  paused.mockRestore();
  vi.restoreAllMocks();
});

it('keeps an MP control on the Info cover that starts or stops the backdrop clip by the reader\'s tap', async () => {
  const play = vi.fn().mockResolvedValue(undefined);
  HTMLMediaElement.prototype.play = play;
  HTMLMediaElement.prototype.pause = vi.fn();
  await act(async () => root.render(<WorldCardInfo story={{ ...infoStory, videoUrl: '/clip.mp4' }} />));
  // Autoplay was refused (jsdom never plays): the cover backdrop shows, and MP offers to play.
  const mp = container.querySelector<HTMLButtonElement>('.world-card-info-cover button.world-card-info-motion')!;
  expect(mp.getAttribute('aria-label')).toBe('Play motion for The Last Lotus');
  expect(mp.getAttribute('aria-pressed')).toBe('false');
  expect(container.querySelector('.world-card-info-backdrop-art')).not.toBeNull();
  play.mockClear();
  await act(async () => mp.click());
  expect(play).toHaveBeenCalledTimes(1);
  // Once the clip truly plays, MP stops it; switching to a new clip that has not played yet resets MP back to Play.
  await act(async () => container.querySelector('.world-card-info-backdrop video')!.dispatchEvent(new Event('playing')));
  expect(mp.getAttribute('aria-label')).toBe('Stop motion for The Last Lotus');
  await act(async () => root.render(<WorldCardInfo story={{ ...infoStory, videoUrl: '/next-clip.mp4' }} />));
  expect(container.querySelector<HTMLButtonElement>('.world-card-info-cover button.world-card-info-motion')!.getAttribute('aria-label'))
    .toBe('Play motion for The Last Lotus');
  await act(async () => container.querySelector('.world-card-info-backdrop video')!.dispatchEvent(new Event('playing')));
  await act(async () => container.querySelector<HTMLButtonElement>('.world-card-info-cover button.world-card-info-motion')!.click());
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(1);

  // No clip, no MP.
  await act(async () => root.render(<WorldCardInfo story={{ ...infoStory, videoUrl: undefined }} />));
  expect(container.querySelector('.world-card-info-motion')).toBeNull();
  vi.restoreAllMocks();
});

it('puts the chapter selector beside the reading pill, opening the whole book at the reader\'s place', () => {
  const onOpenChapter = vi.fn();
  const chapters = [{ number: 2, title: 'Ashes on Dead Water' }, { number: 1, title: 'The Silent Lotus' }, { number: 3, read: true }];
  act(() => root.render(<WorldCardInfo story={infoStory} onRead={() => {}} readingPosition={{ chapterNumber: 2 }}
    chapters={chapters} onOpenChapter={onOpenChapter} />));
  const buttons = container.querySelector('.world-card-info-buttons')!;
  expect(buttons.querySelector('[data-world-info-chapters="action"]')).not.toBeNull();
  // The Blueprint lives in Create; World Info offers the book instead.
  expect(container.querySelector('.world-card-info-blueprint')).toBeNull();
  const selector = buttons.querySelector<HTMLButtonElement>('button.world-card-info-chapters-button')!;
  expect(selector.getAttribute('aria-label')).toBe('Chapters: The Last Lotus');
  act(() => selector.click());
  const rows = [...document.querySelectorAll<HTMLButtonElement>('.world-card-chapters-row')];
  // Every chapter, in order; an untitled one reads as its number; the reader's place is marked.
  expect(rows.map(row => row.getAttribute('aria-label'))).toEqual([
    // Read means opened: Chapter 1 is before the reader's place but was never opened; Chapter 3 was.
    'Chapter 1: The Silent Lotus', 'Chapter 2: Ashes on Dead Water, where you are reading', 'Chapter 3, read']);
  expect(rows[1].getAttribute('aria-current')).toBe('true');
  // Without arcs the header names only the page's chapters, with no arc.
  expect(document.querySelector('.world-card-chapters-arc-name')).toBeNull();
  expect(document.querySelector('.world-card-chapters-place-range')?.textContent).toBe('Ch. 1–3');
  expect(document.querySelector('.world-card-chapters-count')?.textContent).toBe('3 chapters');
  act(() => rows[2].click());
  expect(onOpenChapter).toHaveBeenCalledWith(3);
  expect(document.querySelector('.world-card-chapters-row')).toBeNull();

  // Without chapters, or a way to open one, there is no selector.
  act(() => root.render(<WorldCardInfo story={infoStory} onRead={() => {}} chapters={[]} onOpenChapter={onOpenChapter} />));
  expect(container.querySelector('.world-card-info-chapters-button')).toBeNull();
  act(() => root.render(<WorldCardInfo story={infoStory} onRead={() => {}} chapters={chapters} />));
  expect(container.querySelector('.world-card-info-chapters-button')).toBeNull();
});

it('maps the book by arc, in pages: progress, a finished arc, and goals revealed only once read', () => {
  // The reader has opened Chapters 1–31 and is on 32.
  const chapters = Array.from({ length: 34 }, (_, index) => ({ number: index + 1, title: `Chapter title ${index + 1}`, ...(index < 31 ? { read: true } : {}) }));
  const arcs = [
    { number: 1, firstChapter: 1, lastChapter: 30, goals: [
      { text: 'Survive the trials', startChapter: 1, endChapter: 15, resolved: { chapterNumber: 12, outcome: 'reached' as const } },
      { text: 'Win the tournament', startChapter: 16, endChapter: 30, resolved: { chapterNumber: 29, outcome: 'missed' as const } },
    ] },
    { number: 2, firstChapter: 31, lastChapter: 60, goals: [
      { text: 'Reclaim the seal', startChapter: 31, endChapter: 33, resolved: { chapterNumber: 33, outcome: 'reached' as const } },
      { text: 'Open the last lotus', startChapter: 34, endChapter: 60 },
    ] },
  ];
  act(() => root.render(<WorldCardInfo story={infoStory} onRead={() => {}} readingPosition={{ chapterNumber: 32 }}
    chapters={chapters} arcs={arcs} onOpenChapter={() => {}} />));
  act(() => container.querySelector<HTMLButtonElement>('button.world-card-info-chapters-button')!.click());
  expect(document.querySelector('.world-card-chapters-count')?.textContent).toBe('34 chapters · 2 arcs');
  const header = () => document.querySelector('.world-card-chapters-arc-header')!.textContent;
  const range = () => document.querySelector('.world-card-chapters-place-range')!.textContent;
  const rows = () => [...document.querySelectorAll('.world-card-chapters-row')].map(row => row.querySelector('.world-card-chapters-number')!.textContent);
  const goals = () => [...document.querySelectorAll('.world-card-chapters-goal')].map(goal => goal.getAttribute('data-status') + ': ' + goal.textContent);
  const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  // It opens on the reader's page: Arc 2, Chapters 31–40, nothing to scroll.
  expect(header()).toContain('Arc 2');
  expect(header()).toContain('Reading');
  expect(range()).toBe('Ch. 31–40');
  expect(rows()).toEqual(['31', '32', '33', '34']);
  // The story reached the seal at Chapter 33, but the reader is at 32: it is their current goal, not a spoiler.
  // Goals still ahead are not listed at all: only the one being worked toward.
  // Only words on screen; where each goal falls is its place on the path (and spoken to screen readers).
  expect(goals()).toEqual(['current: Current goal, by Chapter 33Reclaim the seal']);
  expect(document.body.textContent).not.toContain('Goal ahead');
  expect(document.body.textContent).not.toContain('Open the last lotus');
  expect(button('Next page').disabled).toBe(true);
  // A step back through the arcs: Arc 1 is read through, complete, both goals resolved.
  act(() => button('Previous arc').click());
  expect(header()).toContain('Complete');
  expect(header()).toContain('30 of 30 chapters read, 2 of 2 goals');
  expect(range()).toBe('Ch. 1–10');
  expect(rows()).toHaveLength(10);
  expect(goals()).toEqual([]);
  // The page turns: Chapter 12 is where the first goal was reached.
  act(() => button('Next page').click());
  expect(range()).toBe('Ch. 11–20');
  expect(goals()).toEqual(['reached: Goal reached, Chapter 12Survive the trials']);
  const goalAfter = document.querySelector('.world-card-chapters-goal')!.previousElementSibling!;
  expect(goalAfter.querySelector('button')?.getAttribute('aria-label')).toBe('Chapter 12: Chapter title 12, read');
  // A swipe turns it on, and the arrow keys turn it back.
  const list = document.querySelector<HTMLElement>('.world-card-chapters-list')!;
  act(() => {
    list.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: 300, clientY: 200 }));
    list.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', clientX: 200, clientY: 205 }));
  });
  expect(range()).toBe('Ch. 21–30');
  expect(goals()).toEqual(['missed: Goal missed, Chapter 29Win the tournament']);
  // The new page holds focus, so the keys keep turning it.
  const page = document.querySelector<HTMLElement>('.world-card-chapters-list')!;
  expect(document.activeElement).toBe(page);
  act(() => { page.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
  expect(range()).toBe('Ch. 11–20');
  // One bar at the foot fills as the arc's pages turn.
  const bar = document.querySelector('.world-card-chapters-progress')!;
  expect(bar.getAttribute('aria-label')).toBe('Page 2 of 3 of Arc 1');
  expect(bar.querySelector('span')!.style.width).toBe('67%');
  act(() => button('Previous page').click());
  expect(range()).toBe('Ch. 1–10');
  expect(document.querySelector('.world-card-chapters-progress span')!.getAttribute('style')).toContain('33%');
  expect(button('Previous page').disabled).toBe(true);
});

it('draws a branched world\'s path: the shared history, the chapter it branched at, and its own chapters', () => {
  const chapters = Array.from({ length: 6 }, (_, index) => ({ number: index + 1 }));
  act(() => root.render(<WorldCardInfo story={infoStory} onRead={() => {}} readingPosition={{ chapterNumber: 5 }}
    chapters={chapters} branch={{ fromTitle: 'The First Lotus', atChapter: 4, yours: true }} onOpenChapter={() => {}} />));
  act(() => container.querySelector<HTMLButtonElement>('button.world-card-info-chapters-button')!.click());
  expect(document.querySelector('.world-card-chapters-lineage')?.textContent).toBe('Your branch of The First Lotus');
  const items = [...document.querySelectorAll('.world-card-chapters-rows > li')];
  expect(items.map(item => item.classList.contains('world-card-chapters-fork') ? 'fork' : item.getAttribute('data-path')))
    .toEqual(['main', 'main', 'main', 'fork', 'branch', 'branch', 'branch']);
  expect(items[3].textContent).toContain('You branched here');
});

it('shows each trimmed tag once', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  act(() => root.render(<WorldCardInfo story={{ ...infoStory, tags: ['Lore', ' Lore', '', 'found family', 'Found Family '] }} />));
  const tags = [...container.querySelectorAll('[aria-label="Story tags"] li')].map(item => item.textContent);
  expect(tags).toEqual(['Lore', 'found family']);
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
});

it('spotlights a world in the living Feature hero with its art, sash, details, synopsis and door', () => {
  const onOpen = vi.fn();
  act(() => root.render(<WorldCardFeature world={{ ...world, synopsis: 'A lotus blooms.', branchingEnabled: true }}
    displayStatus={{ view: 'public', value: 'ongoing' }} senSash onOpen={onOpen} />));
  const card = container.querySelector<HTMLElement>('[data-world-card="feature"]')!;
  expect(card.querySelector('.world-card-banner-eyebrow')?.textContent).toBe('Featured');
  expect(card.querySelector('h3')?.textContent).toBe('The Last Lotus');
  expect(card.querySelector('.world-card-banner-byline')?.textContent).toBe('bySENSEI');
  // Branching rides the details line, so the words keep fixed places.
  expect(card.querySelector('.world-card-banner-details')?.textContent).toBe('Xianxia | On GoingBranching');
  expect(card.querySelector('.world-card-banner-details .world-card-feature')?.textContent).toBe('Branching');
  expect(card.querySelector('.world-card-banner-synopsis')?.textContent).toBe('A lotus blooms.');
  expect(card.querySelector('.world-card-feature')?.textContent).toBe('Branching');
  // Without a wide hero, the cover fills the card edge to edge.
  expect(card.getAttribute('data-hero')).toBe('cover');
  expect(card.querySelector('.world-card-banner-still')?.getAttribute('src')).toBe('/lotus.png');
  expect(card.querySelector('.world-card-banner-sash .world-card-ribbon')).not.toBeNull();
  expect(card.querySelector('.world-card-banner-action')?.textContent).toBe('Enter World');
  const open = card.querySelector<HTMLButtonElement>('.world-card-banner-open')!;
  expect(open.getAttribute('aria-label')).toBe('Open The Last Lotus, 24 chapters, creator SENSEI, On Going');
  act(() => open.click());
  expect(onOpen).toHaveBeenCalledOnce();

  act(() => root.render(<WorldCardFeature world={{ ...world, synopsis: undefined, creatorName: undefined }} label="New on SEN" onOpen={() => {}} />));
  expect(container.querySelector('.world-card-banner-eyebrow')?.textContent).toBe('New on SEN');
  expect(container.querySelector('.world-card-banner-synopsis')).toBeNull();
  expect(container.querySelector('.world-card-banner-byline')).toBeNull();
  expect(container.querySelector('.world-card-ribbon')).toBeNull();
  expect(container.querySelector('video')).toBeNull();

  // A wide hero still takes the cover's place.
  act(() => root.render(<WorldCardFeature world={{ ...world, heroImageUrl: '/lotus-wide.jpg' }} actionLabel={null} onOpen={() => {}} />));
  expect(container.querySelector('[data-world-card="feature"]')?.getAttribute('data-hero')).toBe('wide');
  expect(container.querySelector('.world-card-banner-still')?.getAttribute('src')).toBe('/lotus-wide.jpg');
  expect(container.querySelector('.world-card-banner-action')).toBeNull();

  // A wide still that fails to load gives way to the cover.
  act(() => { container.querySelector('.world-card-banner-still')!.dispatchEvent(new Event('error')); });
  expect(container.querySelector('.world-card-banner-still')?.getAttribute('src')).toBe('/lotus.png');
  expect(container.querySelector('[data-world-card="feature"]')?.getAttribute('data-hero')).toBe('cover');
});

it('keeps the Feature card’s loop still for a reader who prefers reduced motion, even as its slide comes on screen', () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  try {
    act(() => root.render(<WorldCardFeature key="still" world={{ ...world, heroVideoUrl: '/lotus-hero.mp4' }} active={false} onOpen={() => {}} />));
    act(() => root.render(<WorldCardFeature key="still" world={{ ...world, heroVideoUrl: '/lotus-hero.mp4' }} active onOpen={() => {}} />));
    expect(play).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    play.mockRestore();
  }
});

it('loops the world’s own motion picture, muted, behind the Feature card', () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  act(() => root.render(<WorldCardFeature world={{ ...world, videoUrl: '/lotus.mp4' }} onOpen={() => {}} />));
  const video = container.querySelector<HTMLVideoElement>('.world-card-banner-video')!;
  expect(video.getAttribute('src')).toBe('/lotus.mp4');
  // Hidden until it plays: no still frame or play button where autoplay is refused.
  expect(video.getAttribute('poster')).toBeNull();
  expect(video.getAttribute('data-playing')).toBeNull();
  act(() => { video.dispatchEvent(new Event('playing')); });
  expect(video.getAttribute('data-playing')).toBe('true');
  expect(video.loop).toBe(true);
  expect(video.muted).toBe(true);
  expect(video.getAttribute('aria-hidden')).toBe('true');
  expect(play).toHaveBeenCalled();
  // The still stays beneath the loop.
  expect(container.querySelector('.world-card-banner-still')?.getAttribute('src')).toBe('/lotus.png');

  // The world's wide hero loop wins over its cover clip, and an off-screen slide waits.
  play.mockClear();
  act(() => root.render(<WorldCardFeature key="hero" world={{ ...world, videoUrl: '/lotus.mp4', heroVideoUrl: '/lotus-hero.mp4' }} active={false} onOpen={() => {}} />));
  expect(container.querySelector('.world-card-banner-video')?.getAttribute('src')).toBe('/lotus-hero.mp4');
  expect(play).not.toHaveBeenCalled();
  act(() => root.render(<WorldCardFeature key="hero" world={{ ...world, videoUrl: '/lotus.mp4', heroVideoUrl: '/lotus-hero.mp4' }} active onOpen={() => {}} />));
  expect(play).toHaveBeenCalled();
  play.mockRestore();
});

it('reads the Menu row like every card: genre | creator | status', () => {
  act(() => root.render(<WorldCardMenu world={{ ...world, publicationStatus: 'ongoing',
    creatorTitle: { element: 'lightning', intensity: 'rare' } }} chapter={{ number: 7, title: 'Skybound Ruins' }} onOpen={() => {}} />));
  const row = container.querySelector('[data-world-card="menu"]')!;
  // The lettering's layers each repeat the name, so the line is read around it.
  const meta = row.querySelector('.world-card-menu-meta')!.textContent!;
  expect(meta.startsWith('Xianxia | SENSEI')).toBe(true);
  expect(meta.endsWith('SENSEI | On Going')).toBe(true);
  expect(row.querySelector('.world-card-menu-creator [data-element="lightning"]')).not.toBeNull();
  expect(row.getAttribute('aria-label')).toContain('creator SENSEI, On Going');
});
