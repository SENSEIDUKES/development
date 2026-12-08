import { describe, expect, it } from 'vitest';
import * as harnessGenerationExports from '@seihouse/sen/harness-generation';
import {
  HARNESS_GENERATION_SCHEMA_VERSION,
  HarnessGenerationController,
  SEN_BLUEPRINT_DEFAULT_SKILLS,
  SEN_FATE_SURVIVAL_SKILL,
  SEN_NOVEL_AUTHOR_SKILL,
  SEN_READING_MODE_SKILLS,
  assembleBlueprintSkills,
  assembleCapaPrompt,
  buildImmediateChapterRequest,
  buildMissionReminder,
  compileStoryInformationPacket,
  createEmptyHarnessWorkspaceState,
  createHarnessSkillCatalog,
  createHarnessStory,
  freezeHarnessSkillLoadout,
  includeBundledHarnessSkills,
  managedCapaSkillSignature,
  readHarnessWorkspaceState,
  validateHarnessSkillManifest,
  validateTranslationGlossaryResource,
  type HarnessGenerationModelAdapter,
  type HarnessSkillManifest,
  type HarnessStoryMode,
  type HarnessWorkspaceState,
} from '@seihouse/sen/harness-generation';
import type { ArcPlan } from '@seihouse/sen/arc-goals';
import type { ChapterWritingStyle } from '../../../narrative/readingMode';
import type { SenLanguageCode } from '../../../lib/language';
import { buildHarnessGenerationPrompt } from '../../../server/harness-generation/prompt';
import { InMemoryHarnessGenerationRepository } from '../../../test-utils/InMemoryHarnessGenerationRepository';
import { writtenChapter } from '../../../test-utils/writtenChapter';
import preExtractionWorkspace from '../../../test-utils/fixtures/preExtractionWorkspace.json';
import type { HarnessRuntime } from './ids';

const CAPTURED_AT = '2026-12-08T12:00:00.000Z';

const makeRuntime = (tag: string): HarnessRuntime => {
  let id = 0;
  let seconds = 0;
  return {
    createId: prefix => `${prefix}_${tag}_${++id}`,
    now: () => new Date(Date.UTC(2026, 11, 8, 12, 0, seconds++)).toISOString(),
  };
};

const ARC_PLAN: ArcPlan = {
  arcNumber: 1,
  goals: [
    { id: 'arc-1-gate', text: 'Reach the mountain gate.', chapters: 8 },
    { id: 'arc-1-trial', text: 'Pass the outer trial.', chapters: 8 },
    { id: 'arc-1-seal', text: 'Break the stone seal.', chapters: 7 },
    { id: 'arc-1-oath', text: 'Swear the disciple oath.', chapters: 7 },
  ],
};

const PACING_SKILL: HarnessSkillManifest = validateHarnessSkillManifest({
  id: 'golden.pacing',
  version: '1.0.0',
  name: 'Golden Pacing',
  description: 'Controls beat spacing across chapters.',
  slot: 'pacing',
  applications: ['generation'],
  instructions: 'Space beats deliberately across scenes and never rush turning points.',
});

const CONTINUITY_SKILL: HarnessSkillManifest = validateHarnessSkillManifest({
  id: 'golden.continuity',
  version: '1.0.0',
  name: 'Golden Continuity',
  description: 'Preserves long-range story continuity.',
  slot: 'continuity',
  applications: ['generation'],
  instructions: 'Carry injuries, promises, and carried items accurately into every scene.',
});

const STYLE_SKILL: HarnessSkillManifest = validateHarnessSkillManifest({
  id: 'golden.style',
  version: '1.0.0',
  name: 'Golden Style',
  description: 'Shapes prose cadence.',
  slot: 'style',
  applications: ['generation'],
  instructions: 'Use concrete sensory details and crisp dialogue.',
});

const JAPANESE_TRANSLATION_SKILL: HarnessSkillManifest = validateHarnessSkillManifest({
  id: 'golden.translation.ja',
  version: '1.0.0',
  name: 'Golden Japanese Translation',
  description: 'Fixture Japanese writing package with glossary.',
  slot: 'translation',
  applications: ['generation', 'reader'],
  instructions: 'Write reader-facing prose in natural Japanese while keeping machine-facing fields canonical English.',
  source: {
    packageId: 'pkg-golden-ja',
    packageVersion: '1.0.0',
    path: 'skills/ja.md',
    sha256: 'sha256-golden-ja',
    archiveSha256: 'sha256-golden-ja-archive',
    resources: [{ path: 'skills/glossary.json', mediaType: 'application/json', sha256: 'sha256-golden-glossary' }],
  },
  translation: {
    targetLanguage: 'ja',
    glossary: validateTranslationGlossaryResource({
      targetLanguage: 'ja',
      source: { path: 'skills/glossary.json', sha256: 'sha256-golden-glossary' },
      entries: [
        { term: 'Qi', aliases: ['Mountain Qi'], translation: '気', note: 'Keep classical register' },
        { term: 'Jade Slip', translation: '玉簡' },
        { term: 'Sky Citadel', translation: '天空城' },
      ],
    }, 'ja'),
  },
});

