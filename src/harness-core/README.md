# `@seihouse/harness` — Neutral HARNESS Core

`@seihouse/harness` holds the product-neutral HARNESS machinery shared across
SEIHouse products (SEN, SEA/Riff, and future hosts).

## Design boundaries

- **Plain TypeScript only.** No React, no browser-only APIs, no `@seihouse/ui`,
  no `@seihouse/front-desk`, no model calls, and no network access. Runs in
  Node and browser runtimes alike.
- **Zero dependencies and zero peers.**
- **No product vocabulary leaked into the core.** The core does not name a
  story, chapter, novel, Codex, or Story Information Packet. It budgets
  generic sections and operates over whatever CAPA slots and prompt parts the
  host supplies.

## Modules

| File | Responsibility |
| --- | --- |
| `ids.ts` | `HarnessRuntime`, `defaultHarnessRuntime`, `cloneHarnessValue`, `stableHarnessId`. |
| `contracts.ts` | Generic `HarnessSkillReference`, `HarnessSkillApplication`, `HarnessSkillSource`, `HarnessSkillManifest<TSlot>`, `HarnessSkillLoadoutSnapshot`, `CapaPromptSkill<TSlot>`, `CapaPrompt`, and `HarnessRequestMeasurement<TSection>`. |
| `capa.ts` | `CapaSlotDefinition`, `HARNESS_SKILL_APPLICATIONS`, `HARNESS_SKILL_INSTRUCTION_LIMIT`, `CAPA_PROMPT_TOKEN_LIMIT`, `harnessSkillKey`, `validateHarnessSkillManifest`, `createHarnessSkillCatalog`, `resolveHarnessSkill`, `resolveManagedCapaSkills`, `managedCapaSkillSignature`, `freezeHarnessSkillLoadout`, `assembleCapaPrompt` (with `extraSectionText` and `afterSkillsText` hooks), and `assembleRequiredSlotSkills`. |
| `sectionBudget.ts` | `SectionBudget`, `SectionMeasurement`, `DEFAULT_CHARACTERS_PER_TOKEN`, `estimateSectionTokens`, `isProtectedSection`, and `measureSection`. |
| `promptSkeleton.ts` | `PromptSkeleton`, `promptSkeletonParts`, `composePromptParts`, `promptSkeletonHeadingsOf`, and `assertPromptSkeleton`. |

## History

- **2026-12-08 (0.1.0, step 1a):** Extracted inside `SENSEIDUKES/development`
  under its own `harness` ownership kind and `HARNESS_BOUNDARY` rule, proven
  against pre-extraction golden snapshots and the full SEN test suite.
