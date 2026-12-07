import { sha256Hex } from './fingerprint';
import { parseTimingMap, timingPairNames, TIMING_MAP_FORMAT, type TimingLayer, type TimingLine, type TimingMap, type TimingMoment, type TimingSection } from './format';
import { alignmentOffset, applyGain, dbToGain, limitPeaks, measureSpeechBounds, mixInto, msToSamples, samplesToMs, SPEECH_MEASURE, TIMING_SAMPLE_RATE, type SpeechMeasure } from './pcm';
import { canonicalJson, runningOrderProblems, type OrderLine, type RunningOrder } from './runningOrder';

/**
 * The episode builder: a running order in, one audio file and its Timing Map
 * out. It gets each line's voice clip, lays the clips out by sample count,
 * measures where each voice begins, sets the loudness, encodes from the raw
 * sound (never from an encoded file), then decodes its own file to prove the
 * map matches it.
 *
 * It does the arithmetic and nothing else: where clips come from and how
 * sound is decoded, measured and encoded are the host's, handed in as ports.
 * This first build makes the voice-only file; baked sounds (the full mix and
 * song clips) are not built yet.
 */

/** One line's voice, as its maker keeps it. */
export interface VoiceClip {
  /** The clip's content key: model, voice and the hash of its words. */
  key: string;
  /** Whether it was made now; false when it was already kept. */
  made: boolean;
  audio: Uint8Array;
}

export interface EncodedAudio {
  audio: Uint8Array;
  codec: string;
  /** E.g. `cbr-96k`. */
  bitrate: string;
  /** The file extension, e.g. `mp3`. */
  extension: string;
  /** How many samples one frame of the encoding holds: the most a decoded length may differ. */
  frameSamples: number;
}

export interface EpisodePorts {
  /** A line's clip by its content. Makes it only when it is not already kept. */
  voice(request: { text: string; voice: string }): Promise<VoiceClip>;
  /** Any encoded audio as one channel of samples at `sampleRate`. */
  decode(audio: Uint8Array, sampleRate: number): Promise<Float32Array>;
  /** Integrated loudness and true peak. */
  measure(samples: Float32Array, sampleRate: number): Promise<{ lufs: number; truePeakDb: number }>;
  /** Raw samples as the finished file: a constant bitrate, with a header that tells decoders the exact length. */
  encode(samples: Float32Array, sampleRate: number): Promise<EncodedAudio>;
}

export interface EpisodeOptions {
  /** The pair's name before its revision, e.g. `ch-12` for `ch-12.r3.mp3`. */
  baseName: string;
  /** This build's revision: one more than the build it replaces. */
  revision: number;
  ports: EpisodePorts;
  sampleRate?: number;
  /** -16 LUFS integrated, -1 dBTP. */
  loudness?: { lufs: number; truePeakDb: number };
  /**
   * How much of a clip's own silence is kept before its voice and after its
   * speech. Whole clips, as their maker made them, when absent.
   */
  edges?: { leadInMs: number; tailMs: number };
  speech?: SpeechMeasure;
  builtAt?: string;
  /** The map this build replaces, to report what was reused. */
  previous?: TimingMap;
}

export interface EpisodeReport {
  /** Line ids whose clip was made in this build, and those already kept. */
  made: string[];
  reused: string[];
  /** Lines whose clip the replaced map already used. */
  unchangedFromPrevious: number;
  /** The gain the loudness step applied, and what the finished file measures. */
  gainDb: number;
  loudness: { lufs: number; truePeakDb: number };
  /** The proof: the file decoded, against what was encoded. */
  decodedSamples: number;
  mixedSamples: number;
  offsetSamples: number;
}

export interface EpisodeBuild {
  audio: Uint8Array;
  map: TimingMap;
  names: { audio: string; map: string };
  report: EpisodeReport;
}

export const EPISODE_LOUDNESS = { lufs: -16, truePeakDb: -1 };
/** How far under the true-peak target samples are held at first, for the little that encoding adds back. */
const PEAK_MARGIN_DB = 0.5;
const LOUDNESS_TOLERANCE = 0.1;
/** A step of gain that makes the sound less than this much louder is not worth another: the peak limit has it. */
const GAIN_WORTH_DB = 0.05;
/** How close the finished file's loudness must be to the target, and how far over its peak may read. */
const FILE_LOUDNESS_TOLERANCE = 0.2;
const PEAK_TOLERANCE = 0.05;
/** How many times the file is encoded, from the same raw sound, to land on target. */
const ENCODE_ATTEMPTS = 4;

/** A running order's fingerprint: the same plan always has the same one, so a build knows when nothing changed. */
export const runningOrderFingerprint = async (order: RunningOrder): Promise<string> =>
  `sha256:${await sha256Hex(new TextEncoder().encode(canonicalJson(order)))}`;

