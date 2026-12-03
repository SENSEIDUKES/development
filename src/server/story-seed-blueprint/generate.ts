import { SEN_AUTHOR_IDENTITY } from '@seihouse/sen/generation';
import { parseModelJson } from '@seihouse/sen/contracts';
import { ARC_GOAL_CHAPTERS, ARC_GOAL_COUNT, ARC_LENGTH, STORY_LENGTH_ARCS, arcPlanFromDraft, arcPlanPacingProblem } from '@seihouse/sen/arc-goals';
import { createModelRouter, ModelRouterError, type GenerationResult, type TokenUsage, type ReasoningLevel } from '@seihouse/library/model-router-server';
import {
  buildBlueprintGenerationPayload,
  finalizeGeneratedWorldBlueprint,
  type GeneratedWorldBlueprint,
  validateBlueprintArcPlan,
  type BlueprintGenerationPayload,
  type StorySeedInput,
} from '@seihouse/sen/story-seed';
import { type WorldBlueprint } from '@seihouse/sen/story-seed';
import { SEN_BLUEPRINT_DEFAULT_SKILLS, type HarnessSkillManifest } from '@seihouse/sen/harness-generation';
import { type ResolvedStorySeedBlueprintConfig } from "./config";
import { DEVELOPMENT_OPENROUTER_ATTRIBUTION } from '../model-router/openRouter';
import {
  buildWorldBlueprintPrompt,
  buildWorldBlueprintSystemPrompt,
  worldBlueprintResponseSchema,
} from "./prompt";


/** The one structured call to the Blueprint model, which writes a whole Blueprint. */
export interface BlueprintModelRequest<Schema extends object = ReturnType<typeof worldBlueprintResponseSchema>> {
  systemInstruction: string;
  userPrompt: string;
  responseJsonSchema: Schema;
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  /** The chapter model's reasoning level, when the model takes one. */
  reasoningLevel?: ReasoningLevel;
}

export type WorldBlueprintModelRequest = BlueprintModelRequest;

export interface WorldBlueprintModelProvider {
  generate(request: BlueprintModelRequest<object>): Promise<unknown>;
}

const parseBlueprintResponse = async (
  generation: Promise<GenerationResult>,
  maxOutputTokens: number,
  onUsage?: (usage: TokenUsage) => void,
): Promise<unknown> => {
  try {
    const result = await generation;
    if (result.capability !== 'text') throw new Error('Unexpected speech result.');
    // A fenced answer is still the answer (Claude without enforced structured output).
    const parsed = parseModelJson(result.text);
    if (parsed === undefined) throw new Error('The model\'s answer was not readable JSON.');
    if (result.usage) onUsage?.(result.usage);
    return parsed;
  } catch (error) {
    if (error instanceof ModelRouterError && error.code === 'output-limit') {
      throw new BlueprintOutputLimitError(maxOutputTokens);
    }
    throw error;
  }
};

export class GeminiWorldBlueprintProvider implements WorldBlueprintModelProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly onUsage?: (usage: TokenUsage) => void,
  ) {}

  async generate(request: BlueprintModelRequest<object>): Promise<unknown> {
    return parseBlueprintResponse(createModelRouter({ credentials: { gemini: this.apiKey } }).generate({
      capability: 'text', model: this.model, systemInstruction: request.systemInstruction,
      userPrompt: request.userPrompt, responseFormat: 'json', responseJsonSchema: request.responseJsonSchema,
      temperature: request.temperature, maxOutputTokens: request.maxOutputTokens, timeoutMs: request.timeoutMs,
      reasoningLevel: request.reasoningLevel,
    }), request.maxOutputTokens, this.onUsage);
  }
}

