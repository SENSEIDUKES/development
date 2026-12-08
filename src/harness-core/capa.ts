import type {
  CapaPrompt,
  CapaPromptSkill,
  HarnessSkillApplication,
  HarnessSkillLoadoutSnapshot,
  HarnessSkillManifest,
  HarnessSkillReference,
} from './contracts';
import { cloneHarnessValue } from './ids';
import { estimateSectionTokens } from './sectionBudget';

/**
 * Shape of one CAPA Schema slot. Each product defines its own ordered slot
 * list, reader names, and optional managed-slot manager names on this shape.
 */
export interface CapaSlotDefinition<
  TSlot extends string = string,
  TReader extends string = string,
  TManager extends string = string,
> {
  id: TSlot;
  label: string;
  description: string;
  /** The model call that reads this slot's skill. */
  readBy: TReader;
  /** Which host state fills this slot automatically. Managed slots are never equipped by hand. */
  managedBy?: TManager;
  /** Whether a host may install packages for this slot. */
  installable: boolean;
}

export const HARNESS_SKILL_APPLICATIONS: readonly HarnessSkillApplication[] = [
  'generation',
  'post-commit',
  'reader',
];

export const HARNESS_SKILL_INSTRUCTION_LIMIT = 16_000;

/**
 * A soft ceiling on the assembled authoring instruction. World/story sections
 * keep their own selection budget; CAPA never spends it.
 */
export const CAPA_PROMPT_TOKEN_LIMIT = 6_000;

export const harnessSkillKey = (reference: HarnessSkillReference) => `${reference.id}@${reference.version}`;

export const isAuthoringHarnessSkill = <TSlot extends string>(skill: HarnessSkillManifest<TSlot>): boolean =>
  skill.applications.includes('generation') && Boolean(skill.instructions?.trim());

const nonEmpty = (value: string, label: string) => {
  if (!value.trim()) throw new Error(`Harness skill ${label} cannot be empty.`);
};

/** Validates a skill manifest against the supplied CAPA Schema and returns a cloned copy. */
export const validateHarnessSkillManifest = <
  TSlot extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
>(
  manifest: TManifest,
  schema: readonly CapaSlotDefinition<TSlot, string, string>[],
): TManifest => {
  nonEmpty(manifest.id, 'id');
  nonEmpty(manifest.version, 'version');
  nonEmpty(manifest.name, 'name');
  nonEmpty(manifest.description, 'description');
  if (!schema.some(slot => slot.id === manifest.slot)) {
    throw new Error(`Harness skill ${manifest.name} uses an unsupported slot.`);
  }
  if (!Array.isArray(manifest.applications) || !manifest.applications.length) {
    throw new Error(`Harness skill ${manifest.name} must declare at least one application.`);
  }
  if (manifest.applications.some(application => !HARNESS_SKILL_APPLICATIONS.includes(application))) {
    throw new Error(`Harness skill ${manifest.name} declares an unsupported application.`);
  }
  if (manifest.applications.includes('generation') && !manifest.instructions?.trim()) {
    throw new Error(`Generation skill ${manifest.name} must include model instructions.`);
  }
  if ((manifest.instructions?.length ?? 0) > HARNESS_SKILL_INSTRUCTION_LIMIT) {
    throw new Error(`Harness skill instructions exceed ${HARNESS_SKILL_INSTRUCTION_LIMIT} characters.`);
  }
  return cloneHarnessValue({ ...manifest, instructions: manifest.instructions?.trim() });
};

/** Builds a duplicate-checked catalog keyed by `id@version`. */
export const createHarnessSkillCatalog = <
  TSlot extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
>(
  manifests: readonly TManifest[],
  schema: readonly CapaSlotDefinition<TSlot, string, string>[],
  validate: (manifest: TManifest) => TManifest = manifest => validateHarnessSkillManifest(manifest, schema),
): Map<string, TManifest> => {
  const catalog = new Map<string, TManifest>();
  for (const source of manifests) {
    const manifest = validate(source);
    const key = harnessSkillKey(manifest);
    if (catalog.has(key)) throw new Error(`Harness skill ${key} was installed more than once.`);
    catalog.set(key, manifest);
  }
  return catalog;
};

export const resolveHarnessSkill = <TManifest extends HarnessSkillManifest<string>>(
  catalog: ReadonlyMap<string, TManifest>,
  reference: HarnessSkillReference,
): TManifest | undefined => catalog.get(harnessSkillKey(reference));