const buildStoryFixture = (options: {
  tag: string;
  fateMode: HarnessStoryMode;
  readingMode: ChapterWritingStyle;
  language: SenLanguageCode;
  withTranslationPackage?: boolean;
}) => {
  const runtime = makeRuntime(options.tag);
  const created = createHarnessStory(
    createEmptyHarnessWorkspaceState(),
    {
      title: 'Azure Ascent',
      premise: 'Yi Chen refines Qi and carries a Jade Slip to the Azure Sect gate.',
      destinedEnding: 'Yi Chen leads the Azure Sect to glory.',
      initialArcPlan: ARC_PLAN,
      fatePressure: 'heaven',
      fateSurvival: { enabled: options.fateMode === 'survival' },
      openingSituation: 'Yi Chen waits at the outer gate at dusk.',
      toneStyle: 'Fierce and lyrical.',
      cast: [{ name: 'Yi Chen', role: 'Disciple', isMainCharacter: true }],
      worldAtChapterZero: {
        cards: [
          {
            key: 'world:character:yi-chen',
            kind: 'character',
            name: 'Yi Chen',
            mainCharacter: true,
            enteredInChapter: 0,
            slots: {
              bio: 'An outer-gate hopeful.',
              role: 'Disciple',
              eyeColor: 'Dark brown',
              rankLevel: 'Stage 1',
              holds: 'Jade Slip',
              knows: 'Azure Breathing',
            },
          },
          {
            key: 'world:thing:jade-slip',
            kind: 'thing',
            name: 'Jade Slip',
            enteredInChapter: 0,
            slots: { appearance: 'A pale green slip engraved with fine script.', holder: 'Yi Chen' },
          },
        ],
      },
    },
    options.language,
    runtime,
  );
  const { state, story, foundation } = created;
  story.chapterWritingStyle = options.readingMode;
  story.skillLoadout = {
    author: { id: SEN_NOVEL_AUTHOR_SKILL.id, version: SEN_NOVEL_AUTHOR_SKILL.version },
    pacing: { id: PACING_SKILL.id, version: PACING_SKILL.version },
    continuity: { id: CONTINUITY_SKILL.id, version: CONTINUITY_SKILL.version },
    style: { id: STYLE_SKILL.id, version: STYLE_SKILL.version },
  };
  story.hardPins = [
    { id: 'hp_1', text: 'Yi Chen never abandons the Jade Slip.', createdAt: CAPTURED_AT, updatedAt: CAPTURED_AT },
  ];
  story.arcPlans = [{ plan: ARC_PLAN, effectiveChapter: 1, reason: 'initial' }];

  if (options.fateMode === 'survival') {
    story.nextChapterDirection = {
      id: 'dir_1',
      forChapter: 1,
      choice: { kind: 'reader', text: 'Yi Chen tests the gate seal with his own Qi.' },
      chosenAt: CAPTURED_AT,
    };
  } else {
    story.rhythmRecommendation = {
      fatePressure: 'heaven',
      fatePressureSource: 'story',
      forChapterNumber: 1,
      recommendedFunction: 'progression',
      reason: 'Heaven pressure favors momentum at the opening.',
      recentFunctions: [],
      weights: { progression: 3, worldBuilding: 1, conflict: 2 },
      blocked: [],
      computedAt: CAPTURED_AT,
    };
  }

  const extraSkills = [
    PACING_SKILL,
    CONTINUITY_SKILL,
    STYLE_SKILL,
    ...(options.withTranslationPackage ? [JAPANESE_TRANSLATION_SKILL] : []),
  ];
  const catalog = createHarnessSkillCatalog(includeBundledHarnessSkills(extraSkills));
  const attemptId = `hga_${options.tag}`;
  const packet = compileStoryInformationPacket(state, story, foundation, attemptId, runtime);
  const immediateChapterRequest = buildImmediateChapterRequest(story);
  const loadout = freezeHarnessSkillLoadout(story, catalog, CAPTURED_AT, options.fateMode);
  const capaPrompt = assembleCapaPrompt(loadout, {
    storyInformation: packet,
    immediateChapterRequest,
  });
  const missionReminder = buildMissionReminder(capaPrompt);
  const prompt = buildHarnessGenerationPrompt({
    storyId: story.id,
    attemptId,
    model: 'google/gemini-3.1-flash-lite',
    capaPrompt,
    storyInformation: packet,
    missionReminder,
    immediateChapterRequest,
  });
  const promptWithInlineSchema = buildHarnessGenerationPrompt(
    {
      storyId: story.id,
      attemptId,
      model: 'openai/gpt-6.1-terra',
      capaPrompt,
      storyInformation: packet,
      missionReminder,
      immediateChapterRequest,
    },
    true,
  );
  const signature = managedCapaSkillSignature(loadout.skills);

  return {
    loadout,
    capaPrompt,
    missionReminder,
    packet,
    prompt: {
      systemInstruction: prompt.systemInstruction,
      userPrompt: prompt.userPrompt,
      measurement: prompt.measurement,
    },
    promptWithInlineSchema: {
      systemInstruction: promptWithInlineSchema.systemInstruction,
      userPrompt: promptWithInlineSchema.userPrompt,
      measurement: promptWithInlineSchema.measurement,
    },
    signature,
  };
};