class RoutedWorldBlueprintProvider implements WorldBlueprintModelProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly provider: 'openrouter' | 'minimax' | 'anthropic' | 'openai',
    private readonly onUsage?: (usage: TokenUsage) => void,
  ) {}

  async generate(request: BlueprintModelRequest<object>): Promise<unknown> {
    return parseBlueprintResponse(createModelRouter({
      credentials: { [this.provider]: this.apiKey },
      openRouterAttribution: DEVELOPMENT_OPENROUTER_ATTRIBUTION,
    }).generate({
      capability: 'text', model: this.model, systemInstruction: request.systemInstruction,
      userPrompt: request.userPrompt, responseFormat: 'json', responseJsonSchema: request.responseJsonSchema,
      temperature: request.temperature, maxOutputTokens: request.maxOutputTokens, timeoutMs: request.timeoutMs,
      reasoningLevel: request.reasoningLevel,
    }), request.maxOutputTokens, this.onUsage);
  }
}

export class OpenRouterWorldBlueprintProvider extends RoutedWorldBlueprintProvider {
  constructor(apiKey: string, model: string, onUsage?: (usage: TokenUsage) => void) { super(apiKey, model, 'openrouter', onUsage); }
}

class LocalWorldBlueprintProvider implements WorldBlueprintModelProvider {
  constructor(private readonly model: string, private readonly apiKey: string, private readonly onUsage?: (usage: TokenUsage) => void) {}
  async generate(request: BlueprintModelRequest<object>): Promise<unknown> {
    return parseBlueprintResponse(createModelRouter({ credentials: {}, localDevelopment: this.apiKey === 'local-dev' }).generate({
      capability: 'text', model: this.model, ...request, responseFormat: 'json',
    }), request.maxOutputTokens, this.onUsage);
  }
}

/** The model stopped at its output limit: the Blueprint is incomplete. */
export class BlueprintOutputLimitError extends Error {
  constructor(maxOutputTokens: number) {
    super(`The Blueprint reached the model's ${maxOutputTokens.toLocaleString("en-US")}-token output limit before it was complete. Nothing was shortened or saved. Raise STORY_SEED_BLUEPRINT_MAX_OUTPUT_TOKENS (up to 32,768) or generate again.`);
    this.name = "BlueprintOutputLimitError";
  }
}

/** A request this server cannot serve as asked. Nothing is generated; the message says why. */
export class BlueprintRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlueprintRequestError";
  }
}

/** What each required part is called where a creator reads it. */
const BLUEPRINT_PART_NAMES: Record<string, string> = {
  title: 'the title', logline: 'the logline', mcProfile: "the main character's profile",
  destinedEnding: 'the Destined Ending', majorFactions: 'the factions', initialCharacters: 'the supporting characters',
  estimatedArcs: 'the story length', 'mainCharacter.name': "the main character's name", 'mainCharacter.age': "the main character's age",
  'mainCharacter.personality': "the main character's personality", 'mainCharacter.appearance': "the main character's appearance",
  'mainCharacter.backgroundProfile': "the main character's backstory",
};

/**
 * The model's answer left out parts a Blueprint must have. Nothing is padded or
 * saved, and the creator is told which parts, so a retry is a choice made
 * knowing why rather than a guess (SENSEI, 2026-10-31: a Blueprint failed with
 * no reason given, and the server's own log named the factions).
 */
export class BlueprintIncompleteError extends Error {
  constructor(readonly missing: readonly string[]) {
    const parts = missing.map(field => BLUEPRINT_PART_NAMES[field] ?? field);
    const list = parts.length <= 2 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
    super(`The model's World Blueprint left out ${list}. Nothing was saved; generate again.`);
    this.name = "BlueprintIncompleteError";
  }
}

/** The model's Arc 1 or story length is not what was asked for. Nothing is shortened, padded or saved. */
export class BlueprintRoadmapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlueprintRoadmapError";
  }
}


/** Route the configured Blueprint model to its provider through the Model Router. */
export const createWorldBlueprintProvider = (
  config: Pick<ResolvedStorySeedBlueprintConfig, "provider" | "model"> & { apiKey: string },
  onUsage?: (usage: TokenUsage) => void,
): WorldBlueprintModelProvider => config.provider === "lmstudio"
  ? new LocalWorldBlueprintProvider(config.model, config.apiKey, onUsage)
  : config.provider === "minimax" || config.provider === "anthropic" || config.provider === "openai"
  ? new RoutedWorldBlueprintProvider(config.apiKey, config.model, config.provider, onUsage)
  : config.provider === "openrouter"
  ? new OpenRouterWorldBlueprintProvider(config.apiKey, config.model, onUsage)
  : new GeminiWorldBlueprintProvider(config.apiKey, config.model, onUsage);

