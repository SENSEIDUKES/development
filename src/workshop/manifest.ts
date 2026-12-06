export type WorkshopCategory =
  | 'backgrounds'
  | 'animations'
  | 'icons'
  | 'rewards'
  | 'reader-ui'
  | 'codex-ui'
  | 'other';

export interface WorkshopSource {
  /** Repository owning this feature; new entries point here, older entries retain historical provenance. */
  repository: string;
  /** Implementation path relative to that repository, or retained historical source path. */
  path: string;
  /** Retained historical comparison metadata; new entries may use a DEV-native description, not a required date. */
  lastCompared: string;
}

/**
 * Workshop navigation only: where SENSEI mentally works on something. It never
 * changes package or implementation ownership — see `WorkshopOwner` for that.
 */
export type WorkshopSection = 'pages' | 'rewards' | 'customization' | 'systems' | 'components';

/** Optional subsection inside a Workshop section (Pages and Rewards use them). */
export type WorkshopGroup =
  | 'home' | 'create' | 'discover' | 'read' | 'account' | 'commerce'
  | 'reward-overview' | 'earning' | 'spending' | 'recurring';

/**
 * The package lane that actually owns a Workshop item. Declared explicitly per
 * entry — never inferred from file paths — and kept in step with the real
 * boundaries in `scripts/ownershipInventory.mjs` and `src/package/README.md`.
 *
 * - `sen` — `@seihouse/sen`, the portable narrative engine.
 * - `library` — `@seihouse/library`, SEIHouse's first-party host application.
 * - `library-ui` — `@seihouse/library-ui`, the stateless Celestial Library presentation package.
 * - `workshop` — Workshop-only tooling that ships in no package.
 * - `deferred` — owned by neither package yet, unexported by approval.
 */
export type WorkshopOwner = 'sen' | 'library' | 'library-ui' | 'workshop' | 'deferred';

export const WORKSHOP_OWNER_LABELS: Record<WorkshopOwner, string> = {
  sen: 'SEN',
  library: 'LIBRARY',
  'library-ui': 'LIBRARY UI',
  workshop: 'WORKSHOP',
  deferred: 'DEFERRED',
};

/**
 * Lifecycle filter, separate from navigation. Archived entries stay out of
 * normal browsing while keeping their `?preview=` route and implementation.
 */
export type WorkshopStatus = 'active' | 'legacy' | 'archived';

export type WorkshopEntry = {
  id: string;
  title: string;
  description: string;
  category: WorkshopCategory;
  section: WorkshopSection;
  group?: WorkshopGroup;
  owner: WorkshopOwner;
  status: WorkshopStatus;
  /** Preview id of the entry that supersedes this one. */
  replacedBy?: string;
  archiveNote?: string;
  /**
   * The archived entry's preview route was removed: the card stays as the
   * record of the retired feature, but it no longer opens a route.
   */
  routeRetired?: true;
  /** Manually maintained Workshop release version. Never inferred from source changes. */
  version: `v${number}.${number}`;
  source: WorkshopSource;
};

export const WORKSHOP_SECTIONS: ReadonlyArray<{
  id: WorkshopSection;
  label: string;
  description: string;
  groups?: ReadonlyArray<{ id: WorkshopGroup; label: string }>;
}> = [
  {
    id: 'pages',
    label: 'Pages',
    description: 'Full screens a reader or creator moves through.',
    groups: [
      { id: 'home', label: 'Home' },
      { id: 'create', label: 'Create' },
      { id: 'discover', label: 'Discover' },
      { id: 'read', label: 'Read' },
      { id: 'account', label: 'Account' },
      { id: 'commerce', label: 'Commerce' },
    ],
  },
  {
    id: 'rewards',
    label: 'Rewards',
    description: 'How a cultivator earns and spends: achievements and Mystery Scrolls, Fate Survival Relics, Familiar bonds cultivated with QI, and the recurring Dao Pillar. Start with the Reward Loop to see every piece move together.',
    groups: [
      { id: 'reward-overview', label: 'Start here' },
      { id: 'earning', label: 'Earning' },
      { id: 'spending', label: 'Spending' },
      { id: 'recurring', label: 'Daily & idle' },
    ],
  },
  { id: 'customization', label: 'Customization', description: 'Companions and the looks a cultivator collects and shapes.' },
  { id: 'systems', label: 'Systems', description: 'Generation, voice, Library guidance, product docs, economy, and provenance behind the pages.' },
  { id: 'components', label: 'Components', description: 'Reusable visual pieces, primitives, and icons.' },
];

