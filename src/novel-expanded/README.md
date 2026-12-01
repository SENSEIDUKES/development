# NovelExpanded app

Current composition and boundaries are below; dated changes are in [History](#history).

The NovelExpanded app as its own place, at **`/app/`** on every preview and
deployment. It holds the core application spine from [`NOVEL_EXPANDED.md`](../../NOVEL_EXPANDED.md),
the minimum path through the product:

**Home → Create (Story Seed and World Blueprint) → Story View (World Info) → Reader**

and, beside it, the reader's **Profile** (the Library's Cultivator Cave) with
everything it connects to: Settings, the Familiar, and the economy the Cave shows.

The Workshop is where systems are built and inspected one at a time. The app is
where they are used together, the way a reader meets them.

- Created: 2026-10-01 (piece 1)
- Last updated: 2026-11-26
- Owner: `host` (`scripts/ownershipInventory.mjs`). The app is a host of the
  Library and SEN packages, like any outside app would be.

## Workshop synchronization

The existing Home workspace (`?preview=light-novels-home`, card **Home**)
loads `/app/` directly in its Development pane at mobile, tablet and laptop
sizes. It therefore shows the same shell, branding, Home states and saved browser
stories as the app. Its actions use the app's real services and storage; it does
not seed or reset stories. Original Reference keeps the historical Light Novels
Home and Compare shows both.

Changes to an app surface must keep its equivalent Workshop Development preview
current in the same change, as required by `AGENTS.md`. Share source or load the
app route instead of maintaining a separate copy of its presentation. Preserve
historical references and verify both destinations on mobile and desktop.

- **2026-10-10:** Connected the existing Home Workshop Development pane to the
  actual app route to prevent shell and page drift; kept the original comparison.
- **2026-11-23:** The World Space has its own Workshop entry (`?preview=world-space`),
  which loads the app's route on one of this browser's real worlds.

## Pages and addresses

Each page is a query on the app's own address, so a deployment needs no
rewrites and every page survives a reload.

| Page | Address | What it is |
| --- | --- | --- |
| Home | `/app/` | Welcome to NovelExpanded, Create A World, and the reader's stories, newest first |
| Discover | `/app/?page=discover` | Stories, Creators (`section=creators`), Codex (`section=codex`) and Lore (`lore=index`); phone-fitting section navigation, left browsing rail, scoped All / My updates beside Genre, and a dedicated Events tab |
| Create | `/app/?page=create` | The Library's Creator Space: a compact Create action, the reader's worlds (Continue; the card and Edit open the World Space), Browse plugins and Studios |
| World Space | `/app/?page=create&world=<id>` | One of the creator's worlds and everything about it ([`WorldSpace`](../components/world-space/README.md)), opened from the Creator Space by a world's card or its Edit: the world on the Library's Feature card, named Your World (a tap enters its World Info), with where it stands, Novel (Sequential Art later), and Blueprint, Chapters, Codex (coming), Assets and Info. Chapters is the list where chapters are checked and tagged a few at a time; a chapter opens in the creator's Reader, below, in Create mode with its tags lit |
| Story Seed | `/app/?page=create&seed=new` | The Library's Story Seed journey: the seed, its World Blueprint, Manifest Story; `&seed=<id>` opens a saved seed |
| The creator's Reader | `/app/?page=create&world=<id>&read=1` (`&chapter=<n>` to open at a chapter, `&create=1` for Create mode with its tags lit) | The Reader with Fate and Create together, where the creator writes the next chapter and tags each chapter (Create mode); opened by Start Story, Continue and a chapter in the World Space's Chapters. Back returns to the World Space's Chapters for a chapter opened there, else to the book's World Info in Create |
| Story View | `/app/?story=<id>`; the creator's, from Create: `/app/?page=create&world=<id>&info=1` | The story's World Info page: Begin Story or Continue, Manifest on the cover, Story Settings, and Export story (the whole story as one file, for sharing a test) |
| Reader | `/app/?story=<id>&read=1` | A reader's Reader for a published book: Fate alone, never writing. A draft opened here goes to the creator's Reader |
| Blueprint | The creator's, from Create: `/app/?page=create&world=<id>&blueprint=1`; a reader's: `/app/?story=<id>&blueprint=1` | The story's own World Blueprint, opened from World Info's Blueprint row (above Portal). The creator's is editable while the novel is private, saved as a new Foundation revision the next chapter uses. A reader's World Info shows the row only when the creator shares the Blueprint (no sharing choice exists yet, so not today) |
| Profile | `/app/?page=profile` | The Library's Cultivator Cave; its own pages in `cave` (Settings: `&cave=/settings`). |

- Home, Discover, the Creator Space and Story View sit in the Library Shell; Story Seed runs in the shell's workspace mode; Profile is the Cave, which draws the same shell itself; the Reader is full-screen (below).
- Moving inside the app adds a browser history entry, so Back and Forward walk the same pages.
- Manifest Story replaces Create with the new story's creator's Reader, so Back from it goes to the book in Create.
- `/app` without the slash redirects to `/app/` (the Vite dev and preview servers, and `vercel.json`).
- A story id the app does not have goes Home.

## The Library Shell

- **2026-11-16** — Adopted the reviewed UI #120 header scene through `WorkspaceHeader`: a continuous wuxia landscape behind the existing controls, with one bounded sword performance. The existing Home Workshop iframe loads this same app composition.

