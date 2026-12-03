import { generateOpenAIText, generateOpenAIImage } from './openai';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { geminiThinkingConfig } from './geminiThinking';
import { generateOpenRouterImage, generateOpenRouterText } from './openRouter';
import { createMiniMaxVideoTask, generateMiniMaxImage, generateMiniMaxText, generateMiniMaxSpeech, queryMiniMaxVideoTask } from './minimax';
import { generateAnthropicText } from './anthropic';
import { ModelRouterError } from './error';
export { ModelRouterError } from './error';
import {
  isLocalModelDevelopment,
  imageModelProvider,
  providerModelName,
  resolveReasoningLevel,
  textModelProvider,
} from './catalog';

export type { ModelCapability, ReasoningLevel } from './catalog';
export { CHAPTER_MODELS, IMAGE_MODELS, TTS_MODELS, LIVE_MODELS, MEANING_MODELS, AUDIO_MODELS, VIDEO_MODELS, THREE_D_MODELS, REASONING_LEVELS } from './catalog';
export { DEFAULT_CHAPTER_MODEL, DEFAULT_IMAGE_MODEL, DEFAULT_TTS_MODEL, DEFAULT_LIVE_MODEL, DEFAULT_MEANING_MODEL, imageModelProvider, MODEL_PROVIDERS, lowestReasoningLevel, providerKey, providerModelName, resolveChapterModelRoute, resolveReasoningLevel, textModelProvider, textModelLabel, requireTextModelKey, missingKeyMessage, isMissingKeyMessage } from './catalog';
export type { ModelEnvironment, ModelProviderId, TextProviderId, ModelStage, ModelReasoning, RoutedModel, ChapterModelRoute } from './catalog';
export { LOCAL_LM_STUDIO_MODEL, isLocalModelDevelopment } from './catalog';
export { fingerprintWithOpenRouter, generateOpenRouterImage, generateOpenRouterText, type OpenRouterFingerprintRequest } from './openRouter';
export type { OpenRouterImageRequest, OpenRouterTextRequest, OpenRouterTextResult } from './openRouter';
export { geminiThinkingConfig } from './geminiThinking';

export type { ModelRouterConfig, TextGenerationRequest, SpeechGenerationRequest, ImageGenerationRequest, ImageInput, VideoGenerationRequest, VideoTaskRequest, VideoTaskResult, GenerationRequest, TokenUsage, GenerationResult } from './types';
import type { ModelRouterConfig, GenerationRequest, GenerationResult, VideoTaskRequest, VideoTaskResult } from './types';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
/** About 7.5 MB of image: well past a 2K cover, and inside a Vercel reply. */
const MAX_IMAGE_BASE64_LENGTH = 10 * 1024 * 1024;
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const isSpeechModel = (model: string) => /^[a-z0-9][a-z0-9._-]{1,79}$/iu.test(model);
const detail = (error: unknown) => error instanceof Error ? error.message : 'Unknown provider error';
const requireCredential = (value: string | undefined, name: string) => {
  if (!value?.trim()) throw new ModelRouterError('missing-credential', `${name} is not configured on the server.`);
  return value.trim();
};
const withTimeout = async <T>(timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try { return await run(controller.signal); }
  catch (error) {
    if (controller.signal.aborted) throw new ModelRouterError('timeout', `The provider exceeded the ${Math.ceil(timeoutMs / 1000)} second deadline.`);
    throw error;
  } finally { clearTimeout(timeout); }
};

