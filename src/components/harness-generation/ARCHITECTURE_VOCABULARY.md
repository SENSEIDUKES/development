# Harness Generation — Canonical Architecture Vocabulary

This is the single authoritative source for Harness Generation's architecture
terms. Every other Harness Generation document, comment, and future change
must use these definitions and this vocabulary as written. Do not duplicate,
paraphrase, or reinterpret them elsewhere — link back to this file instead.

**Read this file before modifying any Harness Generation code, prompt
assembly, skill/slot system, or context compilation.** Every concept below
has one implementation owner (see "Implementation owners"); route changes
through that owner rather than inventing a parallel term or structure.

This file defines the vocabulary and names the single implementation owner
of each concept. See [README.md](./README.md) for the feature's behavior and
history.

## Core definitions

- **HARNESS** — Owns durable story state, context selection and weighting,
  CAPA assembly, provider calls, generation checkpoints, and chapter
  commits.
- **CAPA (Composable Author Prompt Architecture)** — The ordered system of
  replaceable skills that defines *how* the generation model authors a
  chapter. CAPA does not own story state, retrieval, persistence, canon, or
  arc progress.
- **CAPA Schema** — The single authoritative definition of CAPA's skill
  slots, their order, and each slot's responsibility.
- **CAPA Skill** — A versioned, replaceable instruction module occupying one
  CAPA slot.
- **CAPA Prompt** — The complete authoring prompt produced by assembling the
  active writing skills in CAPA Schema order, followed by the permanent
  HARNESS Official Output Requirements when the chapter needs them.
  Tag teaching belongs to the separate Chapter Tagger.
- **Story Information** — The complete story and world information owned by
  the HARNESS.
- **Story Information Packet** — The story information selected, weighted,
  organized, and frozen by the HARNESS for one generation attempt. It
  contains story data, not skill instructions.
- **Immediate Chapter Request** — The specific instruction for the chapter
  currently being generated.
- **Generation Model Call** — One call receiving the CAPA Prompt as its
  authoring instructions and the Story Information Packet, the Mission
  Reminder, and the Immediate Chapter Request as its generation content.
- **Generated Chapter** — The model's output, returned to the HARNESS for
  validation, checkpointing, tag processing, and commit.
- **Prompt skeleton** (SENSEI, 2026-10-16) — The fixed order and headings the
  Generation Model Call is laid out in, modelled on how AI companies lay out a
  system prompt. The system instruction: `# ROLE AND MISSION`, `# HOW TO WRITE`
  (the CAPA Prompt, then the HARNESS writing rules),
  `# HOW TO READ THE STORY INFORMATION`, `# HOW TO RETURN THE CHAPTER`,
  `# HARD RULES`. The next message: `# STORY INFORMATION` (the Story
  Information Packet), `# THIS CHAPTER` (the Immediate Chapter Request), and
  `# MISSION REMINDER` last. It is not a new system beside the HARNESS: it is
  how the HARNESS joins its four inputs. Every
  piece of text the writer reads belongs to exactly one part; a new feature
  names its part when it is added, and a test fails on anything placed
  outside the skeleton. A ninth part, `# HOW TO TAG`, was retired on
  2026-10-26 when tagging left the writer: the tag teaching is the Chapter
  Tagger's, and the CAPA Prompt is all writing.

## Structural rules

1. HARNESS prepares its inputs separately: the CAPA Prompt, the Story
   Information Packet (as distinct sections), the Mission Reminder, and the
   Immediate Chapter Request. They are joined only at the provider boundary.
2. CAPA controls how the model authors; Story Information determines what
   story it is authoring.
3. CAPA skills must never store or redefine live story state.
4. The Story Information Packet must never contain CAPA skill instructions.
5. The generation model does not own context weighting, canon storage,
   chapter numbering, persistence, or commits.
6. The HARNESS combines all four inputs in one provider call and receives
   the resulting chapter.
7. Each concept has one authoritative definition (this file) and one
   implementation owner. Do not create parallel terminology, schemas,
   assemblers, or context systems for a concept already defined here.

## Implementation owners

Each concept has exactly one implementation owner. New code must go through
the owner listed here, never a parallel structure.

