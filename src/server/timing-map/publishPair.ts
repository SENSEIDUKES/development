import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseTimingMap, type TimingMap } from '../../components/timing-map/shared/format';

/**
 * Publishing a build: the audio file and its map go out as one pair under
 * names that carry their revision, and are never written over. Only then does
 * the current pointer switch, to both at once, so a player never sees a new
 * map beside an old file.
 */

/** Which pair is current: the one file that is ever rewritten. */
export interface TimingPointer {
  revision: number;
  audio: string;
  map: string;
}

export const timingPointerName = (baseName: string): string => `${baseName}.current.json`;

async function readIfThere(file: string): Promise<Buffer | undefined> {
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function readMap(file: string): Promise<TimingMap | undefined> {
  const bytes = await readIfThere(file);
  if (!bytes) return undefined;
  const reading = parseTimingMap(JSON.parse(bytes.toString('utf8')));
  if (!reading.ok) throw new Error(`${path.basename(file)} is not a map this build can read: ${reading.reason}`);
  return reading.map;
}

/** The map the current pointer names, or undefined when nothing is published yet. */
export async function readCurrentTimingMap(directory: string, baseName: string): Promise<TimingMap | undefined> {
  const pointer = await readIfThere(path.join(directory, timingPointerName(baseName)));
  if (!pointer) return undefined;
  const { map } = JSON.parse(pointer.toString('utf8')) as TimingPointer;
  return readMap(path.join(directory, path.basename(map)));
}

/** Writes a whole file or nothing: readers never see half of one. */
async function writeWhole(file: string, content: Uint8Array | string): Promise<void> {
  const partial = `${file}.partial`;
  await writeFile(partial, content);
  await rename(partial, file);
}

export interface PublishedPair {
  audio: Uint8Array;
  map: TimingMap;
  names: { audio: string; map: string };
  /** Other files of the same build (a cue export), by name. Published before the pointer switches. */
  extras?: Readonly<Record<string, Uint8Array | string>>;
}

export async function publishTimingPair(directory: string, baseName: string, pair: PublishedPair): Promise<'published' | 'already-published'> {
  await mkdir(directory, { recursive: true });
  const audioFile = path.join(directory, pair.names.audio);
  const mapFile = path.join(directory, pair.names.map);
  const existing = await readMap(mapFile);
  if (existing || await readIfThere(audioFile)) {
    if (existing?.builtFrom === pair.map.builtFrom && existing.audio.sha256 === pair.map.audio.sha256) return 'already-published';
    throw new Error(`${pair.names.audio} is already published and is never written over. Build the next revision instead.`);
  }
  await writeWhole(audioFile, pair.audio);
  await writeWhole(mapFile, `${JSON.stringify(pair.map, null, 2)}\n`);
  for (const [name, content] of Object.entries(pair.extras ?? {})) await writeWhole(path.join(directory, path.basename(name)), content);
  const pointer: TimingPointer = { revision: pair.map.revision, audio: pair.names.audio, map: pair.names.map };
  await writeWhole(path.join(directory, timingPointerName(baseName)), `${JSON.stringify(pointer, null, 2)}\n`);
  return 'published';
}
