import { describe, expect, it } from 'vitest';
import { alignmentOffset, dbToGain, gainToDb, limitPeaks, measureSpeechBounds, mixInto, msToSamples, peakOf, samplesToMs } from './pcm';

const RATE = 48_000;
const tone = (ms: number, level: number, frequency = 220) => {
  const samples = new Float32Array(msToSamples(ms, RATE));
  for (let index = 0; index < samples.length; index += 1) samples[index] = level * Math.sin((2 * Math.PI * frequency * index) / RATE);
  return samples;
};
const join = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};
const silence = (ms: number) => new Float32Array(msToSamples(ms, RATE));

describe('measuring where a voice begins', () => {
  it('finds the first and last sound in a clip with silence at both ends', () => {
    const clip = join(silence(444), tone(1_000, 0.2), silence(500));
    const bounds = measureSpeechBounds(clip, RATE);
    expect(samplesToMs(bounds.leadInSamples, RATE)).toBeGreaterThanOrEqual(443);
    expect(samplesToMs(bounds.leadInSamples, RATE)).toBeLessThanOrEqual(445);
    expect(samplesToMs(bounds.speechEndSamples, RATE)).toBeGreaterThanOrEqual(1_443);
    expect(samplesToMs(bounds.speechEndSamples, RATE)).toBeLessThanOrEqual(1_445);
  });

  it('is not moved by a faint tick in the silence, or by a hiss under the threshold', () => {
    const clip = join(silence(444), tone(800, 0.2), silence(300));
    // One sample cannot fill a 10 ms window.
    clip[msToSamples(100, RATE)] = 0.05;
    for (let index = 0; index < clip.length; index += 1) clip[index] += 0.001 * Math.sin(index);
    expect(samplesToMs(measureSpeechBounds(clip, RATE).leadInSamples, RATE)).toBeGreaterThanOrEqual(443);
  });

  it('treats a silent clip as all one line', () => {
    expect(measureSpeechBounds(silence(300), RATE)).toEqual({ leadInSamples: 0, speechEndSamples: msToSamples(300, RATE) });
  });
});

describe('holding peaks under a ceiling', () => {
  it('never lets a sample past the ceiling and never moves one in time', () => {
    const loud = join(tone(200, 0.3), tone(40, 1.4, 90), tone(300, 0.3), tone(5, 1.9, 3_000), tone(1_000, 0.3));
    const limited = limitPeaks(loud, RATE, -1);
    expect(limited.length).toBe(loud.length);
    expect(gainToDb(peakOf(limited))).toBeLessThanOrEqual(-1 + 1e-6);
    // Before the first peak the sound is untouched; long after the last, the level has come back.
    expect(limited[100]).toBeCloseTo(loud[100], 6);
    expect(limited[limited.length - 100]).toBeCloseTo(loud[loud.length - 100], 4);
    // Every sample is only ever turned down, where it is: none moves, flips or grows.
    for (let index = 0; index < loud.length; index += 1) {
      if (Math.abs(loud[index]) < 1e-6) continue;
      const gain = limited[index] / loud[index];
      if (!(gain > 0 && gain <= 1 + 1e-6)) throw new Error(`Sample ${index} was changed by ${gain}.`);
    }
  });

  it('leaves sound that is already under the ceiling as it is', () => {
    const quiet = tone(300, 0.3);
    expect([...limitPeaks(quiet, RATE, -1)]).toEqual([...quiet]);
  });
});

describe('mixing and proving', () => {
  it('adds a clip in at a sample, dropping what falls outside', () => {
    const target = new Float32Array(10);
    mixInto(target, new Float32Array([1, 1, 1, 1]), 8, 0.5);
    mixInto(target, new Float32Array([1, 1, 1]), -1);
    expect([...target]).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0.5, 0.5]);
  });

  it('finds how far a decoded file sits from the sound that was encoded', () => {
    const sound = join(silence(300), tone(700, 0.3, 173), tone(200, 0.6, 311), silence(400));
    const shifted = (by: number) => { const out = new Float32Array(sound.length); for (let index = 0; index < sound.length; index += 1) out[index] = sound[index - by] ?? 0; return out; };
    expect(alignmentOffset(sound, sound.slice(), RATE)).toBe(0);
    expect(alignmentOffset(sound, shifted(1_105), RATE)).toBe(1_105);
    expect(alignmentOffset(sound, shifted(-700), RATE)).toBe(-700);
    // A quieter copy is still the same sound in the same place, and a steady tone does not look moved.
    expect(alignmentOffset(sound, sound.map(value => value * 0.5), RATE)).toBe(0);
    const steady = tone(1_000, 0.3, 220);
    expect(alignmentOffset(steady, steady.slice(), RATE)).toBe(0);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
  });
});