- **2026-10-12** — Home carries Dao Insights under the featured area at every
  width. Its sparks come from `/api/story-spark` (the server's default text
  model, registered in the Model Router as Story Spark; free, twenty a day per
  visitor, lifted by the owner's saved token). Keep plants the spark's premise
  and genre in a new Story Seed in the app's Story Bank, in the profile's
  reading language and Reading Mode; Begin does the same and opens it at
  `?page=create&seed=<id>`.
- **2026-10-12** — Home and World Info pass the device reader's saved name and
  portrait into the Pathways profile header, with rank from the shared DAO XP
  account; selecting it opens Profile. The sidebar keeps its landscape in the
  remaining space on shorter laptops beneath the NovelExpanded wordmark.
  Home's Workshop Development iframe uses this same app composition.

- **2026-10-09** — The Home and World Info footer replaces its text title with
  the same approved wordmark as the header, above “An Experience by SEIHouse”.

- **2026-10-09** — Home and World Info use SENSEI's approved NovelExpanded
  wordmark with the Familiar star in place of the title plaque, alongside the
  original glowing Celestial Library dragon emblem. Both return to Home;
  the Familiar, Help and Search keep their actions. The dragon falls back to
  the existing local image when the media server cannot load.
  The image is served locally from `public/novel-expanded/wordmark.png`.
  Other pages retain their page-specific identity.

The app's pages sit in the Library's own shell (`@seihouse/library/shell`), the
same one the Workshop's Library preview shows, with only the places the app has
built:

- **Home and Story View** (`AppShell.tsx`): the Library header (NovelExpanded,
  the Familiar's recall, Help and Search), the navigation and the footer around
  the page.
  - **The music note** (while Menu music is on): on phones and tablets it floats
    just above the bottom bar's right end, as the Reader's note floats above its
    Listen bar, faint while the page scrolls; on laptops it sits in the header
    before Help and Search.
  - **Navigation:** Home, Create, Discover and Profile (`appPlaces.ts`, given to every
    Library navigation in the app by `LibraryDestinationsProvider`, the Cave's
    included); on phones and tablets the bottom strip, and from 1024px the
    Pathways sidebar, with Settings at its foot beside Profile. Story View keeps
    Home selected.
  - **The sidebar's choice is kept:** a double tap or double click switches it
    between open and the icon rail, and it opens that way on the next visit.
  - **Search** finds Home, Create, Discover, Profile, Settings and each of the reader's
    stories, and opens its World Info.
  - **The footer** has Explore (Your stories, Create a story, Discover worlds, Your profile),
    Support (Help, Settings) and the legal row. Terms, Privacy and Cookies open the Library's draft documents,
    marked as drafts. Social channels wait for published addresses.
- **Create** is Story Seed in the shell's workspace mode: its task bar (Sections,
  Story Bank, Settings, Back) stands where the strip was, with the same music note
  (`WorkspaceHeaderSoundProvider`), floating above the task bar on phones and
  tablets and in Story Seed's header on laptops.
- **Profile** is the Library's Cave (`LibraryProfile`, below), with its own
  header, navigation and pages; its logo returns Home.
- **The Reader** stays outside the shell. It is immersive and scrolls the page
  itself. Story View is framed by the shell through `StoryPages`' `frame`, so Start
  Story still begins Chapter 1 when the Reader opens.

## Profile

`ProfilePage.tsx` mounts the Library's Cultivator Cave (`@seihouse/library/profile`)
for this device's one reader, who is always signed in (there are no accounts yet).
It is the Cave the Workshop's User Profile preview shows, on the app's own services:

- **The reader's profile, on this device** (`src/host/profile/`). The Dao Name and
  its aura, the languages (with the Cave's 30-second confirmation), the default
  Reading Mode, the equipped Familiar and its size are saved in the reader's
  device preferences (`novelexpanded-reader-profile`) the moment they change. It
  is the one record every surface reads: the Cave, the floating Familiar, the
  writing veil's Familiar, and Create, where a new Story Seed starts from the
  profile's reading language and Reading Mode.
- **A practice economy** (`src/host/economy/`). QI, DAO XP, Energy, the Daily Dao
  Pillar, rewards and Familiars are the Library's real economy, every ledger and
  rule of `/api/library-economy`, running in the page. Until the database, it is
  a practice account: it opens with 1,000,000 QI and every Familiar unlocked, so
  each can be equipped, trained and shown; what the reader does with it (a Dao
  Pillar claim, an offering, a purchase) lasts for the visit, and a reload opens
  the account again. Nothing reaches a server.
- **The profile picture is made from the reader's photo.** Profile's portrait
  builder sends the photo (made smaller first) to `/api/profile-picture` with
  the approved prompt, three times, and shows the three portraits to choose
  from, each with a download button; the chosen one is kept, small, in the
  profile on this device. It uses the Model Router's image choice (Nano Banana
  2 Lite by default); visitors may make 2 sets of 3 every 30 minutes, and the
  access token lifts the limit. Each portrait shows 5 Energy leaving (practice:
  nothing is taken yet).
- **What needs a server says so.** Keyboard Shortcuts, Redeem Code, Sever Link, Harmony sync, backup and import,
  the Aether Router and the Inbox still show, disabled, with "Not in the app
  yet." The reader is not an owner, so the Akashic Switchboard does not show.
- **Its Stories page** lists the reader's stories and their Story Seeds, and
  exports a seed the way Story Seed does.

## Story Settings

The story's own settings, the only place a reader meets the HARNESS (the
Library's `StorySettings` and `CreateStorySettings`, `@seihouse/library/stories`):

- **Story View:** below the World Card, closed until opened: the Story Language
  (fixed when the story began), the Reading Mode, the CAPA skill slots (the
  Author, Pacing, Continuity and Style skills to choose from the official
  ones; the managed slots say what fills them) and the Media Loadout (the
  Library's own sounds, with the sound words the writer may use; the app has
  no other packs yet). A change applies to chapters written from then on; while
  a chapter is being written the settings wait and say so.
- **Create:** Story Seed's Settings sheet holds the Story Language and Reading
  Mode, then the CAPA skills and media the story will start with (the Style
  skill follows the Seed's tradition unless changed). What the reader changes
  is a draft on this device (`novelexpanded-reader-create-story-settings`):
  Manifest Story starts the story with it (`startHarnessStoryFromSeed`), then
  clears it. A chosen skill no longer installed, or a pack no longer unlocked,
  falls back to the default.

## Cover art

A cover requires the protagonist’s manifested portrait. Blueprint Cast can manifest
characters before the novel exists; the same bytes are adopted into its Codex and
remain available after reload. The cover sheet shows the main portrait only when it
is missing, to be manifested there; then it waits for the reader to choose one or
three covers. One optional second manifested character can be selected with swipe,
arrows or keys.
The request labels attached images in protagonist/counterpart order and sends actual
bounded image bytes with the existing short story prompt. One reference makes a
protagonist-focused cover; two references use both distinct characters. No analysis
call is added. A saved Codex portrait on an existing novel is already usable.
Device save failures preserve the previous portrait and retry generated bytes without
another image call. Image and cover limits still apply per generation. Portraits stay
in the existing device store; JSON story/Blueprint exports do not embed the images.

The cover on World Info is where covers are made. A story without one shows
**Manifest** across its cover; tapping it opens a short sheet: the chances left,
**Title on the cover** (On | Off), the optional **Second character**, and two
tiles, **One cover** or **Three to choose from**, each showing its Energy. A
cover's price follows the image model chosen for covers (its grade in
`src/components/energy/shared/energyGrades.ts`), and three cost three times one. The
covers are made from the story's own words (title, genre, tradition, logline,
main character, tone, world and tags; never its chapters) with the owner's
approved cover template, through `/api/story-cover`, one request per cover,
behind the Aura Veil's media reveal. One cover is kept and revealed; three open
a picker that shows one cover at a time, large, to cycle through (swipe, arrows
or keys), each with its download, and the reader keeps one ("Use this cover";
the others are let go). World Info and Home's card wear the kept cover.

- **Three chances per novel** (`STORY_COVER_CHANCES`). Each time covers are made,
  one cover or three, uses one. The sheet says so, with three lights and how
  many are left ("Last chance" on the third). While chances remain, a kept cover
  keeps a small Manifest on its top-left corner; once they are used the cover is
  locked, and the sheet says to message SEIHouse for another. The count is kept
  on the device beside the cover. The Workshop's cover test has no limit
  (`unlimited`).
- **The title is the reader's choice** when the cover is made: Title on the cover
  is off unless they turn it on (`titled`). It is no longer earned by reaching
  the ending.
- Cover art and profile pictures share the Model Router's **Cover art / profile** choice, GPT Image 2.6 Flare by default. The **Codex** choice applies to card pictures and the character portraits used as cover references, with MiniMax H3 Image as its default.
- Visitors may make 3 covers every 30 minutes, so three to choose from uses the
  whole allowance; the owner's access token lifts the limit, asked for once for
  all three in the same sheet as chapters (`coverMakerWithAccessToken`).
- Covers are kept on this device (`src/host/media/storyCovers.ts`, IndexedDB
  `novelexpanded-story-covers-v1`) until the database keeps them in R2; covers
  made but not kept are never saved.

## The Familiar

`AppFamiliar` also mounts one `FamiliarHelperProvider` for the app. The first
context is the Reader's four existing Fate choices: tap Talk to Familiar, say a
choice or `Custom: <direction>`, review, then Confirm or Cancel. Touch and typing
are equivalent paths. This saves the next chapter's direction through the same
controller as Fate; the ordinary Fate panel remains available.