export function createModelRouter(config: ModelRouterConfig) {
  const fetchImpl = config.fetch ?? fetch;
  const generate = async (request: GenerationRequest): Promise<GenerationResult> => {
    if (request.capability === 'text') {
      const provider = textModelProvider(request.model);
      if (!provider) throw new ModelRouterError('invalid-model', `Model '${request.model}' cannot generate text.`);
      if (provider === 'openai') {
        const key = requireCredential(config.credentials.openai, 'OPENAI_API_KEY');
        const result = await withTimeout(request.timeoutMs, signal => generateOpenAIText(request, key, signal, fetchImpl));
        return { capability: 'text', provider, model: request.model, ...result };
      }
      if (provider === 'minimax') {
        const key = requireCredential(config.credentials.minimax, 'MINIMAX_API_KEY');
        const result = await withTimeout(request.timeoutMs, signal => generateMiniMaxText(request, key, signal, fetchImpl));
        return { capability: 'text', provider, model: request.model, ...result };
      }
      if (provider === 'anthropic') {
        const key = requireCredential(config.credentials.anthropic, 'ANTHROPIC_API_KEY');
        const client = config.createAnthropicClient?.(key) ?? new Anthropic({ apiKey: key });
        const result = await withTimeout(request.timeoutMs, signal => generateAnthropicText(request, client, signal));
        return { capability: 'text', provider, model: request.model, ...result };
      }
      if (provider === 'lmstudio') {
        if (!config.localDevelopment || !isLocalModelDevelopment(process.env)) {
          throw new ModelRouterError('invalid-model', 'Local (LM Studio) is only available in local development.');
        }
        try {
          return await withTimeout(request.timeoutMs, async signal => {
            // Native metadata distinguishes loaded LLMs from downloaded and embedding models.
            const models = await fetchImpl('http://localhost:1234/api/v0/models', { signal });
            if (!models.ok) throw new ModelRouterError('provider-error', `LM Studio model discovery returned HTTP ${models.status}.`);
            const list = await models.json() as { data?: Array<{ id?: string; state?: string; type?: string }> };
            const loaded = Array.isArray(list.data) ? list.data.filter(model => model.state === 'loaded'
              && ['llm', 'vlm'].includes(model.type ?? '') && typeof model.id === 'string' && model.id.trim()) : [];
            if (!loaded.length) throw new ModelRouterError('provider-error', 'Load a text model in LM Studio before generating.');
            if (loaded.length !== 1) throw new ModelRouterError('provider-error', 'Keep one text model loaded in LM Studio so the Router can select it unambiguously.');
            const model = loaded[0].id!;
            const response = await fetchImpl('http://localhost:1234/v1/chat/completions', {
              method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model, messages: [{ role: 'system', content: request.systemInstruction }, { role: 'user', content: request.userPrompt }],
                temperature: request.temperature, max_tokens: request.maxOutputTokens, stream: false,
                ...(request.responseFormat === 'json' ? { response_format: request.responseJsonSchema
                  ? { type: 'json_schema', json_schema: { name: 'response', strict: true, schema: request.responseJsonSchema } }
                  : { type: 'json_object' } } : {}),
              }),
            });
            if (!response.ok) throw new ModelRouterError('provider-error', `LM Studio returned HTTP ${response.status}.`);
            const body = await response.json() as { choices?: Array<{ finish_reason?: string; message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };
            const choice = body.choices?.[0];
            if (choice?.finish_reason === 'length') throw new ModelRouterError('output-limit', 'LM Studio stopped at the output token limit before the reply was complete.');
            const text = choice?.message?.content;
            if (typeof text !== 'string' || !text.trim()) throw new ModelRouterError('provider-error', 'LM Studio returned an empty response.');
            const usage = body.usage;
            return { capability: 'text' as const, provider, model, text,
              ...(Number.isFinite(usage?.prompt_tokens) && Number.isFinite(usage?.completion_tokens) ? { usage: {
                inputTokens: usage!.prompt_tokens!, outputTokens: usage!.completion_tokens!,
                totalTokens: Number.isFinite(usage!.total_tokens) ? usage!.total_tokens! : usage!.prompt_tokens! + usage!.completion_tokens!,
              } } : {}),
            };
          });
        } catch (error) {
          if (error instanceof ModelRouterError) throw error;
          throw new ModelRouterError('provider-error', 'Could not reach LM Studio at http://localhost:1234. Start its local server and load a text model.');
        }
      }
      const key = requireCredential(config.credentials[provider], provider === 'gemini' ? 'GEMINI_API_KEY' : 'OPENROUTER_API_KEY');
      if (provider === 'openrouter') {
        try {
          const result = await generateOpenRouterText({
            apiKey: key, model: request.model, systemInstruction: request.systemInstruction,
            userPrompt: request.userPrompt, temperature: request.temperature,
            maxOutputTokens: request.maxOutputTokens, responseFormat: request.responseFormat ?? 'text',
            responseJsonSchema: request.responseJsonSchema, timeoutMs: request.timeoutMs,
            reasoningEffort: request.reasoningLevel, attribution: config.openRouterAttribution,
            fetchImpl,
          });
          return { capability: 'text', provider, model: request.model, text: result.text, usage: result.usage };
        } catch (error) {
          const message = detail(error);
          if (message.includes('output token limit')) throw new ModelRouterError('output-limit', message);
          if ((error as Error)?.name === 'AbortError') throw new ModelRouterError('timeout', `The provider exceeded the ${Math.ceil(request.timeoutMs / 1000)} second deadline.`);
          throw new ModelRouterError('provider-error', message, (error as { status?: number } | null)?.status);
        }
      }
      try {
        return await withTimeout(request.timeoutMs, async signal => {
          const client = config.createGeminiClient?.(key) ?? new GoogleGenAI({ apiKey: key });
          const response = await client.models.generateContent({
            model: providerModelName(request.model), contents: request.userPrompt,
            config: {
              systemInstruction: request.systemInstruction,
              maxOutputTokens: request.maxOutputTokens,
              ...(request.responseFormat === 'json' ? { responseMimeType: 'application/json' } : {}),
              ...(request.responseJsonSchema ? { responseJsonSchema: request.responseJsonSchema } : {}),
              ...geminiThinkingConfig(resolveReasoningLevel(`google/${providerModelName(request.model)}`, request.reasoningLevel)),
              abortSignal: signal,
            },
          });
          if (response.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
            throw new ModelRouterError('output-limit', 'Gemini stopped at the output token limit before the reply was complete.');
          }
          const text = response.text ?? '';
          if (!text.trim()) throw new ModelRouterError('provider-error', 'The configured model returned an empty response.');
          const usage = response.usageMetadata;
          return {
            capability: 'text' as const, provider, model: request.model, text,
            ...(Number.isFinite(usage?.promptTokenCount) && Number.isFinite(usage?.candidatesTokenCount) ? {
              usage: {
                inputTokens: usage!.promptTokenCount!, outputTokens: usage!.candidatesTokenCount!,
                totalTokens: Number.isFinite(usage!.totalTokenCount)
                  ? usage!.totalTokenCount!
                  : usage!.promptTokenCount! + usage!.candidatesTokenCount!,
              },
            } : {}),
          };
        });
      } catch (error) {
        if (error instanceof ModelRouterError) throw error;
        throw new ModelRouterError('provider-error', detail(error));
      }
    }
    if (request.capability === 'tts') {
      if (request.model.startsWith('minimax/')) {
        const key = requireCredential(config.credentials.minimax, 'MINIMAX_API_KEY');
        const bytes = await withTimeout(request.timeoutMs, signal => generateMiniMaxSpeech(request, key, signal, fetchImpl));
        return { capability: 'tts', provider: 'minimax', model: request.model, bytes, mimeType: 'audio/mpeg' };
      }
      if (!isSpeechModel(request.model)) throw new ModelRouterError('invalid-model', `Model '${request.model}' cannot synthesize speech.`);
      const key = requireCredential(config.credentials.elevenlabs, 'ELEVENLABS_API_KEY');
      try {
        return await withTimeout(request.timeoutMs, async signal => {
          const endpoint = new URL(`/v1/text-to-speech/${encodeURIComponent(request.voiceId)}`, 'https://api.elevenlabs.io');
          endpoint.searchParams.set('output_format', 'mp3_44100_128');
          const response = await fetchImpl(endpoint, {
            method: 'POST', headers: { Accept: 'audio/mpeg', 'Content-Type': 'application/json', 'xi-api-key': key },
            body: JSON.stringify({ text: request.text, model_id: request.model }), signal,
          });
          if (!response.ok) throw new ModelRouterError('provider-error', `Voice provider returned HTTP ${response.status}.`);
          const length = Number(response.headers.get('content-length'));
          if (Number.isFinite(length) && length > MAX_AUDIO_BYTES) throw new ModelRouterError('provider-error', 'Voice provider returned an oversized artifact.');
          const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
          if (contentType && !contentType.startsWith('audio/')) throw new ModelRouterError('provider-error', 'Voice provider returned a non-audio response.');
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (!bytes.byteLength || bytes.byteLength > MAX_AUDIO_BYTES) throw new ModelRouterError('provider-error', 'Voice provider returned an invalid audio artifact.');
          return { capability: 'tts' as const, provider: 'elevenlabs' as const, model: request.model, bytes, mimeType: 'audio/mpeg' as const };
        });
      } catch (error) {
        if (error instanceof ModelRouterError) throw error;
        throw new ModelRouterError('provider-error', detail(error));
      }
    }
    if (request.capability === 'image') {
      const provider = imageModelProvider(request.model);
      if (provider === 'openai') {
        const key = requireCredential(config.credentials.openai, 'OPENAI_API_KEY');
        const result = await withTimeout(request.timeoutMs, signal => generateOpenAIImage(request, key, signal, fetchImpl));
        return { capability: 'image', provider, model: request.model, ...result };
      }
      if (provider === 'minimax') {
        const key = requireCredential(config.credentials.minimax, 'MINIMAX_API_KEY');
        const result = await withTimeout(request.timeoutMs, signal => generateMiniMaxImage(request, key, signal, fetchImpl));
        return { capability: 'image', provider, model: request.model, ...result };
      }
      if (provider !== 'gemini' && provider !== 'openrouter') throw new ModelRouterError('invalid-model', `Model '${request.model}' cannot make images.`);
      const key = requireCredential(config.credentials[provider], provider === 'gemini' ? 'GEMINI_API_KEY' : 'OPENROUTER_API_KEY');
      const accept = (image: { data?: string; mimeType?: string } | undefined) => {
        const mimeType = image?.mimeType?.toLowerCase() ?? '';
        if (!image?.data || !IMAGE_MIME_TYPES.has(mimeType)) throw new ModelRouterError('provider-error', 'The configured model returned no image.');
        if (image.data.length > MAX_IMAGE_BASE64_LENGTH) throw new ModelRouterError('provider-error', 'The configured model returned an oversized image.');
        return { capability: 'image' as const, provider, model: request.model, data: image.data, mimeType };
      };
      try {
        if (provider === 'openrouter') {
          return accept(await generateOpenRouterImage({
            apiKey: key, model: request.model, prompt: request.prompt, aspectRatio: request.aspectRatio, referenceImages: request.referenceImages,
            timeoutMs: request.timeoutMs, attribution: config.openRouterAttribution, fetchImpl,
          }));
        }
        return await withTimeout(request.timeoutMs, async signal => {
          const client = config.createGeminiClient?.(key) ?? new GoogleGenAI({ apiKey: key });
          const response = await client.models.generateContent({
            model: providerModelName(request.model),
            contents: request.referenceImages?.length
              ? [{ role: 'user', parts: [{ text: request.prompt }, ...request.referenceImages.map(image => ({ inlineData: { data: image.data, mimeType: image.mimeType } }))] }]
              : request.prompt,
            config: {
              responseModalities: ['IMAGE'],
              ...(request.aspectRatio ? { imageConfig: { aspectRatio: request.aspectRatio } } : {}),
              abortSignal: signal,
            },
          });
          const part = response.candidates?.[0]?.content?.parts?.find(item => item.inlineData?.data);
          return accept(part?.inlineData);
        });
      } catch (error) {
        if (error instanceof ModelRouterError) throw error;
        if ((error as Error)?.name === 'AbortError') throw new ModelRouterError('timeout', `The provider exceeded the ${Math.ceil(request.timeoutMs / 1000)} second deadline.`);
        throw new ModelRouterError('provider-error', detail(error));
      }
    }
    if (request.capability === 'video') {
      const key = requireCredential(config.credentials.minimax, 'MINIMAX_API_KEY');
      return withTimeout(request.timeoutMs, signal => createMiniMaxVideoTask(request, key, signal, fetchImpl));
    }
    throw new ModelRouterError('unsupported-capability', `Capability '${(request as { capability: string }).capability}' has no provider implementation.`);
  };
  const queryVideoTask = async (request: VideoTaskRequest): Promise<VideoTaskResult> => {
    const key = requireCredential(config.credentials.minimax, 'MINIMAX_API_KEY');
    return withTimeout(request.timeoutMs, signal => queryMiniMaxVideoTask(request, key, signal, fetchImpl));
  };
  return { generate, queryVideoTask };
}
