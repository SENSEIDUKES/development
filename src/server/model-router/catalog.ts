import {
  providerKey as sharedProviderKey,
  resolveChapterModelRoute as sharedResolveChapterModelRoute,
  CHAPTER_MODELS,
  DEFAULT_CHAPTER_MODEL,
  IMAGE_MODELS,
  lowestReasoningLevel,
  resolveReasoningLevel,
  type ModelEnvironment,
  type ModelProviderId,
  type ModelCapability,
} from '@seihouse/library/model-router-server';
import { BLUEPRINT_DEFAULT_MODEL, BLUEPRINT_DEFAULT_REASONING, CHAPTER_DEFAULT_MODEL, IMAGE_JOB_DEFAULTS, TAGGER_DEFAULT_MODEL, TAGGER_DEFAULT_REASONING, type ImageJob } from '../../host/generation/modelDefaults';

export { LOCAL_LM_STUDIO_MODEL, isLocalModelDevelopment, CHAPTER_MODELS, IMAGE_MODELS, TTS_MODELS, LIVE_MODELS, MEANING_MODELS, DEFAULT_MEANING_MODEL, AUDIO_MODELS, VIDEO_MODELS, THREE_D_MODELS, DEFAULT_CHAPTER_MODEL, DEFAULT_IMAGE_MODEL, DEFAULT_TTS_MODEL, DEFAULT_LIVE_MODEL, lowestReasoningLevel, providerModelName, resolveReasoningLevel, textModelProvider, textModelLabel } from '@seihouse/library/model-router-server';
export const isMissingKeyMessage = (message: string) => /(?:OPENAI_API_KEY|GEMINI_API_KEY|OPENROUTER_API_KEY|OpenRouter-Dev|MINIMAX_API_KEY|Minimax|ANTHROPIC_API_KEY|claude_sen) is not configured/.test(message);
import { MODEL_PROVIDERS as sharedProviders } from '@seihouse/library/model-router-server';
export const MODEL_PROVIDERS = {
  ...sharedProviders,
  minimax: { ...sharedProviders.minimax, keyVariable: 'Minimax', keyVariables: ['Minimax', 'MINIMAX_API_KEY'] },
  anthropic: { ...sharedProviders.anthropic, keyVariable: 'claude_sen', keyVariables: ['claude_sen', 'ANTHROPIC_API_KEY'] },
  openrouter: { ...sharedProviders.openrouter, keyVariable: 'OpenRouter-Dev', keyVariables: ['OpenRouter-Dev', 'OPENROUTER_API_KEY'] },
};
import { requireTextModelKey as sharedRequireTextModelKey, textModelProvider } from '@seihouse/library/model-router-server';
import type { ChapterModelRoute } from '@seihouse/library/model-router-server';
export const missingKeyMessage = (model: string) => textModelProvider(model) === 'lmstudio'
  ? 'Local (LM Studio) is only available in local development.'
  : `${MODEL_PROVIDERS[textModelProvider(model) ?? 'gemini'].keyVariable} is not configured on the Development server.`;
export const requireTextModelKey = (model: string, keys: ChapterModelRoute['keys']) => {
  try { return sharedRequireTextModelKey(model, keys); }
  catch { throw new Error(missingKeyMessage(model)); }
};
export type { ModelCapability, ModelEnvironment, ModelProviderId, TextProviderId, ModelStage, ModelReasoning, RoutedModel, ChapterModelRoute, ReasoningLevel } from '@seihouse/library/model-router-server';
export { REASONING_LEVELS } from '@seihouse/library/model-router-server';

const environmentForRouter = (environment: ModelEnvironment): ModelEnvironment => ({
  ...environment,
  MINIMAX_API_KEY: environment.Minimax?.trim() || environment.MINIMAX_API_KEY,
  ANTHROPIC_API_KEY: environment.claude_sen?.trim() || environment.ANTHROPIC_API_KEY,
  OPENROUTER_API_KEY: environment['OpenRouter-Dev']?.trim() || environment.OPENROUTER_API_KEY,
});

export const providerKey = (environment: ModelEnvironment, provider: ModelProviderId) =>
  sharedProviderKey(environmentForRouter(environment), provider);

export const resolveChapterModelRoute = (
  environment: ModelEnvironment,
  listVariable: string,
  defaultVariable: string,
) => sharedResolveChapterModelRoute(environmentForRouter(environment), listVariable, defaultVariable,
  providerKey(environment, 'anthropic') ? CHAPTER_DEFAULT_MODEL : DEFAULT_CHAPTER_MODEL);

export const blueprintDefaultModel = (environment: ModelEnvironment) =>
  environment.STORY_SEED_BLUEPRINT_MODEL?.trim()
  || (providerKey(environment, 'anthropic') ? BLUEPRINT_DEFAULT_MODEL : DEFAULT_CHAPTER_MODEL);

export const imageJobDefaultModel = (environment: ModelEnvironment, job: ImageJob) => {
  const configured = job === 'images' ? environment.STORY_COVER_DEFAULT_MODEL?.trim() : undefined;
  return IMAGE_MODELS.find(model => model.id === configured)?.id ?? IMAGE_JOB_DEFAULTS[job];
};