Every page also gets the app's anywhere actions (`appFamiliarActions.ts`): Home,
Create, Profile, My Energy, Settings and Store, each going to exactly one place,
at once and without a confirmation (going somewhere changes nothing). Which
actions the Familiar gets on a page is decided by the master action list
(`@seihouse/library/familiar` `FAMILIAR_ACTION_LIST`): a page's own actions plus
the anywhere ones, never another page's. The card shows the page's front
suggestions (at most four) and keeps the rest behind See all.
`appFamiliarActions.test.ts` pins every page's actions.
See the [Familiar helper contract and device checks](../components/familiar/README.md#contextual-helper--2026-10-16).

`AppFamiliar.tsx` gives the app one Familiar, the profile's equipped one:

- It starts minimized: its recall sits in every Library header (Home, World Info,
  Create, the Cave), beside the music note on laptops. Summoned, it floats over
  the page and keeps its place from page to page.
- On phones and tablets it starts at the bottom right just above the bottom bar
  and the music note floating over it, never on them (the Library's
  `useLibraryBottomClearance`), and it can be dragged anywhere above them.
- A Familiar or size chosen in the Cave changes it at once, and the writing veil
  wears the same Familiar.
- The Reader is immersive: the Familiar and its recall stay out of it.

## Same chapters as the Workshop

The app writes chapters exactly as the Workshop's HARNESS page does:

- the official CAPA skills (`src/host/generation/capa/`), installed in memory, and the skills the reader installs from packages, kept under the app's own key (`novelexpanded-imported-skills-v1`), so the app never writes the Workshop's imported-skill inventory;
- the Library's Sound Cues (`LIBRARY_BASE_MEDIA`), played through the reader mixer below, and each story's own Sound Words: a new story starts from the Library's preset, and presets installed from Sound Words `.spp` packages stay on this device (`novelexpanded-sound-words-v1`), apart from the Workshop's;
- chapter tags and recaps recorded in the chapter write, with no separate memory call;
- the Model Router's chapter model (`useModelPreference('chapters')`), the one choice shared with the Workshop;
- the equipped Familiar on the Generation Overlay, with its animation and elemental accents: the reader's profile's (Quill, the catalogue default, for a new reader).

The app opens only once its stories are open and the skills are installed. If
either fails, it says so plainly, with Retry.

## Public media

**2026-11-26** — Development's public media catalogs use `media.seihouse.org`
on the `seihouse` R2 bucket, including the Library's Help recordings, default
Sound Cues, backdrops, intro videos, and agent emblems. The cue catalog keeps
its original asset identifiers. Saved and exported chapters still play the
URLs recorded when they were written. Keep the old endpoints serving those URLs
and the Workshop's Original Reference until both uses have a verified replacement.

## Sound

The app's one sound owner is SEIHouse's audio player: `main.tsx` creates one
reader mixer for the page (`createHostReaderMixer`, with SEN Atmospheres,
Volume 1) and `NovelExpandedApp` provides it. The reader's mix is saved with
their other device preferences (`novelexpanded-reader-audio-mixer`), and so is
their Scene choice (`novelexpanded-reader-soundtrack-choice`). The older
single-channel player is not used by the app.

The app has its own music (`appMusic.ts`): the 13 NovelExpanded theme songs,
one after another, on the menus, with no model and nothing to wait for.
Profile Settings → Sound → Menu Music can replace them with an installed SPP.
The default URLs come from `host/media/data/menu-music-v1.json` and match the
downloadable `NovelExpanded Theme Songs v1.0.1.spp`. In the Reader each chapter's
own scene takes over, as its writer chose it; leaving the Reader brings the
menu music back. Its SEN Soundscapes catalog is separate from menu music.

- **The first tap starts it.** Browsers and phones start no sound before the
  reader's first tap, and scrolling does not count. The music begins with the
  first tap anywhere, on Home as on any page; until then the music note says to
  tap. The browser walk checks this in a Chromium that follows that rule.
- **Leaving the page never stops it** (`keepPlayingWhileAway` in
  `src/host/reader/readerMixer.ts`): another tab, another app, a locked phone.
  The mixer does not pause while the page is hidden (`pauseWhenHidden: false`),
  time away does not count toward its idle rest (ten minutes without a touch on
  the page), and on return anything the browser or the phone paused plays on.
  The reader's mute and the sleep timer still stop it.

## Its own storage

The app's stories, reading places and Story Seeds are separate from the
Workshop's, so neither can overwrite the other (`services.ts`):

| What | Where |
| --- | --- |
| Stories | IndexedDB `novelexpanded-harness-stories-v1` |
| Reading places | IndexedDB `novelexpanded-reader-state-v1` |
| Narration voices and speed (Reader Settings) | localStorage `novelexpanded-reader-read-aloud` |
| The Reader's text: font, title font, size, line spacing, weight (Reader Settings → Text) | localStorage `novelexpanded-reader-text-settings` |
| The laptop sidebar open or minimized | localStorage `novelexpanded-reader-library-sidebar-mode` |
| The access token | localStorage `seihouse-development-access-token`, shared with the Workshop |
| Story Seeds | localStorage `novelexpanded-story-seeds-v1` |
| Story Settings chosen in Create, until Manifest | localStorage `novelexpanded-reader-create-story-settings` |
| Covers | IndexedDB `novelexpanded-story-covers-v1` |
| The reader's profile (name, aura, languages, Reading Mode, Familiar) | localStorage `novelexpanded-reader-profile` |
| The practice economy (QI, Energy, Dao Pillar, rewards, Familiars) | The page only: a reload opens it again |

A story started in the app shows on the app's Home, not on the Workshop's
developer page, and the other way round. There are no accounts yet: every seed
belongs to this browser's one reader.

## The access token

The owner's Development access token (`STORY_SEED_BLUEPRINT_ACCESS_TOKEN` on the
server) unlocks World Blueprints and lifts the chapter limit. The app asks for
it once, in a small sheet, the first time a Blueprint needs it or a chapter
reaches the limit, and saves it on this device. A token the server does not
accept is forgotten and asked for again.

Chapter writing (`/api/harness-generation`) allows a visitor without the token
6 requests per 30 minutes, the Workshop's limit, and covers (`/api/story-cover`)
3; with it there is no limit. A
chapter refused at the limit asks for the token and is sent again with it. The
server refused it before any model call, so nothing is written twice.

## What the app may reach: `npm run check:app`

`scripts/checkNovelExpandedApp.mjs` walks the app's real import graph from the
module `app/index.html` loads. It fails, printing the chain of files that got
there, when the app reaches:

- Workshop, test, deferred or unowned code (every `reference/` replica, preview mocks, `src/styles.css`);
- an older system's entry: `@seihouse/sen/reader-chamber`, `reader-codex`, `cards`, `translation`, or `@seihouse/library/generation`;
- the HARNESS developer page (`src/library/generation/`);
- the older Reader's code in `src/components/reader-chamber/` or `reader-codex/`, apart from five contracts the current Reader shares (reading language, manifestation eligibility, reading anchors, the semantic reading position, the Codex types);
- from its own files, a package entry outside its list: `@seihouse/library/{stories,story-seed,home,discover,shell,presentation,profile,familiar}` and `@seihouse/sen/{story-seed,harness-generation,presentation,reader-runtime,styles.css}`. Profile and Familiar joined on 2026-10-07, when the owner brought the Profile into the app; Discover joined on 2026-10-20.

It runs in `check:app`, `verify`, `npm run build` (before `vite build`, so a
deployment cannot ship an app that breaks it) and CI. When it fails, reconnect
nothing: only what is being built now belongs in the app. Ask the owner when a
task needs something the list does not allow.

## Files

