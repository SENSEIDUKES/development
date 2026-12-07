import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { EncodedAudio, EpisodePorts } from '../../components/timing-map/shared/builder';

/**
 * The episode builder's sound work, done by ffmpeg: decoding any clip to raw
 * samples, measuring loudness, and encoding the finished file. Needs `ffmpeg` on the
 * machine (the Kokoro voice server's image has it; Vercel functions do not).
 */

/** The reader's file: MP3 at a constant 96 kbps, one channel. */
export const EPISODE_MP3_KBPS = 96;
/** Samples in one MPEG-1 Layer III frame. */
const MP3_FRAME_SAMPLES = 1152;

function ffmpeg(args: readonly string[]): Promise<{ stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', chunk => out.push(chunk));
    child.stderr.on('data', chunk => err.push(chunk));
    child.on('error', error => reject(new Error(`ffmpeg could not be run: ${error.message}`)));
    child.on('close', code => {
      const stderr = Buffer.concat(err).toString('utf8');
      if (code === 0) resolve({ stdout: Buffer.concat(out), stderr });
      else reject(new Error(`ffmpeg failed (${code}): ${stderr.trim().split('\n').slice(-3).join(' ')}`));
    });
  });
}

async function inFolder<Result>(work: (folder: string) => Promise<Result>): Promise<Result> {
  const folder = await mkdtemp(path.join(tmpdir(), 'timing-map-'));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const rawBytes = (samples: Float32Array) => new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
const rawInput = (sampleRate: number, file: string) => ['-f', 'f32le', '-ar', String(sampleRate), '-ac', '1', '-i', file];

/** Any encoded audio as one channel of samples. A file's own header says how much of it is padding, so none is counted. */
export const decodeAudio: EpisodePorts['decode'] = (audio, sampleRate) => inFolder(async folder => {
  const source = path.join(folder, 'source');
  await writeFile(source, audio);
  const { stdout } = await ffmpeg(['-loglevel', 'error', '-i', source, '-vn', '-f', 'f32le', '-ac', '1', '-ar', String(sampleRate), 'pipe:1']);
  // Copied out of the pipe's buffer so the samples are aligned.
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength - (stdout.byteLength % 4)));
});

/** Integrated loudness (LUFS) and true peak (dBTP), as EBU R 128 measures them. */
export const measureLoudness: EpisodePorts['measure'] = (samples, sampleRate) => inFolder(async folder => {
  const source = path.join(folder, 'mix.raw');
  await writeFile(source, rawBytes(samples));
  const { stderr } = await ffmpeg([...rawInput(sampleRate, source), '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const lufs = Number(/I:\s+(-?[\d.]+|-?inf) LUFS/.exec(summary)?.[1]);
  const peak = /Peak:\s+(-?[\d.]+|-?inf) dBFS/.exec(summary)?.[1];
  return { lufs: Number.isFinite(lufs) ? lufs : -Infinity, truePeakDb: peak === undefined || peak.includes('inf') ? -Infinity : Number(peak) };
});

/** The finished file: MP3 at a constant bitrate, with the header that tells a decoder the exact length. */
export const encodeMp3: EpisodePorts['encode'] = (samples, sampleRate): Promise<EncodedAudio> => inFolder(async folder => {
  const source = path.join(folder, 'mix.raw');
  const target = path.join(folder, 'episode.mp3');
  await writeFile(source, rawBytes(samples));
  await ffmpeg([
    '-loglevel', 'error', ...rawInput(sampleRate, source),
    '-codec:a', 'libmp3lame', '-b:a', `${EPISODE_MP3_KBPS}k`, '-ar', String(sampleRate), '-ac', '1',
    // No tags and no encoder stamp, so the same sound always makes the same file.
    '-map_metadata', '-1', '-id3v2_version', '0', '-write_id3v1', '0', '-write_xing', '1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
    target,
  ]);
  return { audio: new Uint8Array(await readFile(target)), codec: 'mp3', bitrate: `cbr-${EPISODE_MP3_KBPS}k`, extension: 'mp3', frameSamples: MP3_FRAME_SAMPLES };
});
