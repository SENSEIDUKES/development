/**
 * Sound as numbers: the measurements and mixing the episode builder does on
 * decoded audio (one channel of samples between -1 and 1). The builder joins
 * raw sound, never encoded files, and counts in samples; a time becomes
 * milliseconds once, on its way into the map.
 */

/** The rate every voice clip is decoded to before it is joined. */
export const TIMING_SAMPLE_RATE = 48_000;

export const dbToGain = (db: number): number => 10 ** (db / 20);
export const gainToDb = (gain: number): number => 20 * Math.log10(Math.max(gain, 1e-12));
export const msToSamples = (ms: number, sampleRate: number): number => Math.round((ms * sampleRate) / 1000);
/** The one conversion from the builder's samples to the map's milliseconds. */
export const samplesToMs = (samples: number, sampleRate: number): number => Math.round((samples * 1000) / sampleRate);

export interface SpeechBounds {
  /** How many samples pass before the voice begins. */
  leadInSamples: number;
  /** The sample just after the last of the speech. */
  speechEndSamples: number;
}

export interface SpeechMeasure {
  windowMs: number;
  thresholdDb: number;
}

/** A voice has begun at the first 10 ms that is louder than -50 dBFS. */
export const SPEECH_MEASURE: SpeechMeasure = { windowMs: 10, thresholdDb: -50 };

/**
 * Where the voice begins and ends inside a clip. A window counts as voice when
 * its level (RMS) reaches the threshold; inside the first and last such
 * windows, the voice begins and ends at the first and last sample that reach
 * it. A whole window decides, never one sample, so a faint tick or a hiss in a
 * silence does not move a line.
 */
export function measureSpeechBounds(samples: Float32Array, sampleRate: number, measure: SpeechMeasure = SPEECH_MEASURE): SpeechBounds {
  const window = Math.max(1, msToSamples(measure.windowMs, sampleRate));
  const amplitude = dbToGain(measure.thresholdDb);
  const power = amplitude * amplitude * window;
  const silent: SpeechBounds = { leadInSamples: 0, speechEndSamples: samples.length };
  if (samples.length < window) return silent;

  let first = -1;
  let last = -1;
  let sum = 0;
  for (let index = 0; index < samples.length; index += 1) {
    sum += samples[index] * samples[index];
    if (index >= window) sum -= samples[index - window] * samples[index - window];
    if (index >= window - 1 && sum >= power) {
      if (first < 0) first = index - window + 1;
      last = index;
    }
  }
  if (first < 0) return silent;
  let leadIn = first;
  while (leadIn < first + window - 1 && Math.abs(samples[leadIn]) < amplitude) leadIn += 1;
  let end = last;
  while (end > last - window + 1 && Math.abs(samples[end]) < amplitude) end -= 1;
  return { leadInSamples: leadIn, speechEndSamples: Math.max(leadIn + 1, end + 1) };
}

/** Adds `source` into `target` from sample `at`, at a level. Sound past either end is dropped. */
export function mixInto(target: Float32Array, source: Float32Array, at: number, gain = 1): void {
  const from = Math.max(0, -at);
  const to = Math.min(source.length, target.length - at);
  for (let index = from; index < to; index += 1) target[at + index] += source[index] * gain;
}

export function peakOf(samples: Float32Array): number {
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.abs(samples[index]);
    if (value > peak) peak = value;
  }
  return peak;
}

export function applyGain(samples: Float32Array, gain: number): Float32Array {
  const out = new Float32Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) out[index] = samples[index] * gain;
  return out;
}

export interface LimiterShape {
  /** How far ahead the limiter sees a peak coming, so it turns down smoothly before it. */
  lookaheadMs: number;
  /** How slowly the level comes back after a peak. */
  releaseMs: number;
}

export const LIMITER_SHAPE: LimiterShape = { lookaheadMs: 3, releaseMs: 80 };

/**
 * Holds every sample at or under a ceiling without moving any of them in time:
 * the level dips just before a peak and comes back after it. The result has
 * exactly as many samples as the input, so nothing the builder placed shifts.
 */
