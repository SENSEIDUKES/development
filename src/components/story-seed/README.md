# Story Seed

Repository lifecycle and reference rules: [AGENTS.md](../../../AGENTS.md#core-rule).

- **Source repository:** `SENSEIDUKES/Light-Novels`
- **Source location:** `src/components/CreationModal.tsx` (default export `CreationModal`)
- **Workshop preview:** `?preview=story-seed` (`&state=<scenario-id>` deep-links a state)
- **First Workshop record:** 2026-08-01
- **Last recorded Workshop update:** 2026-11-02
- **Historical source inspection:** 2026-08-10
- **Lifecycle status:** finalized Workshop feature; refactored, optimized, and active implementation built here

The source path, `/api/generate-blueprint` route, Blueprint prompt, response
cleaner, and canonical production Blueprint fields were verified against
`SENSEIDUKES/Light-Novels` `origin/main` on 2026-08-10.

## Finalized product contract

Length estimates use approximate short, medium and long novel scales of 300,
600 and 900 chapters (10, 20 and 30 arcs), unless the creator chose a length.

Blueprint generation builds in three ordered steps within its existing single
model call: Origin, then the world and complete principal cast, then the Destined
Ending and arc plan using that cast. The cast follows the chosen style, premise,
genre and selected tags. Cards describe the world as Chapter 1 opens, without
scheduling appearances. The prompt checkpoints
and response field order guide this sequence; they are not separate model calls
or runtime approval gates.

Story Seed is one creation flow with these visible destinations:

- **Origin** presents Style, Genre, Fun Settings (Face Slap, Plot Armor, Recognition), Title, Synopsis, Pressure, Survival, and Tags, in that order on every viewport.
- **World** owns the world as it stands at Chapter 0, in the Codex's own card kinds: World Identity (including Make It Work and Main Opposition), Characters, Factions, Things, Places, Bestiary, Abilities, and World Rules. Every slot is optional; what the author leaves blank the World Blueprint fills before Chapter 1.
- **ARC** follows World and presents Destined Ending, Story Length (arcs), up to three optional Hard Pins, and one initial Active Arc Goal.
- **Story Seed Settings** owns the story's reader-experience defaults: Story Language (the seed's saved Original Language), Reading Mode (Standard, Clear Reading, Easy Read, Literal Reading), and mature-audience metadata.
- **Help** owns searchable written guidance and translated audio playback.
- **Story Bank** is the only home for saved seeds, import/export, Blueprint
  access, seed reuse, and novel manifestation actions.
- **World Blueprint** is an editable sibling artifact. It is not nested inside
  the portable Creator / Story / World seed.
- **The Blueprint (2026-10-27).** Inside the shell the Blueprint has four
  pages on a pinned tab strip: **Story** (cover, Origin, Style Bible, Story
  Fun Settings, Settings, Keep a Copy), **Cast** (the cast as a row of Codex cards, the
  chosen character's large Codex card with Power and Holds/Knows beside it,
  then Character Stats and When the Story Opens stat tables, Biography and the
  Generated Background), **World** (World Setting, then Factions, Things,
  Abilities, Places and the Bestiary as Codex cards) and **Arcs** (Arc Goals,
  then the ARC fields). Every card is the Codex's own card
  (`@seihouse/sen/harness-generation`: `CodexCardButton`,
  `CodexProfileHeader`), so a card looks the same here and in the Codex; the
  information around it is the Blueprint's own, in the Library's headings and
  glass. A card opens its fields in a sheet; the fields are the Seed's own
  per-entry forms (`AdditionalCharacterFields`, `FactionFields`,
  `WorldCardFields`). A blank stays blank here: Fate Will Decide belongs to the
  Seed's live card, before generation. Refine Details and
  **Create Story** are pinned in equal cells on the workspace bar. Every page
  stays mounted, so field ids hold.

- **Mobile and tablet navigation (2026-11-03).** The Library's styled navigation
  retains Sections, Story Bank, Blueprint, Settings and Back. Creator Back/Next
  and Blueprint actions sit with the form, outside the bottom navigation.
  Sections includes Save Draft and Story Preview. The preview remains on Create
  and opens from Story Preview in the desktop rail or phone Sections drawer.
- **Phones.** Below 640px Origin shows Style, Fun Settings, Synopsis, Fate,
  and Tags one at a time; ARC shows Ending and Hard Pins. Compact text tabs
  keep 44px touch targets. Back/Next walks Origin, World's eight kinds, ARC,
  then Create. Hidden parts stay mounted. World collections retain their
  Codex cards and editing sheets. Tablets and laptops show whole pages.
- **Fun Settings.** Console rows place each name beside a Low/Medium/High
  stepper, with swipe and keyboard controls, focused help, and Restore defaults.
- **Completion.** Required checks follow Style + Genre, Synopsis and Tags; Fate
  starts checked, since Immortal is its default. Optional
  tabs check when filled, when a setting is chosen, or when Next confirms
  defaults/blank answers; jumping tabs confirms nothing. A parent checks when
  all children are complete, even while active. Next confirms all displayed
  parts on wider screens. This never adds a generation requirement.
- **Saved confirmations.** Optional `StorySeedRecord.editorProgress.confirmedTabs`
  travels through the existing repository's optional final write argument.
  It is separate from creative input, model requests and portable exports.
  Reopening a draft restores confirmations, while another seed starts with
  its own progress. Missing/damaged editor metadata never resets creative data.

The canonical Story Seed shape is `creator / story / world`. Title has
one owner at `world.optional.worldIdentity.title`; Blueprint title editing
updates that same value. The Blueprint keeps creator-authored Origin
provenance separate from generated story direction.

## Character portraits

The Blueprint Cast screen offers Manifest on a named character with an appearance.
The host supplies `BlueprintPictureService`; the same Codex image call reads the
card’s identity and visual traits, with no look-describer call. Saving the Blueprint
precedes generation. Portraits are stored by seed and stable character ID plus visual
input, so changing a character’s appearance or replacing the Blueprint does not reuse
unrelated artwork. The app carries those saved bytes into the story’s Codex entries.
The existing Workshop preview uses its own device image store and real image API;
its access-token control applies to pictures as well as Blueprint generation.

## Current ownership

```text
development/
  CreationModal.tsx               flow controller and generation boundaries
  DeferredStorySeedView.tsx       secondary-view loading and error boundaries
  StorySeedSecondary.ts           deferred Help, Bank, import, and Blueprint entry
  StorySeedHeader.tsx             desktop identity and utility actions
  StorySeedMobileNavigation.tsx   mobile drawer, navigation, and sheets
  StorySeedSettings.tsx           one Settings body for desktop and mobile
  StorySeedSelector.tsx           Story / World navigation model adapter
  StoryBank.tsx                   saved-seed states and actions
  useStoryBankRecords.ts          list, loading, error, cancellation, retry
  StorySeedHelpMenu.tsx           Help modal and audio lifecycle
  BlueprintReview.tsx             editable Blueprint dossier coordinator
  blueprint/                      the Blueprint's tabs, Cast screen, world tiles, stat tables, sheets, copy format
  creator/                        step strip, live story card, pinned Back / Next, Manifest step
  workspaces/                     Origin, ARC, and World editors
  workspaces/origin/              Style, Genre, and premise/tag responsibilities
  seedSections.ts                 visible navigation plus required-input gate
  seedState.ts                    immutable updates over canonical seed state
  constants.ts                    finalized catalog and premise data
  story-seed.css                  feature-scoped presentation

shared/
  storySeedSchema.ts              canonical contract and generation payloads
  storySeedRepository.ts          persistence port
  workshopStorySeedStorage.ts     Workshop-only localStorage adapter
  storySeedSerialization.ts       portable import/export
  legacySeedImport.ts             isolated compatibility adapter for old files
  storyAdministrativeMetadata.ts  separate minimal story metadata
  storyStyle.ts                   canonical Style values
  storyTagCatalog.ts              shared canonical tag vocabulary and metadata
  storyTagInference.ts            premise-ranked suggestions and empty-tag inference
  types.ts                        Blueprint and shared domain types
  stubs.ts                        Workshop-only app/store boundary
```

`legacySeedImport.ts` is intentional: it is the single compatibility boundary that lets previously exported seed files open
without leaking old field names into current state or UI.

Shared Library primitives live in `src/components/library/`. Story Seed uses
those components directly instead of maintaining local button, panel,
navigation, header, or field variants.