const REQUIRED_STRINGS = [
  "blueprintVersion",
  "title",
  "logline",
  "mcProfile",
  "destinedEnding",
] as const;

const REQUIRED_ARRAYS = [
  "majorFactions",
  "initialCharacters",
] as const;

const assertCompleteGeneratedBlueprint = (blueprint: WorldBlueprint): void => {
  const missing: string[] = [];
  for (const field of REQUIRED_STRINGS) {
    if (typeof blueprint[field] !== "string" || !blueprint[field]?.trim()) missing.push(field);
  }
  for (const field of REQUIRED_ARRAYS) {
    if (!Array.isArray(blueprint[field]) || blueprint[field].length === 0) missing.push(field);
  }
  const mainCharacter = blueprint.mainCharacter;
  for (const field of ["name", "age", "personality", "appearance", "backgroundProfile"] as const) {
    if (!mainCharacter || typeof mainCharacter[field] !== "string" || !mainCharacter[field].trim()) {
      missing.push(`mainCharacter.${field}`);
    }
  }
  if (!Number.isInteger(blueprint.estimatedArcs) || blueprint.estimatedArcs < STORY_LENGTH_ARCS.min || blueprint.estimatedArcs > STORY_LENGTH_ARCS.max) {
    missing.push("estimatedArcs");
  }
  if (missing.length > 0) {
    throw new BlueprintIncompleteError(missing);
  }
};