interface PlacedLine {
  item: OrderLine;
  key: string;
  samples: Float32Array;
  placed: number;
  leadIn: number;
  speechEnd: number;
  lane: number;
}

async function setLoudness(mix: Float32Array, sampleRate: number, target: { lufs: number }, ceilingDb: number, ports: EpisodePorts): Promise<{ samples: Float32Array; gainDb: number; silent: boolean }> {
  const measured = await ports.measure(mix, sampleRate);
  if (!Number.isFinite(measured.lufs) || measured.lufs < -69) {
    // Under the bottom of the loudness scale. Only digital silence has no loudness to set; sound that quiet is no voice, and is not published as if it were silence.
    if (mix.every(sample => sample === 0)) return { samples: mix, gainDb: 0, silent: true };
    throw new Error('The voices are too quiet to set their loudness: together they measure under -70 LUFS.');
  }
  let gainDb = target.lufs - measured.lufs;
  let samples = limitPeaks(applyGain(mix, dbToGain(gainDb)), sampleRate, ceilingDb);
  // Holding peaks down costs some loudness, and each step of gain buys back a little less; make it up, a few times at most.
  let before = -Infinity;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const now = await ports.measure(samples, sampleRate);
    const short = target.lufs - now.lufs;
    // Close enough; or the peaks are holding the sound down and more gain no longer makes it louder.
    if (Math.abs(short) <= LOUDNESS_TOLERANCE || (short > 0 && now.lufs - before < GAIN_WORTH_DB)) break;
    before = now.lufs;
    gainDb += short;
    samples = limitPeaks(applyGain(mix, dbToGain(gainDb)), sampleRate, ceilingDb);
  }
  return { samples, gainDb, silent: false };
}