/**
 * Resolves every managed slot declared in `schema` through the host's
 * `resolveManaged` callback, keyed by slot id. Empty slots are omitted.
 */
export const resolveManagedCapaSkills = <
  TSlot extends string,
  TReader extends string,
  TManager extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
>(
  schema: readonly CapaSlotDefinition<TSlot, TReader, TManager>[],
  resolveManaged: (manager: TManager, slot: CapaSlotDefinition<TSlot, TReader, TManager>) => TManifest | undefined,
): Partial<Record<TSlot, TManifest>> =>
  Object.fromEntries(
    schema.flatMap(slot => {
      if (!slot.managedBy) return [];
      const skill = resolveManaged(slot.managedBy, slot);
      return skill ? [[slot.id, skill]] : [];
    }),
  ) as Partial<Record<TSlot, TManifest>>;

/**
 * One comparable line for the managed slots of a skill list. Two lists with
 * the same signature load the same managed skills at the same versions.
 */
export const managedCapaSkillSignature = <TSlot extends string>(
  schema: readonly CapaSlotDefinition<TSlot, string, string>[],
  skills: ReadonlyArray<Pick<HarnessSkillManifest<TSlot>, 'id' | 'version' | 'slot'>>,
): string =>
  schema.filter(slot => slot.managedBy).map(slot => {
    const skill = skills.find(entry => entry.slot === slot.id);
    return `${slot.id}=${skill ? harnessSkillKey(skill) : 'none'}`;
  }).join('|');

export interface FreezeHarnessSkillLoadoutOptions<
  TSlot extends string,
  TReader extends string,
  TManager extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
> {
  slots: readonly CapaSlotDefinition<TSlot, TReader, TManager>[];
  equipped?: Partial<Record<TSlot, HarnessSkillReference>>;
  catalog: ReadonlyMap<string, TManifest>;
  capturedAt: string;
  resolveManaged?: (manager: TManager, slot: CapaSlotDefinition<TSlot, TReader, TManager>) => TManifest | undefined;
}

/**
 * Walks `slots` in schema order, fills managed slots via `resolveManaged` and
 * hand-equipped slots from `catalog`, fails closed on unsupported/missing/misplaced
 * skills, and returns cloned skill manifests frozen for one call.
 */
export const freezeHarnessSkillLoadout = <
  TSlot extends string,
  TReader extends string,
  TManager extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
>(
  options: FreezeHarnessSkillLoadoutOptions<TSlot, TReader, TManager, TManifest>,
): HarnessSkillLoadoutSnapshot<TManifest> => {
  const { slots, equipped, catalog, capturedAt, resolveManaged } = options;
  const unsupportedSlot = Object.keys(equipped ?? {})
    .find(slot => !slots.some(definition => definition.id === slot));
  if (unsupportedSlot) {
    throw new Error(`${unsupportedSlot} is not a supported CAPA skill slot.`);
  }
  const managed = resolveManaged
    ? resolveManagedCapaSkills(slots, resolveManaged)
    : ({} as Partial<Record<TSlot, TManifest>>);
  const skills = slots.flatMap(slot => {
    if (slot.managedBy) {
      const skill = managed[slot.id];
      return skill ? [cloneHarnessValue(skill)] : [];
    }
    const reference = equipped?.[slot.id];
    if (!reference) return [];
    const manifest = resolveHarnessSkill(catalog, reference);
    if (!manifest) {
      throw new Error(`${slot.label} skill ${harnessSkillKey(reference)} is equipped but is not installed. Reinstall it or empty that slot before generating.`);
    }
    if (manifest.slot !== slot.id) {
      throw new Error(`${manifest.name} cannot run from the ${slot.label} slot.`);
    }
    return [cloneHarnessValue(manifest)];
  });
  return { skills, capturedAt };
};

export interface AssembleCapaPromptOptions<
  TSlot extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
> {
  slots: readonly CapaSlotDefinition<TSlot, string, string>[];
  loadout: HarnessSkillLoadoutSnapshot<TManifest>;
  /** Optional extra text appended inside one skill's section (for example, a selected glossary). */
  extraSectionText?: (skill: TManifest) => string | undefined;
  /** Optional permanent host text appended after the assembled skill sections. */
  afterSkillsText?: string;
  /** Soft token ceiling for the assembled prompt. Defaults to `CAPA_PROMPT_TOKEN_LIMIT`. */
  tokenLimit?: number;
  /** Optional custom message when the prompt exceeds `tokenLimit`. */
  budgetExceededMessage?: string;
}