export const generateWorldBlueprint = async (
  payload: BlueprintGenerationPayload,
  config: ResolvedStorySeedBlueprintConfig,
  provider: WorldBlueprintModelProvider,
  reasoningLevel?: ReasoningLevel,
  /** The Origin, World and Arc skills the Blueprint reads; SEN's own unless the host gives others. */
  skills: readonly HarnessSkillManifest[] = SEN_BLUEPRINT_DEFAULT_SKILLS,
  /** Who the Blueprint is, said first and last; SEN's own unless the host gives its own. */
  identity: string = SEN_AUTHOR_IDENTITY,
): Promise<GeneratedWorldBlueprint> => {
  let storySeed: StorySeedInput;
  try { ({ storySeed } = buildBlueprintGenerationPayload(payload.storySeed)); }
  catch (error) { throw new BlueprintRequestError(error instanceof Error ? error.message : "The Story Seed is invalid."); }
  // The creator's Story Length, when set, is the exact length Arc 1 is planned for.
  const arcCount = storySeed.story.optional.arcCount;
  // The Blueprint uses the creator's goals word for word with their chapters,
  // and every planned goal is one step of at most ARC_GOAL_CHAPTERS.max: a
  // longer one is refused before any model call, never shortened quietly.
  const longGoal = storySeed.story.optional.arcOneGoals?.find(goal => (goal.chapters ?? 0) > ARC_GOAL_CHAPTERS.max);
  if (longGoal) throw new BlueprintRequestError(`An Arc 1 goal takes at most ${ARC_GOAL_CHAPTERS.max} chapters: give "${longGoal.text}" ${ARC_GOAL_CHAPTERS.max} or fewer, or split it into two goals.`);
  // The chapters the creator left must fit in the goals still open: their own
  // goals without a count, and the goals the Blueprint may add, each at most
  // ARC_GOAL_CHAPTERS.max. Otherwise no Arc 1 can keep their counts.
  const seedGoals = storySeed.story.optional.arcOneGoals ?? [];
  const leftChapters = ARC_LENGTH - seedGoals.reduce((sum, goal) => sum + (goal.chapters ?? 0), 0);
  const openGoals = seedGoals.filter(goal => goal.chapters === undefined).length + (ARC_GOAL_COUNT.max - seedGoals.length);
  if (seedGoals.length && leftChapters > openGoals * ARC_GOAL_CHAPTERS.max) {
    throw new BlueprintRequestError(`Arc 1's goals leave ${leftChapters} chapters for at most ${openGoals} more ${openGoals === 1 ? "goal" : "goals"} of ${ARC_GOAL_CHAPTERS.max} chapters: give your goals more chapters, or fewer goals.`);
  }
  const generated = await provider.generate({
    systemInstruction: buildWorldBlueprintSystemPrompt(skills, identity),
    userPrompt: buildWorldBlueprintPrompt(storySeed, arcCount, identity),
    responseJsonSchema: worldBlueprintResponseSchema(arcCount),
    temperature: config.temperature,
    maxOutputTokens: config.maxOutputTokens,
    timeoutMs: config.timeoutMs,
    ...(reasoningLevel ? { reasoningLevel } : {}),
  });
  // Arc 1 arrives as wording and chapters; the server gives its goals their
  // identities and settles a route's chapter counts to fill the arc
  // (arcPlanFromDraft). A missing or malformed Arc 1 fails loudly, never padded.
  const answer = (generated && typeof generated === "object" ? generated : {}) as Record<string, unknown>;
  const reason = (error: unknown) => (error instanceof Error ? error.message : "unknown problem").replace(/\.$/, "");
  let arcOne;
  let arcOneProblem: string | undefined;
  try { arcOne = arcPlanFromDraft(answer.arcOne, 1); }
  catch (error) { arcOneProblem = reason(error); }
  const { arcOne: _draft, ...rest } = answer;
  // The length the model suggests is kept within the story lengths a creator
  // may choose; a provider that ignores the schema's range does not cost the
  // whole Blueprint. The creator's own Story Length is never adjusted. A
  // look-ahead written for the model's own length is dropped with it, so no
  // later arc is steered toward an ending placed for another length; each is
  // planned when the story reaches it.
  const suggestedArcs = arcCount === undefined && Number.isInteger(answer.estimatedArcs)
    ? Math.min(STORY_LENGTH_ARCS.max, Math.max(STORY_LENGTH_ARCS.min, answer.estimatedArcs as number))
    : answer.estimatedArcs;
  const lengthAdjusted = suggestedArcs !== answer.estimatedArcs;
  const blueprint = finalizeGeneratedWorldBlueprint({
    ...rest, estimatedArcs: suggestedArcs, ...(lengthAdjusted ? { arcLookahead: [] } : {}), arcPlans: arcOne ? [arcOne] : [],
  }, storySeed);
  assertCompleteGeneratedBlueprint(blueprint);
  if (arcOneProblem) throw new BlueprintRoadmapError(`The generated Arc 1 is invalid: ${arcOneProblem}. Nothing was saved; generate again.`);
  // The Blueprint takes the Seed's length, so the answer itself must have planned for it.
  if (arcCount !== undefined && answer.estimatedArcs !== arcCount) {
    throw new BlueprintRoadmapError(`The generated Blueprint was not planned for the ${arcCount} ${arcCount === 1 ? "arc" : "arcs"} requested. Nothing was saved; generate again.`);
  }
  try { validateBlueprintArcPlan(blueprint); }
  catch (error) { throw new BlueprintRoadmapError(`The generated Arc 1 is invalid: ${reason(error)}. Nothing was saved; generate again.`); }
  // The creator's chapters are applied after the draft (alignArcOneWithSeed),
  // so the saved Arc 1 is held to the same steps the draft was.
  const pacing = blueprint.arcPlans?.[0] ? arcPlanPacingProblem(blueprint.arcPlans[0]) : undefined;
  if (pacing) throw new BlueprintRoadmapError(`The generated Arc 1 is invalid: ${pacing.replace(/\.$/, "")}. Nothing was saved; generate again.`);
  // HARNESS is the only downstream consumer. These gates plus the Story Seed
  // handoff validation are its contract; no legacy chapter adapter runs here.
  return blueprint;
};