## Workshop and production boundaries

The Workshop still simulates application authentication, story records, seed
persistence, and story-start callbacks. World Blueprint manifestation is now a
real protected same-origin Gemini call. It does not provide or modify a
database, production authentication, chapter persistence, or production media
infrastructure.

- `shared/stubs.ts` supplies the local app-store boundary.
- `shared/workshopStorySeedStorage.ts` is the only localStorage adapter.
- `storySeedRepository.ts` is the swappable persistence port.
- `shared/blueprintGenerationClient.ts` calls `/api/generate-blueprint` with a
  page-memory-only Development access token; the Gemini key never enters the
  browser bundle.
- `src/server/story-seed-blueprint/` owns the protected endpoint, the
  Light-Novels-informed prompt, Gemini structured output, creator-authority
  merge, completeness validation, and final Chapter Generation adapter check.
- Preview fixtures are under `src/workshop/previews/story-seed/`.
- The Workshop loads preview routes on demand. Those `App`, `DeferredWorkspace`, and `FeatureWorkspace` boundaries
  are Workshop shell concerns, not production feature code.
- Help audio requests the finalized Library Lines endpoint; written guidance
  remains available when a topic intentionally has no audio.
- The auth backdrop uses the local optimized poster under
  `public/story-seed/`; its video is deferred and is skipped for reduced
  motion, data saver, and slow connections.
- Named preview scenarios remain deterministic.
  Manual manifestation in Development calls Gemini; starting a story remains
  a no-op because Chapter Generation owns that separate test flow.

The persistence key `seihouse-workshop-story-seeds-v3` is retained so existing
Workshop drafts are not orphaned by this refactor.

## Preview states

Creation workspace:

- `empty-intake`
- `filled-intake`
- `generating-blueprint`
- `blueprint-generation-error`

World Blueprint:

- `blueprint-review`
- `blueprint-generating-story`

Story Bank:

- `story-bank-empty`
- `story-bank-populated`
- `story-bank-loading`
- `story-bank-load-error`
- `story-bank-import-open`

Authentication:

- `auth-gated`

Scenario scripts interact with rendered controls and DOM IDs. They do not
reach into React internals or bypass form state.

## Implementation inventory

The packages and NovelExpanded app built here are the destination. Keep Workshop
controls, fixtures and adapters outside reusable package entries; another repository
changes only when the owner asks.

The existing local files named by this inventory are:

- `development/`
- `public/story-seed/library-auth-backdrop.jpg`
- `src/components/library/`
- `src/server/story-seed-blueprint/config.ts`
- `src/server/shared/bearerToken.ts`
- `scripts/buildStorySeedBlueprintApi.mjs`
- `shared/stubs.ts`

## Validation

From the repository root:

```bash
npm run test:story-seed
npx tsc -b --pretty false
npm run build
```

There is no repository lint script. A strict unused-symbol TypeScript audit is
run separately for Story Seed scope; known unrelated warnings elsewhere in
the Workshop are not part of this feature.

Browser verification covers phone and desktop layouts plus Origin, ARC,
World, Settings persistence, Help audio, navigation, auth, Story Bank actions,
Blueprint editing, generation loading/error, and Story Bank loading, empty,
error, and populated states. Live Gemini verification additionally requires
server-side `GEMINI_API_KEY` plus a configured Story Seed Development access
token. Chapter Generation no longer needs a Development access token.

Measured against the merged refactor baseline on the same production build
harness:

- Initial Story Seed JavaScript fell from 1,320,541 raw / 356,819 gzip bytes
  to a 577,518 raw / 176,559 gzip byte direct static closure (56.27% raw and
  50.52% gzip reductions). The old large-chunk warning is gone; the largest
  emitted chunk is 319.10 kB.
- Slow-4G plus 4x-CPU DOMContentLoaded averaged 2,489.7 ms before and
  1,146.3 ms after (53.96% faster).
- Ten-character Origin input automation averaged 1,757 ms before and 1,314 ms
  after (25.2% faster); warm direct Origin and Blueprint commits both measured
  about 0.6 ms median after isolation.
- Initial Story Bank storage reads fell from one to zero; the first open still
  performs exactly one load.
- All seven lazy Workshop routes and the nested locked Story Seed reference
  render without loading-boundary, console, or page errors.

## Concise Workshop history

- **2026-11-11:** A character's Status field is now Conditions: each lasting condition on a line of its own, written with its course (`Name | first stage > next stage | a stage every N chapters | ends if this`), or as a name alone when it never changes by itself. It is a box of its own in the Seed and on the Blueprint's cast sheet, and the Blueprint fills it only where the story will feel it. A thing's Status is unchanged. The mock cast carries one of each kind.
- **2026-11-11:** A place never points at nothing. When the Blueprint fills a place's Inside or Held by with a name no card has ("Unclaimed", a region with no card of its own), `fillBlankSeedSlots` leaves that slot blank. A sect's own grounds and a character who holds a place still name cards, and what the creator wrote is never touched. The Blueprint is also told to leave such a slot blank and to give a larger place its own card.
- **2026-11-11:** A character card states its whole look. The Seed's main character and side characters gained Build, Face, Hair, Clothing, Marks and Bearing, from the Codex's one definition of a character card, so the Seed forms, the Blueprint's cast screen and the Codex all show them; every one is optional, and the Blueprint fills the blanks. The Look itself is a short portrait now. See the Harness Generation README.
- **2026-11-06 (the world on its one World card):** From SENSEI's Story Form.
  The World rules card gains Kind of world (`kindOfWorld`) and Who rules
  (`whoRules`), read first. World Identity keeps only the title; its World
  Type and World Order move onto the card and Opening Location is retired
  (the story opens at its first Place). A Seed or Blueprint saved before reads
  its old text onto the card's blank slots (`liftRetiredWorldText`, in
  normalizing and in `reconcileStorySeedBlueprint`), so nothing written is lost
  and no schema version changes. The Blueprint no longer writes
  `worldOverview`, `startingLocation` or `societyStructure`, and the "detail
  beside the creator's fact" machinery (`WORLD_FACT_DETAILS` and its review
  boxes) is gone. The chapter writer gets the world on the card, not as world
  facts, and no opening-situation text.
- **2026-11-02 (the Blueprint review test keeps its own timeout):** The Arc
  workspace test that drives the whole Blueprint review surface in one pass
  takes a timeout of its own, so a loaded machine does not read it as a
  failure. No behavior, storage, or schema changed.

- **2026-10-30 (Sparks in the Origin; sign-in when asked):** From SENSEI's header
  redesign. `CreationModal` takes `originSparks`: the host's Sparks button (formerly
  Dao Insights) sits at the end of the Origin heading (`SeedSectionFrame`
  `headerAction`, through `OriginSparksContext`), and a chosen spark fills this
  seed's Origin (`fillOriginFromSpark`, SEN's `applyStorySparkToSeed`) instead of
  planting a new one; where the seed started is kept. The Story Bank's spark shelf
  is now **Sparks**. `StoryAuthGate` takes `onClose`/`closeLabel` (a close button,
  Escape, focus kept inside) and `unavailableNote`, which shows the note and switches
  the provider buttons off while a host has no sign-in to connect.
