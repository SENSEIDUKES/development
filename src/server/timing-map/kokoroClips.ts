import { createKokoroVoiceService, KOKORO_VOICE_ID, type KokoroVoiceEnvironment } from '../audio/kokoroVoice';
import type { EpisodePorts } from '../../components/timing-map/shared/builder';

/**
 * Where the episode builder gets a line's voice: SEIHouse's Kokoro voice
 * server, through the same service the Reader's Listen asks. The voice server
 * keeps every line it has made under a content key (model, voice, hash of the
 * words), so a rebuild only makes the lines that changed and reuses the rest.
 *
 * Needs the voice server's address and key (`KOKORO_SERVER_URL`,
 * `KOKORO_SERVER_TOKEN`), as the app's server does.
 */

/** A speaker's Kokoro voice, as a Timing Map names it: `kokoro:bm_lewis`. */
export const kokoroSpeakerVoice = (voiceId: string): string => `kokoro:${voiceId}`;

export function createKokoroClipSource(environment: KokoroVoiceEnvironment, fetchImpl: typeof fetch = fetch): EpisodePorts['voice'] {
  const service = createKokoroVoiceService(environment, fetchImpl);
  return async ({ text, voice }) => {
    const voiceId = voice.replace(/^kokoro:/, '');
    if (!KOKORO_VOICE_ID.test(voiceId)) throw new Error(`"${voice}" is not a Kokoro voice.`);
    const { url, made } = await service.line({ text, voice: voiceId });
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`The voice server could not serve a kept line (${response.status}).`);
    // The clip's address ends with its key: /clip/<model>/<voice>/<hash>.mp3
    const key = new URL(url).pathname.replace(/^.*\/clip\//, '').replace(/\.mp3$/, '');
    return { key, made, audio: new Uint8Array(await response.arrayBuffer()) };
  };
}
