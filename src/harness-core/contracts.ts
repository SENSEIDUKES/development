/**
 * Neutral HARNESS contracts, generic over each product's slot and section IDs.
 *
 * Product-specific fields (such as SEN's Translation metadata, glossary, and
 * original language) are added by each host on top of these shapes without
 * changing any stored JSON field name.
 */

export type HarnessSkillApplication =
  | 'generation'
  | 'post-commit'
  | 'reader';

export interface HarnessSkillReference {
  id: string;
  version: string;
}

/** Original container identity and selected file; metadata is not model instruction text. */
export interface HarnessSkillSource {
  packageId: string;
  packageVersion: string;
  path: string;
  sha256: string;
  /** Optional whole-container identity retained by hosts that keep the original SPP. */
  archiveSha256?: string;
  /** Exact package inventory retained as provenance; resource bytes never enter CAPA. */
  resources?: Array<{ path: string; mediaType: string; sha256: string }>;
}

/** A provider-neutral manifest supplied by a host's installed-skill library. */
export interface HarnessSkillManifest<TSlot extends string = string> extends HarnessSkillReference {
  name: string;
  description: string;
  slot: TSlot;
  applications: HarnessSkillApplication[];
  /** Trusted, author-installed directions included only when generation is declared. */
  instructions?: string;
  author?: string;
  assetCount?: number;
  runtimeLabel?: string;
  source?: HarnessSkillSource;
}

/** Exact installed manifests frozen in CAPA Schema order before CAPA assembly. */
export interface HarnessSkillLoadoutSnapshot<
  TSkill extends HarnessSkillManifest<string> = HarnessSkillManifest<string>,
> {
  skills: TSkill[];
  capturedAt: string;
}

/** One equipped CAPA Skill recorded in the CAPA Prompt. Its instructions live only in `CapaPrompt.text`. */
export interface CapaPromptSkill<TSlot extends string = string> {
  id: string;
  version: string;
  name: string;
  slot: TSlot;
  applications: HarnessSkillApplication[];
  /** Whether this skill's instructions are part of the assembled text. */
  authoring: boolean;
  source?: HarnessSkillSource;
}

/**
 * CAPA Prompt: every active generation skill assembled once in CAPA Schema
 * order. It is the model's complete authoring instruction and never carries
 * live world state.
 */
export interface CapaPrompt<
  TSkill extends CapaPromptSkill<string> = CapaPromptSkill<string>,
> {
  capturedAt: string;
  skills: TSkill[];
  text: string;
  estimatedTokens: number;
}

/** The size of the serialized provider request the host actually sent, measured at the provider boundary. */
export interface HarnessRequestMeasurement<TSection extends string = string> {
  systemInstructionCharacters: number;
  userPromptCharacters: number;
  responseSchemaCharacters: number;
  totalCharacters: number;
  estimatedTokens: number;
  /** Serialized characters of each presented section, in presentation order. */
  sections: Array<{ section: TSection; characters: number }>;
}
