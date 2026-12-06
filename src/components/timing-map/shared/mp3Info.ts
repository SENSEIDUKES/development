/**
 * What an MP3's own header says about its length: how many frames it holds
 * and how many samples at each end are an encoder's padding, not sound. With
 * it a decoder plays exactly the sound that was encoded, so a Timing Map's
 * times start where the sound does. A file without it cannot be trusted to.
 */
export interface Mp3GaplessInfo {
  sampleRate: number;
  /** Kilobits a second of the first frame; every frame's, in a constant-bitrate file. */
  bitrateKbps: number;
  /** `Info` marks a constant bitrate, `Xing` a variable one. */
  tag: 'Info' | 'Xing';
  frames: number;
  delaySamples: number;
  paddingSamples: number;
  /** The sound itself: every frame's samples, less the padding at both ends. */
  samples: number;
}

const MPEG1_LAYER3_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MPEG1_RATES = [44_100, 48_000, 32_000];
const FRAME_SAMPLES = 1152;

/** Reads the header of an MPEG-1 Layer III file (what the builder's encoder writes); undefined when it has none. */
export function mp3GaplessInfo(bytes: Uint8Array): Mp3GaplessInfo | undefined {
  // The first frame: eleven sync bits, MPEG-1, Layer III.
  if (bytes.length < 200 || bytes[0] !== 0xff || (bytes[1] & 0xfe) !== 0xfa) return undefined;
  const bitrateKbps = MPEG1_LAYER3_KBPS[bytes[2] >> 4];
  const sampleRate = MPEG1_RATES[(bytes[2] >> 2) & 0x3];
  if (!bitrateKbps || !sampleRate) return undefined;
  const mono = bytes[3] >> 6 === 3;
  // The tag follows the frame header and its side information.
  const at = 4 + (mono ? 17 : 32);
  const tag = String.fromCharCode(...bytes.subarray(at, at + 4));
  if (tag !== 'Info' && tag !== 'Xing') return undefined;
  const word = (offset: number) => ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
  if ((word(at + 4) & 1) === 0) return undefined;
  const frames = word(at + 8);
  // The encoder's delay and padding: two twelve-bit numbers, 141 bytes into the tag.
  const [first, second, third] = bytes.subarray(at + 141, at + 144);
  const delaySamples = (first << 4) | (second >> 4);
  const paddingSamples = ((second & 0x0f) << 8) | third;
  return { sampleRate, bitrateKbps, tag, frames, delaySamples, paddingSamples, samples: frames * FRAME_SAMPLES - delaySamples - paddingSamples };
}
