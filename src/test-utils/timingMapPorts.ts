import type { EncodedAudio, EpisodePorts } from '../components/timing-map/shared/builder';
import { gainToDb, peakOf } from '../components/timing-map/shared/pcm';

/**
 * Stand-ins for the episode builder's ports, so its arithmetic is tested
 * without a voice server or ffmpeg. A "file" here is raw samples; a "voice"
 * is a tone whose length follows its words, with silence at both ends as
 * Kokoro's clips have.
 */
export const FAKE_RATE = 48_000;

const toBytes = (samples: Float32Array) => new Uint8Array(samples.buffer.slice(samples.byteOffset, samples.byteOffset + samples.byteLength));
const toSamples = (bytes: Uint8Array) => new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

export interface FakeVoiceShape {
  leadInMs: number;
  tailMs: number;
  msPerCharacter: number;
  level: number;
}

export const FAKE_VOICE: FakeVoiceShape = { leadInMs: 300, tailMs: 200, msPerCharacter: 40, level: 0.2 };

/** A line as a fake clip: silence, a tone as long as its words, silence. */
export function fakeClip(text: string, voice: string, shape: FakeVoiceShape = FAKE_VOICE): Float32Array {
  const ms = (value: number) => Math.round((value * FAKE_RATE) / 1000);
  const lead = ms(shape.leadInMs);
  const speech = ms(text.length * shape.msPerCharacter);
  const samples = new Float32Array(lead + speech + ms(shape.tailMs));
  const frequency = 180 + (voice.length % 7) * 40;
  // Loud in the middle, like a word: the build's proof finds its place by that shape.
  for (let index = 0; index < speech; index += 1) {
    const swell = 0.5 + 0.5 * Math.sin((Math.PI * index) / speech);
    samples[lead + index] = shape.level * swell * Math.sin((2 * Math.PI * frequency * index) / FAKE_RATE);
  }
  return samples;
}

export interface FakePortsOptions {
  voiceShape?: FakeVoiceShape;
  /** An encoder that turns the sound down, as LAME does. */
  encoderGain?: number;
  /** A broken encoder that shifts the sound later by this many samples. */
  encoderDelaySamples?: number;
}

export function fakeEpisodePorts(options: FakePortsOptions = {}): EpisodePorts & { requests: { text: string; voice: string; made: boolean }[]; encodes: number } {
  const kept = new Set<string>();
  const ports = {
    requests: [] as { text: string; voice: string; made: boolean }[],
    encodes: 0,
    async voice({ text, voice }: { text: string; voice: string }) {
      const key = `fake-1/${voice.replace(/^.*:/, '')}/${[...text].reduce((hash, character) => (hash * 31 + character.codePointAt(0)!) >>> 0, 7).toString(16)}`;
      const made = !kept.has(key);
      kept.add(key);
      ports.requests.push({ text, voice, made });
      return { key, made, audio: toBytes(fakeClip(text, voice, options.voiceShape)) };
    },
    async decode(audio: Uint8Array) {
      return toSamples(audio);
    },
    async measure(samples: Float32Array) {
      // Loudness as the level of everything that is not silence: close enough to steer by.
      let sum = 0;
      let count = 0;
      for (let index = 0; index < samples.length; index += 1) {
        if (Math.abs(samples[index]) < 1e-4) continue;
        sum += samples[index] * samples[index];
        count += 1;
      }
      return { lufs: count ? 10 * Math.log10(sum / count) - 0.691 : -Infinity, truePeakDb: count ? gainToDb(peakOf(samples)) : -Infinity };
    },
    async encode(samples: Float32Array): Promise<EncodedAudio> {
      ports.encodes += 1;
      const delay = options.encoderDelaySamples ?? 0;
      const out = new Float32Array(samples.length);
      for (let index = delay; index < samples.length; index += 1) out[index] = samples[index - delay] * (options.encoderGain ?? 1);
      return { audio: toBytes(out), codec: 'raw', bitrate: 'fake', extension: 'mp3', frameSamples: 1152 };
    },
  };
  return ports;
}