/**
 * Assembles every active generation skill in `slots` order under the canonical
 * `CAPA SKILL [Label] — Name vVersion` heading, enforces the CAPA Prompt token
 * budget, and returns the frozen inventory and text.
 */
export const assembleCapaPrompt = <
  TSlot extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
>(
  options: AssembleCapaPromptOptions<TSlot, TManifest>,
): CapaPrompt<CapaPromptSkill<TSlot>> => {
  const {
    slots,
    loadout,
    extraSectionText,
    afterSkillsText,
    tokenLimit = CAPA_PROMPT_TOKEN_LIMIT,
    budgetExceededMessage = 'Equipped skills exceed the CAPA Prompt budget. Empty a skill slot or install shorter instructions.',
  } = options;
  const unsupportedSkill = loadout.skills.find(skill => !slots.some(slot => slot.id === skill.slot));
  if (unsupportedSkill) {
    throw new Error(`${unsupportedSkill.slot} is not a supported CAPA skill slot.`);
  }
  const ordered = slots.flatMap(slot => loadout.skills.filter(skill => skill.slot === slot.id));
  const slotLabel = (slot: TSlot) => slots.find(definition => definition.id === slot)!.label;
  const authoring = ordered.filter(isAuthoringHarnessSkill);
  const sections = authoring.map(skill => {
    const extra = extraSectionText?.(skill);
    return [
      `CAPA SKILL [${slotLabel(skill.slot)}] — ${skill.name} v${skill.version}`,
      skill.instructions!.trim(),
      ...(extra ? [extra] : []),
    ].join('\n');
  });
  const text = [...sections, ...(afterSkillsText ? [afterSkillsText] : [])].join('\n\n');
  const estimatedTokens = estimateSectionTokens(text);
  if (estimatedTokens > tokenLimit) {
    throw new Error(budgetExceededMessage);
  }
  return {
    capturedAt: loadout.capturedAt,
    skills: ordered.map(skill => ({
      id: skill.id,
      version: skill.version,
      name: skill.name,
      slot: skill.slot,
      applications: [...skill.applications],
      authoring: isAuthoringHarnessSkill(skill),
      ...(skill.source ? { source: cloneHarnessValue(skill.source) } : {}),
    })),
    text,
    estimatedTokens,
  };
};

export interface AssembleRequiredSlotSkillsOptions<
  TSlot extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
> {
  slots: readonly CapaSlotDefinition<TSlot, string, string>[];
  skills: readonly TManifest[];
  validate?: (manifest: TManifest) => TManifest;
  misplacedSkillMessage?: (skill: TManifest) => string;
  wrongSlotCountMessage?: (slot: CapaSlotDefinition<TSlot, string, string>) => string;
  missingInstructionsMessage?: (skill: TManifest) => string;
}

/**
 * Assembles exactly one authoring skill per required slot in schema order
 * under plain `[Label] Name Version` headings.
 */
export const assembleRequiredSlotSkills = <
  TSlot extends string,
  TManifest extends HarnessSkillManifest<TSlot>,
>(
  options: AssembleRequiredSlotSkillsOptions<TSlot, TManifest>,
): string => {
  const {
    slots,
    skills,
    validate = manifest => validateHarnessSkillManifest(manifest, slots),
    misplacedSkillMessage = skill => `${skill.name} does not belong to any required slot.`,
    wrongSlotCountMessage = slot => `Exactly one ${slot.label} skill is required.`,
    missingInstructionsMessage = skill => `${skill.name} has no model instructions.`,
  } = options;
  const misplaced = skills.find(skill => !slots.some(slot => slot.id === skill.slot));
  if (misplaced) throw new Error(misplacedSkillMessage(misplaced));
  return slots.map(slot => {
    const filling = skills.filter(skill => skill.slot === slot.id);
    if (filling.length !== 1) throw new Error(wrongSlotCountMessage(slot));
    const [skill] = filling;
    validate(skill);
    if (!isAuthoringHarnessSkill(skill)) throw new Error(missingInstructionsMessage(skill));
    return `[${slot.label}] ${skill.name} ${skill.version}\n${skill.instructions!.trim()}`;
  }).join('\n\n');
};