export const resolveTextJobReasoning = (job: 'Tagger' | 'Blueprint', model: string, requested: unknown) => {
  const override = CHAPTER_MODELS.find(option => option.id === model)?.reasoning?.levels.find(level => level === requested);
  if (override) return override;
  if (job === 'Tagger') return model === TAGGER_DEFAULT_MODEL ? TAGGER_DEFAULT_REASONING : lowestReasoningLevel(model);
  return resolveReasoningLevel(model, model === BLUEPRINT_DEFAULT_MODEL ? BLUEPRINT_DEFAULT_REASONING : undefined);
};

export interface GenerationConsumer {
  name: string;
  capability: ModelCapability;
  textJob?: 'Tagger' | 'Blueprint';
  imageJob?: ImageJob;
  entry: string;
  modelChoice: 'router' | 'server-default';
}

// HARNESS registers chapter writing and arc planning through one shared entry; memory extraction is retired.
// The Holdings fixer's small check after each chapter has its own entry, with the chapter's model; so does writing a look on demand (Look Describer).
export const GENERATION_CONSUMERS: readonly GenerationConsumer[] = [
  { name: 'Harness Generation', capability: 'chapters', entry: 'src/server/harness-generation/execute.ts', modelChoice: 'router' },
  { name: 'Holdings Fixer', capability: 'chapters', entry: 'src/server/harness-generation/holdingsFixer.ts', modelChoice: 'router' },
  { name: 'Look Describer', capability: 'chapters', entry: 'src/server/harness-generation/lookDescriber.ts', modelChoice: 'router' },
  { name: 'Chapter Tagger', textJob: 'Tagger', capability: 'chapters', entry: 'src/server/harness-generation/tagger.ts', modelChoice: 'router' },
  { name: 'Story Seed Blueprint', textJob: 'Blueprint', capability: 'chapters', entry: 'src/server/story-seed-blueprint/http.ts', modelChoice: 'router' },
  { name: 'Story Spark', capability: 'chapters', entry: 'src/server/story-spark/http.ts', modelChoice: 'server-default' },
  { name: 'Reader Translation', capability: 'chapters', entry: 'src/server/reader-translation/http.ts', modelChoice: 'server-default' },
  { name: 'Codex Voice Quote', capability: 'tts', entry: 'src/server/audio/codexVoiceQuote.ts', modelChoice: 'server-default' },
  { name: 'Chapter Voices', capability: 'tts', entry: 'src/server/audio/chapterVoice.ts', modelChoice: 'server-default' },
  // Kokoro on SEIHouse's own voice server (services/kokoro-voice); the voice server holds the model, not a provider key.
  { name: 'Kokoro Voices', capability: 'tts', entry: 'src/server/audio/kokoroVoice.ts', modelChoice: 'server-default' },
  // Joins a chapter's kept Kokoro lines into one audio file and its Timing Map; a rebuild makes only the lines that changed.
  { name: 'Timing Map Builder', capability: 'tts', entry: 'src/server/timing-map/kokoroClips.ts', modelChoice: 'server-default' },
  // A one-off trial of Qwen3-TTS as a foundation voice, run as a Cloud Run GPU job (services/qwen-voice-test).
  { name: 'Qwen Voice Trial', capability: 'tts', entry: 'services/qwen-voice-test/test.py', modelChoice: 'server-default' },
  { name: 'Familiar Live Talk', capability: 'live', entry: 'src/server/familiar-live/http.ts', modelChoice: 'router' },
  // A spark's premise is fingerprinted so it is planted with tags that fit it.
  { name: 'Story Spark Tags', capability: 'meaning', entry: 'src/server/story-spark/http.ts', modelChoice: 'server-default' },
  { name: 'Meaning Fingerprint', capability: 'meaning', entry: 'src/server/meaning-fingerprint/http.ts', modelChoice: 'server-default' },
  // Rebuilds the stored tag fingerprints when a tag or its meaning changes (`npm run build:tag-fingerprints`).
  { name: 'Story Tag Fingerprints', capability: 'meaning', entry: 'scripts/buildStoryTagFingerprints.mjs', modelChoice: 'server-default' },
  { name: 'Story Cover', capability: 'images', imageJob: 'images', entry: 'src/server/story-cover/http.ts', modelChoice: 'router' },
  { name: 'Codex Picture', capability: 'images', imageJob: 'codex-images', entry: 'src/server/story-cover/codexPicture.ts', modelChoice: 'router' },
  { name: 'Image Lab', capability: 'images', imageJob: 'images', entry: 'src/server/image-lab/http.ts', modelChoice: 'router' },
  { name: 'Profile Picture', capability: 'images', imageJob: 'images', entry: 'src/server/profile-picture/http.ts', modelChoice: 'router' },
];

export const PROVIDER_ADAPTERS: readonly string[] = [
  'src/library/model-router/geminiThinking.ts',
  'src/library/model-router/openRouter.ts',
  'src/library/model-router/server.ts',
  'src/library/model-router/minimax.ts',
  'src/library/model-router/anthropic.ts',
  'src/library/model-router/openai.ts',
  'src/library/model-router/types.ts',
  'src/server/harness-generation/provider.ts',
  'src/server/story-seed-blueprint/generate.ts',
  'src/server/audio/codexVoiceQuote.ts',
  // Familiar Live Talk on OpenAI GPT-Live: the server exchanges the browser's connection offer.
  'src/server/familiar-live/openai.ts',
  // Familiar Live Talk on ElevenLabs Realtime: the server mints the client secret; the browser talks.
  'src/server/familiar-live/elevenlabs.ts',
  // The browser end of Familiar Live Talk is SEIHouse Front Desk's live engines, installed from vendor/:
  // they open only the conversation the server's token allows, on the model the server chose.
];