export function limitPeaks(samples: Float32Array, sampleRate: number, ceilingDb: number, shape: LimiterShape = LIMITER_SHAPE): Float32Array {
  const ceiling = dbToGain(ceilingDb);
  const length = samples.length;
  if (peakOf(samples) <= ceiling) return samples.slice();
  const reach = Math.max(1, msToSamples(shape.lookaheadMs, sampleRate));

  // The gain each sample needs on its own.
  const needed = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const value = Math.abs(samples[index]);
    needed[index] = value > ceiling ? ceiling / value : 1;
  }
  // The lowest gain needed within reach of each sample, either side (a sliding minimum).
  const lowest = new Float32Array(length);
  const queue = new Int32Array(length);
  let head = 0;
  let tail = 0;
  let entered = 0;
  for (let index = 0; index < length; index += 1) {
    const upTo = Math.min(length - 1, index + reach);
    for (; entered <= upTo; entered += 1) {
      while (tail > head && needed[queue[tail - 1]] >= needed[entered]) tail -= 1;
      queue[tail] = entered;
      tail += 1;
    }
    while (queue[head] < index - reach) head += 1;
    lowest[index] = needed[queue[head]];
  }
  // Come back slowly after a peak; fall at once before one (the sliding minimum already looked ahead).
  const recover = 1 - Math.exp(-1 / Math.max(1, msToSamples(shape.releaseMs, sampleRate)));
  const held = new Float32Array(length);
  let level = lowest[0];
  for (let index = 0; index < length; index += 1) {
    level = Math.min(lowest[index], level + (1 - level) * recover);
    held[index] = level;
  }
  // Smooth the steps. Each average only spans gains that already protect this sample, so the ceiling holds.
  const sums = new Float64Array(length + 1);
  for (let index = 0; index < length; index += 1) sums[index + 1] = sums[index] + held[index];
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const from = Math.max(0, index - reach);
    const to = Math.min(length, index + reach + 1);
    out[index] = samples[index] * ((sums[to] - sums[from]) / (to - from));
  }
  return out;
}

/**
 * How many samples `decoded` sits after `reference` (negative when before):
 * the shift at which the loudest half second of the reference best matches,
 * whatever the level it came back at. The nearest shift wins unless a farther
 * one matches clearly better, so a steady tone cannot be mistaken for a move.
 * The builder uses it to prove an encoder added no delay to the file.
 */
export function alignmentOffset(reference: Float32Array, decoded: Float32Array, sampleRate: number, maxShiftMs = 60): number {
  const span = Math.min(reference.length, msToSamples(500, sampleRate));
  const maxShift = msToSamples(maxShiftMs, sampleRate);
  if (span < 2) return 0;
  // The loudest stretch: the window with the most energy, stepping a tenth of a second.
  const step = Math.max(1, msToSamples(100, sampleRate));
  let start = 0;
  let best = -1;
  for (let at = 0; at + span <= reference.length; at += step) {
    let energy = 0;
    for (let index = at; index < at + span; index += 8) energy += reference[index] * reference[index];
    if (energy > best) { best = energy; start = at; }
  }
  // How much sound the decoded file holds in any stretch, so a match is judged by shape and not by level.
  const low = Math.max(0, start - maxShift);
  const high = Math.max(low, Math.min(decoded.length, start + span + maxShift));
  const squares = new Float64Array(high - low + 1);
  for (let index = low; index < high; index += 1) squares[index - low + 1] = squares[index - low] + decoded[index] * decoded[index];
  const within = (index: number) => Math.min(high, Math.max(low, index)) - low;

  let offset = 0;
  let strongest = 0;
  for (let turn = 0; turn <= maxShift * 2; turn += 1) {
    // 0, +1, -1, +2, -2, …
    const shift = turn % 2 ? (turn + 1) / 2 : 0 - turn / 2;
    const energy = squares[within(start + shift + span)] - squares[within(start + shift)];
    if (energy <= 0) continue;
    let sum = 0;
    for (let index = 0; index < span; index += 1) {
      const other = start + index + shift;
      if (other < 0 || other >= decoded.length) continue;
      sum += reference[start + index] * decoded[other];
    }
    const match = sum / Math.sqrt(energy);
    if (match > strongest * 1.000001) { strongest = match; offset = shift; }
  }
  return offset;
}