export type WorkshopTrack = 'development' | 'production';

/**
 * A feature's track is intentionally derived from its manually assigned version.
 * Updating source code alone must never move a card between tracks.
 */
export function getWorkshopTrack(version: WorkshopEntry['version']): WorkshopTrack {
  return Number.parseFloat(version.slice(1)) >= 2 ? 'production' : 'development';
}

/** Keep milestone labels deliberate while leaving all other versions literal. */
export function getWorkshopVersionLabel(version: WorkshopEntry['version']) {
  if (version === 'v1.0') return 'v1.0 · Prototype';
  if (version === 'v2.0') return 'v2.0 · Production';
  return version;
}

/**
 * One entry per actual feature — never per version. A feature's Original
 * Reference (the old production version, where one exists) and active
 * Development implementation live inside its own Workshop page
 * (see FeatureWorkspace), not as a second manifest entry or homepage card.
 * Array order is display order inside each section and group.
 */
export const workshopEntries: WorkshopEntry[] = [
  {
    id: 'palette-materials', section: 'components', owner: 'workshop', status: 'active',
    title: 'Palette & Materials', description: 'The app’s colors and glass, side by side. Mix materials, preview a composition, and save your favorite looks.',
    category: 'other', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/palette-materials/', lastCompared: 'Not applicable — DEV-native visual workbench' },
  },
  {
    id: 'library-components', section: 'components', owner: 'library-ui', status: 'active',
    title: 'Library Components', description: 'Reusable Celestial Library primitives, rendered live.',
    category: 'other', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/workshop/LibraryComponents.tsx', lastCompared: 'Not applicable — live package catalog' },
  },
  {
    id: 'icons', section: 'components', owner: 'library-ui', status: 'active',
    title: 'Icons', description: 'Every current custom Celestial Library SVG glyph, rendered live.',
    category: 'icons', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/workshop/Icons.tsx', lastCompared: 'Not applicable — live package catalog' },
  },
  {
    id: 'novel-expanded-docs', section: 'systems', owner: 'workshop', status: 'active',
    title: 'NovelExpanded Docs', description: 'Searchable reference for SEN, Library, and how product concepts fit together.',
    category: 'other', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/workshop/docs/', lastCompared: 'Not applicable — Workshop reference surface' },
  },
  {
    id: 'library-help', section: 'systems', owner: 'library', status: 'active',
    title: 'Library Help', description: 'The Library guidance workspace, with searchable topics and English audio tips.',
    category: 'other', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/story-seed/development/StorySeedHelpMenu.tsx; src/components/story-seed/development/storySeedHelp.ts', lastCompared: '2026-09-27' },
  },
  {
    id: 'highlight-engine', title: 'Highlight Engine',
    description: 'The Highlight Engine (text today, sequential-art images later). The manuscript lab: three pre-made paragraphs saved with permanent paragraph and sentence addresses. Select prose to see its address, edit it, or attach a Sound Cue to 1–12 whole words (up to 10 per chapter); right-click or use the Remove row for Undo, Remove cue here and Delete Passage; switch on the Cues overlay to see every Sound Cue in blue and the page numbered the way the model addresses it (¶ paragraph numbers in the margin, small raised sentence numbers); then seal the chapter.',
    category: 'reader-ui', section: 'components', owner: 'sen', status: 'active', version: 'v1.8',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/highlight-engine/', lastCompared: 'Not applicable — DEV-native primitive' },
  },
  {
    id: 'light-novels-home', section: 'pages', group: 'home', owner: 'library', status: 'active', title: 'Home',
    description: 'The current Expanded Novels app Home, with its branding, navigation and this browser’s saved stories. Original Reference preserves the old Light Novels Home; Compare shows both at mobile, tablet or laptop sizes.',
    category: 'other', version: 'v1.1',
    source: { repository: 'SENSEIDUKES/development', path: 'src/novel-expanded/HomePage.tsx; src/novel-expanded/AppShell.tsx', lastCompared: 'Not applicable — live app route' },
  },
  {
    id: 'library-shell',
    section: 'pages',
    group: 'home',
    owner: 'library',
    status: 'active',
    title: 'Library Shell',
    description: 'Main Library header and integrated Story Seed/Cultivator Cave Development workspaces with shared headers and responsive navigation at phone, tablet, and desktop sizes; locked shell captures remain available for comparison. Story Seed source is captured from development: CreationModal, StorySeedHeader, StorySeedSelector, StorySeedMobileNavigation, and StorySeedSettings.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/GlobalHeader.tsx; src/components/DaoInsights.tsx; src/components/LibraryScreen.tsx; src/index.css',
      lastCompared: '2026-09-08',
    },
  },
  {
    id: 'creator-space',
    section: 'pages',
    group: 'create',
    owner: 'library',
    status: 'active',
    title: 'Create',
    description: 'A compact Create action, Your worlds with Continue and Edit, one Browse plugins card, and a Studios card linking to external creation and package import.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/creator-space/; src/workshop/previews/creator-space/CreatorSpaceHost.tsx',
      lastCompared: '2026-09-26',
    },
  },
  {
    id: 'world-space',
    section: 'pages',
    group: 'create',
    owner: 'library',
    status: 'active',
    title: 'World Space',
    description: 'All available information about one of your worlds, one world at a time: the chosen world on the Library’s Feature card named Your World, where it stands, then its Blueprint, Chapters with tagging, Codex, Assets and Info. Opened from the Creator Space by a world’s card or its Edit button. Loads the app’s own page on this browser’s real worlds.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/world-space/; app route /app/?page=create&world=<id>',
      lastCompared: 'Not applicable — live app route',
    },
  },
  {
    id: 'story-seed',
    section: 'pages',
    group: 'create',
    owner: 'library',
    status: 'active',
    title: 'Story Seed',
    description: 'Two-panel creation workspace on the Creator / Story / World contract — compact Origin and ARC editing, Story Seed Settings, the Story Bank home for saved seeds and their World Blueprints (with import/export), and an editable World Blueprint dossier whose hierarchy keeps canonical Origin provenance separate from generated story direction while preserving every editable Blueprint field, now wearing the modern Library glass skin with gold-edged key fields.',
    category: 'other',
    version: 'v1.8',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/CreationModal.tsx',
      lastCompared: '2026-08-10',
    },
  },
  {
    id: 'discover', section: 'pages', group: 'discover', owner: 'library', status: 'active', title: 'Discover',
    description: 'The Expanded Novels front door: Stories, Creators, Codex and Lore with genre browsing and a dedicated Events tab. The app shows published stories; this Workshop uses the same page and shell with an isolated sample catalogue.',
    category: 'other', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/discover/; src/novel-expanded/DiscoverPage.tsx', lastCompared: 'Not applicable — live app route' },
  },
  {
    id: 'reader-chamber',
    section: 'pages',
    group: 'read',
    owner: 'sen',
    status: 'active',
    title: 'Reader Chamber',
    description: 'Where chapters are read. Development is the NovelExpanded app\'s own Reader, exactly as the app hosts it: the chapter with its Sound Cues, Listen, the chapter\'s soundtrack, Fate, Holdings, Reader Settings, Rewrite, and Write Next Chapter behind VERSA\'s writing screen. It reads SENSEI\'s Sundered Heavens test, or any story saved with Export story; writing replays the saved chapters, so no model is called. The Original Reference is production\'s own Reader screen, copied unchanged, with a sample story and scenes for every production surface.',
    category: 'reader-ui',
    version: 'v2.0',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/ReaderScreen.tsx; src/components/ReaderChamber.tsx; src/components/CodexSheetOverlay.tsx',
      lastCompared: '2026-10-07',
    },
  },
  {
    id: 'reader-codex',
    section: 'pages',
    group: 'read',
    owner: 'sen',
    status: 'active',
    title: 'Codex',
    description: 'The Codex the Reader opens, remade on the story\'s record as a gallery of cards: Characters, Factions and Items, each card opening into everything about it (rank, first words, equipped and carried things, abilities and a chronicle), every fact linked to its passage, reading Sundered Heavens. The Original Reference is production\'s Living Codex sheet.',
    category: 'codex-ui',
    version: 'v1.2',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/ReaderCodex.tsx; src/components/CodexSheetOverlay.tsx',
      lastCompared: '2026-08-13',
    },
  },
  {
    id: 'oauth',
    section: 'pages', group: 'account', owner: 'library', status: 'active',
    title: 'OAuth',
    description: 'The cinematic Library sign-in screen, with Google, Apple and email actions simulated locally. Inspect successful sign-in, errors and retry without linking an account.',
    category: 'other', version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/story-seed/development/StoryAuthGate.tsx',
      lastCompared: 'Not applicable — existing Library surface',
    },
  },
  {
    id: 'user-profile',
    section: 'pages',
    group: 'account',
    owner: 'library',
    status: 'active',
    title: 'User Profile',
    description: "The cultivator's profile. The locked reference is the production Celestial Tools page; Development is the Cultivator Cave redesign — a portrait, identity, a rank coloured by DAO XP alone, and spendable QI over a stock Immortal Land backdrop, destinations for Stories, Rewards (achievements, Mystery Scrolls and Fate Survival Relics), the Dao Pillar and the Familiar (training and its elemental title), the Energy, QI & DAO XP page, a cinematic Spirit Link authentication flow, and one gear-triggered Settings panel. Balances and rewards run on an in-browser copy of the development economy seeded per scenario; profile edits run against local mock adapters.",
    category: 'other',
    version: 'v1.2',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/UserProfile.tsx; src/components/UserProfileAdminPanel.tsx; src/components/UserProfileInventoryPanel.tsx; src/components/UserProfilePortraitModal.tsx; src/components/UserProfileSettingsPanel.tsx; src/components/UserProfileStoriesPanel.tsx; src/hooks/useUserProfile.ts',
      lastCompared: '2026-09-08',
    },
  },
  {
    id: 'dao-pillar',
    section: 'rewards',
    group: 'recurring',
    owner: 'library',
    status: 'active',
    title: 'Daily Dao Pillar',
    description: 'The Cultivator Cave’s 30-day reward calendar: one Library-controlled active theme (Beta Test first) over a five-by-six grid of scheduled days, collected / available today / locked / missed states, milestone days, and a server-validated one-claim-per-day collection that deposits QI through the server ledger. Previewed against an in-process calendar; the User Profile preview and the Reward Loop run it on the development economy.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/dao-pillar/; src/server/dao-pillar/; src/server/qi/',
      lastCompared: '2026-09-18',
    },
  },
  {
    id: 'celestial-store',
    section: 'pages',
    group: 'commerce',
    owner: 'library',
    status: 'active',
    title: 'Store',
    description: 'The official Celestial Store on its dedicated Cave stage: a Genshin-inspired, viewport-locked showcase with live QI and Energy balance pills, two sections (Home daily spotlight and Familiar showcase), swipeable open-stage companion presentation with a 6-offer quick picker strip (two Energy, four QI), compact key-value details, and in-place buying and equipping. Familiars only; the creator User Store on public profiles is a separate, untouched surface.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/celestial-store/; src/host/familiar/catalogue.ts',
      lastCompared: '2026-11-10',
    },
  },
  {
    id: 'user-shop', section: 'pages', group: 'commerce', owner: 'library', status: 'active', title: 'User Shop',
    description: 'The creator’s shop from User Profile, opened directly with its public creator identity and return navigation. The existing empty pavilion describes shared skills, tools, templates and music packs; no items are available yet.',
    category: 'other', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/user-profile/development/UserProfileCreatorPanel.tsx; src/workshop/previews/user-shop/', lastCompared: 'Not applicable — existing DEV creator storefront' },
  },
  {
    id: 'reward-loop', section: 'rewards', group: 'reward-overview', owner: 'workshop', status: 'active', title: 'Reward Loop',
    description: 'The whole reward system on one live development economy: read, create and explore to earn achievements, open Mystery Scrolls, watch DAO XP recolour the cultivator’s rank, spend QI training a Familiar until its elemental title letters the name, survive a Fate Survival challenge for a Relic, collect the Dao Pillar, and buy from the Celestial Store — every balance moved by real server code.',
    category: 'rewards', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/workshop/previews/rewards/; src/server/economy/developmentRuntime.ts', lastCompared: '2026-09-23' },
  },
  {
    id: 'achievements', section: 'rewards', group: 'earning', owner: 'library', status: 'active', title: 'Achievements & Mystery Scrolls',
    description: 'Library-defined goals over natural reading, creation and exploration (other media planned), each earning one Mystery Scroll: most conceal their reward until opened, curated milestones show it upfront. A scroll unseals through the celestial scroll vessel into the Relic Reveal’s rarity card, and only the server decides what it holds.',
    category: 'rewards', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/rewards/; src/server/achievements/', lastCompared: '2026-09-23' },
  },
  {
    id: 'familiar-training', section: 'rewards', group: 'spending', owner: 'library', status: 'active', title: 'Familiar Page',
    description: 'The Familiar page, phone first: swipe between Familiars, cultivate bonds, choose what your name wears, watch each Familiar’s clip and rewrite its story, and change companion settings from a console-style menu. Familiar rarity says how rare a Familiar is; Bond Rank says how far you have cultivated it with QI, so an Epic familiar can reach a Legendary bond. Common, Rare and Epic bond letter your name in the Active Familiar’s element, growing stronger; Legendary bond masters the element for good, to wear with any Familiar. Signatures are SEIHouse-written pieces for one Familiar. Nothing grants an advantage.',
    category: 'rewards', version: 'v2.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/familiar-training/; src/server/familiars/', lastCompared: '2026-11-02' },
  },
  {
    id: 'familiar', section: 'customization', owner: 'library', status: 'active', title: 'Familiar',
    description: 'Inspect twelve supplied Familiar atlases, ranks, and hosted heroes through the reusable sprite renderer and live Energy interaction.',
    category: 'animations', version: 'v1.0',
    source: { repository: 'Supplied Familiar packages', path: 'Familiars/Packages/', lastCompared: '2026-10-06' },
  },
  {
    id: 'relics-gallery',
    section: 'rewards',
    group: 'earning',
    owner: 'library',
    status: 'active',
    title: 'Fate Survival Relics',
    description: 'Lightweight Relics earned only in Fate Survival challenges — one per challenge, granting DAO XP and Energy by rarity — with the full-screen Relic Reveal at every rarity. The Fate Survival judge is not built yet; a development simulator stands in for its outcome.',
    category: 'rewards',
    version: 'v1.4',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/UserProfileInventoryPanel.tsx',
      lastCompared: '2026-07-29',
    },
  },
  {
    id: 'idle-cultivation',
    section: 'rewards',
    group: 'recurring',
    owner: 'library',
    status: 'active',
    title: 'Closed-Door Cultivation',
    description: 'Idle Qi reward presentation and absorption animation. Kept as it is: its future mechanic is undecided.',
    category: 'rewards',
    version: 'v1.7',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/ClosedDoorCultivationModal.tsx',
      lastCompared: '2026-07-29',
    },
  },
  {
    id: 'harness-generation',
    section: 'systems',
    owner: 'sen',
    status: 'active',
    title: 'Harness Generation',
    description: 'Standalone checkpoint-first novel core: a premise-first Story Foundation, one model call per chapter written in the tiny SEN language (narration plus sound tags the writer puts on its own words), independent IndexedDB persistence, tolerant prose acceptance, semantic-event ledger, and continuity directed one chapter at a time from the Reader\'s Fate page, in Regular Reader or Fate Survival mode. A story opens on its World Info page; Start Story writes Chapter 1 under the Generation Overlay in a Reader on the Highlight Engine. Listen reads chapters aloud in three voices (Narrator, Protagonist, Side) with the spoken sentence lit, from the speakers the writer tags. Holdings: the writer reads what each character has, uses only that, and tags every change; plain rules check it, and the Reader\'s Holdings page shows it with the passage behind each change.',
    category: 'other',
    version: 'v1.5',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/harness-generation/',
      lastCompared: '2026-08-29',
    },
  },
  {
    id: 'writer-instructions',
    section: 'systems',
    owner: 'workshop',
    status: 'active',
    title: 'What the Models Read',
    description: 'Every word each model in a story is told, from the live code, step by step: the Blueprint, the Writer, the Tagger (one tap per tag), the Fixer and the Look writer. Each step says what it is given and what it hands back; each block reads easily or exactly as the model sees it, with why it says what it says. The Writer Instructions history records every change; a test fails until a change is written there.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/workshop/previews/writer-instructions/',
      lastCompared: 'Not applicable — generated from live code',
    },
  },
  {
    id: 'image-prompts',
    section: 'systems',
    owner: 'workshop',
    status: 'active',
    title: 'Image Prompts',
    description: 'Every prompt an image model is given, by kind of image: cover art (the app\'s own, from the live code), the profile picture, Codex portraits, places and artifacts, chapter scene art and Familiar art (the old app\'s, quoted word for word), each with its rules, then the ideas for images that change over time. The Image Lab makes one image or three to choose from, from any prompt and an attached image, with a Model Router image model. A dated history records every change; a test fails until a change is written there.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/workshop/previews/image-prompts/',
      lastCompared: 'Not applicable — generated from live code and quoted from SENSEIDUKES/Light-Novels @ 647165a',
    },
  },
  {
    id: 'chapter-generation-manifestation',
    section: 'systems',
    owner: 'library',
    status: 'active',
    title: 'Generation Overlay',
    description: 'Generation Overlay state simulator with two workshop areas — the full-screen Generation Overlay (two screens: one narrative manifestation and one media reveal, driven by one task-card format; the HARNESS Reader shows the narrative screen while it writes a chapter) and a focused standalone Manifestation Reveal preview for the agnostic sealed → unsealing → revealed mechanic and its current celestial scroll vessel.',
    category: 'animations',
    version: 'v1.7',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/AILoadingVeil.tsx',
      lastCompared: '2026-07-29',
    },
  },
  {
    id: 'character-voice',
    section: 'systems',
    owner: 'sen',
    status: 'active',
    title: 'Character Voice',
    description: 'The Reader Codex signature-quote voice on a named Character Portrait card: a tap calls ElevenLabs through the server and plays the returned audio immediately. Nothing is stored — every tap calls ElevenLabs again.',
    category: 'codex-ui',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/ReaderCodex.tsx',
      lastCompared: '2026-08-13',
    },
  },
  {
    id: 'provenance',
    section: 'systems',
    owner: 'deferred',
    status: 'active',
    title: 'Provenance',
    description: 'Reusable provenance marks and versioned records for generated, edited, converted, and imported assets.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/provenance/; src/workshop/ProvenanceTab.tsx',
      lastCompared: '2026-09-23',
    },
  },
  {
    id: 'timing-map',
    section: 'systems',
    owner: 'deferred',
    status: 'active',
    title: 'Timing Map',
    description: 'One audio file with every sound on time: a chapter’s voices joined into one file, and the SEIHouse Timing Map beside it that says when each line, one-off sound and atmosphere begins. Plays a real built scene (two voices, the sect gong, an atmosphere change) with its sounds live under your own levels, and the same scene rebuilt with one line made longer.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/timing-map/; src/server/timing-map/',
      lastCompared: 'Not applicable — DEV-native primitive',
    },
  },
  {
    id: 'energy',
    section: 'systems',
    owner: 'library',
    status: 'active',
    title: 'Energy',
    description: 'The shared, server-owned Energy meter behind SEN generation: balance indicator, action-cost indicator, deduction notice, insufficient-Energy state, and the Energy, QI & DAO XP page the profile opens. The current price schedule is shared with Store offers; no generation flow charges Energy yet.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/components/energy/; src/server/energy/',
      lastCompared: '2026-09-18',
    },
  },
  {
    id: 'model-router',
    section: 'systems',
    owner: 'deferred',
    status: 'archived',
    archiveNote: 'Moved to the Model Router gear in the Workshop header and on every preview.',
    title: 'Model Router',
    description: 'Universal router for every generation model, separated by capability: Chapters (Gemini and OpenRouter), Images, and TTS (ElevenLabs). Shows which providers have keys, which models are ready, and each default.',
    category: 'other',
    version: 'v1.0',
    source: {
      repository: 'SENSEIDUKES/development',
      path: 'src/server/model-router/',
      lastCompared: '2026-09-23',
    },
  },
  {
    id: 'motion-picture', section: 'components', owner: 'sen', status: 'active', title: 'Motion Picture',
    description: 'A still that turns into its own motion clip on demand, with an aura sampled from the artwork, for any item that has a picture and a clip: story cards, Familiars, relics. Includes a clip source panel for testing real footage, and compares against the production cover toggle it replaces.',
    category: 'animations', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/Light-Novels', path: 'src/components/StoryDetailScreen.tsx', lastCompared: '2026-09-22' },
  },
  {
    id: 'world-card', section: 'components', owner: 'library', status: 'active', title: 'World Card',
    description: 'The full World Card, featured banner, Info page (Begin Story for a story with no chapters yet), Compact “Your worlds” tile, and Menu card for chapter updates and rankings. Home, Discover, the world detail, Create and the HARNESS story path render these components directly.',
    category: 'other', version: 'v1.1',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/world-card/', lastCompared: '2026-09-27' },
  },
  {
    id: 'dao-insights', section: 'components', owner: 'sen', status: 'active', title: 'Sparks',
    description: 'Find a beginning for your next story. Explore a genre, invent one, or shape your own idea, then use the spark in a Story Seed or save it to the Story Bank. This preview uses local examples.',
    category: 'other', version: 'v1.0',
    source: { repository: 'SENSEIDUKES/development', path: 'src/components/sparks/; src/components/story-seed/shared/storySpark.ts; src/server/story-spark/', lastCompared: 'Not applicable — DEV-native' },
  },
  {
    id: 'celestial-backdrop',
    section: 'components',
    owner: 'library-ui',
    status: 'active',
    title: 'Celestial Particle Backdrop',
    description: 'Color-adaptive celestial particle field with a hidden scroll absorption point.',
    category: 'backgrounds',
    version: 'v1.5',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/ParticleEffect.tsx',
      lastCompared: '2026-07-29',
    },
  },
  {
    id: 'card-workshop',
    section: 'components',
    owner: 'workshop',
    status: 'active',
    title: 'Card Workshop',
    description: 'Development-only Card Type Tabs and contextual ReaderViewport preview for inspecting Codex Cards, compact or expanded System Panels, Fate results, and independent action-scoped Worldcue annotations without generating a chapter.',
    category: 'reader-ui',
    version: 'v1.5',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/components/SystemBlock.tsx; src/components/FateResultCard.tsx; src/components/ReaderViewport.tsx',
      lastCompared: '2026-08-22',
    },
  },
  {
    id: 'chapter-generation-flow',
    section: 'systems',
    owner: 'workshop',
    status: 'archived',
    replacedBy: 'harness-generation',
    routeRetired: true,
    archiveNote: 'Retired on 2026-09-25: its route and /api/chapter-generation endpoint were removed with the old Fate Survival generation rules. Its history is in git.',
    title: 'Chapter Generation',
    description: 'Development-only one- or five-chapter manifestation harness with sequential server-side Gemini calls, disposable processed-state handoffs, retry checkpoints, token usage, per-chapter Diagnostics, and a completed-batch Reader Chamber handoff.',
    category: 'other',
    version: 'v2.2',
    source: {
      repository: 'SENSEIDUKES/Light-Novels',
      path: 'src/hooks/chapterPipeline/chapterBatch.ts; src/aiRouter.ts; src/server/routes/storyRouter.ts',
      lastCompared: '2026-08-09',
    },
  },
];