| File | Responsibility |
| --- | --- |
| `app/index.html` (repository root) | The app's page; loads `main.tsx` |
| `main.tsx` | Stylesheets (`src/host/styles/theme.css`, which imports [the shared font styles](../../docs/guides/fonts.md), and `@seihouse/sen/styles.css`), the Library scrollbar on the page, and the real services |
| `NovelExpandedApp.tsx` | Providers (the mixer, the app's places, the music note for every Library header, the remembered sidebar, the economy), the opening gate, the Familiar and the pages; Chapter 1 begins at Manifest Story |
| `AppShell.tsx` | The Library Shell around Home, Discover and Story View: header, navigation, footer |
| `appPlaces.ts` | The app's places (Home, Create, Discover, Profile) and where each page sits in the Library's navigation |
| `ProfilePage.tsx` | Profile: the Library's Cave on the device profile and the practice economy |
| `AppFamiliar.tsx` | The app's one Familiar: the header recall and the floating companion |
| `appMusic.ts` | The menu's theme songs or selected SPP, through the shared mixer; the Reader retains its own soundtrack |
| `routes.ts` | Addresses and history |
| `services.ts` | Storage, the writer, the official skills, the Blueprint client, the reader's profile and the practice economy |
| `HomePage.tsx` | Home: the reader's stories, in `AppShell` |
| `DiscoverPage.tsx` | Discover (`@seihouse/library/discover`) in `AppShell`, with published stories, genre filtering and a dedicated Events tab; Lore uses the authored encyclopedia. Workshop injects its own sample catalogue into this shared composition |
| `discoverEvents.ts` | Coming soon announcements supplied to the Discover Events tab |
| `CreatePage.tsx` | Create: `CreationModal` in a guest Story Seed runtime, starting new seeds from the profile's defaults; asks for the token before a Blueprint |
| `AccessTokenSheet.tsx` | The access token sheet, one for the whole app |
| `accessToken.ts` | The chapter writer with the owner's token: a chapter at the limit asks for it and is sent again |
| `storyCreationRuntime.ts` | The guest Story Seed runtime; which seeds already became stories |
| `src/host/media/storyCovers.ts`, `storyCoverClient.ts` | Covers kept on the device, and the cover server's client |

Story View and the Reader are the Library's `StoryPages` (`@seihouse/library/stories`).

## Arcs

Create's ARC page asks for the story's length in arcs (Story Length); left
blank, the World Blueprint suggests one. The Blueprint shows Arc 1's goals and
that length, nothing about later arcs. When a story reaches a new arc, the Reader's Next reads
"Arc N begins" and opens the World Blueprint's goal section for that arc
(SEN's `BlueprintArcPage`). Pressing Next plans the arc with one model
request through the Library's `planArc`; the reader reviews or edits the goals
(Fate Survival: one time), then writes or directs the arc's first chapter.

## Not in the app yet

- Accounts and server-side storage: the database, and with it a kept economy, sync, backup, codes, the Inbox and sign-out.
- A global public catalogue on Discover. The app currently shows this device’s published stories; shared public worlds, public releases, directory projections, follows and ranking boards are not connected. Workshop alone supplies the sample catalogue.

## Verification

- `src/novel-expanded/*.test.ts(x)`: the four pages and Profile, browser Back, an unknown story, the token sheet, a skill load failure, the Familiar across pages and out of the Reader, Settings kept on the device, Create's defaults from the profile, Story Settings chosen in Create becoming the new story's, a pack no longer unlocked, a cover made with the Router's image model and worn on World Info and Home, the token asked for at the cover limit, and a profile picture made from a photo (three to choose from, the chosen one kept) with the token asked for once at the limit.
- `src/library/stories/storySettings.test.tsx`: Story View's Story Settings (closed until opened, a Reading Mode saved, waiting while a chapter is written), the cover behind the media reveal, and the Create draft.
- `src/server/story-cover/http.test.ts`, `src/server/profile-picture/http.test.ts` and `src/library/model-router/server.test.ts`: the cover and profile picture routes (Nano Banana 2 Lite by default, the Router's choice, clipped fields or a readable photo, plain failures) and the Router's image calls (Gemini and OpenRouter, with an attached photo).
- `src/host/profile/*.test.ts(x)` and `src/host/economy/practiceEconomy.test.ts`: the device profile, the Cave's controller over it, and the practice account.
- `scripts/checkNovelExpandedApp.test.ts`: the guard, including the real app.
- `scripts/verifyNovelExpandedApp.browser.mjs`: the walk in Chromium at 390px and 1440px against the dev server, with stubbed APIs (a stand-in cover among them) and a stand-in for the browser's speech (headless Chromium has no voices): Create's Story Settings, Story View's Story Settings, and Manifest on the cover (three to choose from, the picker) to World Info and Home.

## History

- **2026-11-30** — **Codex names glow in the chapter, and manifest from it** (SENSEI). In the Reader, a name the story's Codex holds is lit in the chapter; a tap opens its Codex card over the text, and a character or an item offers Manifest there, at the same Energy price as in the Codex, whose card then wears the picture. Reader Settings has a Highlights tab: Codex names on or off, and Highlight, Underline or Dotted. Create mode is unchanged: it lights the chapter's tags instead. The Workshop's Reader Chamber shows the same Reader; it has no picture maker, so its cards show no Manifest.
- **2026-11-23** — **Blueprint is back on World Info, and the chapter sheet stops listing goals ahead** (SENSEI; first step of making the world's page one page with a creator's and a reader's depth). World Info has a **Blueprint** row above Portal. The creator's World Info (opened from Create) always has it for a world with a Blueprint, and it opens the creator's Blueprint at `?page=create&world=<id>&blueprint=1`, whose Back returns to the creator's World Info. A reader's World Info shows the row only when the creator shares the Blueprint; a story's record has no sharing choice yet, so readers do not see it today, and a reader's Blueprint address shows the world's page. The chapter sheet lists the goals reached and the one being worked toward, and no longer lists each goal still ahead as "Revealed when you get there".
- **2026-11-23** — **The World Space, named, one world at a time** (SENSEI). The page a world opens to in Create had no name; it is now the **World Space** (all available information about one of your worlds), with its title on the page, its own folder ([`src/components/world-space/`](../components/world-space/README.md)) and its own Workshop entry (`?preview=world-space`, which loads this app's route). The Creator Space's **Edit** opens the World Space instead of World Info (World Info is still one tap away: the world's card). The World Space shows only the chosen world, on the Library's own Feature card named Your World, with where it stands beneath; the row of every world is gone, and another world is chosen back in the Creator Space. Its address is unchanged (`?page=create&world=<id>`).
- **2026-11-20** — The guide no longer gives fixed cover prices (it said 5 and 15 Energy). A cover costs what its image model's grade costs, and three cost three times one, as the sheet shows (Model Router defaults, #619).
- **2026-11-18** — **Kokoro casts each character by gender** (SENSEI's chapter test: women were read in a man's voice). Kokoro had three voices, narrator, main character and one man's voice for everyone else. Now each speaking character gets their own Kokoro voice, a woman's or a man's as their Codex card or the chapters say, the same one every time and on every device so kept lines are shared. A heroine gets a woman's main voice. Library's `storySpeakers` says who speaks each line; the narrator keeps one voice.
- **2026-11-17** — Simplified Discovery controls and phone tabs, moved Events
  from Home into Rankings, and kept catalogue samples only in Workshop.
  The app lists published stories and shares its Discover page and shell
  with the sample preview.

- **2026-11-17** — **The cover flow, refined** (SENSEI). The Manifest cover sheet no longer shows the main character's portrait (only a missing one, to be made there): it shows the chances left, Title on the cover (On | Off), the optional second character, and two tiles, one cover or three, with their Energy. Three covers are auditioned one at a time, large, with arrows, swipe or keys, instead of a large cover over three thumbnails. Each novel has **three chances** to make cover art, counted in the sheet; after the third the cover is locked. The title is now chosen when the cover is made, replacing the earned title and **Regenerate with a title** (2026-10-12).
- **2026-11-17** — **Kokoro is a foundation voice, not a free one** (SENSEI). Foundation voices
  (Kokoro, possibly Qwen3-TTS) are the floor SEIHouse guarantees every reader; premium voices
  (ElevenLabs, Fish Audio) stay above them for readers who pay. Foundation voices cost server time
  and will carry an Energy price, so the Reader no longer calls Kokoro free.
- **2026-11-17** — **Kokoro moves to SEIHouse's voice server** (SENSEI). Made in the browser,
  Kokoro worked on an iPhone but far too slowly. The Kokoro voices switch now asks SEIHouse's
  voice server (`services/kokoro-voice`, Google Cloud Run) for each line, through
  `/api/chapter-voice` (`{ kokoro: { text, voice } }`, its own visitor limit of 1,500 lines an
  hour). The server makes a line once, keeps it, and serves the saved file to every reader after.
  The in-browser model, its worker and the crash guard are removed.
- **2026-11-17** — **Kokoro no longer closes the app on a phone** (SENSEI's iPhone test). The
  iPhone loaded the large graphics-chip model and Safari closed the app over and over. Phones and
  tablets now always take the small model on the processor, and a mark kept while Kokoro is
  starting or making a line switches Kokoro off on the next visit if the app closed under it,
  with a line in Reader Settings saying so.
- **2026-11-16** — **Kokoro voices, made on the device: a first test** (SENSEI). Reader Settings'
  Narration has a **Kokoro voices** switch. On, the browser downloads the Kokoro voice model once
  from Hugging Face (about 90 MB, or about 330 MB where it can use the graphics chip) and Listen
  is read with three voices of SEIHouse's first Kokoro cast (narrator, main character, everyone
  else), made in a worker a few lines ahead of the reader, at no charge. A line with a paid cast
  voice keeps it. The setting says where the download stands and how fast this device makes
  speech; the device's own voice reads whenever Kokoro cannot (not ready, too slow to start, a
  story that is not in English). `src/host/reader/deviceNarration.ts`, `kokoroWorker.ts`
  (`kokoro-js`). Clips are held for the visit only. Not tested on a real phone.
- **2026-11-16** — **Minor figures speak in cast voices too** (SENSEI). A chapter's Voice button
  now counts every spoken line a speaker tag names, card or no card, so a spoken line never drops
  back to the device's voice between two characters. A minor figure is cast from what the tagger
  wrote down of them on their appears tag (a man or a woman; young, middle-aged or old; `unknown`
  when the chapter does not show it), with the sentence that introduced them; the Codex's Minor
  list says it. A line only Read Aloud's own guess gives a speaker is not voiced.
- **2026-11-16** — **Character voices, a first test** (SENSEI). In a world's Chapters, each chapter
  with spoken lines has one button, **Voice N lines**, with its Energy (the provider's price for
  what is spoken, four times over; practice, nothing is taken yet). It voices only the lines a
  character with a Codex card says, one call a line, with the ElevenLabs cast: each character's
  voice is chosen on the server from its card and kept for the story. The Reader's Listen then
  plays those lines in their voices and reads the rest with the device's voice. Clips and the cast
  are kept on this device (`novelexpanded-chapter-voices-v1`); a chapter stopped partway keeps its
  lines and prices only the rest. `/api/chapter-voice` allows a visitor 60 lines an hour; the
  owner's access token lifts that. Not checked with real voices or on a real phone.
- **2026-11-11** — **Minor figures and Promote in the Codex** (SENSEI). In a story made from a
  World Blueprint, the Codex's card tabs hold only the world's cards. Whoever and whatever a
  chapter brought in with no card is listed under a new **Minor** tab, with the sentence that
  introduced it and its chapters. **Promote** makes one a real card and opens it; the reader
  fills the card in, and anything left blank stays blank. A main card's look now comes from
  its card and is marked "From its card". Only the story's creator sees Promote.
- **2026-11-04** — **Each tag group its own style** (SENSEI). In Create mode, Media tags
  (Soundscape, Atmosphere, Sound Cues) keep the full highlight and Story info tags (Speakers,
  Holdings, Appearances, Status, Place) are drawn as a colored underline, so the two groups read
  apart at a glance. The legend shows a dot for a highlight and a short line for an underline.
  Status is a dotted underline, the first variation inside a style (SENSEI: three parent styles,
  customizable within). Create mode only for now; the Reader does not light tags yet.
- **2026-11-04** — **Tag media again** (SENSEI). In Create mode, tapping Soundscape, Atmosphere or
  Sound Cues offers "Tag media again ⚡1" under the legend (and in the ⋯ menu): the tagger reads
  the chapter's sound alone, and only its cues, soundscape and atmosphere are replaced. Speakers,
  holdings, appearances, status, place and the Codex stay exactly as they were. Same price as a
  full read. The information tags will each get their own focused read later.
- **2026-11-04** — **Energy on every generation** (SENSEI). Each control that calls a model shows
  its price: Rewrite, Fate's Write, Accept and write, Begin Story, Create Story and Replace
  Blueprint (a chapter, 2), Tag this chapter again and Tag N chapters (1 a chapter; tagging by
  hand is free), and Codex Manifest (an image, 5). Arc planning, Sparks and the Familiar's live
  talk have no catalog price yet and show none.
- **2026-11-04** — **Create mode's panel, cleaned up** (SENSEI: "what would Apple do?"). The
  tags are a quiet legend: a colored dot and a name per kind, no boxes; a kind with none is a
  hollow ring; a kind lit alone gets a soft capsule while the rest fade, and says what it holds.
  The eye shows or hides every tag (All/Off is gone). The panel says nothing while saved, and
  speaks only while saving, on a failed save or on a sealed chapter. Tag this chapter again, the
  tagger's record and the help line live in the ⋯ menu. About 170px tall on a phone.
- **2026-11-04** — **Create mode is the tagger's page** (SENSEI). The Chapter Tagger's page and
  the Reader's Create mode are one: a chapter tapped in the world view's Chapters opens in the
  creator's Reader (`?page=create&world=<id>&read=1&chapter=<n>&create=1`) in Create mode,
  in the Reader's own look, so what the author sees is what a reader gets. Every tag is lit as
  it opens, in two groups, **Media** (Soundscape, Atmosphere, Sound Cues) and **Story info**
  (Speakers, Holdings, Appearances, Status); tapping a kind lights it alone with the page's
  numbering, tapping it again lights them all, and **Off** is the page as a reader sees it. On a
  phone the kinds are a fixed palette of tiles above the chapter; on a wider page each says what
  it holds. Tag this chapter (again) and the tagger's record sit at the panel's foot. Create
  mode now opens on any chapter and stays on from chapter to chapter: the newest can be
  changed as before, a sealed one shows its tags and nothing changes (sealing itself is
  unchanged). The world view's separate chapter page is gone; Back from the Reader returns to
  Chapters.
- **2026-11-04** — **World Info first, and Info in the author's world view** (SENSEI). Create Story,
  the world view's **Read** and the Creator Space's Studio now open the book's **World Info**
  (cover, Start or Continue, Settings, Export) before the Reader. World Info opened from Create
  (`?page=create&world=<id>&info=1`, and every draft's) is the creator's: Start and Continue
  open the creator's Reader, the Reader's Back returns to it, and its Back returns to the book
  in Create. A reader's World Info (`?story=<id>`) is unchanged. A chapter's Read it still opens
  that chapter in the creator's Reader. The world view gains an **Info** tab after Assets: when
  the book was created and last updated, **Publish** and **Export book**. Publish moved there
  from beside Read: it is a testing placeholder, since real publishing will come with user
  agreements and a subscription (it is monetized), so it is never a one-tap button by Read.
- **2026-11-03** — **A book stays in Create until its creator publishes it** (SENSEI). Start Story no longer
  puts a new book in front of readers: it opens the creator's Reader in Create
  (`?page=create&world=<id>&read=1`), where Chapter 1 arrives and Fate and Create sit
  together as before; its Back returns to the book in Create. Home, Search and Discover
  list only published books (`visibility: 'public'`); the Creator Space lists every
  book with its Draft or Public badge. The author's world view has **Read** and
  **Publish** (asked once; a published book can return to a draft), and a chapter
  there has **Read it**, which opens that chapter in the creator's Reader. A reader's
  Reader (`?story=<id>&read=1`) has **Fate alone**: no Create mode, no Rewrite, and it
  never writes a chapter. A draft opened there goes to the creator's Reader. The
  Creator Space's Continue opens the creator's Reader. Sealing is unchanged.
  The world view's header says where the book stands (Draft or Published) and where it
  came from: **Made in SEN** (chapters seal as the story moves on, for the Codex) or
  **Imported** (any chapter can reopen; `HarnessStory.origin`, absent means Made in
  SEN since importing is not built yet). Read and Publish sit in one fixed row; the
  Publish question opens from its button, so nothing on the page moves.
- **2026-11-01** — Model Router tiers: readers choose Mortal, Immortal or Heaven; the team sets the model behind each.
- **2026-11-01** — Settings › Familiar › Say “Familiar” (beta) calls the Familiar by voice; live talk hangs up after a quiet moment and is charged by the started 20 seconds (3 / 6 / 9 Energy a minute).
- **2026-11-01** — Settings › Advanced Tools › Usage: what this device made (chapters, pictures, Familiar talk, worlds) and its Energy, with a Behind the scenes view of models and token counts. Recorded in this browser for 90 days (`src/host/usage/`). Chapters cost 2 Energy.
- **2026-11-01** — Settings › Advanced Tools › Model Router (was Aether Router) opens the Model Router.
- **2026-10-30** — **The author's world view.** Tapping a world under Your
  worlds in Create opens it as its author sees it (`AuthorWorldView`,
  `?page=create&world=<id>`), iTunes-plain, SENSEI's design: the author's worlds
  on the left as mini world cards (a row on a phone), a Novel | Sequential Art
  switcher (Sequential Art inactive), and Blueprint, Chapters, Codex (coming)
  and Assets (the world's CAPA and media skill packs). Chapters lists every
  chapter: check them (shift-click for a run), Tag reads them in order, Stop
  finishes the one being read, and a chapter opens with its tags lit. Tagging
  is seen here and nowhere else: the Chapters card and chapter page #487 put on
  World Info are gone, and the regular novel page is as it was.
- **2026-10-30 (night)** — The header is back to its original box shape, and
  the Portrait menu's Store opens the Celestial Store (`/home/store`), not the
  creator's User Shop.

- **2026-10-30 (late)** — The header is flush with the top again, with rounded
  bottom corners, and the Portrait menu's Settings became the Store (the Cave's
  Celestial Store).

- **2026-10-30 (evening)** — The page scrolls under the floating header (no
  more cut-off band), the Portrait's menu is a modern sheet of plain rows, and
  the laptop sidebar starts at its pathways without the reader card.

- **2026-10-30 (later)** — The header floats as a rounded dock like the bottom
  navigation; Search is a black pill; the Profile Portrait is a black circle with
  the Profile figure, filled edge to edge by the reader's picture once they set one.

- **2026-10-30** — Header redesign, from SENSEI. Every Library header now reads
  `Logo | Search | Familiar | Sound | Profile Portrait`. Search is a wide
  field ("Search for stories", a thin glowing underline) filling the row after the
  logo; it opens the same Search sheet on a tap. The Preferences gear is gone: the
  **Profile Portrait** (the reader's picture or initial) opens one menu with their
  name and rank, **Sign in**, Your profile, Settings, Preferred Language, Menu music
  and Help. The app has no accounts yet, so Sign in opens the Library's sign-in
  screen marked "not connected yet" with its buttons switched off (`AppSignIn`);
  accounts plug in there. The laptop sidebar's reader card opens the same menu
  beside itself instead of the Profile page. The music note stays in the laptop
  header between the Familiar and the Portrait; phones keep it floating above the
  bottom bar. **Dao Insights is renamed Sparks** and leaves the header: a spark
  button beside the Creator Space title begins a spark as a new Story Seed (or
  keeps it in the Story Bank), and the same button in Story Seed's Origin heading
  fills the open seed's Origin (premise, genre, tradition, Story Tags, Fate
  Survival and title) instead of starting a new one.

- **2026-10-29** — Create is the Creator Space, and Profile wears the look. The
  Create tab (`?page=create`) now opens the Library's Create page in the shell:
  the reader's worlds with Continue (the Reader) and Studio (World Info), the live
  Energy balance (the Cave's Energy page), the Creator Toolkit previews and, at
  the end, Create, which plants a new Story Seed at `?page=create&seed=new`.
  Home's Carve New Destiny goes straight to that new Story Seed; a Dao Insights
  spark still opens its saved seed (Sparks, since 2026-10-30, in Create). Back from Story Seed returns to the Creator
  Space. Profile (the Cave) wears the Library's look too: violet glass chrome,
  rims on its identity panel and home cards, black aura picker and Energy
  panels, over the Cave's own backdrop. The app may now import
  `@seihouse/library/creator-space` and `@seihouse/library/energy`.

- **2026-10-29** — The look is the app's: Discover, Story View, Blueprint and
  Create now wear Home's V2 look (`LibraryLook`, the Library's `look.css`): violet
  glass chrome, black controls, gold rims and the artwork (or the saved Background
  Image) behind every page. Profile's Cave and the Reader keep their own
  presentation. Discover's cover cards keep the World Card's own edge, with no rim.

- **2026-10-29** — Home adopts the owner's V2 default: edited Midnight violet
  (90% opacity, 40px blur) for chrome and nested cards, Violet inset for outer
  panels, the supplied gold accent, and black spectrum buttons. Home and its
  Workshop previews share the composition. Saved accent/background preferences
  remain respected; image/video cards stay clear and other pages retain their
  existing defaults.

- **2026-10-28** — Profile's Background Image replaces Cave Environment and includes the current Home artwork. The existing profile saves the choice for Home, Discover, Create and other shared menu-page backdrops; Profile uses it too. Story media stays with the Reader. Tint, glass opacity/blur and control styles remain independent. Tablet navigation uses definite button widths so its border encloses the full dock in Safari.

- **2026-10-28** — Home's plain panels and cards now share the header/navigation's purple, and background tint/strength updates all of them together. Profile's App colors default preset restores purple and original accents, while background-only reset remains independent. Artwork, media cards, black controls, rainbow glows and Reader blue retain their treatments. The material Workshop has the same default preset, with prior blue/smoked paints archived and saved looks preserved.

- **2026-10-28** — Profile Customization adds Background tint: a color picker, Black → Full color slider, live shared-material preview, and reset. It saves on the existing device profile, preserves unfinished identity edits and the independent accent, and currently colors only Home's header, navigation frame and plain footer. Hues stay dark enough for light text; artwork, black controls, panel glass and Reader blue retain their own appearance. Palette & Materials Colors now inventories actual rendered base, text, border, shadow and spectrum layers instead of fallback swatches.

- **2026-10-28, background follow-up:** Home's plain footer now shares the header's
  Story Seed blue-violet finish. The artwork backdrop behind Home content remains.
  Buttons retain black fills; media remains clear. Reader tests now locate their
  subject content through the accent scope rather than assuming the provider
  adds no DOM wrapper.

- **2026-10-28** — Profile Settings → Customization → Appearance now has an accent color picker, saved immediately on the existing device profile with a reset to the original colors. It preserves unfinished identity edits, Cultivator Aura colors, artwork and rainbow button effects. Home trials Story Seed's blue-violet material on its header and navigation frames with a denser base; the buttons remain black and keep their glows and transitions. This chrome trial stays on Home; the saved accent follows the reader through the app's Library presentation. Home and Profile Workshop previews share the current surfaces, with Profile retaining its isolated mock state.

- **2026-10-28** — Home trials the owner’s V1 palette: transparent blue outer panels, black nested cards and navigation, and the shared Reader border. Buttons retain the rainbow rim and halo. Image/video cards stay clear of glass overlays. Navigation retains its original colored labels, gradients, glows and hover transitions; only its icons are white. `AppShell` opts in only for Home; the existing Home Workshop iframe shows the same result. No saved Workshop looks or other routes are changed.

- **2026-10-27** — Preferences includes a native Menu music switch synchronized with Profile Settings → Sound. Sound has a separate Menu Music SPP slot: Studio song collections and Soundscape packs install into the existing device media store, persist across reloads and play through the shared mixer; failed imports keep the prior selection. Menu music defaults to the 13 NovelExpanded theme songs at the owner's permanent `media.seihouse.org` URLs, each verified against the original Dropbox SPP's SHA-256 hash. Custom pack selections remain respected, and the Reader keeps SEN Soundscapes as its own soundtrack. `templates/spp/NovelExpanded Theme Songs v1.0.1.spp` carries the hosted links and original source provenance; `scripts/linkMenuMusicSpp.mjs` regenerates such a pack from the original and a complete URL map, requiring a new version.

- **2026-10-26** — Simplified the Library header across every tab (`Logo | Insights | Familiar | Preferences | Search`). Removed header badges from the header row, moved the Create (`Story Seed`) and Profile (`Profile`) titles to the top of their pages below the header, and replaced `Help` in the header with `Preferences` — a compact card where the reader can immediately switch their `Preferred Language` (updating both app interface language and default reading language) or open `Help`. The header now remains unchanged across Home, Create, Discover, Profile and Story View.

- **2026-10-26** — Fixed the production-only Dao Insights header overlap. The phone center now clears the canonical header's translation utility through its class API; resetting `translate: none` in app CSS was lowered to `transform` during the build and left the separate -50% translation active. `scripts/verifyAppHeader.browser.mjs` checks the built app and Home Workshop in Chromium and WebKit, including phone, tablet, laptop and enlarged-text layouts. CI now builds and checks this delivered header as well as the development app.

- **2026-10-24** — Home places Insights from the Dao in the header on phones and desktops. Its existing spark host, Copy, Story Bank and Begin actions are retained; the duplicate content placement is removed.

- **2026-10-24** — Header branding uses the exact Novel Expanded logo from Library Studios, replacing the circular S emblem. The pinned brand package supplies artwork, spectrum border and reduced-motion behavior. Home navigation, title badges and utilities remain in their hosts. The app header shows only the new logo; its duplicate large wordmark is removed, while the footer wordmark remains. Library Shell and Home Workshop Development previews share these implementations; historical references are unchanged. See `vendor/studio-brand-artifact.json` for provenance.

- **2026-11-02** — Spoken codes: while the Familiar is open, Home's story cards show N1, N2…, the Reader's chapter list C1, C2… and Fate's paths F1–F4. Saying a code opens that story or chapter, or picks that path to confirm. The badges disappear when the Familiar closes.

- **2026-11-02** — The Familiar can take the reader anywhere in the app (Home, Create, Profile, My Energy, Settings, Store) from every page, at once. A master action list decides what it can do on each page: that page's own actions plus these, never another page's. Its card shows the page's top suggestions first, with the rest behind See all.

- **2026-10-30** — The internal chapter-tagging UI module is named `ChapterTaggingControls.tsx` so Windows can distinguish it from the `chapterTagging.ts` helper. Package exports and tagging behavior are unchanged.

- **2026-10-29** — The Reader's chapter list moves from the header to the bottom chapter control, between Previous and Next. The rightmost action opens Fate or Create with just their labels. The Workshop uses the same controls and keeps its Fate shortcut working.

- **2026-10-28 (every language)** — From SENSEI's language testing. On a
  right-to-left page each piece of text keeps its own direction (English keeps
  its full stop at its end and its ellipsis after the words it shows), arrows
  that mean back, next or open mirror, and the app's start/end spacing mirrors
  with the page. Scripts without capitals or with joined letters drop the wide
  spacing and capitals; Hebrew, Arabic, Amharic, Hindi and Thai get Noto fonts
  in the interface (`src/host/styles/script-lettering.css`). Tags, genres, tag
  families and novel traditions are translated into all 29 languages; other
  interface wording waits for its rework, and
  `scripts/findUntranslatedInterface.browser.mjs` lists what is left. Home's
  Workshop preview loads the app, so it shows the same.
- **2026-10-26 (medium switcher)** — Moved Events to Home above Featured and
  replaced its Discover position with Novel / Manga / Game / Video. The medium
  stays selected across tabs and reload; empty mediums retain the same layout,
  and Lore remains shared. Both existing Workshop previews load the app.
- **2026-10-26 (Discover browsing)** — Compact header and Events row, with a
  left rail for browsing, genres and rankings. Stories, Creators, Codex and Lore
  stay on top; a separate media switch is undecided. The existing Workshop
  preview shows the same app layout and interactions.
- **2026-10-26 (Discover navigation)** — Stories / Creators / Codex / Lore, with
  Events near the top, section-specific All / My updates, genre filters and
  relevant rankings outside Lore. Creators and character/item Codex directories
  use explicit public samples. Lore links directly to the encyclopedia.
- **2026-10-26** — Discover's Eastern Fantasy Encyclopedia adds a global lore
  directory and stable term links under `?page=discover&lore=...`, with alias
  search, six categories and 36 starter terms. It uses the reader's existing
  language and Reading Mode defaults; the Discover Workshop iframe shows the
  same surface and real profile preferences.
- **2026-10-25** — Interface language translation across all 30 `SEN_LANGUAGES` (`en` plus the 29 individual language files in `src/library/language/locales/`): each non-English language pack loads on demand when selected or previewed in Cultivator Cave Settings (`useInterfaceLanguageTranslation` in `@seihouse/library/profile`), previews live during the 30-second confirmation dialog, reverts on cancel or timeout, and persists across pages and the footer language pill when kept.
- **2026-10-25** — Dao Insights in the header, on phones: the header logo
  never shrinks; Dao Insights in the center takes only the space left and
  truncates instead of wrapping onto the logo. Phones read the short "Dao
  Insights" label on one line with one line of the premise.
- **2026-10-16** — Added the app-wide Familiar helper foundation and a small Fate
  voice experiment, shared with the Workshop Reader. Explicit confirmation,
  touch/typing fallback and guarded playback recovery; English commands only,
  no conversational model or wake word.

- **2026-10-13** — The Codex is a gallery of cards, from SENSEI: Characters, Factions and Items each show cards whose art fills them (an unmanifested aura until a picture is manifested), and opening one shows everything about it together, its art large at the top. Manifesting a picture will happen while reading, from a name glowing in the chapter.
- **2026-10-13** — The Codex, remade, from SENSEI: the bottom bar's Codex button opens a panel like Fate, holding only what the story's record knows, shown like a game's character screen. Characters lists everyone the story has met (main character first), each opening a sheet with their rank, first words, what they have equipped and carry, their abilities and a chronicle; Items shows each thing and who holds it now. Every fact moves the chapter behind the Codex to its passage and lights it, the Codex staying open (half height on a phone). The older seven-tab Codex is no longer in the Reader.
- **2026-10-12** — Atmospheres are a Media Loadout slot, from SENSEI (they are made in the Library's studios like music and Sound Cues): Story Settings shows Soundscapes, Sound Cues and **Atmospheres**, with the Library's own SEN Atmospheres as its default. An Atmosphere `.spp` (a folder per atmosphere word) installs and equips there, and its beds replace the Library's for that story: the writer chooses from its words, and Create mode and Reader Settings offer its beds while the Reader is open.
- **2026-10-12** — Soundscapes and atmospheres in Create mode, from SENSEI: the music, the atmosphere and Sound Cues are three separate sounds. Create mode's **Soundscape and atmosphere** section sets the chapter's opening music (an exact piece) and atmosphere, locked at its start, with a preview of each; highlight a word and choose Media → Audio → Soundscape or Atmosphere to change one partway through, once each. The Reader switches to it when the reader reaches that word, and back when they scroll above it. The writer now opens each chapter with two separate tags, a soundscape tag and an atmosphere tag. The Audio overlay (it was Cues) shows all three kinds in their own colors.
- **2026-10-12** — Two fixes from SENSEI. The header is compact again: the NovelExpanded wordmark had made it 107px tall on a phone (and was cropped inside its box); it is now 90px wide and 56px tall, the header's own row, so the header is about 73px on a phone and 82px on a laptop. Home's music note is the Reader's own note, one component, so they no longer drift apart: the Reader's look, a tap mutes, and holding it opens the Reader's Master volume (in the laptop header it opens downward).
- **2026-10-12** — Create mode in the Reader, from SENSEI: the lightning bolt at the bottom bar's far right opens the newest chapter on the Text Highlight Engine. Highlight words to change them or to place a Sound Cue; the Overlays switch shows the cues and the page's numbering. Changes save as they are made, and moving on to the next chapter seals it; earlier chapters cannot be changed. A cue, speaker or holding change whose words you replace waits under Needs a new spot until you place it again, remove it, or seal the chapter. The Workshop's Reader Chamber shows the same.
- **2026-10-12** — The Reader fills the screen, from SENSEI's clean-up list. On a laptop both bars run edge to edge and the chapter grows with the screen (larger text, slightly longer lines); a panel shrinks it beside itself. Tapping the story and chapter in the header opens the chapter list; the bottom bar's chapter arrows hold Fate between them, and the far right keeps the place of the coming Create mode. In Fate Survival, Fate and Next stay greyed at the newest chapter until the reader reaches its last paragraph; then Fate lights up, and Next waits for the next chapter's direction. The Workshop's Reader Chamber renders the same Reader.
- **2026-10-12** — Clean-up, from SENSEI's list: a cover's title is now earned. Covers carry no lettering until the story reaches its ending, destined or failed; then Manifest on the cover offers **Regenerate with a title**. Every Library `primary` and `manifest` button wears the night glass Home's Carve New Destiny wears, never the Library UI kit's gold (`components/library-presentation/night-glass.css`, one rule in place of three per-button copies), and so do the cover's own Manifest, its choices and the Retry on Story View. Story Seed says "Manifesting…" while a Blueprint is made, never "VERSA is drafting".
- **2026-10-12** — Local LM Studio can manifest a Blueprint in Create without the cloud Development access token. The server enforces same-origin local development, and local generation gets a 15-minute deadline for slower on-device models. Cloud-provider access rules and deadlines are unchanged.
- **2026-10-11** — Your own skills and media, from SENSEI: every hand-equipped CAPA slot in Story Settings (Create and World Info) has an SPP upload that installs the skill on this device and equips it; the Media Loadout imports Soundscape and Sound Cue packages (your own recordings, up to 1 GB a package), keeps them on this device (`novelexpanded-media-packs-v1`) and equips them, and its recordings play from the device in the Reader. With no pack, the Library's own Soundscapes and Sound Cues show as equipped (2/2), and the Soundscapes slot no longer claims new chapters ignore it.
- **2026-10-11** — Sound Words, from SENSEI's plan (its first part): Story Settings in Create and on World Info has a Sound Words card: a preset fills the story's own list (the Library's 30, or one installed from a Sound Words `.spp`), and the reader adds, changes and removes words, at most 30. Changing the Sound Cue pack never changes them; a word no recording plays is marked and never reaches the writer; an empty list plays no Sound Cues. The writer sees the words alone. The Library's "beast growl", "creature screech" and "blade drawn" are now "growl", "screech" and "unsheathe".
- **2026-10-11** — Cover picker refined, from SENSEI: both cover dialogs wear the Reader's blue-gray glass with the navigation seam; each cover in the picker carries its own download again (only World Info's kept cover has none); Use this cover is the night-glass button World Info's Continue wears, never gold.
- **2026-10-11** — Cover picker polished, from SENSEI: the chosen cover shows large (as World Info will wear it) with "Cover 2 of 3" and one download, over a row of all three; Not now and Use this cover share one even row. A kept cover on World Info carries no download (covers will be recovered from the Codex) and its Manifest is a top-left ghost-glass corner control matching MP.
- **2026-10-11** — Sound on by default, from SENSEI: a new device starts on the owner's mix (Master and Sound Cues 100%, Soundscapes 25%, Atmosphere 60%, all on). A mix saved while an earlier player defaulted Master off is switched back on once (Master, its level and the music layers); later choices are kept as saved.
- **2026-10-10** — The Reader's new order, from SENSEI: the top bar holds settings and what is being read: Back, the story and chapter, the reader's Familiar (its recall; summoned, it floats above the Reader's bottom bar) and Reader Settings; the bottom bar holds what the reader acts with: the Codex, Listen in the middle, Fate and the chapters ("5/10"). The Codex is its own page in the Reader, with Holdings among its pages; Fate and Reader Settings open as panels with the chapter still readable.
- **2026-10-10** — The Reader reads in the SEIHouse fonts from the font repo: SEIHouse Sans for the chapter, a SEIHouse Display cut for its title. Reader Settings opens with Text (font, title font, size, line spacing, weight), kept on the device. A slim top bar stays at the top while reading, and the prose keeps about 60 characters a line.
- **2026-10-09** — World Info's four cards: **Codex**, **Portal**, **Information** and **Settings**. Information, marked with the story's format, holds everything about the world, Author's notes last. Settings opens the story's Story Settings (language and Reading Mode, skills, media and Author's notes) below the cards, in place of the separate Story Settings panel. Portal opens the world's other media; every story is a novel so far, so it says so until adaptations exist.
- **2026-10-09** — Covers are made on the cover: World Info's empty cover says Manifest, and the reader chooses one cover (5 Energy) or three to choose from (15). Three come alive in a picker and the reader keeps one; the others are let go. Every cover uses the owner's approved template with the title drawn on. The Manifest cover button beneath World Info is gone.
- **2026-10-09** — One Energy badge everywhere Energy shows: the Profile home's balance, the Store, the cost beside Make my portraits and New cover, beside Write Chapter in the Reader (1 Energy, with "−1" as each chapter arrives) and beside Manifest in Story Seed (a chapter's price for now). Practice only.
- **2026-10-20** — Discover comes to the app, structure first: `/app/?page=discover` in the Library Shell, in the navigation, header Search and footer, with sample worlds. Featured worlds, New Chapters (newest first) and My updates, the Fate Survival feature, Heavenly Rankings, Events and Browse by Genre, as full-width shelves. The page is `@seihouse/library/discover`; the Workshop previews it at `?preview=discover`.
- **2026-10-08** — The profile picture comes to the app: the reader's photo goes straight to the image model with the approved prompt, three portraits to choose from, the chosen one kept on the device. Images default to Nano Banana 2 Lite for now. Every image made (portraits, covers) has a download button, and shows its Energy cost (5 per image) with "−5" floaters as it arrives; nothing is taken yet.
- **2026-10-08** — Story Settings and cover art come to the app. Story View has the story's Story Settings (language, Reading Mode, CAPA skill slots, media), closed until opened, and Create's Settings holds the skills and media a new story starts with, kept on the device until Manifest. Manifest cover on Story View makes a cover from the story's own words behind the media reveal, with the Model Router's image choice (Nano Banana 2 by default); World Info and Home wear it, and it is kept on the device. Visitors may make 3 covers every 30 minutes; the access token lifts the limit.
- **2026-10-07** — Profile comes to the app, with everything it connects to: the Library's Cultivator Cave in the navigation (Home, Create, Profile; Settings beside Profile on laptops, and in Search and the footer), on the reader's profile kept on this device and a practice economy in the page (1,000,000 QI and every Familiar unlocked, fresh each visit, until the database). The account and server pieces show "Not in the app yet." One Familiar for the app: its recall in every Library header, summoned it floats above the bottom bar and the music note on phones and keeps its place across pages, and it stays out of the Reader; the writing veil wears the same Familiar. Create starts new Story Seeds from the profile's reading language and Reading Mode.
- **2026-10-07** — Sound on phones: the music note floats just above the bottom bar's right end outside the Reader too (in the header on laptops), and leaving the page (another tab, another app, a locked phone) never stops the sound; time away does not count toward the idle rest, and sound a phone paused plays on at return. Checked that the first tap anywhere on Home starts the menu music, under a browser's no-sound-before-a-tap rule.
- **2026-10-07** — The Library Shell, in full: Home and Story View sit in the Library's header, navigation and footer, with the app's two places, Home and Create (the strip on phones, the Pathways sidebar on laptops, remembered on this device); Search opens the reader's stories; the footer offers Help and the draft legal pages. Create is Story Seed in the shell's workspace mode, and its header now carries the music note too. The Reader stays full-screen. Discover and Profile join when their pages come to the app.
- **2026-10-07** — Menu music is the reader's: a music note in Home's header mutes all sound with one tap, and hovering it (or holding it on a phone) opens a Music volume slider. It shows while the Menu music setting is on (on by default, kept on this device; its switch is in Profile Settings › Sound, in the Workshop until Profile comes to the app); off, the menus are silent. The Reader never opens to the menu music: it plays its own (each chapter's scene, or mystical pieces for a chapter written before scenes and while a chapter is written), and leaving it brings the menu music back.
- **2026-10-06** — The generation veil uses the host's equipped Familiar and its
  elemental colors. Visitors use Quill, the catalogue default. A host can pass
  `equippedFamiliarId`; there is no new profile, equipment store or account page.

- **2026-10-06** — Phase 4. The app plays its own music from SEN Soundscapes, Volume 1 on every page and while a chapter is written, and in the Reader each chapter's own music and atmosphere, chosen by its writer (Reader Settings → Audio → Scene lets the reader keep their own instead). The atmosphere and Sound Cues keep playing under the Reader's own pages. Chapter 1 begins the moment the story is made, while the reader looks over World Info (a Fate Survival story waits for its first direction); a chapter keeps writing when the reader leaves the Reader, and the reader's next Write finishes one a closed browser cut off. Models that offer `low` reasoning get it by default.
- **2026-10-06** — Rewrite this chapter: at the end of the newest chapter, until the next one is written, the Reader offers one quiet link to have it written again, with an optional note; the writing screen covers it, and a failed rewrite keeps the chapter and the note. After each chapter is saved, SEN's Holdings fixer quietly settles the chapter's small holdings problems and keeps a record on the chapter (in Export story). It sends the reader's access token when there is one, and never asks for it: a refused check is only recorded.
- **2026-10-05** — The Reader's sound is SEIHouse's audio player: the reader's atmosphere under the chapter, Sound Cues over it at their Energy (they can overlap now), Listen dipping it, a sleep timer, a note above the Listen bar that mutes it (long-press opens Audio), and Reader Settings → Audio before Narration. The mix is kept on this device. The older single-channel player is gone from the app.

- **2026-10-04** — The access token lifts the chapter limit. Chapters had a limit of 6 every 30 minutes per visitor that the token never lifted, so testing stopped at the seventh. Now the token is saved on this device and sent with every chapter, the server lets it past the limit, and a chapter refused at the limit asks for the token once and is written with it. Visitors without it keep the limit.
- **2026-10-03** — From the five-chapter test: every chapter keeps the point of view the story opened in; a reply far short of a chapter is never saved, and the Reader says so with Next ready to try again; titles drop a "Chapter N:" the writer added, so the Reader and Listen say the number once; a thing first shown taken in hand is recorded in Holdings.
- **2026-10-03** — Listen reads like production: speech the writer left untagged is voiced from its narration (another named speaker gets the Side voice, otherwise the main character's), the default voices are the computer's own rather than online ones, and each line follows the last after production's 50 ms gap.
- **2026-10-03** — Arcs are 30 chapters and a goal reached early hands over to the next; every chapter must change something. Stories saved before (all test stories) are set aside untouched and the app opens empty.
- **2026-10-03** — Export story on Story View: one file with the story, every chapter, and for each chapter the exact instructions, Story Information and request the writer was given and its raw reply, so a test can be shared and read.
- **2026-10-03** — Holdings: the writer reads what each character has and tags every change; the Reader's Holdings page (beside Fate) lists it, each change linked to its passage, with the checks to compare against the chapters. The app's stories carry their Codex entries in the same saved workspace.
- **2026-10-01** — The Reader reads aloud in three voices: Listen, the spoken sentence lit, Reader Settings → Narration, with the voices and speed kept on this device and SEIHouse's voices from the Library. `check:app` also refuses the older Reader's narration.
- **2026-10-01** — The World Blueprint plans Arc 1 only and fills every blank Story Seed slot; each later arc is planned and reviewed when it begins, in the Reader. Add Arcs is gone.
- **2026-10-01** — Piece 1: the four pages at `/app/`, on separate storage, with the same chapters as the Workshop and the `check:app` guard.

- **2026-11-02** — Story Seed keeps compact Back/Next actions in the form and the styled Library navigation below it on phones and tablets. Its order is Origin → World → ARC → Create; Fun Settings follows Style in Origin. Sections opens the drawer with Save Draft, story preview, Story Bank, Blueprint, Settings and Home. Completion checks stay visible on active tabs and saved drafts retain confirmations of defaults or deliberate blanks. The Workshop uses the same shared surface with isolated preview storage.

- **2026-11-13:** Blueprint portraits survive into the Codex; covers require the main character image and support a selected second image through the Router’s existing reference input.