- **2026-10-29 (the Library's look):** The app's Create and the Story Seed
  preview wrap the journey in `LibraryLook` (`look.css`): the step strip and
  footer are chrome, the form's glass panels outer panels and the live story card a
  nested card, all with the gold rim; fields, choice tiles and the creator's own
  glows keep their recipes, and the ambience layer yields to the shared artwork.
- **2026-10-28 (Original Reference removed):** With the owner's approval, the
  old production copy (`reference/`, the CreationModal replica) and its Original
  Reference and Compare panes were removed. The old intake contract went with it
  (`src/workshop/reference-support/story-seed/`, `shared/referenceIntake.ts`,
  `shared/dialect.ts`), and `shared/stubs.ts` lost its in-memory seed API
  (`createStorySeed` and the rest, `suggestTagsStub`, `getApiHeaders`).

- **2026-10-27 (actually mobile):** From SENSEI, on an iPhone: the character
  creator changed the navigation but not the pages, so every page was the
  same size and scrolled as far as before. Measured at 390×844, the first
  question started about two-thirds of the way down the screen and a page ran
  1.6 to 2.7 screens; Characters ran over 6. Now the frame above the
  questions is one short line each, Origin and ARC are walked part by part,
  and the World's lists are Codex cards with sheets, so most phone pages fit
  one screen. The character, faction and world-card forms moved to their own
  files (`CharacterFields`, `FactionFields`, `WorldCardFields`) so the Seed's
  pages and the Blueprint can share the card grids without a circular import.
- **2026-10-27 (ours, not Star Rail's; one card):** From SENSEI: the first
  pass copied Honkai: Star Rail's look too closely (gold relic tabs, orange
  portraits, purple strips). The layout of the information stays; the colours
  and headings are the Library's again, and every card is now the Codex's own
  card, shared from SEN (`codexCardParts.tsx`), so the Blueprint and the
  Codex show one card. The Back / Next footer now rests on the workspace bar
  by the bar's measured height (`PinnedFooter`), fixing a footer that floated
  over the page on iPhone.
- **2026-10-27 (the Blueprint as a character screen):** From SENSEI, after
  seeing the filled Blueprint scroll for about 22 phone screens: borrow Honkai:
  Star Rail's character screens. The Blueprint now has Story, Cast, World and
  Arcs pages; Cast and World show stat tables and relic-style tiles, and each
  card's fields open in a sheet. "Manifest Story" is now **Create Story**.
  The Blueprint after Chapter 1 (`NovelBlueprintEditor`) wears the same Cast
  screen and tiles, view-only where it must be. `BlueprintCollectionSections`
  and `BlueprintMainCharacterSection` are replaced and removed. Also: Story
  Bank opens straight from an open Blueprint. Pictures on the portrait and the
  tiles (Manifest, and Import for licensed art) are the next change.
- **2026-10-26 (Create wording, Fate Will Decide, one button size):** From
  SENSEI, after trying it on a phone. Core rule: a reader never learns that a
  model is involved, so a blank reads "Fate Will Decide", and the Chinese
  light-novel extrapolation line is gone (not every story is one). The
  creator's Manifest is now **Create** (step, heading, button). The phone bar
  leaves Sections out (`sectionsOnPhoneBar: false`, a new Library Shell
  workspace option); its labels wrap inside their own button instead of
  running together. Every button is one size: Back and Next/Create share
  equal fixed cells, and from 768px every bar destination (here and on Home's
  strip) has the same fixed width. The step strip is opaque so content never
  shows through it.
- **2026-10-26 (character-creator Seed; Blueprint inside the shell):** From
  SENSEI: Story Seed was the first page built here, before the shell, and was
  not mobile friendly. Rebuilt around the character-creator pattern (Baldur's
  Gate 3 / FFXIV): step strip, live story card, pinned Back / Next, Manifest as
  the confirm step. The two Manifest buttons became one. The World Blueprint
  no longer leaves the shell (it had no header, navigation or side padding);
  Blueprint is on the bar and the rail. Narrow-screen fixes: segmented choices
  wrap instead of truncating, Story Paths go three-up from 480px, side
  characters four-up only from 1536px. No field, label or rule changed. The
  Blueprint's own inner layout is the next change. The Workshop preview's
  scenario scripts now reach the shell's bar, so `blueprint-review` opens the
  Blueprint again.
- **2026-10-25 (Story Tag niches):** From SENSEI: "literally have a lit RPG
  parent tab that has those type game element tags. And we need to do that for
  a lot of different genres." The 15 genre paths are now tag **niches**
  (`shared/storyTagNiches.ts`, exported from `@seihouse/sen/story-seed`).
  Each niche holds every catalog tag that kind of story reaches for, and a
  tag can sit in several niches. Its core tags are the genre prior that
  `recommendStoryTags` used to read from `GENRE_TAGS`, so suggestions are
  unchanged. Browse all tags now offers three filters that stack:
  - a niche row that opens on the story's genre, or All tags for a custom genre;
  - multi-select family chips with counts;
  - search scoped to the niche and families, with *Search all tags* to widen it.
  Tags are grouped by family, and a tag's hover title names its niches. No
  tag was renamed or cut. The mapping is listed in
  `docs/research/story-tag-audit-2026-10-25.md`, section 9.
- **2026-10-25 (Story Tag audit, first pass):** From SENSEI. The catalog gains
  a base layer: a **Genre** family (action, adventure, comedy, drama, fantasy,
  horror, martial arts, mystery, psychological, romance, sci-fi, slice of life,
  supernatural, survival, thriller, tragedy) and a **Tone** family (bittersweet,
  cozy, dark, epic, grimdark, gritty, hopeful, lighthearted, slow life), plus
  missing staples (overpowered, weak-to-strong, hiding-strength, villain and
  clever protagonists, transmigration, gods & deities, reverse harem,
  formations & arrays, magic, modern knowledge uplift). True duplicates merge
  into one tag whose aliases keep the old wording. Tags that asked for the
  HARNESS's own jobs (continuity, memory, tracking, codex, colors, tone/pacing
  "control") are cut; Meta & Continuity becomes Mystery & Lore. Niche tags,
  such as the LitRPG point tags, stay for the tagging engine upgrade, which
  gives each genre its own parent. Premise suggestions now find action,
  adventure and horror, and an empty premise falls back to adventure and
  action. The proposal is `docs/research/story-tag-audit-2026-10-25.md`. Tags now reach
  the chapter writer as their own `storyTags` field, read as direction, never
  as declared canon.
- **2026-10-25 (Survival sparks; Pressure stays Immortal):** A Story Spark
  request may ask for `fateSurvival`; the spark carries `survival` and planting
  it turns Survival on. Sparks no longer carry a Pressure, so a planted seed
  keeps the Immortal default. `OriginGenrePicker` gains a `compact` form and a
  controlled `open` / `onOpenChange` for hosts with little room, and
  `onSelectPath`, called only when a path is tapped. While Define My Own Path is
  open its box keeps the writer's words even when they spell a path's name
  (it used to empty). Story Bank spark cards show Fate Survival.
- **2026-10-25 (a spark is a whole Origin; Story Bank shelves):** From SENSEI.
  A Story Spark now carries a title, novel tradition (Style) and Pressure
  beside its premise and genre, and `storySeedInputFromSpark` fills the whole
  Origin: Style, genre, title, premise, Pressure, and Story Tags from Story
  Seed's own `inferStoryTags`. Survival stays the writer's. The planted seed
  is marked `story.optional.startedFrom: 'story-spark'`, which survives saving
  and export. The Story Bank keeps three shelves, each card wearing its kind:
  World Blueprints (a seed with a Blueprint), Seeds in Progress, and Dao
  Sparks (a spark-planted seed with no Blueprint yet). A spark card offers only
  Grow this Spark and Export, and moves to World Blueprints once its world is
  manifested.
- **2026-10-25 (shared genre picker):** `OriginGenrePicker` is also Dao
  Insights' genre picker. Optional `idPrefix`, `required`, `emptyTitle`,
  `emptyHint` and `conjure` props serve that host; their defaults keep Story
  Seed's Origin page exactly as it was. `GENRE_PATH_SIGILS` is exported for
  surfaces that name a path.