export async function buildEpisode(order: RunningOrder, options: EpisodeOptions): Promise<EpisodeBuild> {
  const problems = runningOrderProblems(order);
  if (problems.length) throw new Error(`The running order cannot be built: ${problems.join(' ')}`);
  const baked = [...(order.moments ?? []), ...(order.layers ?? [])].filter(item => item.render === 'baked').map(item => item.id);
  const clips = order.items.filter(item => item.type === 'clip').map(item => (item as { id: string }).id);
  if (baked.length || clips.length) {
    throw new Error(`Baked sounds are not built yet (${[...baked, ...clips].join(', ')}): this build makes the voice-only file, with sounds left live.`);
  }

  const { ports } = options;
  const sampleRate = options.sampleRate ?? TIMING_SAMPLE_RATE;
  const target = options.loudness ?? EPISODE_LOUDNESS;
  const toSamples = (ms: number) => msToSamples(ms, sampleRate);
  const toMs = (samples: number) => samplesToMs(samples, sampleRate);
  const speakers = new Map(order.speakers.map(speaker => [speaker.id, speaker]));

  // 1–4. Each line's clip, decoded, measured and placed by sample count.
  const kept = new Map<string, Promise<{ clip: VoiceClip; samples: Float32Array }>>();
  const clipFor = (text: string, voice: string) => {
    const request = `${voice}\n${text}`;
    let pending = kept.get(request);
    if (!pending) {
      pending = ports.voice({ text, voice }).then(async clip => ({ clip, samples: await ports.decode(clip.audio, sampleRate) }));
      kept.set(request, pending);
    }
    return pending;
  };
  const placedLines: PlacedLine[] = [];
  const made: string[] = [];
  const reused: string[] = [];
  /** Where each item begins, so sections know where they start. */
  const itemStarts: { section?: string; at: number }[] = [];
  let cursor = 0;
  let previous: PlacedLine | undefined;
  for (const item of order.items) {
    if (item.type === 'pause') { cursor += toSamples(item.ms); previous = undefined; continue; }
    if (item.type !== 'line') continue;
    const voice = speakers.get(item.speaker)?.voice;
    if (!voice) throw new Error(`Line "${item.id}" has a speaker with no voice.`);
    const { clip, samples: whole } = await clipFor(item.text, voice);
    (clip.made ? made : reused).push(item.id);
    const bounds = measureSpeechBounds(whole, sampleRate, options.speech ?? SPEECH_MEASURE);
    const from = options.edges ? Math.max(0, bounds.leadInSamples - toSamples(options.edges.leadInMs)) : 0;
    const to = options.edges ? Math.min(whole.length, bounds.speechEndSamples + toSamples(options.edges.tailMs)) : whole.length;
    let samples = whole.subarray(from, to);
    let leadIn = bounds.leadInSamples - from;
    let speechEnd = bounds.speechEndSamples - from;
    let placed: number;
    let lane = 0;
    if (item.overlapMs !== undefined && previous) {
      // Spoken over the line before: its voice begins that long before the other's speech ends.
      placed = previous.placed + previous.speechEnd - toSamples(item.overlapMs) - leadIn;
      if (placed < 0) {
        // The clip would begin before the file does. Its own silence can be cut to fit; its voice cannot.
        const early = -placed;
        if (early > leadIn) throw new Error(`Line "${item.id}" cannot be spoken ${item.overlapMs} ms over the line before it: its voice would begin before the file does.`);
        samples = samples.subarray(early);
        leadIn -= early;
        speechEnd -= early;
        placed = 0;
      }
      lane = previous.lane + 1;
      cursor = Math.max(cursor, placed + samples.length);
    } else {
      placed = cursor + toSamples(item.gapMs ?? 0);
      cursor = placed + samples.length;
    }
    const line: PlacedLine = { item, key: clip.key, samples, placed, leadIn, speechEnd, lane };
    placedLines.push(line);
    itemStarts.push({ section: item.section, at: placed });
    previous = line;
  }
  const mixedSamples = cursor;
  const mix = new Float32Array(mixedSamples);
  for (const line of placedLines) mixInto(mix, line.samples, line.placed);

  // 6–8. Loudness, the encode, then the file decoded again as proof. An encoder can change the level a
  // little (LAME turns it down by about half a decibel), so the level is judged on the decoded file, and
  // the encode is made again from the same raw sound until the file itself is on target.
  let aimLufs = target.lufs;
  let ceilingDb = target.truePeakDb - PEAK_MARGIN_DB;
  let finished: { encoded: EncodedAudio; decoded: Float32Array; leveled: Float32Array; gainDb: number; loudness: { lufs: number; truePeakDb: number } } | undefined;
  /** What the last file that held its peaks measured, for the error when none also lands on the loudness. */
  let held: { lufs: number; truePeakDb: number } | undefined;
  for (let attempt = 0; attempt < ENCODE_ATTEMPTS; attempt += 1) {
    const leveled = await setLoudness(mix, sampleRate, { lufs: aimLufs }, ceilingDb, ports);
    const encoded = await ports.encode(leveled.samples, sampleRate);
    const decoded = await ports.decode(encoded.audio, sampleRate);
    if (Math.abs(decoded.length - mixedSamples) > encoded.frameSamples) {
      throw new Error(`The encoded file decodes to ${decoded.length} samples, not ${mixedSamples}: its length cannot be trusted.`);
    }
    const offset = alignmentOffset(leveled.samples, decoded, sampleRate);
    if (Math.abs(offset) > toSamples(1)) throw new Error(`The encoder moved the sound by ${toMs(Math.abs(offset))} ms: the map would not match the file.`);
    const loudness = await ports.measure(decoded, sampleRate);
    const over = loudness.truePeakDb - target.truePeakDb;
    // Only silence has no loudness to be off by. A mix that needed no gain is still held to the target.
    const short = leveled.silent ? 0 : target.lufs - loudness.lufs;
    if (!Number.isFinite(short)) throw new Error('The finished file has no loudness that can be measured.');
    if (over <= PEAK_TOLERANCE) held = loudness;
    if (over <= PEAK_TOLERANCE && Math.abs(short) <= FILE_LOUDNESS_TOLERANCE) {
      finished = { encoded, decoded, leveled: leveled.samples, gainDb: leveled.gainDb, loudness };
      break;
    }
    if (over > PEAK_TOLERANCE) {
      // A peak came out over the target: hold peaks lower.
      ceilingDb -= over + 0.1;
    } else {
      // The file came out quiet or loud: aim to make up the difference, and let peaks use the room the encoder left.
      aimLufs += short;
      ceilingDb += Math.max(-1, Math.min(short, -over - 0.1));
    }
  }
  // A file is finished only when it holds its peaks and lands on the loudness: one that only holds its peaks is not published as if it were on target.
  if (!finished) {
    throw new Error(held
      ? `The file could not be brought to ${target.lufs} LUFS under ${target.truePeakDb} dBTP: it measures ${held.lufs.toFixed(1)} LUFS.`
      : `The file could not be held under ${target.truePeakDb} dBTP.`);
  }
  const { encoded, decoded } = finished;
  const durationMs = toMs(decoded.length);
  const within = (ms: number) => Math.min(ms, durationMs);

  // The map: every time converted once, from samples.
  const lines: TimingLine[] = placedLines.map(line => {
    const startMs = within(toMs(line.placed + line.leadIn));
    const placedMs = Math.min(startMs, toMs(line.placed));
    return {
      id: line.item.id,
      ...(line.item.section ? { section: line.item.section } : {}),
      speaker: line.item.speaker,
      lane: line.lane,
      startMs,
      endMs: Math.max(startMs, within(toMs(line.placed + line.speechEnd))),
      text: line.item.text,
      ...(line.item.anchor ? { anchor: line.item.anchor } : {}),
      clip: { key: line.key, placedMs, leadInMs: startMs - placedMs },
    };
  }).sort((left, right) => left.startMs - right.startMs);
  const lineById = new Map(lines.map(line => [line.id, line]));

  // A one-off sound plays as its line begins.
  const moments: TimingMoment[] = (order.moments ?? []).map(moment => ({
    id: moment.id,
    kind: moment.kind,
    atMs: lineById.get(moment.line)!.startMs,
    line: moment.line,
    sound: moment.sound,
    render: moment.render,
    ...(moment.caption ? { caption: moment.caption } : {}),
    onSeek: 'skip' as const,
    ...(moment.volume !== undefined ? { volume: moment.volume } : {}),
  })).sort((left, right) => left.atMs - right.atMs);

  // A layer runs from one line to another; placed on a word inside a line, it begins with that line.
  const layers: TimingLayer[] = (order.layers ?? []).map(layer => {
    const from = layer.fromLine ? lineById.get(layer.fromLine)! : undefined;
    const startMs = from?.startMs ?? 0;
    const endMs = Math.max(startMs, layer.toLine ? lineById.get(layer.toLine)!.startMs : durationMs);
    const midLine = Boolean(from && layer.anchor && from.anchor && layer.anchor.start !== from.anchor.start);
    return {
      id: layer.id,
      kind: layer.kind,
      startMs,
      endMs,
      ...(layer.fromLine ? { fromLine: layer.fromLine } : {}),
      ...(layer.anchor ? { anchor: layer.anchor } : {}),
      ...(midLine ? { snap: 'line-start' as const } : {}),
      sound: layer.sound,
      ...(layer.loop !== undefined ? { loop: layer.loop } : {}),
      ...(layer.inMs !== undefined ? { inMs: layer.inMs } : {}),
      ...(layer.fadeInMs !== undefined ? { fadeInMs: layer.fadeInMs } : {}),
      ...(layer.fadeOutMs !== undefined ? { fadeOutMs: layer.fadeOutMs } : {}),
      ...(layer.duckUnderSpeech !== undefined ? { duckUnderSpeech: layer.duckUnderSpeech } : {}),
      render: layer.render,
      ...(layer.caption ? { caption: layer.caption } : {}),
    };
  }).sort((left, right) => left.startMs - right.startMs);

  // A section runs from its first item to the next section's first item; the first from the start, the last to the end.
  const firstOf = new Map<string, number>();
  for (const { section, at } of itemStarts) if (section && !firstOf.has(section)) firstOf.set(section, at);
  const listed = order.sections.filter(section => firstOf.has(section.id)).sort((left, right) => firstOf.get(left.id)! - firstOf.get(right.id)!);
  const sections: TimingSection[] = listed.map((section, index) => ({
    id: section.id,
    kind: section.kind,
    ...(section.title ? { title: section.title } : {}),
    startMs: index === 0 ? 0 : within(toMs(firstOf.get(section.id)!)),
    endMs: index === listed.length - 1 ? durationMs : within(toMs(firstOf.get(listed[index + 1].id)!)),
    ...(section.toc !== undefined ? { toc: section.toc } : {}),
  }));

  const names = timingPairNames(options.baseName, options.revision, encoded.extension);
  const map: TimingMap = {
    format: TIMING_MAP_FORMAT,
    id: order.id,
    revision: options.revision,
    builtAt: options.builtAt ?? new Date().toISOString(),
    builtFrom: await runningOrderFingerprint(order),
    audio: {
      file: names.audio,
      sha256: await sha256Hex(encoded.audio),
      durationMs,
      sampleRate,
      codec: encoded.codec,
      bitrate: encoded.bitrate,
      mix: order.mix,
      loudness: { lufs: Math.round(finished.loudness.lufs * 10) / 10, truePeakDb: Math.round(finished.loudness.truePeakDb * 10) / 10 },
    },
    source: order.source,
    speakers: order.speakers,
    sections,
    lines,
    moments,
    layers,
  };
  // The builder never publishes a map its own reader would refuse.
  const reading = parseTimingMap(JSON.parse(JSON.stringify(map)));
  if (!reading.ok) throw new Error(`The build made a map it cannot read: ${reading.reason}`);

  const before = new Set((options.previous?.lines ?? []).flatMap(line => (line.clip ? [line.clip.key] : [])));
  return {
    audio: encoded.audio,
    map,
    names,
    report: {
      made,
      reused,
      unchangedFromPrevious: lines.filter(line => line.clip && before.has(line.clip.key)).length,
      gainDb: Math.round(finished.gainDb * 10) / 10,
      loudness: map.audio.loudness!,
      decodedSamples: decoded.length,
      mixedSamples,
      offsetSamples: alignmentOffset(finished.leveled, decoded, sampleRate),
    },
  };
}