const captureError = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('Expected function to throw.');
};

describe('PR 1 golden snapshots (before/after extraction proof)', () => {
  it('matches the exact public export-name list of @seihouse/sen/harness-generation', () => {
    expect(Object.keys(harnessGenerationExports).sort()).toMatchSnapshot();
    expect(HARNESS_GENERATION_SCHEMA_VERSION).toBe(50);
  });

  const matrix: Array<{
    name: string;
    fateMode: HarnessStoryMode;
    readingMode: ChapterWritingStyle;
    language: SenLanguageCode;
    withTranslationPackage?: boolean;
  }> = [
    { name: 'regular-reader-english-standard', fateMode: 'regular', readingMode: 'Standard', language: 'en' },
    { name: 'fate-survival-english-standard', fateMode: 'survival', readingMode: 'Standard', language: 'en' },
    { name: 'reading-mode-clear-reading', fateMode: 'regular', readingMode: 'Clear Reading', language: 'en' },
    { name: 'reading-mode-easy-read', fateMode: 'regular', readingMode: 'Easy Read', language: 'en' },
    { name: 'reading-mode-literal-reading', fateMode: 'regular', readingMode: 'Literal Reading', language: 'en' },
    { name: 'non-english-without-translation-package', fateMode: 'regular', readingMode: 'Standard', language: 'ja', withTranslationPackage: false },
    { name: 'non-english-with-translation-package-and-glossary', fateMode: 'regular', readingMode: 'Standard', language: 'ja', withTranslationPackage: true },
    { name: 'fate-survival-clear-reading-japanese-with-glossary', fateMode: 'survival', readingMode: 'Clear Reading', language: 'ja', withTranslationPackage: true },
  ];

  for (const scenario of matrix) {
    it(`preserves exact frozen loadout, CAPA Prompt, Mission Reminder, packet, prompts, measurement, and signature for ${scenario.name}`, () => {
      const result = buildStoryFixture({
        tag: scenario.name,
        fateMode: scenario.fateMode,
        readingMode: scenario.readingMode,
        language: scenario.language,
        withTranslationPackage: scenario.withTranslationPackage,
      });
      expect(result).toMatchSnapshot();
    });
  }

  it('preserves exact assembleBlueprintSkills output (canonical and shuffled input)', () => {
    const [origin, world, arc] = SEN_BLUEPRINT_DEFAULT_SKILLS;
    const canonical = assembleBlueprintSkills(SEN_BLUEPRINT_DEFAULT_SKILLS);
    const shuffled = assembleBlueprintSkills([arc, origin, world]);
    expect(shuffled).toBe(canonical);
    expect(canonical).toMatchSnapshot();
  });

  it('preserves exact managedCapaSkillSignature outputs across managed-slot states', () => {
    const signatures = {
      none: managedCapaSkillSignature([SEN_NOVEL_AUTHOR_SKILL]),
      fateOnly: managedCapaSkillSignature([SEN_NOVEL_AUTHOR_SKILL, SEN_FATE_SURVIVAL_SKILL]),
      accessibilityOnly: managedCapaSkillSignature([SEN_NOVEL_AUTHOR_SKILL, SEN_READING_MODE_SKILLS['Easy Read']]),
      translationOnly: managedCapaSkillSignature([SEN_NOVEL_AUTHOR_SKILL, JAPANESE_TRANSLATION_SKILL]),
      allThree: managedCapaSkillSignature([
        JAPANESE_TRANSLATION_SKILL,
        SEN_READING_MODE_SKILLS['Literal Reading'],
        SEN_FATE_SURVIVAL_SKILL,
        SEN_NOVEL_AUTHOR_SKILL,
      ]),
    };
    expect(signatures).toMatchSnapshot();
  });

  it('preserves exact error messages for missing Author, missing equipped skill, invalid slots, budget, and blueprint errors', () => {
    const runtime = makeRuntime('errors');
    const { story } = createHarnessStory(createEmptyHarnessWorkspaceState(), { premise: 'Test premise.' }, 'en', runtime);
    const authorOnlyCatalog = createHarnessSkillCatalog([SEN_NOVEL_AUTHOR_SKILL]);
    const emptyCatalog = createHarnessSkillCatalog([]);

    const missingAuthorFreeze = captureError(() => {
      story.skillLoadout = {};
      freezeHarnessSkillLoadout(story, emptyCatalog, CAPTURED_AT);
    });

    const missingAuthorAssemble = captureError(() =>
      assembleCapaPrompt({ capturedAt: CAPTURED_AT, skills: [PACING_SKILL] }),
    );

    const missingEquippedFreeze = captureError(() => {
      story.skillLoadout = {
        author: { id: SEN_NOVEL_AUTHOR_SKILL.id, version: SEN_NOVEL_AUTHOR_SKILL.version },
        pacing: { id: 'missing.pacing', version: '2.0.0' },
      };
      freezeHarnessSkillLoadout(story, authorOnlyCatalog, CAPTURED_AT);
    });

    const wrongSlotFreeze = captureError(() => {
      const wrongCatalog = createHarnessSkillCatalog([SEN_NOVEL_AUTHOR_SKILL, PACING_SKILL]);
      story.skillLoadout = {
        author: { id: SEN_NOVEL_AUTHOR_SKILL.id, version: SEN_NOVEL_AUTHOR_SKILL.version },
        style: { id: PACING_SKILL.id, version: PACING_SKILL.version },
      };
      freezeHarnessSkillLoadout(story, wrongCatalog, CAPTURED_AT);
    });

    const unsupportedSlotFreeze = captureError(() => {
      story.skillLoadout = {
        author: { id: SEN_NOVEL_AUTHOR_SKILL.id, version: SEN_NOVEL_AUTHOR_SKILL.version },
        media: { id: 'bad.media', version: '1.0.0' },
      } as unknown as typeof story.skillLoadout;
      freezeHarnessSkillLoadout(story, authorOnlyCatalog, CAPTURED_AT);
    });

    const unsupportedSlotAssemble = captureError(() =>
      assembleCapaPrompt({
        capturedAt: CAPTURED_AT,
        skills: [SEN_NOVEL_AUTHOR_SKILL, { ...PACING_SKILL, slot: 'origin' }],
      }),
    );

    const budgetExceededAssemble = captureError(() => {
      const longSkill = { ...PACING_SKILL, instructions: 'x'.repeat(16_000) };
      assembleCapaPrompt({
        capturedAt: CAPTURED_AT,
        skills: [SEN_NOVEL_AUTHOR_SKILL, longSkill, { ...longSkill, id: 'golden.style.long', slot: 'style' }],
      });
    });

    const missingFateBundled = captureError(() => {
      story.skillLoadout = { author: { id: SEN_NOVEL_AUTHOR_SKILL.id, version: SEN_NOVEL_AUTHOR_SKILL.version } };
      freezeHarnessSkillLoadout(story, authorOnlyCatalog, CAPTURED_AT, 'survival');
    });

    const missingReadingModeBundled = captureError(() => {
      story.skillLoadout = { author: { id: SEN_NOVEL_AUTHOR_SKILL.id, version: SEN_NOVEL_AUTHOR_SKILL.version } };
      story.chapterWritingStyle = 'Clear Reading';
      freezeHarnessSkillLoadout(story, authorOnlyCatalog, CAPTURED_AT, 'regular');
    });

    const [origin, world, arc] = SEN_BLUEPRINT_DEFAULT_SKILLS;
    const blueprintMissingSlot = captureError(() => assembleBlueprintSkills([origin, world]));
    const blueprintWrongSlot = captureError(() => assembleBlueprintSkills([origin, world, arc, SEN_NOVEL_AUTHOR_SKILL]));

    const validationErrors = {
      emptyId: captureError(() => validateHarnessSkillManifest({ ...PACING_SKILL, id: ' ' })),
      unsupportedSlot: captureError(() =>
        validateHarnessSkillManifest({ ...PACING_SKILL, slot: 'media' as unknown as HarnessSkillManifest['slot'] }),
      ),
      emptyApplications: captureError(() => validateHarnessSkillManifest({ ...PACING_SKILL, applications: [] })),
      unsupportedApplication: captureError(() =>
        validateHarnessSkillManifest({
          ...PACING_SKILL,
          applications: ['unknown' as unknown as HarnessSkillManifest['applications'][number]],
        }),
      ),
      missingInstructions: captureError(() => validateHarnessSkillManifest({ ...PACING_SKILL, instructions: '  ' })),
      tooLongInstructions: captureError(() =>
        validateHarnessSkillManifest({ ...PACING_SKILL, instructions: 'a'.repeat(16_001) }),
      ),
      translationOnWrongSlot: captureError(() =>
        validateHarnessSkillManifest({ ...PACING_SKILL, translation: { targetLanguage: 'ja' } }),
      ),
    };

    expect({
      missingAuthorFreeze,
      missingAuthorAssemble,
      missingEquippedFreeze,
      wrongSlotFreeze,
      unsupportedSlotFreeze,
      unsupportedSlotAssemble,
      budgetExceededAssemble,
      missingFateBundled,
      missingReadingModeBundled,
      blueprintMissingSlot,
      blueprintWrongSlot,
      validationErrors,
    }).toMatchSnapshot();
  });

  it('opens a pre-extraction schema-50 saved workspace untouched and writes Chapter 2 cleanly', async () => {
    const saved = readHarnessWorkspaceState(preExtractionWorkspace as unknown as HarnessWorkspaceState);
    expect(saved.schemaVersion).toBe(50);
    expect(saved.stories).toHaveLength(1);
    expect(saved.chapters).toHaveLength(1);
    expect(saved.attempts).toHaveLength(1);

    const repository = new InMemoryHarnessGenerationRepository(saved);
    const receipt = {
      provider: 'fixture',
      model: 'fixture-model',
      generatedAt: '2026-12-08T12:05:00.000Z',
      durationMs: 12,
      usage: { source: 'reported' as const, inputTokens: 120, outputTokens: 210, totalTokens: 330 },
    };
    const modelAdapter: HarnessGenerationModelAdapter = {
      getServerInfo: async () => ({
        provider: 'fixture',
        configured: true,
        models: [{ id: 'fixture-model', label: 'Fixture' }],
        defaultModel: 'fixture-model',
      }),
      arcOperation: async () => ({
        rawProviderResponse: JSON.stringify({ plan: ARC_PLAN, destinedEnding: 'Yi Chen unites the mountain sects.' }),
        providerReceipt: receipt,
      }),
      generate: async () => ({
        rawProviderResponse: JSON.stringify(
          writtenChapter({
            title: 'Beyond the Arch',
            paragraphs: [
              'Yi Chen crossed the stone arch with the Jade Slip warm in his sleeve.',
              'The courtyard ahead rang with steel as outer disciples trained in the mist.',
            ],
            mainCharacterHoldings: ['Jade Slip'],
            arcCompletion: { goalId: 'arc-1-gate', completed: false, evidence: '' },
            recap: 'Yi Chen entered the outer courtyard beyond the mountain gate.',
            chapterFunction: 'worldBuilding',
            nextProgression: 'Yi Chen registers for the outer trial.',
            nextWorldBuilding: 'He learns the rules of the Azure Hall.',
            nextConflict: 'An older disciple challenges his claim to the slip.',
          }),
        ),
        providerReceipt: receipt,
      }),
    };

    const controller = new HarnessGenerationController({
      repository,
      modelAdapter,
      runtime: makeRuntime('post_open'),
      installedSkills: [SEN_NOVEL_AUTHOR_SKILL, PACING_SKILL, JAPANESE_TRANSLATION_SKILL],
    });
    const hydrated = await controller.hydrate();
    expect(hydrated.stories[0].id).toBe(saved.stories[0].id);
    expect(hydrated.attempts[0].capaPrompt).toEqual(saved.attempts[0].capaPrompt);

    await controller.generateNextChapter(saved.stories[0].id, 'fixture-model');
    const after = repository.snapshot();
    expect(after.schemaVersion).toBe(50);
    expect(after.chapters.map(chapter => chapter.chapterNumber)).toEqual([1, 2]);
    // Chapter 1's frozen attempt stays identical.
    expect(after.attempts[0]).toEqual(saved.attempts[0]);
    // Chapter 2's frozen CAPA Prompt matches the exact expected snapshot.
    expect({
      capaPrompt: after.attempts[1].capaPrompt,
      missionReminder: after.attempts[1].missionReminder,
      storyInformation: after.attempts[1].storyInformation,
    }).toMatchSnapshot();
  });
});
