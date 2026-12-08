import { describe, expect, it } from 'vitest';
import type {
  CapaPrompt,
  CapaPromptSkill,
  HarnessRequestMeasurement,
  HarnessSelectedTranslationGlossary,
  HarnessSkillApplication,
  HarnessSkillLoadoutSnapshot,
  HarnessSkillManifest,
  HarnessSkillReference,
  HarnessSkillSlotId,
  HarnessTranslationSkillMetadata,
  PacketSectionId,
} from '@seihouse/sen/harness-generation';
import type { SenLanguageCode } from '../../../lib/language';

type AssertTrue<T extends true> = T;
type MutuallyAssignable<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

interface ExpectedHarnessSkillManifest {
  id: string;
  version: string;
  name: string;
  description: string;
  slot: HarnessSkillSlotId;
  applications: HarnessSkillApplication[];
  instructions?: string;
  translation?: HarnessTranslationSkillMetadata;
  author?: string;
  assetCount?: number;
  runtimeLabel?: string;
  source?: {
    packageId: string;
    packageVersion: string;
    path: string;
    sha256: string;
    archiveSha256?: string;
    resources?: Array<{ path: string; mediaType: string; sha256: string }>;
  };
}

interface ExpectedHarnessSkillLoadoutSnapshot {
  skills: HarnessSkillManifest[];
  capturedAt: string;
  originalLanguage?: SenLanguageCode;
}

interface ExpectedCapaPromptSkill {
  id: string;
  version: string;
  name: string;
  slot: HarnessSkillSlotId;
  applications: HarnessSkillApplication[];
  authoring: boolean;
  targetLanguage?: SenLanguageCode;
  source?: HarnessSkillManifest['source'];
}

interface ExpectedCapaPrompt {
  capturedAt: string;
  skills: CapaPromptSkill[];
  text: string;
  estimatedTokens: number;
  translationGlossary?: HarnessSelectedTranslationGlossary;
}

interface ExpectedHarnessRequestMeasurement {
  systemInstructionCharacters: number;
  userPromptCharacters: number;
  responseSchemaCharacters: number;
  totalCharacters: number;
  estimatedTokens: number;
  sections: Array<{ section: PacketSectionId; characters: number }>;
}

type _CheckRef = AssertTrue<MutuallyAssignable<HarnessSkillReference, { id: string; version: string }>>;
type _CheckApp = AssertTrue<MutuallyAssignable<HarnessSkillApplication, 'generation' | 'post-commit' | 'reader'>>;
type _CheckManifest = AssertTrue<MutuallyAssignable<HarnessSkillManifest, ExpectedHarnessSkillManifest>>;
type _CheckManifestKeys = AssertTrue<MutuallyAssignable<keyof HarnessSkillManifest, keyof ExpectedHarnessSkillManifest>>;
type _CheckLoadout = AssertTrue<MutuallyAssignable<HarnessSkillLoadoutSnapshot, ExpectedHarnessSkillLoadoutSnapshot>>;
type _CheckPromptSkill = AssertTrue<MutuallyAssignable<CapaPromptSkill, ExpectedCapaPromptSkill>>;
type _CheckPrompt = AssertTrue<MutuallyAssignable<CapaPrompt, ExpectedCapaPrompt>>;
type _CheckMeasurement = AssertTrue<MutuallyAssignable<HarnessRequestMeasurement, ExpectedHarnessRequestMeasurement>>;

describe('SEN HARNESS contract type compatibility (Step 1a-4)', () => {
  it('preserves exact SEN manifest, loadout, CAPA Prompt, and request-measurement types', () => {
    const checks: [_CheckRef, _CheckApp, _CheckManifest, _CheckManifestKeys, _CheckLoadout, _CheckPromptSkill, _CheckPrompt, _CheckMeasurement] = [
      true, true, true, true, true, true, true, true,
    ];
    expect(checks.every(Boolean)).toBe(true);
  });
});
