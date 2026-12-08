/**
 * `@seihouse/harness` — neutral HARNESS core.
 *
 * Plain TypeScript with zero React, zero browser-only APIs, zero UI
 * dependencies, zero model calls, and zero network access. Runs in Node or
 * browser runtimes.
 */
export const HARNESS_PACKAGE_VERSION = '0.1.0';
export {
  cloneHarnessValue,
  defaultHarnessRuntime,
  stableHarnessId,
  type HarnessRuntime,
} from './ids';
export type {
  CapaPrompt,
  CapaPromptSkill,
  HarnessRequestMeasurement,
  HarnessSkillApplication,
  HarnessSkillLoadoutSnapshot,
  HarnessSkillManifest,
  HarnessSkillReference,
  HarnessSkillSource,
} from './contracts';
export {
  CAPA_PROMPT_TOKEN_LIMIT,
  HARNESS_SKILL_APPLICATIONS,
  HARNESS_SKILL_INSTRUCTION_LIMIT,
  assembleCapaPrompt,
  assembleRequiredSlotSkills,
  createHarnessSkillCatalog,
  freezeHarnessSkillLoadout,
  harnessSkillKey,
  isAuthoringHarnessSkill,
  managedCapaSkillSignature,
  resolveHarnessSkill,
  resolveManagedCapaSkills,
  validateHarnessSkillManifest,
  type AssembleCapaPromptOptions,
  type AssembleRequiredSlotSkillsOptions,
  type CapaSlotDefinition,
  type FreezeHarnessSkillLoadoutOptions,
} from './capa';
export {
  DEFAULT_CHARACTERS_PER_TOKEN,
  estimateSectionTokens,
  isProtectedSection,
  measureSection,
  type SectionBudget,
  type SectionMeasurement,
} from './sectionBudget';
export {
  assertPromptSkeleton,
  composePromptParts,
  promptSkeletonHeadingsOf,
  promptSkeletonParts,
  type PromptSkeleton,
} from './promptSkeleton';
