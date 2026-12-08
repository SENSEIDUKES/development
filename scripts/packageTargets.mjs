/** Build and packed-consumer expectations. Entries come from manifests. */
const NEVER_PUBLISHED = [
  ['src/workshop/', 'Workshop module'], ['src/server/', 'backend module'],
  ['src/host/', 'concrete host adapter'], ['src/test-utils/', 'test support'],
  ['workshop.reader.', 'Workshop storage'], ['IndexedDBHarnessGenerationRepository', 'concrete persistence'],
];
/** Each package's own build configuration and declaration project. */
const CONFIGS = {
  harness: { viteConfig: 'vite.harness.config.ts', tsconfig: 'tsconfig.harness.json' },
  sen: { viteConfig: 'vite.package.config.ts', tsconfig: 'tsconfig.package.json' },
  library: { viteConfig: 'vite.library.config.ts', tsconfig: 'tsconfig.library.json' },
};
const common = id => ({
  id, name: '@seihouse/' + id, sourceDirectory: 'src/package/' + id, distDirectory: 'dist/' + id,
  styleSheet: id + '.css', ...CONFIGS[id], assets: [],
});
export const PACKAGE_TARGETS = {
  harness: {
    ...common('harness'),
    unstyledEntries: ['index'],
    forbiddenBundleContents: [...NEVER_PUBLISHED, ['@seihouse/sen', 'SEN dependency'], ['@seihouse/library', 'Library dependency'], ['@seihouse/ui', 'UI dependency'], ['@seihouse/front-desk', 'Front Desk dependency'], ['media.seihouse.org', 'first-party media'], ['celestialaudio.seihouse.org', 'first-party catalog']],
    typeDependencies: [], smokeDependencies: [],
    smokeExports: {
      '@seihouse/harness': [
        'HARNESS_PACKAGE_VERSION',
        'cloneHarnessValue',
        'defaultHarnessRuntime',
        'stableHarnessId',
        'CAPA_PROMPT_TOKEN_LIMIT',
        'HARNESS_SKILL_APPLICATIONS',
        'HARNESS_SKILL_INSTRUCTION_LIMIT',
        'assembleCapaPrompt',
        'assembleRequiredSlotSkills',
        'createHarnessSkillCatalog',
        'freezeHarnessSkillLoadout',
        'harnessSkillKey',
        'isAuthoringHarnessSkill',
        'managedCapaSkillSignature',
        'resolveHarnessSkill',
        'resolveManagedCapaSkills',
        'validateHarnessSkillManifest',
        'DEFAULT_CHARACTERS_PER_TOKEN',
        'estimateSectionTokens',
        'isProtectedSection',
        'measureSection',
        'assertPromptSkeleton',
        'composePromptParts',
        'promptSkeletonHeadingsOf',
        'promptSkeletonParts',
      ],
    },
    smokeTypes: `
      import {
        HARNESS_PACKAGE_VERSION,
        assembleCapaPrompt,
        composePromptParts,
        createHarnessSkillCatalog,
        freezeHarnessSkillLoadout,
        measureSection,
        type CapaSlotDefinition,
        type HarnessSkillManifest,
      } from '@seihouse/harness';
      type StudioSlot = 'engineer' | 'tone';
      const slots: readonly CapaSlotDefinition<StudioSlot, 'mix', 'phase'>[] = [
        { id: 'engineer', label: 'Engineer', description: 'Mix strategy.', readBy: 'mix', installable: true },
        { id: 'tone', label: 'Tone', description: 'Phase-managed rules.', readBy: 'mix', managedBy: 'phase', installable: false },
      ];
      const manifest: HarnessSkillManifest<StudioSlot> = {
        id: 'studio.engineer', version: '1.0.0', name: 'Mix Engineer', description: 'Guides the mix.',
        slot: 'engineer', applications: ['generation'], instructions: 'Balance vocals first.',
      };
      const catalog = createHarnessSkillCatalog([manifest], slots);
      const loadout = freezeHarnessSkillLoadout({ slots, equipped: { engineer: manifest }, catalog, capturedAt: '2026-12-08T00:00:00.000Z' });
      const capa = assembleCapaPrompt({ slots, loadout });
      const section = measureSection('session', { bpm: 120 }, { protected: true });
      const prompt = composePromptParts(['role', 'how'] as const, { role: '# ROLE', how: '# HOW' }, { role: 'Mix.', how: capa.text });
      void HARNESS_PACKAGE_VERSION; void section; void prompt;
    `,
  },
  sen: {
    ...common('sen'),
    unstyledEntries: ['index', 'audio', 'contracts', 'generation', 'reader-runtime', 'translation', 'arc-goals', 'harness-generation', 'presentation', 'meaning-engine'],
    forbiddenBundleContents: [...NEVER_PUBLISHED, ['@seihouse/library', 'Library dependency'], ['media.seihouse.org/SEN/AUDIO/', 'first-party audio catalog'], ['library-auth-backdrop', 'Library auth artwork']],
    typeDependencies: ['harness'], smokeDependencies: ['harness'],
    smokeExports: {
      '@seihouse/sen/meaning-engine': ['packFingerprint', 'meaningSimilarity', 'meaningFit', 'pickSpread'],
      '@seihouse/sen/highlight-engine': ['HighlightEngine', 'usePassageSelection', 'normalizePassageSelection', 'replacePassage', 'createManualSoundCue', 'ManualCuePicker'],
      '@seihouse/sen': ['NarrativePresentationProvider', 'SEN_PACKAGE_VERSION'],
      '@seihouse/sen/presentation': ['NarrativeArtProvider', 'NarrativeTextBox', 'AmbientEffect'],
      '@seihouse/sen/contracts': ['DEFAULT_SEN_LANGUAGE_CODE'],
      '@seihouse/sen/color-codes': ['COLOR_CODES', 'getColorCodeValue', 'resolveCharacterRelationshipColorCode'],
      '@seihouse/sen/cards': ['CodexCard', 'CodexHovercard', 'CharacterCard', 'LocationCard', 'SystemBlock', 'WorldNotice', 'FateResultCard'],
      '@seihouse/sen/reader-chamber': ['ReaderChamber', 'ReaderViewport'],
      '@seihouse/sen/inline-audio': ['InlineAudio', 'InlineAudioControl', 'InlineAudioText', 'MixerCueControl', 'SOUND_CUE_ENERGY_VOLUME'],
      '@seihouse/sen/reader-codex': ['CodexProvider', 'ReaderCodexCharacters', 'createCodexHighlighter'],
      '@seihouse/sen/reader-runtime': ['ReaderRuntimeProvider', 'useReadAloud', 'buildReadAloudScript', 'findSpokenLines', 'chooseDefaultVoices', 'createWebSpeechEngine', 'storySoundtrack', 'StorySoundtrack', 'readSoundtrackChoice', 'writeSoundtrackChoice', 'piecesForMood'],
      '@seihouse/sen/translation': ['ReaderTranslationController', 'ReaderTranslationRuntimeProvider'],
      '@seihouse/sen/manifestations': ['ManifestationReveal'],
      '@seihouse/sen/motion-picture': ['MotionPicture'],
      '@seihouse/sen/audio': ['parseAudioCues', 'createMediaCatalog', 'placeSoundCues', 'NarrativeAudioProvider', 'soundtrackVocabulary'],
      '@seihouse/sen/story-seed': ['SparksButton', 'Sparks', 'OriginGenrePicker', 'StoryFoundationEditor', 'createEmptyStorySeedInput', 'parseStorySeedJson', 'describeStoryLengthProblem'],
      '@seihouse/sen/generation': ['readMarks', 'TAG_WORDS'],
      '@seihouse/sen/harness-generation': ['HarnessGenerationController', 'createHarnessSenStory', 'HarnessReaderSession', 'SEN_SPEAKERS_INSTRUCTIONS', 'SEN_HOLDINGS_INSTRUCTIONS', 'SEN_SOUND_CUES_INSTRUCTIONS', 'SEN_SOUNDTRACK_INSTRUCTIONS', 'chapterSoundtrack', 'HARNESS_TAG_RULES', 'deriveHoldings', 'holdingsSection', 'deriveStoryCodex', 'StoryCodex', 'harnessFailedWrite', 'chapterTitleText', 'chapterRewriteGap', 'withoutLatestChapter', 'planHoldingsFix', 'applyHoldingsFixes', 'CHAPTER_REWRITE_NOTE_LIMIT'],
      '@seihouse/sen/arc-goals': ['ARC_LENGTH', 'STORY_LENGTH_ARCS'],
    },
    smokeTypes: `
      import type { PassageSelection, TextHighlightBlock, HighlightEngineProps } from '@seihouse/sen/highlight-engine';
      const passage: PassageSelection = { blockId: 'publisher-paragraph', selectedText: 'text', startOffset: 0, endOffset: 4 };
      const textBlock: TextHighlightBlock = { id: passage.blockId, text: 'text' };
      const highlightProps: HighlightEngineProps = { blocks: [textBlock], onBlocksChange: (blocks, edit) => { void blocks; void edit.operation; } };
      void highlightProps;
      import type { StoryWorld, StoryBlock, ReaderChapter, NarrativeUsagePort } from '@seihouse/sen/contracts';
      import type { ReaderRuntime, ReadAloudScript, ReadAloudVoicePicks, SpeakerAttachment } from '@seihouse/sen/reader-runtime';
      const picks: ReadAloudVoicePicks = { en: { narrator: ['Publisher Voice'] } };
      const script: ReadAloudScript = { version: 1, lines: [] };
      declare const speaker: SpeakerAttachment;
      void picks; void script; void speaker.payload.protagonist;
      import type { SparkHost, StorySparkUsage, StorySeedInput, StorySeedRepository } from '@seihouse/sen/story-seed';
      import type { HarnessStory, HarnessGenerationModelAdapter, CodexEntry, HoldingChangeAttachment, HoldingsSection, HarnessHoldingsFixRecord, HarnessHoldingsFixerPolicy, HarnessChapterRewrite } from '@seihouse/sen/harness-generation';
      declare const change: HoldingChangeAttachment;
      const fixerPolicy: HarnessHoldingsFixerPolicy = 'records-only';
      declare const fixRecord: HarnessHoldingsFixRecord;
      const rewriteRequest: HarnessChapterRewrite = { replacesChapterId: 'publisher-chapter', previous: { title: 'A Title' } };
      void fixerPolicy; void fixRecord.fixes; void rewriteRequest;
      const entry: Pick<CodexEntry, 'kind' | 'name'> = { kind: 'thing', name: 'Publisher Relic' };
      const holdings: HoldingsSection = { characters: [{ name: 'Publisher Hero', mainCharacter: true, inHand: [entry.name] }] };
      void change.payload.verb; void holdings;
      import type { ChapterContent } from '@seihouse/sen/generation';
      import type { FrozenNarrativeMedia, NarrativeAudioPlayback } from '@seihouse/sen/audio';
      interface PublisherAccount { publisherUserId: string; imprint: string }
      declare const account: PublisherAccount;
      declare const repository: StorySeedRepository;
      declare const customSeed: StorySeedInput;
      const sparkHost: SparkHost = { checkSparks: async () => ({ configured: true, usage: { unlimited: true } }), requestSpark: async (request, signal, onUsage) => { onUsage?.({ unlimited: true }); void signal; return { premise: 'A flower awakens.', genre: request.genre ?? 'Flower Cultivation', title: 'Flower', style: 'chinese', survival: false, inventedGenre: false }; } };
      const sparkUsage: StorySparkUsage = { unlimited: false, limit: 20, remaining: 19, resetsAt: null };
      void sparkHost; void sparkUsage;
      void repository.create(account.publisherUserId, customSeed, undefined, 'en');
      declare const block: NonNullable<ChapterContent['blocks']>[number];
      const readerBlock: NonNullable<ReaderChapter['blocks']>[number] = block;
      type All = [StoryWorld, StoryBlock, NarrativeUsagePort, ReaderRuntime, StorySeedInput, HarnessStory, HarnessGenerationModelAdapter, FrozenNarrativeMedia, NarrativeAudioPlayback, PublisherAccount];
      void readerBlock;
    `,
  },
  library: {
    ...common('library'),
    unstyledEntries: ['index', 'cultivation', 'energy', 'dao-pillar', 'media', 'presentation', 'model-router-server'],
    forbiddenBundleContents: NEVER_PUBLISHED,
    typeDependencies: ['harness', 'sen'], smokeDependencies: ['harness', 'sen'],
    smokeExports: {
      '@seihouse/library': ['LIBRARY_PACKAGE_VERSION'],
      '@seihouse/library/presentation': ['LibraryPresentationProvider'],
      '@seihouse/library/profile': ['LibraryProfile', 'UserProfileServicesProvider', 'notYetBuiltNote'],
      '@seihouse/library/energy': ['EnergyPanel', 'EnergyClientProvider', 'createHttpEnergyClient'],
      '@seihouse/library/familiar': ['Familiar', 'FamiliarSprite', 'FamiliarHero', 'FamiliarCompanion', 'FamiliarRecall', 'FamiliarStage', 'FamiliarSettingsMenu', 'FamiliarGuidesTab', 'FamiliarFrontDesk', 'familiarActionPolicy', 'familiarFrontDeskSetup', 'normalizeFamiliarGuidesSeen', 'FamiliarsClientProvider', 'createHttpFamiliarsClient', 'activeNameEffect', 'FamiliarNameEffect'],
      '@seihouse/library/cultivation': ['ClosedDoorCultivationModal', 'QiClientProvider', 'createHttpQiClient', 'DaoXpClientProvider', 'createHttpDaoXpClient', 'getDaoRankData'],
      '@seihouse/library/dao-pillar': ['DaoPillarView', 'DaoPillarClientProvider'],
      '@seihouse/library/relics': ['RelicReveal', 'FateSurvivalRelicsPanel', 'RelicsClientProvider', 'createHttpRelicsClient'],
      '@seihouse/library/rewards': ['AchievementsPanel', 'MysteryScrollReveal', 'RewardRevealCard', 'AchievementsClientProvider', 'createHttpAchievementsClient', 'describeRewardGrants'],
      '@seihouse/library/shell': ['LibraryNavigation', 'LibraryDestinationsProvider', 'useLibraryBottomClearance', 'WorkspaceShell', 'WorkspaceHeader', 'HeaderSoundControl', 'useMenuMusic', 'readMenuMusic'],
      '@seihouse/library/home': ['LightNovelsHome', 'StoryDetailScreen'],
      '@seihouse/library/discover': ['Discover', 'releaseAge'],
      '@seihouse/library/world-card': ['WorldCard', 'WorldCardInfo'],
      '@seihouse/library/story-seed': ['CreationModal', 'StoryCreationProvider', 'harnessStoryStartFromSeed'],
      '@seihouse/library/generation': ['HarnessGenerationWorkspace'],
      '@seihouse/library/media': ['createLibraryMediaPort', 'validateMediaPack'],
      '@seihouse/library/manifestations': ['GenerationOverlay', 'CompactGenerationOverlay', 'StatusMessage', 'ProgressIndicator', 'AmbientEffects', 'ProgressLabel', 'AILoadingVeil'],
      '@seihouse/library/stories': ['useLibraryStories', 'StoryPages', 'harnessStoryDisplay', 'storyHomeWorlds', 'LIBRARY_READ_ALOUD_VOICES', 'StorySettings', 'CreateStorySettings', 'useStorySettingsDraft', 'applyStorySettingsDraft', 'storyCoverRequest'],
    },
    smokeTypes: `
      import type { UserProfileFeature, UserProfileNotYetBuilt, UserProfileServices } from '@seihouse/library/profile';
      import type { EnergyClient } from '@seihouse/library/energy';
      import type { FamiliarDefinition, FamiliarStageProps } from '@seihouse/library/familiar';
      import type { QiClient } from '@seihouse/library/cultivation';
      import type { FateSurvivalRelicView, RelicsClient } from '@seihouse/library/relics';
      import type { AchievementsClient, MysteryScrollView, RewardGrant } from '@seihouse/library/rewards';
      import type { FamiliarsClient, FamiliarTrainingSnapshot } from '@seihouse/library/familiar';
      import type { DaoXpClient } from '@seihouse/library/cultivation';
      import type { HarnessGenerationWorkspaceProps } from '@seihouse/library/generation';
      import type { LibraryStories, LibraryStoriesOptions, StoryPagesProps, StoryCoverRequest, StoryCoverService, StorySettingsDraft } from '@seihouse/library/stories';
      import type { ModelRouterConfig, TextGenerationRequest, SpeechGenerationRequest, ImageGenerationRequest, GenerationResult } from '@seihouse/library/model-router-server';
      type All = [UserProfileServices, UserProfileFeature, UserProfileNotYetBuilt, EnergyClient, FamiliarDefinition, FamiliarStageProps, QiClient, DaoXpClient, FateSurvivalRelicView, RelicsClient, AchievementsClient, MysteryScrollView, RewardGrant, FamiliarsClient, FamiliarTrainingSnapshot, HarnessGenerationWorkspaceProps, LibraryStories, LibraryStoriesOptions, StoryPagesProps, StoryCoverRequest, StoryCoverService, StorySettingsDraft, ModelRouterConfig, TextGenerationRequest, SpeechGenerationRequest, ImageGenerationRequest, GenerationResult];
    `,
  },
};
export const resolveTarget = id => {
  if (!PACKAGE_TARGETS[id]) throw new Error('Unknown package target: ' + id);
  return PACKAGE_TARGETS[id];
};