| Vocabulary term | Implementation owner | Notes |
| --- | --- | --- |
| HARNESS | `shared/controller.ts` (`HarnessGenerationController`), with `shared/repository.ts`, `shared/context.ts`, `shared/responseAcceptance.ts`, `shared/capabilities.ts`, neutral contracts in `src/narrative/generation.ts`, and the host implementation in `src/server/harness-generation/execute.ts` | `generateNextChapter` prepares the CAPA Prompt, the Story Information Packet, and the Immediate Chapter Request separately, freezes all three on the attempt, makes one provider call, and owns checkpoints and commits. Reader/Codex author edits append identity-addressed deltas to the same correction journal; no Reader story snapshot is a second owner. |
| CAPA Schema | `CAPA_SCHEMA` in `shared/skills.ts` (slot shape and schema checks in `@seihouse/harness`, `src/harness-core/capa.ts`) | The single ordered slot registry with each slot's responsibility and the call that reads it (`readBy`). The chapter writer's slots (`CAPA_WRITER_SLOTS`) are Author, Pacing, Fate, Continuity, Style, Accessibility and Translation; loadout freezing and CAPA assembly iterate only them, so their order is the assembled order. The World Blueprint's slots (`CAPA_BLUEPRINT_SLOTS`, SENSEI 2026-11-05) are Origin, World and Arc: read once, by the call that builds the world before the story exists, never by the writer, never equipped on a story and not yet installable. `assembleBlueprintSkills` assembles them, one each in schema order under a plain heading, before the Blueprint's permanent rules (`BLUEPRINT_PERMANENT_RULES` in `src/server/story-seed-blueprint/prompt.ts`), which are never a skill. SEN's own are `SEN_BLUEPRINT_DEFAULT_SKILLS` (`shared/blueprintSkills.ts`); a host may give `generateWorldBlueprint` others. The later-arc planner does not read the Arc skill yet. Every slot is a writing slot: the five tag slots left on 2026-10-26 when tagging left the writer, and the tag teaching belongs to the Chapter Tagger, which no host installs or equips. Three slots are managed (`managedBy`): loadout freezing fills each from story state, the result is frozen on the attempt, and none is ever equipped by hand. Fate (`fate-mode`) follows the chapter's frozen Fate mode: SEN's Fate Survival skill (`shared/fateSurvivalSkill.ts`) on every Fate Survival call, nothing in Regular Reader mode. Accessibility (`reading-mode`) follows the story's Reading Mode (`HarnessStory.chapterWritingStyle`): SEN's bundled skill for Clear Reading, Easy Read or Literal Reading (`shared/readingModeSkills.ts`), nothing for Standard. Translation (`story-language`) follows the story's Original Language: nothing for English; otherwise the one installed package declaring `generation` for that language (`resolveStoryLanguagePackage`, through the rule Reader translation shares), written without one when none is installed, and refused when several compete. `installable` is separate: Translation packages are installed but never equipped; Fate and Accessibility take no packages. The Media Loadout is not a CAPA slot: its sound words, music and atmosphere categories travel with the chapter the tagger reads. |
| CAPA Skill | `HarnessSkillManifest` in `src/narrative/generation.ts` (generic manifest contract in `@seihouse/harness`, `src/harness-core/contracts.ts`) | A versioned, replaceable manifest occupying one CAPA Schema slot. Only manifests declaring the `generation` application contribute authoring text. |
| Prompt skeleton | `HARNESS_PROMPT_PARTS` and `HARNESS_PROMPT_HEADINGS` in `src/server/harness-generation/prompt.ts`, laid out by `composeHarnessSystemInstruction` and `composeHarnessUserPrompt` (parts-list machinery in `@seihouse/harness`, `src/harness-core/promptSkeleton.ts`) | The order is the parts list; the HARNESS's own parts are `HARNESS_ROLE`, `HARNESS_WRITING_RULES`, `HARNESS_READING_GUIDE`, `HARNESS_RETURN_FORMAT` and `HARNESS_HARD_RULES` (the former response and evidence contract, split by job on 2026-10-16). `promptSkeleton.test.ts` fails on a heading out of place or a skill outside How to write. The Workshop's Writer Instructions page shows every block under its part, and the tag teaching under the Chapter Tagger that reads it. |
| CAPA Prompt | `assembleCapaPrompt` in `shared/skills.ts`, producing `CapaPrompt` (`src/narrative/generation.ts`; generic loadout freezing and assembly in `@seihouse/harness`, `src/harness-core/capa.ts` and `src/harness-core/contracts.ts`) | Every active generation skill that writes, Author first, once each, in schema order, followed by the permanent HARNESS Official Output Requirements (`buildHarnessOfficialOutputRequirements`) only when the chapter needs them: when an Accessibility or Translation skill is loaded, or when the story's Original Language is not English (then a one-line Story Language requirement travels even with no Translation skill), all assembled into one `text`. An English, Standard chapter carries none. It is all writing: the tag teaching left the writer on 2026-10-26 and belongs to the Chapter Tagger. The official requirements are visible in Development but are not a replaceable CAPA Skill and never enter the skill inventory. Non-generation skills are listed in that inventory (`authoring: false`) but contribute no text. Frozen on `HarnessGenerationAttempt.capaPrompt`; a provider retry resends it unchanged only while the managed skills the story resolves still match it. Has its own soft budget (`CAPA_PROMPT_TOKEN_LIMIT`); never spends the packet's. |
| Story Information | `HarnessWorkspaceState` plus `HarnessStory` and `StoryFoundationRevision` (`src/narrative/generation.ts`), persisted through `shared/repository.ts` | The complete durable story and world state, including the world record, which lives on the workspace as `HarnessWorkspaceState.worldCards` so a chapter can add a card to it, opened from the author's own opening world (`StoryFoundationInput.worldAtChapterZero`: the world record, `WorldRecord` of `WorldCard`s in `src/narrative/worldRecord.ts`, holding the Codex's card kinds as the Story Seed and the World Blueprint filled them, complete before Chapter 1; every card carries the chapter it entered the world in, `enteredInChapter`, which is 0 for all of them until a chapter can add one, and a card's key is its kind and its name alone, never its chapter, so one card keeps one identity however late it arrives; the chapters add to the record and never replace it, and the Codex holds each card back until the story reaches it unless the world is open to its reader), the reader's pending one-chapter direction (`HarnessStory.nextChapterDirection`), the path each committed chapter took (`HarnessChapter.path`), the story's Fate mode and conclusion, its Story Settings (the permanent Original Language and the owner's Reading Mode, which reach the writer only as the managed skills they resolve), Reader-edit correction history, every chapter's holding changes and closing list (`HarnessChapter.holdingChanges`, `closingHoldings`), its appearances and the looks written down from them (`HarnessChapter.appearances`, `looks`), and the Codex entries they name (`HarnessWorkspaceState.codexEntries`, see The tag system below). Persistent steering saved before one-chapter directions is kept read-only as `earlierSteering` and never travels. |
| Story Information Packet | `compileStoryInformationPacket` in `shared/context.ts` (with `projectCurrentStory`, `shared/canonicalProjection.ts`, and the one budget in `shared/packetBudget.ts`; section budget shape, estimate, and protected-section rule in `@seihouse/harness`, `src/harness-core/sectionBudget.ts`), producing `StoryInformationPacket` (`src/narrative/generation.ts`) | Story data only, held as distinct compact sections until the provider boundary: Current Story Information (the active Foundation's stable domain fields and compacted corrections, and `pointOfView`: the point of view the story opened in, read by `storyPointOfView` (`shared/pointOfView.ts`) from the earliest committed chapter that shows one clearly, worked out each time and never stored; the Style skill chooses it in the opening chapter, and the response contract tells every later chapter to keep it), Destined Ending and Hard Pins with the story's Fate mode (`fateMode`: `regular` makes the ending the story's guaranteed standing direction, never a forced deadline; `survival` does not guarantee it), the Active Arc Goal from the existing Arc Plan authority (the saved plan for the chapter's own arc; the provider sees only its active goal, deadline, and position on the planned route — never a later goal or arc — with `route`: on or off track with the arc's missed goals, past a missed final goal in Regular Reader mode, or broken in Fate Survival, when the one chapter that must end the story keeps the arc the route broke in), the persisted Fate Pressure rhythm direction with its matching suggestion (only when the chapter's path is automatic: Regular Reader mode with no reader choice), the latest five saved Previously On recaps, the current canonical state (latest applicable state per resolved entity; deterministic aliases merged, near-duplicates flagged, relevance-ranked under its allocation), and Holdings (section 8, protected: what each character has now, worked out by `deriveHoldings` from the committed chapters' holding changes and shaped by `holdingsSection`, the main character first even with nothing recorded, then the six most recently changed others, by exact name), and beside it Appeared (`appearances`, protected: every character and thing already on the page with its look's one line, worked out by `deriveAppearances` from the committed chapters' appearances and the looks written down from them, and shaped by `appearancesSection`: the main character first once they have appeared, then the twenty characters and ten things seen most recently). Holdings is owned by the Codex entries and holding changes; the canonical state's artifact, ability and resource groups come from the old memory extraction, which is retired; these readers remain for existing records and receive nothing new from that call. It carries no Story Seed snapshot, chapter prose, evidence passage, memory extraction, ordinary thread/mystery record, or timeline. Its `diagnostics` (section measurements, omissions, identity ambiguities, storage totals) are HARNESS-only and never presented. It has no skill field. Frozen on `HarnessGenerationAttempt.storyInformation`; a provider retry resends the frozen packet unchanged unless the reader changed that chapter's direction since, in which case it is rebuilt. |
| Immediate Chapter Request | `buildImmediateChapterRequest` in `shared/immediateChapterRequest.ts`, producing `ImmediateChapterRequest` (`src/narrative/generation.ts`) | Chapter number, opening/continuation, the HARNESS-owned chapter-scale target (`chapterScale`: the word range and this chapter's exact paragraph count, rolled from `HARNESS_CHAPTER_PARAGRAPH_RANGE` by `harnessChapterParagraphTarget`, seeded by story and chapter so a retry keeps it; the response schema requires exactly that many paragraphs, and a miss is kept and flagged), and the reader's direction for this one chapter (`direction`: one of Rhythm's three chapter functions with the idea they chose, or their own words), when they chose one on the Fate page. It is the only place the reader's choice travels, and it is consumed when that chapter commits. A rewrite of the latest chapter adds `rewrite`: the chapter it replaces, the reader's optional note, and the replaced version's title and recap. The chapter-scale target is HARNESS mechanics, not a CAPA skill and not canonical Story Information: the Pacing skill decides how the chapter uses the space it allows. Frozen on `HarnessGenerationAttempt.immediateChapterRequest`. Its presentation (`presentImmediateChapterRequest`) also says where the chapter sits in its arc (`presentArcPosition`: worked out from the chapter number, never stored), so the first chapter of the story or of an arc grounds the reader and any other picks up from the latest recap. |
| Generation Model Call | `HarnessGenerationRequest` (`src/narrative/generation.ts`; generic `HarnessRequestMeasurement` in `@seihouse/harness`, `src/harness-core/contracts.ts`) → `buildHarnessGenerationPrompt` (`src/server/harness-generation/prompt.ts`) → `HarnessTextModelProvider` (`src/server/harness-generation/provider.ts`) | The request carries `capaPrompt`, `storyInformation`, `missionReminder`, and `immediateChapterRequest` as separate fields. The provider boundary presents its sections once, in the prompt skeleton's order: the system instruction (the HARNESS role, the CAPA Prompt and the HARNESS's own parts), then Current Story Information, Destined Ending and Hard Pins, Active Arc Goal, Fate Pressure Rhythm Direction (automatic paths only), Previously On, Current Canonical State, Holdings (`presentHoldings`), Appeared (`presentAppearances`), Immediate Chapter Request, and the Mission Reminder last (before 2026-10-16 the Mission Reminder came before the request). It measures the exact serialized request (`HarnessRequestMeasurement`, returned with the response and persisted on the attempt). The provider is a host adapter; Gemini is only DEV's concrete implementation. Reader presentation fields, media locations, recordings, URLs, account/economy data, catalog selections, and packet diagnostics never enter the call; the Media Loadout's sound words and soundtrack vocabulary are sent to the separate Chapter Tagger, not the chapter writer. The response schema (`buildHarnessChapterResponseSchema`) asks the writer for `mainCharacterHoldings` beside the prose: a plain list of names used as an independent cross-check for the Holdings fixer. The fixed response contract is infrastructure, not a skill or loadout, and carries no tag wording. Every block of the system instruction is shown, from the live code, on the Workshop's Writer Instructions page, with a dated history no change can skip. |
| Generated Chapter | `HarnessGenerationResponse.rawProviderResponse`, processed by `shared/responseAcceptance.ts` with `shared/chapterSignals.ts`, and committed by `shared/controller.ts` / `shared/repository.ts` | Checkpointed raw, then read through its tags, in the tiny SEN language: the writer returns one authoritative `paragraphs` array without tags. The separate Chapter Tagger annotates the accepted prose with notes; the HARNESS places them as inline tags before reading them. A sound tag marks the words where a sound happens (`[[sound: Sound Word \| Words \| Energy]]`, read by `readMarks` in `src/narrative/marks.ts` with the story's sound words), with no separate list. The numbered marks (`[[n\|words]]`) and `soundCues` list that came before are retired: still removed, placing nothing, with a warning. The HARNESS strips every tag from every reply string (paragraphs, title, plan, recap, suggestions and both evidence passages), derives the readable prose from the clean paragraphs (`shared/chapterBody.ts`), and measures `wordCount`/`paragraphCount` against its own chapter-scale target. It then places each Sound Cue deterministically (`placeSoundCues`, `src/audio/soundCuePlacement.ts`): the word must be one of the story's frozen sound words, the cue snaps to the whole words its tag wraps (one to twelve, never in a system line, no overlap, at most ten in reading order), and the recording is that word's, preferring the Energy asked for, in a stable rotation. Each cue is stored as a manuscript span attachment (`SoundCueAttachment`) on the paragraph id `c{n}-p{i}` (`harnessParagraphBlockId`); anything set aside becomes a plain warning and never costs prose. Speakers are the third kind: the tagger marks the speech with a speaker tag, the main character's own `[[@MC]]` (`MAIN_CHARACTER_SPEAKER_TAG`, whatever name or pronoun the prose uses) or `[[@Name]]` for anyone else (read by `readMarks` before any other tag, so a speaker tag is never mistaken for one), with no list in the reply and no change to the response schema. The HARNESS finds each paragraph's quoted lines (`findSpokenLines`, `src/narrative/speech.ts`), gives each the nearest tag before it (`placeSpeakers`, `shared/speakers.ts`), saves an `[[@MC]]` line under the name the attempt's frozen Story Information gives the main character, checks a name tag against that same Story Information (the cast's main character with its aliases, `protagonistNames`; a part of their name that no other declared name shares also counts), and stores one manuscript span attachment per line (`SpeakerAttachment`, payload `{speaker, protagonist}`); untagged speech and unused tags become one plain warning, never a refusal. Read Aloud gives those lines the Protagonist or Side voice, and voices speech left untagged from its narration (`narratedSpeaker`, `src/narrative/speech.ts`): the Side voice when the sentence beside it names someone else first, otherwise the Protagonist voice, production's own default. Holdings are the fourth kind, the first written as word tags: the HARNESS reads each (`readMarks`, `readHoldingTag`), saves it as a holding change on the sentence it points at (`placeHoldingChanges`, `HoldingChangeAttachment`), keeps the closing list as `closingHoldings`, and, when the chapter commits, in the same write, resolves every name to a Codex entry (`resolveHoldingChanges`); unreadable tags become one plain warning, never a refusal. Appearances are the fifth kind, word tags too: the HARNESS reads each appears or look tag (`readAppearanceTag`), saves it on the sentence it points at (`placeAppearances`, `AppearanceAttachment`), keeps the chapter's list even empty when tagging was attempted, and resolves every name when the chapter commits through the same resolver as its holding changes (`createCodexEntryResolver`, `resolveAppearances`), so a name both tag; unreadable tags become their own plain warning. Narration, Sound Cues, speakers, holdings, appearances and status are the kinds the language carries today (status: `[[status: Name \| the condition]]` where the prose begins a lasting condition and `[[status: Name \| the condition \| ended]]` where it ends one, read like an appearance tag by `readStatusTag` and `placeStatuses` in `shared/statuses.ts`, saved as `StatusAttachment` on its sentence, resolved when the chapter commits, and put together with each card's conditions by `deriveConditions` in `shared/conditions.ts`), and place: `[[place: Name \| Place]]`, read by `readPlaceTag` and `placePlaces` in `shared/places.ts`, saved as `PlaceAttachment` on its sentence with both names resolved when the chapter commits (the character, and the place's own Codex entry of kind `place`), worked out by `derivePlaces`; a place steps onto the page with `[[appears: Place \| place]]` or its first place tag (`placeAppearancesFromPlaces`); and ties: `[[tie: Name \| Other \| how they stand now]]`, read by `readTieTag` and `placeTies` in `shared/ties.ts`, saved as `TieAttachment` on its sentence with both names resolved when the chapter commits (the first a character, the second a character or a thing bound to them), and worked out per pair, whichever of the two a tag names first, by `deriveTies`; and settings: `[[setting: night \| snow \| a red moon]]`, read by `readSettingTag` and `placeSettings` in `shared/settings.ts`, its time of day, conditions and season matched to the fixed lists in `src/narrative/settings.ts` and any other part kept as the novel's own words, saved as `SettingAttachment` on its sentence with nothing to resolve (a setting names no one). A setting is the one information tag that belongs to the **chapter record**, not the **world record**: no Codex card carries it, `settingAt` adds up a chapter's own settings and never an earlier chapter's, and the writer reads only where each recent chapter ended, as `endedIn` beside its recap in Previously On. System Panels come next, one at a time, then Manifestations, Soundscapes and Creature Events. Short or single-paragraph output is preserved and flagged, never rejected, down to a quarter of the chapter's minimum words: below that a reply is a failed write (`harnessFailedWrite`, `HARNESS_FAILED_WRITE_SHARE`), never saved, its raw reply kept on the attempt for a retry. A chapter label the writer put before its title ("Chapter 3: …") is dropped at acceptance (`chapterTitleText`, `src/narrative/chapterTitle.ts`), since the HARNESS numbers chapters. Holdings come from the tagger's notes; the Holdings fixer after commit only corrects what the checks flag. The separate memory extraction and on-request control are retired. Historical extraction receipts remain stored and ignored; deterministic readers of existing canonical state remain. |
| *(Arc planning call, separate operation)* | `planNextArc` / `prepareArcPlan` in `shared/controller.ts`, with `arcPlanningContext`, `nextArcStep`, `arcPlanGap` and `arcReviewGap` in `shared/arcState.ts`; `buildHarnessArcPrompt` in `src/server/harness-generation/prompt.ts` | Not a Generation Model Call. It plans the goals of the arc the next chapter begins. A story with a planned length (`plannedArcCount`, every story made from a World Blueprint) starts with Arc 1 only and plans each later arc when the reader begins it, never inside a chapter write; the reader then reviews the plan (accepts it or edits it) before the arc's first chapter, in both Fate modes. Beside the compact Story Information Packet, only this call receives the planning context (`HarnessArcRequest.planning`): the arc's place in the story's length and whether it is the final arc, the earlier arcs' goals with their outcomes, and the hidden look-ahead (`HarnessStory.arcLookahead`, at most two one-line directions for the next arcs, first written by the Blueprint and replaced by each planning). The reply is a goal draft, a fresh look-ahead and the Destined Ending; the HARNESS assigns the arc number and every goal identity. The look-ahead never enters the Story Information Packet or the Generation Model Call, and no reader surface shows it. Every arc is 30 chapters (`ARC_LENGTH`), planned as 4 to 10 goals of at most 8 chapters each (`ARC_GOAL_COUNT`, `ARC_GOAL_CHAPTERS`; `arcPlanFromDraft` refuses any other draft). A goal's chapters are a budget, not a quota: a goal reached early hands over to the next in the following chapter, which keeps its own deadline (`activeArcGoal`), and the response contract tells the writer that `completionDeadline` is the latest chapter, never a length to fill, and that every chapter changes the story's situation. |
| *(Rewrite this chapter, a second request for the latest chapter)* | `rewriteLatestChapter` in `shared/controller.ts`, with `chapterRewriteGap`, `latestStoryChapter` and `withoutLatestChapter` in `shared/chapterRewrite.ts`; `ImmediateChapterRequest.rewrite` (`HarnessChapterRewrite`), presented by `presentImmediateChapterRequest` | A Generation Model Call like any other, for the story's latest chapter while nothing is built on it. Its inputs are prepared from the story as it stood before that chapter (`withoutLatestChapter`: the chapter, the Codex entries it brought in, its goal outcomes, broken route and ending, and a direction chosen after it, all gone) with the chapter's own direction back in place; the request adds the reader's optional note and the replaced version's title and recap, never its prose. The new version replaces the old one only when it commits, in the same write; the replaced attempt keeps its reply and gains `replacedByChapterId`. A failed rewrite changes nothing, and never holds the story. |
| *(Holdings fixer, separate operation after commit)* | `planHoldingsFix` / `applyHoldingsFixes` in `shared/holdingsFixer.ts`, run by the controller after each commit; `HarnessHoldingsFixRequest` → `executeHoldingsFix` / `buildHoldingsFixerPrompt` (`src/server/harness-generation/holdingsFixer.ts`); the record is `HarnessChapter.fixer` | Not a Generation Model Call: one small call with the chapter's model at its lowest reasoning level, only when the chapter's own holdings checks flag problems the plain rules cannot settle, reading small cases rather than the chapter (see The tag system below). Registered in the Model Router as Holdings Fixer. Its instructions are on the Writer Instructions page. |
| *(Look writer, separate operation on demand)* | `controller.describeCodexLook` with `planCodexLook` in `shared/lookDescriber.ts`; `HarnessLookRequest` → `executeLookDescription` / `buildLookDescriberPrompt` (`src/server/harness-generation/lookDescriber.ts`); the record is `CodexEntry.look` | Not a Generation Model Call, and never after a chapter: one small call with the latest chapter's model at its lowest reasoning level, only when something made from the story needs one entry's full look and none is kept, reading every passage of that entry rather than any chapter (see The tag system below). Registered in the Model Router as Look Describer. Its instructions are on the Writer Instructions page. |
| *(Chapter tagger, a stage of the write)* | `tagAttempt` and `retagChapter` / `retagChapterGap` in `shared/controller.ts`, planned and read by `planChapterTagging` / `readChapterTagging` (`shared/tagger.ts`); `HarnessTagRequest` → `executeHarnessTagging` / `buildHarnessTagPrompt` (`src/server/harness-generation/tagger.ts`); the tags are read and placed by `acceptChapterTags` (`shared/responseAcceptance.ts`), the same path a writer's reply goes through; the record is `HarnessChapter.tagging` | Not a Generation Model Call: one call that reads a chapter already written and writes the app's tags for it (SENSEI, 2026-10-24). It runs as the attempt stage `tagged`, between `prose_accepted` and `committed`, on `attempt.acceptedDraft`, so its tags travel in the one write that saves the chapter and the Codex entries its names resolve to, through the same shared resolver; tagging after the commit would mean a second write, a second resolution, and moving the Holdings fixer, which reads those very tags. It is told the chapter's paragraphs, who and what the story already has (the world record and the story's Codex entries, deduped by name with the Codex winning), what each character had going into the chapter, and the story's sound words and soundtrack categories — and deliberately nothing of how the story got here: no Foundation, no arc, no Destined Ending, no Story Information Packet, because a chapter an author wrote themselves has none of those and must tag exactly as well (principle 7). It teaches the tags from the tag teachings (`HARNESS_TAG_RULES`, `SEN_*_INSTRUCTIONS`), written for a tagger reading finished prose and read by nothing else. **The answer is notes in the margin, never the chapter** (SENSEI, 2026-10-29: "the page is never retyped"): `{ notes: [{ paragraph, words, tag }] }`, each naming a paragraph, the exact words the tag belongs to, and the tag. `placeTagNotes` writes each note's tag, in the inline form the tag reader reads, onto the chapter's own paragraph at the words it names, and only while that paragraph still reads back exactly as the chapter has it; the result goes through `acceptChapterTags` like a writer's reply. So there is one copy of the novel, the tagger cannot change a word of it, and a note that cannot be placed (its words not in its paragraph, or there more than once) is dropped on its own (`tag_note_dropped`) while every other note lands. `notesOfTaggedChapter` is the inverse, for replaying a saved chapter's tags. **A chapter is never refused for its tagging**: a host with no tagger, a provider that throws, and an answer that is no list of notes all commit the chapter with its prose intact and a record of what happened; a note that cannot be placed costs only itself. `retagChapter` reads any committed chapter again, one at a time (SENSEI, 2026-10-29, `docs/plans/create-hub.md` phase B), replacing its tags and the Codex entries the old ones brought in (`codexEntriesWithoutChapter`, shared with the rewrite, which keeps every entry a later chapter still names); `retagChapterGap` refuses a chapter whose attempt is gone, or carrying a hand-placed Sound Cue or a Holdings fixer merge. The record (`HarnessChapterTagging`, schema 41) counts the notes written and placed; the Library reads it for the page (`describeChapterTagging`, `src/library/stories/chapterTagging.ts`): read or not, by which model, and one line per kind of tag, "the tagger found nothing here" said in those words, and a kind the story equipped nothing for said as never asked. Registered in the Model Router as Chapter Tagger, with its own choice there (`HarnessTaggerChoice`, set by the host through `setTagger`): the model that reads the chapter, else the chapter's writer, and how hard it thinks, else as little as the model allows; the request carries both and the server checks the level. Its instructions are on the Writer Instructions page. |
| *(Story-direction sources, separate durable concept)* | Shared domain contract in `src/narrative/storyDirection.ts` (Hard Pins, Fate Pressure tiers, chapter functions, recaps); Hard Pins and the rhythm recommendation on `HarnessStory`, recaps and rhythm metadata on `HarnessChapter`, `fatePressure` on `StoryFoundationInput`; tuning in `FATE_PRESSURE_RHYTHM_CONFIG` (`shared/rhythm.ts`); `buildMissionReminder` (`shared/missionReminder.ts`) frozen on `HarnessGenerationAttempt.missionReminder`; written only through `shared/controller.ts` | Durable Story Information the HARNESS displays, persists, and now projects into the compact Story Information Packet (sections 3 through 6) and, for the Mission Reminder, section 8 of the Generation Model Call. The writer returns the recap, chapter function, and three one-line suggestions as shallow fields of its existing chapter reply; it never writes Hard Pins, Fate Pressure, or the Destined Ending, and the rhythm recommendation is computed deterministically from saved chapter functions and the one configuration. The Mission Reminder is a bounded excerpt of the Author skill's CAPA text and performs no story analysis. |
| *(Media Loadout, separate runtime concept)* | SEN contracts in `src/audio/media.ts`, `src/audio/soundWords.ts`, `src/audio/soundtrackVocabulary.ts` and `src/audio/soundCuePlacement.ts`; Library selection/entitlement policy in `src/library/media/mediaPacks.ts`; host records in `src/host/media/`; frozen through `shared/controller.ts` | SEN owns portable intent, references and deterministic resolution. Library owns first-party selection/entitlement policy; the host owns catalog records and truth (SEN Soundscapes and SEN Atmospheres, Volume 1, and the words a writer chooses an atmosphere by, `FrozenNarrativeMedia.atmospheres`). HARNESS freezes only opaque provenance and never grants entitlements, and freezes the media before the chapter is written. The Chapter Tagger and acceptance read the same frozen sound words and soundtrack vocabulary. Those words reach the tagger, not the Generation Model Call; recordings, URLs, catalogs and entitlements never enter CAPA, Story Information, the Immediate Chapter Request, or the call. |

## The tag system (the tiny SEN language)

The writer writes the chapter. The separate Chapter Tagger reads the accepted
prose and returns notes naming exact words; the HARNESS places those notes as
tags without changing the prose (see its implementation owner above). Tags say
what happened; the saved records tell the next chapter what remains true.
The Holdings fixer runs after commit only when checks flag a case requiring
judgment; under the `records-and-sentences` policy it may correct a sentence
in place. Full looks are written on demand from an entry's passages and stored
on its Codex entry.

- **Sound tag** — `[[sound: Sound Word | Words | Energy]]`: wraps the words where
  a sound plays and names it; the words stay in the prose. (The numbered mark
  `[[n|words]]` it replaced is retired: still removed, placing nothing.)
- **Speaker tag** — `[[@MC]]`, `[[@Name]]`: names who speaks the speech after it.
- **Soundscape tag and atmosphere tag** — `[[soundscape: Music Mood]]` and
  `[[atmosphere: Atmosphere]]` (SEN Soundtrack 2.0.0, 2026-10-12), each once,
  together at the very start of the chapter: the music and the place's sound
  are separate sounds, apart from Sound Cues, so each has its own tag. The
  earlier combined tag, `[[soundtrack: Music Mood | Atmosphere]]`, is still
  read (`SoundtrackTag.kind` says which). A change partway through a chapter is
  the reader's, in Create mode (`HarnessChapter.openingSound`,
  `soundtrackChanges`). Before 2026-10-12: one tag, once, at the
  very start of the chapter: the mood of the chapter's music and its
  atmosphere, from the story's own lists (`soundtrackVocabulary`: the moods at
  least three playable pieces share, and the atmosphere words). Only the first
  counts; its words are read for what they are, in either order
  (`chapterSoundtrack`), and saved as the chapter's scene
  (`HarnessChapter.scene`: the mood, and the atmosphere's bed, the beds that
  share a word taking turns by chapter). The Reader plays it; a chapter without
  one goes on with the scene before it.
- **Word tag** — `[[word: who | what | more]]`: a tag word (`TAG_WORDS` in
  `src/narrative/marks.ts`, each with the other spellings it accepts), then its
  parts. It points at the sentence it starts or sits in; written right after a
  sentence with no space, at that sentence; at a paragraph's end, at the last.
  A tag never reaches the prose: `readMarks` removes every tag it reads, and
  every tag it cannot read.

Every kind is built from the same five parts: the **tag** placed from a
Chapter Tagger note; the **teaching** (`SEN_*_INSTRUCTIONS`), assembled by
`presentTaggerTagTeaching` with the common `HARNESS_TAG_RULES`; the **reading**,
where the HARNESS removes the tag and keeps where it sat; the **rules**, plain
checks with no model; and the **home**, where the result lands. The teaching
keeps the format, one example and its few rules (SENSEI, 2026-10-17).
A wrong tag is dropped and flagged, never a reason to refuse a chapter. Media
teaching follows the story's equipped vocabulary; information teaching belongs
to the tagger. New kinds do not change the writer's reply or add CAPA slots.

Two families: **presentation** tags shape how the chapter is shown and heard
(Sound Cues, speakers, the soundtrack; System Panels next) and never record; **information**
tags say what changed in the story world and record it in the Codex (holdings,
appearances, status, place and ties now; a setting belongs to its chapter instead) and never show. The
information tags and the Codex's slots are the same in every genre; themes
change only how they look and are labelled.

**Codex entry** (`CodexEntry`, `src/narrative/holdings.ts`): one character,
thing or ability with one permanent ID the app assigns, never the writer.
Names resolve to it exactly (letter case, accents and punctuation aside), by
its name or an alias. `MC`, or any name the main character answers to, is the
main character; a character the Story Information declares keeps its aliases;
a new name gets one entry, reused by that exact name afterwards. Things and
abilities stay separate entries even under one name. Two tagged entries whose
names are forms of one name are flagged as possible duplicates.

**World cards are Codex entries from the start** (2026-11-11, the
[world state pipeline](../../../docs/plans/world-state-pipeline.md)). When a story is
created, each card of the world record of a kind a tag can name (character,
thing, ability, place) gets its Codex entry, with `origin: { source: 'world' }`
and `cardKey`, the card it is (`codexEntriesWithWorldCards` in
`shared/holdings.ts`, run by `createHarnessStory` and `reviseStoryFoundation`).
A tag only ever finds that entry. A chapter that is rewritten or tagged again
never takes it away (`codexEntriesWithoutChapter`). A story with no world
record still gets a declared character's entry the first time a tag names
them, with `origin: { source: 'foundation' }`.

**Minor figure** (`isMinorEntry`): in a story with a world record, an entry
with no card: a tag brought it in, or the author took its card away after a
chapter had named it. Someone only speaker tags name is one too, though they
have no entry yet. The story uses it without tracking it: the Codex
lists it under Minor (`StoryCodexRecord.minor`) with what the prose calls it,
the sentence that introduced it and the chapters it was in. The tagger is
handed the cards as the pool it uncovers and the minor figures by name alone,
and is told a minor figure gets only an appears tag and their speaker tag.
A minor figure's appears tag also writes down what the chapter shows of them
(SENSEI, 2026-11-16), in two more parts: a man or a woman, and young,
middle-aged or old, each `unknown` unless the chapter's own words show it
(`[[appears: the herald | character | man | old]]`, `AppearancePayload.seen`).
The tagger documents; it never decides a fact. `unknown` records nothing, the
first chapter to show a part keeps it (`minorFiguresSeen`), the Codex's Minor
list says it, and a minor figure's voice is chosen from it. A card never keeps
these parts: it has its own slots.
`tagsOfCards` in `shared/minorFigures.ts` leaves out any other tag given to
one, and an appears tag for a thing or place that is no card, and the Codex
lists each among its checks. **Promote**
(`promoteMinorFigure` in `shared/promotion.ts`, `controller.promoteCodexEntry`)
makes it a world card as of the latest chapter, blank but for its name; its
reader fills the card's slots (`fillPromotedCard`), and no model is called.
A promoted card has its kind's slots without the ones the story's tags already
record (`promotedCardSlots`): what a character holds, knows and ranks at, and
who holds a thing and how many. Only a card the world opened with states what
was held before Chapter 1.
Promote is the one way a card is made after the story begins until Alter Fate
and the arcs have theirs.

**Condition** (`narrative/conditions.ts`, `shared/conditions.ts`): something
lasting a character carries, written once on their card with its whole
course: a name, its stages, how many chapters each lasts and what ends it,
one a line in the card's Status slot (`CONDITIONS_SLOT`). Several stand side
by side. Code works out the stage each has reached from the chapter count
(`deriveConditions`); nothing is stored and no model is asked. The writer
reads them in the packet's Conditions section and the Codex lists what each
character carries now. The page begins and ends conditions too: a status tag
marks the sentence where the prose gives someone a lasting condition, and one
marked `ended` the sentence where it ends one, a card's condition included
(`[[status: MC | poisoned | ended]]`). A condition the page began has no
course and stands until the page ends it. An end that ends nothing is left out
and reported among the Codex's checks.

**Holdings** — what each character has, uses, knows and is, as four facts kept
apart: a thing is *owned* (with a count) and may be *equipped* (in use);
an ability is *learning* or *learned* (with a level), and a learned one may be
*sealed*. Putting a sword away keeps it owned; sealing keeps an ability known;
*usable* is worked out (learned and not sealed). Rank belongs to the
character. The tag words: `has`, `gained`, `lost` (used up, broken, given
away, stolen, sold; with a count and reason), `equipped`, `unequipped`;
`knows`, `learning`, `learned`, `improved` (to a new level), `sealed`,
`unsealed`; `rank`. `has` and `knows` mark the first time the story shows
something a character already had. Only what happens in the story's present
counts, never a plan, promise, dream, memory or lie.

**Holding change** (`HoldingChangeAttachment`): one tag, saved as a
manuscript span attachment on its sentence, so the HARNESS, a person or a
familiar write the same record. What everyone holds is never stored:
`deriveHoldings` works it out again from each chapter's current changes, in
story order, so reading a chapter again cannot count anything twice and a
rewritten chapter changes the result. Taking a thing in hand or putting it
away shows the character has it, so the first time the story shows a thing
that way, it is recorded as held. Its rules flag a change that cannot be true
and leave it out: losing what is not held, a second gain without a count,
improving what was never begun, sealing what was never learned, a count or
level the record cannot match. Moving up a stage while still learning is
progress: the stage is recorded, and the ability stays learning until it is
learned, keeping that stage. After an edit, every later chapter is checked again.

**Closing list** (`closingHoldings`, the reply's `mainCharacterHoldings`): the
main character's things and abilities by name after the chapter. Each list is
checked against the record after its chapter; what it leaves out, and what no
tag recorded, are flagged. The 10-chapter test compares the chapters' prose
against the Codex.

**Holdings fixer** (`shared/holdingsFixer.ts`, run after commit by the
controller): the chapter's own flags (`chapterHoldingFlags`) become small
cases (`planHoldingsFix`): a sentence with its neighbours, its tags, what
the record showed before the chapter and what the chapter itself recorded
about the same item before that sentence; a closing-list name with the chapter's sentences that name
it after the chapter's own last tag for it (all of them, when it has none);
or two names that may be one entry. A closing-list name with no such sentence
(the chapter never names it, or names it only up to its own last tag for it)
is settled as fine without a call: nothing in the chapter could show a change
the tags missed. With no case left, nothing is called, so a chapter with no
flags of its own, or only settled ones, makes no call, and an earlier
chapter's flag never makes a later one call. Otherwise one `fix-holdings` call
with the chapter's own model answers every case with one of the answers it
allows: `record` (the tags are wrong; for two names, they are one entry),
`prose` (one sentence is wrong), `fine` or `major` (a contradiction too big
for one sentence or tag, recorded and left as it is). `applyHoldingsFixes`
keeps a fix only when it leaves the chapter with fewer problems: corrected
tags on the same sentence, one sentence rewritten in place (never one a Sound
Cue, speaker or appearance sits on; every span after it moves with the text by
the manuscript's own rule, `rebaseSpan`), or the chapter's new entry merged
into the one already there, which learns the new name as an alias, with the
chapter's appearances of it pointed at the entry kept. Every case's
outcome is kept on the chapter (`HarnessChapter.fixer`, in the export). How
far it may go is the host's choice (`HarnessHoldingsFixerPolicy`: off, records
only, or records and sentences); in the Library it belongs to the Familiar.

**The fixer's record checks** (`shared/recordChecks.ts`, SENSEI, 2026-11-04):
the same one fixer, with three more plain rules beside the holdings ones, so
the story runs on three calls (the writer, the tagger, and the fixer only when
needed). Someone who speaks for the first time in the chapter but has never
appeared is a case offering the sentences that name them before their first
line, and the line itself; `record` places `[[appears: Name | character]]` on
the sentence the answer chooses. A capitalized name in the chapter's prose
that no Codex entry, world card or speaker has, sharing a word with exactly
one character's name ("Inspector Wei" beside "Summit Inspector"), is a case
(at most three a chapter); `record` gives the character that name, as the
card's own when the answer's `name` says so (the old one becomes an alias),
otherwise as an alias, kept as `named` on the fix so a rewrite of the chapter
takes it back; a name answered `fine` is not asked about again. Someone whose
status before the chapter is dead and who speaks, acts or changes look in it,
with no status of this chapter before that, is a case; `record` places the
status tag the answer writes on that sentence, `fine` is a memory or a
vision, `major` a chapter that forgets the death. With Place (2026-11-04),
someone the record has in one place who first speaks, acts or changes look
in the chapter after the last place it names up to there is another known
place (a place entry or a place world card), with no place tag of this
chapter for them before that, is a case on the sentence naming that place;
`record` places the place tag the answer writes there (and gives the place
its appearance when it had none), `fine` means they are still where the
record has them. The duplicate-name check covers place entries as it does
things and abilities, and a merge moves the chapter's place tags with it.
Each fix stands only when its own rule no longer finds the problem and the
holdings are no worse. Each new information tag brings its own rules here.

**Appearances** (2026-10-14) — who and what is on the page, and how each
looks. The tag words: `appears` (`[[appears: Name | character]]` for a person
or named creature, `[[appears: Thing | thing]]` for a named object: on the
page in this chapter, tagged once a chapter in a story with cards since
2026-11-13, so the story's first one is where it stepped onto the page) and `look` (`[[look: Name | what changed]]`, a
change of look: a scar, new clothes, a breakthrough, an injury). The Chapter
Tagger reads the appearance teaching (`SEN_APPEARANCE_INSTRUCTIONS` in
`shared/appearanceSkill.ts`) and returns tag notes. Appearance is not a CAPA
writer slot; the writer reads the existing looks in Appeared. A place appears
with `[[appears: Place | place]]` or its first `[[place: Name | Place]]` tag.
Factions and sects await their own tags. An appearance (`AppearanceAttachment`, `src/narrative/appearances.ts`)
is a manuscript span attachment on its sentence; its name resolves to the
same Codex entry holdings use. Who has appeared is never stored:
`deriveAppearances` (`shared/appearances.ts`) works it out again from each
chapter's appearances, speaker lines and holding changes in reading order.
An appears tag for someone already met only shows them on the page again
(their first one, and their look, stand). Its rules flag and leave out
a look tag for someone who never appeared, and an appears tag of no known
kind; in a chapter written with the skill, someone who speaks before any tag
shows them appearing is flagged once a chapter (a group is never). The flags
join the Codex's record checks.

**Looks, on demand** (since 2026-10-17; before, a look step ran after every
chapter). After a chapter, no model is called: each appearance keeps, by code,
the writer's own description (`AppearancePassage.description`: the paragraph
from the tag's sentence, up to 480 characters by whole sentences). The next
writer reads it in Appeared (`appearedLookLine`), with every change since
("· since then: …"); the Codex shows it under Look, "In the story's words".
A full look is written only when something made from the story needs it (a
picture, a manga, a game): `controller.describeCodexLook(storyId, key)` is the
single entry point. It plans one subject from every passage of that one entry
(`planCodexLook`: the first look and the latest changes, within 2,400
characters, with a declared character's notes) and makes one `describe-looks`
call with the latest chapter's model, which writes the whole look as it stands
after the last passage: one line (`summary`) and only the traits stated (a
character's build, face, eyes, hair, skin, clothing, marks, gear; a thing's
form, size, material, colour, condition, marks), plus a `conflict` where a
passage contradicts the author's notes. A look says what someone or something
looks like, never how to show it, so a portrait, a manga page or a game model
can use the same record. The answer is read leniently (`readDescribedLooks`:
a long line is cut, the sole look of a single subject is taken whatever its
id). The look is kept on the Codex entry (`CodexEntry.look`, with `from`: the
appearance records it was written from) and reused until a new tag adds a
passage (`lookStale`); a failure is kept as `CodexEntry.lookFailure`, with the
model's own answer. Looks recorded on chapters before (`HarnessChapter.looks`)
still read.

**A card's look is its card's** (2026-11-11): for a subject whose entry is a
world card with a Look, `deriveAppearances` (given the world record) takes the
look from the card (`worldCardLook`: its Look, and every look slot a character
card fills: build, face, eyes, hair, skin, clothing, marks and bearing), marked
`fromCard`. The sentence an appears tag sits on is then only
where the story met it. No look is written for it until a look tag changes it;
then `describeCodexLook` writes one from the card's look, sent as the author's
notes, and every change.

## Former structure (corrected record)

Before the separation was implemented, the repository did not have one
independent CAPA Prompt. CAPA instructions were **split across prompt
locations**: the Author skill's instructions were written into the system
instruction, while every other generation skill's instructions were
serialized into a JSON block inside the user prompt alongside story
evidence. No skill's instructions were sent twice — an earlier draft of this
document said so, and that statement was inaccurate. The real problems were
that the same authoring instruction set was assembled in two places, and
that the frozen skill loadout (including live instruction text) was **stored
inside the context snapshot** — the object meant to be pure Story
Information — instead of existing as its own frozen CAPA Prompt. The current
chapter's assignment was also derived inline from steering history rather
than represented as an Immediate Chapter Request. Those structures have been
replaced directly; there are no compatibility aliases for them.

## Naming going forward

- New code, comments, and docs for this feature should prefer the terms
  above (CAPA, CAPA Schema, CAPA Skill, CAPA Prompt, Story Information,
  Story Information Packet, Immediate Chapter Request, Generation Model
  Call, Generated Chapter) over ad hoc phrasing, even where the current
  implementation hasn't been renamed to match yet.
- Do not introduce a second schema, assembler, or context-selection system
  under a different name for a concept already defined here (rule 7).
- Persisted field names are not storage contracts to preserve, but saved
  stories are. Any change to `HarnessWorkspaceState` or its nested
  attempt/chapter shapes must bump `HARNESS_GENERATION_SCHEMA_VERSION`
  (`src/narrative/generation.ts`) and add one explicit upgrade step to
  `HARNESS_WORKSPACE_MIGRATIONS` in `shared/repository.ts`, so existing
  stories carry over; the host keeps an untouched copy before upgrading.
  Storage with no upgrade path is preserved untouched and replaced with an
  empty workspace. Never add a compatibility alias or dual read for a
  renamed field: the upgrade step rewrites the stored shape once.
- Owner-approved resets: schema 22 (narration plus Sound Cues in the tiny
  SEN language) and schema 27 (arcs of 30 chapters) have no upgrade step.
  Every story before schema 27 was a test story planned in 100-chapter arcs,
  so the product owner chose to start fresh: earlier workspaces are
  preserved untouched and the page opens empty, and the upgrade steps for
  schemas 22 to 26 are gone. Any later reset needs the same explicit
  approval.