- **2026-10-22 (the world at Chapter 0):** Phase B of
  [the World at Chapter 0 plan](../../../docs/plans/world-at-chapter-0.md), from
  SENSEI: "everything that's going to be on the Codex needs to be fillable
  inside the story seed first." The Seed now holds every slot of every Codex
  card kind, from their one definition (`WORLD_CARD_KINDS`, `@seihouse/sen/contracts`).
  The character and faction cards gained the slots they lacked (look, species,
  where they are, status, what they hold and know, goals, ties, what they
  belong to, voice; a faction's kind, emblem, seat, leader, standing and ties),
  and three new World sections hold the kinds that had no home: **Things**,
  **Places** and the **Bestiary**, with the world's own **Abilities** cards
  under Abilities and the laws and era joining the rank ladder under **World
  Rules** (the Power System section, renamed). One editor serves every card
  kind, written from its definition (`WorldCardFields`, `WorldCardsWorkspace`),
  so a new kind needs no new form, and the Blueprint review edits the same
  cards. The Blueprint's one call now fills every blank slot of the world
  (`GeneratedSeedSlots`, `fillBlankSeedSlots`), and its new words are on the
  Workshop's Writer Instructions page under *Before the story*. Every slot
  stays optional and no schema version changed: a seed saved before this reads
  as a world with blanks.

- **2026-10-18 (OAuth workspace):** Added Pages → Account → OAuth at
  `?preview=oauth`, rendering this feature's canonical `StoryAuthGate` through
  the Library package with local success/error simulation and replay. Story Seed
  and Profile authentication behavior is unchanged.

- **2026-10-13 (Navigation landscape):** Story Seed's rail and Sections drawer use
  the same host-supplied landscape as Home. Story Bank and Settings sit below it
  in the canonical Library footer, separated by its gold star divider. Search
  and the phone task bar keep both tools available; the compact section rows
  and profile-free layout are shared by the app and Workshop preview.

- **2026-10-13 (Section navigation):** Removed the author profile, group subtitles
  and tip cards from Story Seed's desktop rail and phone Sections drawer. Compact
  icon-and-label rows keep the Story/World hierarchy, required/completion markers
  and Library active treatment. Section guidance stays in the editor and Help;
  Story Bank, Settings and Back retain their existing actions. The app and Workshop
  use the same canonical Story Seed surface; historical references are unchanged.

- **2026-10-13 (Compact Origin and ARC):** By the owner's direction ("what would Apple do"), Origin and ARC show each choice as a compact row and keep long explanations one tap away. Pressure and every Fun Setting are one-line Low/Medium/High-style choices that show only the selected option's description (`SeedSegmented`); Survival is one switch row whose short line describes its current state; long field explanations sit behind an info toggle (`SeedNote`, both in `workspaces/SeedSectionFrame.tsx`), so no copy was removed. Tags keep your tags and suggestions visible and fold custom tags, search and families behind Browse all tags. Hard Pins appear one at a time (each written pin plus one empty slot, up to three). The section header is tighter. On a 390px phone Origin went from about 2,850px to 1,740px of content and ARC from about 2,330px to 1,780px. Order, ids, data and generation contracts are unchanged.
- **2026-10-12 (Story Sparks):** SEN gains Story Sparks (`shared/storySpark.ts`, `@seihouse/sen/story-seed`): a starting point for a blank Story Seed that is exactly a premise and a genre. `parseStorySparkRequest` reads a request for a chosen or invented genre, with the writer's own rough beginning (`idea`) and recent premises to avoid; `parseStorySpark` checks a writer's answer (a chosen genre always comes back as chosen); `storySeedInputFromSpark` plants only the premise and genre in an empty seed, which the host saves in its Story Bank like any draft. The Library dresses sparks as Dao Insights. `CreationModal` takes `initialSeedId` to open a saved seed for editing when Create opens (the app's `?page=create&seed=<id>`).
- **2026-10-12 (Manifesting):** While a Blueprint or story is made, Manifest says "Manifesting..." in Create and the Blueprint review, never "VERSA is drafting" or "VERSA is writing"; VERSA's mark still shows beside it. Manifest World Blueprint, Manifest Story and Save Draft wear the Library's night glass instead of gold.
- **2026-10-06 (The length saves as typed; a new length drops the look-ahead):** The owner's Sovereign Hive story started as 3 arcs although 10 was typed: the Blueprint review only saved a length on "Save length". The length box (`blueprint/BlueprintArcGoalsSection.tsx`) now saves a valid length to the Seed as it is typed, with no save step; a length across the one-arc line is still only offered Regenerate. The hidden look-ahead was written for one length, so a changed length now drops it rather than keeping its lines that still fit: `mirrorSeedIntoBlueprint` drops it when the Seed's length differs from the Blueprint's, and `normalizeWorldBlueprint` when a saved Blueprint's length differs from its Seed's. The next arcs are then planned from where the story is.
- **2026-10-04 (Story Length 10 to 40 arcs; the Blueprint uses the chapter model):** By the owner's decision a story runs 10 to 40 arcs (`STORY_LENGTH_ARCS`, 300 to 1,200 chapters); Blueprints had been suggesting 3 to 5 arcs, about 100 chapters. The ARC page's Story Length and the Blueprint review's length accept 10 to 40, and generating a Blueprint or beginning a story needs a length in range (`validateStorySeedInput`, `validateRequestedArcCount`, `validateBlueprintArcPlan`; `describeStoryLengthProblem` names it). Everything saved before still loads as it is, up to `MAX_ROADMAP_ARCS` (100): an older Seed or Blueprint below 10 arcs opens the Blueprint review with the reason (from the review or a Story Bank card), and saving a length in range there needs no model call, except for an older Blueprint planned as one arc (`arcOneScope: 'whole-story'`): its Arc 1 is the whole story, so the review asks to regenerate it. The Blueprint model is asked for 10 to 40 arcs; a suggestion outside the range is kept inside it rather than costing the Blueprint, without the look-ahead written for the model's own length, and the creator's own length is never adjusted. The one-arc instructions are gone from the Blueprint prompt: Arc 1 is always the opening. **The Blueprint is written by the chapter model:** until now it always used the server's Blueprint model (Gemini 3.1 Flash Lite, called through Google, so it never showed on OpenRouter), whatever the Model Router chose. The request now carries the chapter model the reader chose and its reasoning level (`requestWorldBlueprint(..., model)`; the app sends the model its chapters are written with, the Workshop the saved Router choice); the server checks it against the chapter models and writes the Blueprint with it. A request without one keeps the server's Blueprint model. The Model Router lists the Story Seed Blueprint as following the Router. Since the chosen model may write more slowly than the server's, a Blueprint now has a chapter's deadline: 170 seconds (`STORY_SEED_BLUEPRINT_TIMEOUT_MS`, at most 170,000; the route runs up to 180 seconds and the browser waits 190). A Blueprint stopped at it says the model was still writing and suggests a lower reasoning level or a faster model, and the server logs one line per Blueprint naming the model that wrote it and how long it took.
- **2026-10-03 (Arcs of 30 chapters):** Every arc is 30 chapters (`ARC_LENGTH`), the standard size the product prices and sells by, so Story Length's line now counts 30 chapters an arc (10 arcs are 300 chapters) and the Blueprint plans Arc 1's goals within 30. A Blueprint saved with a 100-chapter Arc 1 plans Arc 1 again.
- **2026-10-01 (Story Length):** The ARC page asks for the story's length right after the Destined Ending: **Story Length (arcs)**, a whole number from 1 to 100 arcs of 100 chapters, with a line showing the chapter count and which arc reaches the ending. It is a new optional Seed field, `story.optional.arcCount`, owned by the Seed like every value the Seed has a field for. The Blueprint is generated for exactly that length (the server reads it from the Seed; the request no longer carries a separate `arcCount`, and one sent beside the Seed is refused), and the Blueprint's `estimatedArcs` mirrors it. Left blank, the Blueprint suggests a length, which stays the Blueprint's: a blank Story Length is never filled from it. The Blueprint review's Story length control now writes the Seed's Story Length, so the two can never disagree, and the ARC page's own field is hidden there. Because a one-arc story's Arc 1 is planned as the whole story, the Blueprint now records what Arc 1 was planned as (`arcOneScope`, taken from the answer's own length; older Blueprints take it from their saved length). A Story Length changed across the one-arc line after the Blueprint was generated is never destructive: the Manifest gate names the problem, the review offers "Regenerate with N arcs" or changing the length back, and a Story Bank Manifest Novel opens the review with the reason instead of failing. Older saved Seeds have no Story Length and load unchanged; no storage version change.
- **2026-10-01 (World Blueprint: Arc 1 only, every slot filled):** Following SENSEI's direction in `NOVEL_EXPANDED.md` ("The World Blueprint"), the Blueprint now plans and shows **Arc 1 only**, plus the story's length (`estimatedArcs`, 1–100 arcs of 100 chapters). Each later arc is planned by the HARNESS when it begins and appears in the Reader's World Blueprint page for review before its first chapter. The model also writes a hidden look-ahead (`arcLookahead`, at most two `{arcNumber, direction}` lines for the arcs after Arc 1) that only the arc planner reads; it travels with exported files, is trimmed to the length on every length change, and never appears on a screen or in the copied Markdown. The review's arc section (`blueprint/BlueprintArcGoalsSection.tsx`, formerly `BlueprintArcRoadmapSection`) shows Arc 1 and "Story length (arcs)"; saving a new length needs no model call except when it crosses the one-arc line, where only Regenerate (with confirmation) is offered. **Add arcs is removed** everywhere (the `extend-arc-roadmap` operation, its prompt, client call and "Blueprint Add Arcs" Model Router consumer). `validateBlueprintArcPlan` replaces `validateBlueprintArcRoadmap` as the Manifest gate; a draft never invents Arc 1 from the Seed's Active Arc Goal. Older Blueprints that planned every arc load as Arc 1 plus a look-ahead from Arcs 2–3, and a malformed saved plan is dropped, never thrown, so no saved Seed is lost; no Story Seed storage version change. **Seed slots:** the Blueprint answer now carries structured `characters` (up to 8) and `factions` (up to 5), the main character's extra slots, `abilities`, `powerSystem` and `mainOpposition`. `finalizeGeneratedWorldBlueprint` returns them as a response-only `generatedSeedSlots`, and CreationModal applies `fillBlankSeedSlots` before reconciling: it fills only blank slots (including blanks on the creator's own cards, matched by name, alias or title), never changes the creator's words, never writes aliases or Hard Pins, and respects the shared caps (`SEED_CHARACTER_LIMIT`, `SEED_FACTION_LIMIT`). The fill never reaches storage or exports on its own. "Creator profile" reads "Biography" because the model may now write it.
- **2026-09-27:** Story Seed runs in the Library Shell's workspace mode. `StorySeedWorkspaceChrome` describes its sections, Story Bank and Settings tools and Back in a `LibraryWorkspaceDefinition`, and `LibraryNavigation` draws the bottom task bar (in the global strip's place and style), the Sections drawer and the desktop rail; Story Seed's own navigation system is gone. The bar's entries, drawer, rail, Settings sheet, Help, Save Draft and Manifest are unchanged. The header now carries the Celestial Library emblem and its logo returns to Library Home through `onNavigateHome`. The section heading wrapper `workspaces/WorkspaceShell` is now `workspaces/SeedSectionFrame` and the `seed-workspace-shell` style scope is `seed-field-scope`, so neither reads as a page shell.
- **2026-09-26 (Story Settings):** Settings now holds Story Language and Reading Mode, the two reader-experience choices a new story starts with. Story Language is the existing Original Language control, moved from the Blueprint Review (same saved record value; the review keeps a read-only confirmation beside Manifest, with the Reading Mode). Reading Mode is a new optional seed field, `story.optional.chapterWritingStyle`, with production's four values; absent reads as Standard, so older saved seeds load unchanged with no storage version change. A genuinely new seed takes the host account's defaults (`accountDefaultLanguage`, `accountDefaultChapterWritingStyle`), stops following them once it is saved, opened or imported or the author picks, and a saved seed always keeps its own. Reading Mode is a Story Setting, not world content: `buildBlueprintGenerationPayload` (and, until 2026-10-01, the Add arcs payload) leave it out of every Blueprint request, while the story-start payload carries it to the story. The Workshop preview has no account profile, so it passes no defaults (English, Standard), as before.
- **2026-09-25 (Fate Phase 2):** Survival is now only its switch, and it means what it says: the reader directs every chapter and the Destined Ending is not guaranteed; off, fate chooses each chapter's path unless the reader steps in, and the Destined Ending stays the story's guaranteed direction (never a forced deadline). The Origin Survival copy says so, and that the mode is fixed once the novel begins; Pressure's copy now describes the automatic chapter rhythm it shapes. Removed with the retired Survival design: the Fate Visibility setting (`StorySeedFateSurvivalSettings.visibility`), the Blueprint's `majorMysteries` and `unresolvedPlotThreads` (generation instruction, response schema, the Blueprint review's "Fate Survival" panel, the copied Markdown section, and the HARNESS handoff). Older saved Seeds and Blueprints still load; those retired fields are simply not read back. The locked references keep their frozen shapes through `referenceIntake.ts`. The Help menu's Fate Survival, Mind Palace and Alter Fate lines describe the new model; their earlier recordings described the retired design, so those three topics play no audio until new lines are recorded, and the Fate Event topic is retired.
- **2026-09-25 (Blueprint cleanup):** A focused cleanup of Blueprint generation, not a redesign. **Instructions:** each rule is stated once. Removed: the second statements of author authority, Fate Survival containment, and "return JSON"; the impossible "logline when the creator left it open" condition (the Seed has no logline; the logline itself stays); the Hard Pin instruction for output the Blueprint has no field for; the internal labels "CAPA skills", "HARNESS", "the server will enforce", and "for compatibility"; and the 18-genre fluency list. In its place the model's identity is the anchor: it is an Eastern fantasy author who interprets the Seed's genre, tags, and storytelling tradition through that frame, as adaptable lenses rather than mandatory tropes, and never fills open space with Western fantasy defaults unless the Seed asks for them (the Add arcs prompt shares the identity). Every output field, the strict schema and validation, author authority, Make It Work, cast preservation, the Destined Ending, the arc roadmap, and Fate Survival behavior are unchanged, and so is the chapter-writing prompt. **World detail:** where the author wrote the world, opening location, or society, the model is asked for compatible added detail in that field; `finalizeGeneratedWorldBlueprint` keeps the author's wording as the fact and stores the detail in the new optional Blueprint fields `worldOverviewDetail`, `startingLocationDetail`, and `societyStructureDetail` (see `WORLD_FACT_DETAILS`). `detailBeyondAuthoredFact` removes sentences that only restate the fact, and the HARNESS handoff sends each detail once beside its fact (`World detail`, `Society detail`, and the opening detail on its own line). The review shows each detail, editable, under its fact. Each detail is bound to the author's wording it was written for (`worldOverviewDetailBasis`, `startingLocationDetailBasis`, `societyStructureDetailBasis`; case, spacing, and punctuation aside): while the fact is cleared, the detail is hidden, and while it reads differently, the review marks the detail as written for an earlier version of the line, with a one-click Keep as is. In both cases chapter generation and the copied Markdown skip it. Keeping or editing the detail reviews it against the line as it reads now. The Blueprint keeps the detail throughout, so it is used again if the same wording returns. Previously the model's detail was discarded whenever the author had written the fact. **Cast:** generated characters and factions are matched to the author's by name, alias, or a title before a multi-word name, never by words in their descriptions, and repeated generated entries are dropped. Previously any addition that mentioned an author's character or faction (for example "Elder Qin's last disciple") was discarded. The arc limit is unchanged: the detail reuses fields the model already writes. Saved Blueprints load unchanged; older ones simply have no detail fields. No storage version change.
- **2026-09-25:** (Superseded 2026-10-01: Add arcs is removed; the Blueprint plans Arc 1 and the story length.) The arc count is editable again, in the Blueprint review's Arc Roadmap section, with two ways to reach a new length. **Add arcs** asks the Blueprint model for only the new arcs (the `extend-arc-roadmap` operation on `/api/generate-blueprint`, registered in the Model Router as "Blueprint Add Arcs"): the saved roadmap travels as context, and `insertArcsBeforeFinal` places the new arcs before the final arc, so every saved arc keeps its goals and the last arc still reaches the Destined Ending. A one-arc roadmap has no such place and is lengthened by regenerating. **Regenerate** replaces the whole Blueprint (after a confirmation) at the chosen count (`BlueprintGenerationPayload.arcCount`, sent to the model as an exact length); it also gives pre-roadmap Blueprints a one-click path to a complete roadmap. A chosen count the output budget cannot hold is refused before any model call, never cut short. One Add arcs call can add up to 30 arcs at the default 8,192 output tokens, so a roadmap can grow past the 14-arc single-generation limit in steps. The lengthened or regenerated Blueprint is saved to the seed record like a generated one. A started novel's Blueprint tab shows its planned length as fixed. No Story Seed storage version change.
- **2026-09-24:** (Superseded 2026-10-01: the Blueprint plans Arc 1 only; later arcs are planned as they begin.) Blueprint creation now plans the whole route. When the Blueprint establishes the Destined Ending and arc count it also returns `arcPlans`, one goal plan per arc (1–5 sequential goals, allocations summing to 100 chapters), ending with the final arc reaching the Destined Ending; the Seed's Active Arc Goal, when authored, is Arc 1's first goal. The review adds an Arc Roadmap section that reuses `ArcPlanView` for every arc, shows the arc count read-only, and gates Manifest on a complete roadmap (`validateBlueprintArcRoadmap`). Blueprints saved with the older single `arcPlan` still load as a one-arc roadmap and must be regenerated before Manifest. The Blueprint output budget bounds the arc count (`blueprintRoadmapArcLimit`), and a cut-off or short roadmap fails loudly with the reason rather than being shortened. `NovelBlueprintEditor` reuses the review sections to reopen a started novel's own Blueprint from its Library page; the Destined Ending, arc count and Origin are fixed there. No Story Seed storage version change.
- **2026-09-23:** Blueprint review now saves to the Seed. The Seed owns every value it has a field for, and `reconcileStorySeedBlueprint` is the one boundary for every stored, imported, generated, saved, started, or exported Seed + Blueprint pair: Blueprint values the Seed can hold (world identity, ending, initial goal, main-character name/age/appearance/personality, and every side character and faction) are copied into the Seed, then `mirrorSeedIntoBlueprint` rewrites the Blueprint's copies from the Seed. The review edits those values through the Seed's own editors (`MainCharacterFields`, `AdditionalCharactersEditor`, `FactionsEditor`, `AbilitiesFields`, `PowerSystemFields`, extracted from the World workspaces), and CreationModal keeps the live Blueprint mirrored on every Seed edit so a removed or cleared value can never come back. The Blueprint keeps only its own prose (Generated Background, Power System Outline, style bible, arc estimate, mysteries, threads), and `finalizeGeneratedWorldBlueprint` no longer copies Seed details into that prose. The main character gains optional Seed `age` and `appearance` fields.
- **2026-09-23:** Completed the Story Seed ↔ HARNESS verification. Values the Seed and the Blueprint review both edit (World Type/World Overview, Opening Location, World Order, main-character name and personality, Destined Ending) now have one owner: an authored Seed value is authoritative in `normalizeWorldBlueprint`, and Blueprint review edits write through to the Seed, so a reviewed edit is never dropped and a stale Blueprint copy never wins. `resolveStorySeedWorldCanon` resolves the Seed and its reviewed Blueprint into one value per world concept for the HARNESS handoff. Blueprint generation no longer routes its result through the old Chapter Generation adapter, and its prompt no longer asks for an "overall direction".
- **2026-09-23:** Retired the equipped Relic title from the section drawer's profile block: standalone reward titles no longer exist, so the block now reads "Creating as" with the signed-in author's display name ("Author" without one, "Guest author" in a guest workspace). `StoryCreationSnapshot` no longer carries `routingConfig`, which nothing in Story Seed read after that. The locked reference and the captured Library shell keep production's relic title.
- **2026-09-16:** Froze each new Story Seed's resolved Original Language on its first successful save so later account-default changes cannot alter that saved seed.
- **2026-09-15:** Added the centralized weighted Arc 1 plan in ARC and the DEV start handoff to HARNESS. Story Seed now resets stale development records for its current schema instead of retaining removed long-term-goal data.

- **2026-09-11:** Reused the canonical SEN marks in exact matching Story Seed fields and Blueprint sections, including Characters, ARC, World Identity, Abilities, Power System, Story Bank, Help, and Search. Origin intentionally retains its existing quill, and non-equivalent Blueprint/document controls remain unchanged.

- **2026-09-11:** Applied the supplied SEN Manifesting mark to Story Seed's
  existing World Blueprint, Story, and Novel creation actions. Eligibility,
  loading indicators, VERSA substitution, callbacks, and generation contracts
  remain unchanged.
- **2026-09-11:** Replaced Story Seed's matching navigation, workspace, style, faction, and Story Bank marks with the supplied official SEN Story Seed SVG set. The existing section model remains the single source for desktop rail and mobile drawer icons; style selection, Story Bank actions, seed state, saving, Help, Blueprint generation, and locked reference replica remain unchanged.
- **2026-09-11:** Added the supplied SEN Characters mark to the Characters section and the supplied Discovery/World mark to the World family in the same section model. Global SEN Settings and Profile marks now render in Story Seed's existing settings and creator metadata controls; no generation or Blueprint data changed.

- **2026-09-09 regression fix:** Removed the second header. The shared action toolbar that sat directly beneath the top header is gone; Save Draft, Manifest and the small save/generation status are now a compact page-owned action row at the top of Story Seed's content, above the form. It is ordinary content — no banner landmark, no sticky row, no surface of its own. Every callback, eligibility rule, disabled reason, loading indicator and saved feedback is unchanged. Settings and Story Bank moved into Story Seed's own navigation (the desktop rail, the section drawer, the bottom controls and Search); Help keeps the header's `?` control.

- **2026-09-09:** Adopted the shared top navigation, universal Help entry and Search for existing destinations/actions. Existing Help content, page commands, forms and bottom navigation are unchanged.

- **2026-09-08:** Made the existing cinematic auth gate host-driven without changing its Story
  Seed presentation. The Cultivator Cave now uses the same provider UI as its complete signed-out
  surface through an injected authentication callback; Story Seed's mock login remains the default.
- **2026-09-06:** Audited and unified Story Tag recommendations. The Suggested
  Tags row previously ignored premise and genre; the premise button used a
  first-match mechanics-heavy list; empty-tag generation used a third,
  genre-first vocabulary. All three now rank the full shared catalog by
  premise phrases, aliases, and focused language cues, with genre as a weak
  prior and Style as a tie-breaker. Relevant families share recommendation
  space, including mood, setting, romance, and continuity. Selected tags are
  excluded from new suggestions; manual tags, catalog labels/colors, seed
  persistence, and the locked Reference remain unchanged. No model call or
  new backend is required. Matching remains lexical: complex implication and
  negation are not semantic understanding, and sparse premises yield fewer
  options instead of unrelated filler. Transfer the shared catalog and
  inference module alongside the updated Origin components.

- **2026-08-23:** Routed the visible Fate Survival taxonomy in the locked
  Story Seed Reference pane through the shared Reader **Color Codes** registry.
  Its ten original Fate meanings remain intact while the active accessibility
  palette now repaints it with the Reader and Codex; Story Seed intake,
  persistence, and generation behavior remain unchanged.
- **2026-08-21:** Published the Development creation workspace, Story Bank,
  Blueprint review, supporting UI, repository port, serialization, and
  canonical Creator / Story / World contracts through
  `@seihouse/sen/story-seed`. The Workshop Development pane now consumes that
  package entry; preview fixtures, mock-state controls, the locked Reference,
  and the server-side Blueprint implementation remain outside the entry.
- **2026-08-21:** Stacked the Mature Audiences row on phones to match Fate
  Survival: the Rated 18+ pill now rests at content width below its
  description instead of competing with wrapped text. Anchored both Settings
  toggle knobs with an explicit left inset — the unanchored knob previously
  derived its start position from inherited text alignment, resting
  flush-right when off and sliding past the pill's right edge when on; it now
  settles with a symmetric 2px inset in both states.
- **2026-08-21:** Kept the mobile Fate Survival master toggle from stretching
  edge to edge. The Settings header retains its stacked phone layout, but the
  switch pill now shrinks to content width below the description instead of
  dominating the section. Desktop presentation and the shared 2.75rem
  coarse-pointer touch floor are unchanged.
- **2026-08-21:** Reworked the mobile Settings sheet so expanded Fate Survival
  content no longer clips invisibly. The header and Save Draft action are now
  pinned sheet chrome while only the settings body scrolls, the oversized top
  reservation and bottom dead-zone padding were corrected to real header and
  safe-area sizes, and the native scrollbar was replaced with a bottom edge
  fade that lifts once the scroll end is reached.
- **2026-08-18:** Raised Story Seed helper and status copy to a WCAG AA
  contrast floor, strengthened placeholder legibility, announced the missing
  requirements on the disabled Manifest action, and moved automatic tag
  suggestions into their own row below the premise field. Complete mobile
  intake now also exposes Manifest as a fifth bottom-navigation action, while
  the locked Reference replica and generation contracts remain unchanged.
- **2026-08-18:** Followed up on accessibility and refresh-state hardening.
  Custom radio controls now follow the standard single-Tab-stop and arrow-key
  pattern, Help traps and restores keyboard focus, Blueprint copy feedback is
  announced, and Story Bank keeps already-loaded records visible while a new
  owner refreshes. The Workshop store also preserves selector equality so
  unrelated preview state no longer redraws the Creation flow.
- **2026-08-18:** Hardened the finalized Story Seed shell for keyboard and
  mobile use. Desktop Settings now contains focus and restores it to its
  trigger, Premise preserves native Tab navigation, and the mobile dock shows
  four labeled, functional destinations without the unwired Profile placeholder.
  The locked Reference replica and Story Seed data/generation contracts remain unchanged.
- **2026-08-17:** Moved Story Seed's Workshop-only page shortcuts, deterministic scenario states, and Development access token into the shared responsive `FeatureWorkspace` Workshop Controls menu. The menu still drives the real Origin, Blueprint, Story Bank, and auth surfaces through their existing controls; product navigation and generation contracts were not changed.
- **2026-08-10:** Replaced the Development preview's mock World Blueprint
  callback with protected server-side Gemini generation based on the complete
  canonical Story Seed. Reused the proven Light-Novels Blueprint completion
  behavior, added a creator-authority merge and strict completeness checks,
  retained the editable review and paired export, and proved the exported file
  passes Chapter Generation's strict intake without fixture fallback.
- **2026-08-08:** Expanded Help into the shared 20-topic Library guidance
  system while keeping Story Seed topics prioritized in its creation flow.
  Applied the finalized main-tip and Library Lines audio contracts, preserved
  written-only quick tips and search coverage, and made modal closure an
  unconditional audio stop/reset boundary. Restricted hover activation to
  fine-pointer devices so touch accordions expand and collapse reliably.
- **2026-08-07:** Completed the dedicated measured optimization pass over the
  finalized foundation. Deferred Workshop previews and secondary Story Seed
  experiences, removed eager Story Bank reads and heavyweight remote auth
  imagery, isolated Origin tags and Blueprint dossier sections from unrelated
  renders, stabilized navigation callbacks and comparisons, hardened audio and
  timer cleanup, and reduced coarse-pointer blur/shadow/animation work. The
  visual, naming, state, persistence, generation, and accessibility contracts
  remain unchanged.
- **2026-08-07:** Refactored the finalized feature without changing its UI or
  generation contract. Removed the obsolete separate Story Settings preview,
  six superseded standalone seed workspaces, stale versioned preview records,
  dead constants/imports, and hidden legacy navigation records. Consolidated
  Settings, Story Bank loading ownership, desktop/mobile shell ownership,
  Origin responsibilities, Blueprint dossier primitives/collections/copy
  formatting, repository reset behavior, and error-state previews. Story Bank
  remained the finalized saved-seed home. Review follow-up aligned dialog/radio
  semantics, mobile focus containment, persistence failure reporting, malformed
  record rejection, and canonical Origin completion without changing the
  finalized presentation.
- **2026-08-07:** Finalized Story Bank, its actions, import/export ownership,
  manifested status, mobile navigation placement, and Library dossier skin.
- **2026-08-06:** Finalized the editable World Blueprint hierarchy and Library
  dossier presentation, Origin provenance, title synchronization, optional
  sibling persistence, copy/export coverage, and Blueprint reopening.
- **2026-08-06:** Standardized Manifest language and the shared Library shell;
  hardened Help audio lifecycle and translated audio routing.
- **2026-08-05:** Finalized Story Seed Settings placement, mature-audience
  metadata, Fate Survival controls, Help guidance, navigation drawer, and the
  compact ARC story-sauce controls.
- **2026-08-04:** Consolidated Story Title into Origin, compacted Origin/ARC,
  and preserved the Creator / Story / World state contract.
- **2026-08-03:** Added canonical schema, validation, tag inference,
  serialization, repository port, Workshop persistence, and generation
  boundaries while retaining compatibility imports.
- **2026-08-02:** Corrected the creation hierarchy around Origin, ARC, World,
  and Settings without changing the locked reference replica.
- **2026-08-01:** Created the production replica and initial development fork.

### 2026-09-06 — Library UI ownership migration

Reusable presentation now comes from the canonical Library UI package. Portable SEN surfaces resolve presentation through the host provider; the first-party Workshop supplies LibraryPresentationProvider. Domain, generation, persistence, media, and locked reference sources are unchanged.

## Shared App Header and shell — 2026-09-09

`StorySeedWorkspaceChrome` now composes the canonical `SEIAppHeader` and `SEIAppShell` through the shared `WorkspaceHeader` / `WorkspaceShell` adapters. The Library plaque keeps the identity in its compact App Header presentation. Save Draft, Settings, Story Bank, Help, Manifest, their eligibility, disabled reasons, loading indicator and preload intent are unchanged, though as of the 2026-09-09 regression fix Save Draft, Manifest and the status live in the page's own action row and Settings and Story Bank live in the workspace navigation, so the header carries no command toolbar of its own.

The section rail moved out of the creation panel's `18rem` column into the shell's shared 14rem sidebar, so the two-panel workspace is a single column that fills the remaining width and the rail matches the Cave's. The rail appears only from 1024px, the width the drawer and bottom controls already handed over at. The `StorySeedHeader` and `StorySeedMobileNavigation` compatibility exports still delegate to this adapter and add no layout of their own. Schema, storage, Help, generation and Blueprint review keep their existing owners.

## Development shell integration — 2026-09-08

Integrated WorkspaceHeader through StorySeedWorkspaceChrome, one feature-owned section definition for desktop/mobile navigation, shared bottom controls and Settings sheet. Existing schema, eligibility, storage, Help and generation/review owners are preserved; public header/navigation exports remain compatible. See [shared contracts](../../../docs/guides/library-header-family.md). Locked references and source-comparison dates are unchanged.


## 2026-09-09 navigation polish

Bottom navigation is Sections, Story Bank, Settings, Back. Back uses the official SEN Exit icon and the required `onNavigateHome` host callback. The Workshop supplies the existing `navigateLibraryPreview` adapter with the canonical Home destination (home/featured). On transfer, supply Light Novels' explicit Home router action to CreationModal and the standalone header/mobile adapters; do not supply history.back or a Workshop URL. Manifest remains in the page action row with unchanged eligibility and callbacks. Help remains in the top header with its unchanged icon. No state, draft or schema changes.

## 2026-09-11 official exit correction

Replaced the Story Seed mobile Back control's Celestial Library emblem with the canonical source-owned SEN Exit icon. Its explicit host `onNavigateHome` behavior, label, ordering, breakpoint, and navigation state remain unchanged. The locked reference replica and source-comparison date are unchanged.


## 2026-09-09 production sheet viewport fix

Fixed the shared Settings/Search sheet shifting half its width off-screen in production builds. CSS optimization lowered the mobile `translate: none` reset to `transform`, leaving the canonical dialog centering translation active. WorkspaceSheet now resets the original translation through responsive utilities, while desktop centering, dialog focus/scroll behavior and Settings state remain unchanged. Verify the production output with `node scripts/verifyWorkspaceSheet.browser.mjs` after `npm run build` and `npm run preview -- --port 4173`; dev-server-only testing does not catch this regression.

## 2026-09-20 - Origin and Fate Survival routing

Origin reuses `world.optional.worldIdentity.title`, `story.required.premise`,
and `story.optional.fateSurvival`; no Story Seed storage shape changed.
Pressure remains independent of the Survival switch and retains the existing
three tiers and HARNESS rhythm math. Survival retains its visibility setting.
(Superseded 2026-09-25: Survival is only its switch; see the history above.)

Blueprint `majorMysteries` and `unresolvedPlotThreads` were Fate Survival proposals
(retired 2026-09-25 with the old Survival design).
Review and portable export retain their entries while Survival is off; new Blueprint
generation accepts empty arrays and requests them when off. When on, the model may
create entries for Fate Survival only. The Story Seed-to-HARNESS handoff stores them
in the typed Foundation Fate Survival field; the packet includes that field only
while enabled, in one labeled section separate from canon and character knowledge.
The complete Fate settings, mystery arrays, and Destined Ending no longer enter
`intendedDirection`. Pressure and Destined Ending each use their dedicated section.
Official Chinese, Japanese, and Korean Style package mapping is unchanged.

This changes the HARNESS Foundation/packet shape: schema 17 resets stale Development
HARNESS workspaces through the existing repository boundary. Story Seed/Blueprint
records are unaffected. Transfer requires the Origin controls and related editor
files, Blueprint response/prompt changes, neutral HARNESS contract/normalization/
packet/presentation changes, and the host's equivalent of `storySeedHandoff.ts`.
No production repository, locked Reference, rhythm math, CAPA, media, or Fate Survival
gameplay implementation was changed.

### 2026-09-20 — Arc destination and initial direction

Arc now collects Destined Ending, Hard Pins, Active Arc Goal, and Fun Settings.
The initial goal uses the existing ArcGoal contract and its 100-chapter single-goal
Arc 1 deadline. Blueprint generation suggests only one goal when it is blank;
authored pins are never model-generated. Blueprint review edits the same seed
values. Full Blueprint/HARNESS Arc Plan infrastructure remains available outside
Story Seed.

The sole Story Seed → HARNESS adapter initializes the story's existing Hard Pin
authority (maximum three). Ending and pins reach their dedicated section once;
the model-facing Active Arc Goal section includes only the current goal and its
deadline, not the full plan. Fun Settings enter Current Story Information only,
subordinate to ending, pins, current goal, canon, and CAPA. Make It Work remains
permanent author guidance and Main Opposition enters world facts. Retired Story
Direction, First Major Conflict, and seed Arc Plan inputs are discarded.

Fate Pressure/Survival gating, official Style selection, and Original Language
are unchanged. Retry/replay preserve the original frozen direction and goal.
Seed schema 5 and HARNESS schema 18 reset stale Development records with the
existing reset policy. No runtime aliases, dual reads, or migrations were added.
The Library Shell active capture now receives the existing Story Creation
provider. Historical captures are untouched; their compile-time support and
preview-only fixture stay outside the package graph and active data paths.

Verification: `scripts/verifyStorySeedArc.browser.mjs` exercises the canonical
preview at 390 and 1440 pixels, complete navigation, Arc/World edits, save/reload,
Blueprint review/export, and the active capture route. Focused tests cover the
schema, Blueprint provider boundary, persistence, and frozen HARNESS handoff.

## 2026-11-02 — Story Seed mobile space and completion

Replaced the stacked creator/workspace bars with one compact bar using the
Library Shell's optional action slot, moved the mobile live card into More,
and removed the superseded square Save button. World now precedes ARC; Fun
Settings belongs to Origin and the Blueprint's Story page. Parent and child
checks include saved confirmations of defaults and intentional blanks.

`verifyStorySeedUi.browser.mjs` checks the app and Workshop at 320, 390, 430,
768, 1280 and 1440px, menu/sheet focus, short viewports, long titles and saved progress
without generation calls. The app and preview use the same package surface;
Workshop scenarios use their isolated fixture/local storage, not app storage.

## 2026-11-03 — Restore the Library navigation

Removed the combined Back/Next/More bar after owner review. Restored the existing
Library navigation and placed the compact step actions in the form rather than
in another fixed bar. Completion, authoring order, Fun Settings and the mobile
preview changes remain. Save Draft and Story Preview use the Sections drawer.

## 2026-11-03 — Put the form before page decoration

Consolidated the desktop/tablet title, status and Save Draft into one compact row,
removed the repeated tagline and section breadcrumb, and kept the numbered steps
on one line. The live summary now opens from Story Preview at every width instead
of occupying the form column. Section titles retain their Library typography and
guidance at a smaller scale. Phone navigation and inline Back/Next are unchanged.
The app and Workshop share this surface; browser checks include 1024px and assert
that the first choices fit fully in the upper half of the viewport.

- **2026-11-13:** Blueprint Cast gains saved character portraits through the existing Codex image service; those images carry into a created novel and serve as cover references.
- **2026-11-14:** Fate Will Decide stays before generation. Once a World Blueprint exists (its Review and the view-only Blueprint after Chapter 1), a character, world card or biography slot the Blueprint left blank stays blank instead of reading Fate Will Decide. The Seed's live card and the Create step keep it, since there it still describes what generation will do.
- **2026-11-16:** Blueprint instructions and response order complete the principal cast and main opposition from the Origin before generating the Destined Ending and arc plan. The chosen style, premise, genre and tags shape the cast as Chapter 1 opens, without scheduling appearances. Length guidance gives approximate 10/20/30-arc scales. The call count, card limits and saved data shape are unchanged.

## 2026-11-20 — Docked footer and current UI kit

On phones and tablets the creator's and the Blueprint's Back/Next footer is pinned
again, resting on the workspace bar as `PinnedFooter` intends; a later rule had
returned it to the end of the form, so it floated mid-screen in a box short of the
screen edges. The footer and the bar now read as one edge-to-edge dock, and the
music note rises above both. Buttons and the bar come from `@seihouse/ui/sen`, the
UI kit's current Library skin, which replaced the retired `@seihouse/library-ui`.

## 2026-11-20 — Genre shelves

Story Paths are 52 genres on eight shelves (Martial, Fantasy, System, Modern,
Horror, Political, Sci-fi, Discipline), each with a one-line definition and its
own starter tags. A shelf only helps a creator find a genre; it is never saved,
and style, genre and tags stay independent. Devices that ride on any genre
(regression, reincarnation, transmigration, rebirth of the strong, villain
protagonist, cozy, slow life) are tags. The saved genre is its plain name, so a
story saved with a retired name keeps it as its own genre.

## 2026-11-21 — Tag engine; Tags are required

The creator always chooses their own tags; the app only suggests (SENSEI). The
three required items are Style (with its genre), Synopsis and Tags. Nothing
fills an empty tag set any more: `applyInferredStoryTags` and the word-matching
`storyTagInference` are gone, a seed without tags is not ready, and Fate reads
as answered from the start because Immortal is its default.

Suggestions come from the Story Tag engine (`shared/storyTagEngine.ts`), built
on the Meaning Engine (`src/components/meaning-engine/`). Every tag has a
one-line meaning (`storyTagMeanings.ts`) with a stored fingerprint
(`storyTagFingerprints.json`, rebuilt by `npm run build:tag-fingerprints`). The
host fingerprints the synopsis once after the creator pauses typing
(`/api/meaning-fingerprint`), and the engine blends fit to the synopsis, the
genre's starter tags, the company of tags already picked, and spread: it never
offers two tags that say the same thing. More gives a fresh batch. Without a
model key it suggests from the genre and the words of the synopsis.

Catalog: six duplicates merged into their twins (kept as aliases) and sixteen
core tags added (cultivation, harem, boys love, girls love, immortals, dungeons,
dragons, monsters, demons, vampires, zombies, military, medicine, CEO, showbiz,
e-sports).

## 2026-11-22 — Tags built for a phone; sparks planted by meaning

The Tags part holds only what a thumb needs: the creator's tags, one search box,
and the engine's suggestions, all visible at once (`OriginTagEditor`). The box
finds a tag by name or alias, by a genre's name (its starter tags), or by what the
creator describes ("enemies who fall in love" finds "enemies to lovers",
`searchStoryTags`), and adds their own wording as a tag. Every other tag waits in a
full-height sheet: one row of groups to swipe (the story's genre, all tags, each
family), one list that scrolls, and the count with Done pinned at the foot. The
niche-and-family filter pair, the separate custom-tag box, the scrolling box inside
the page and the floating "Add tag" hint are gone.

Suggestions no longer offer one idea twice. Two tags count as the same idea when
their meanings sit close ("dungeons" and "dungeon gates", "returner" and
"regression") or one name sits inside the other ("monsters" in "monster
evolution"). Hand-picking is untouched.

A Story Spark is planted with the writer's chosen tags plus six the engine suggests
for its premise by meaning: the Story Spark route fingerprints the premise and
sends them as `suggestedTags`. Without a Meaning model, planting falls back to the
genre and the words of the premise.

## 2026-11-22 — Tags screen in 29 languages

The Tags screen's own wording (the tag part, its search box and its browse sheet) is
translated into all 29 languages. `tagScreenTranslation.test.ts` lists
every fixed English phrase on it, and each language pack holds them all; the three
that carry a name or a number (Remove tag …, Add “…” as your own tag, 3 / 12 chosen)
are formatters. That test fails when a language lacks one, when
a whole screen is left in English, or when the screen's wording changes without the
list. The rest of Origin (Synopsis, Style, Fate) is still English in the interface
language files; only the tag names, genres and tag families were translated before.

## 2026-12-03 — Blueprint failures: Arc 1's arithmetic, and a refused key

Two Blueprint failures seen on the deployed site, from its server log. A Blueprint was
refused because Arc 1's goals did not add up to 30 chapters: the route's counts are now
settled to 30, each goal keeping its share (`settleDraftChapters` in the arc contract),
and the creator's own chapters still win afterwards. Two more were retried against an
OpenAI key OpenAI had refused (HTTP 401), under a message that said to try again: the
Model Router's error now carries the provider's status, and the Blueprint server says
the key was not accepted, that a retry will not help, and to choose another model.
