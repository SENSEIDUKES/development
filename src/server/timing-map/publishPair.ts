import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sha256Hex } from '../../components/timing-map/shared/fingerprint';
import { parseTimingMap, timingPairNames, type TimingMap } from '../../components/timing-map/shared/format';

/**
 * Publishing a build: the audio file and its map go out as one pair under
 * names that carry their revision, and are never written over. Only then does
 * the current pointer switch, to both at once, so a player never sees a new
 * map beside an old file.
 *
 * The files go out in a fixed order: the audio, its map, the build's other
 * files, then the pointer. A revision is published once its map is written,
 * and finished once the pointer has reached it. A build stopped part of the
 * way can therefore be finished by the next one: audio with no map was never
 * published and is replaced; a map with its other files or the pointer still
 * to come has them written. The pair itself is never touched.
 *
 * A build's other files are one set, made together. A set that is whole is
 * left as it is. A set a stopped build left part-written is written again
 * from the start, so its files are never of two makings; no player has read
 * it, because players go by the pointer. Once the pointer has reached a
 * revision, nothing of it is written again.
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

async function isThere(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

/** Whether every one of these published files is there. */
export async function timingFilesAreThere(directory: string, names: readonly string[]): Promise<boolean> {
  return (await Promise.all(names.map(name => isThere(path.join(directory, path.basename(name)))))).every(Boolean);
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

/**
 * The map of one revision, by its name, or undefined when that revision was
 * never published. Its audio file must be there and be the file the map was
 * built for: a published pair that is not whole cannot be finished or used.
 */
export async function readPublishedTimingMap(directory: string, baseName: string, revision: number): Promise<TimingMap | undefined> {
  const name = timingPairNames(baseName, revision).map;
  const map = await readMap(path.join(directory, name));
  if (!map) return undefined;
  const audio = await readIfThere(path.join(directory, path.basename(map.audio.file)));
  if (map.revision !== revision || !audio || await sha256Hex(audio) !== map.audio.sha256) {
    throw new Error(`${name} is published without the audio file it was built for. Remove that revision's files and build it again.`);
  }
  return map;
}

/** What is published under a name, read without writing anything. */
export interface PublishedTimingMaps {
  /** The map the pointer names. */
  current?: TimingMap;
  /** Revisions past the pointer, in order: each was published by a build that stopped before it finished. */
  stopped: TimingMap[];
  /** The newest published map, a stopped build's included. */
  newest?: TimingMap;
}

export async function readPublishedTimingMaps(directory: string, baseName: string): Promise<PublishedTimingMaps> {
  const current = await readCurrentTimingMap(directory, baseName);
  const stopped: TimingMap[] = [];
  for (let revision = (current?.revision ?? 0) + 1; ; revision += 1) {
    const left = await readPublishedTimingMap(directory, baseName, revision);
    if (!left) break;
    stopped.push(left);
  }
  return { current, stopped, newest: stopped.at(-1) ?? current };
}

/** Writes a whole file or nothing: readers never see half of one. */
async function writeWhole(file: string, content: Uint8Array | string): Promise<void> {
  const partial = `${file}.partial`;
  await writeFile(partial, content);
  await rename(partial, file);
}

/** One of a build's other files (its cue export's sheet, or its manifest). */
export interface TimingExtraFile {
  name: string;
  content: Uint8Array | string;
}

export interface PublishedPair {
  audio: Uint8Array;
  map: TimingMap;
  names: { audio: string; map: string };
  /**
   * Other files of the same build (a cue export), as one set, in the order
   * they are written: a file that names another comes after it. Published
   * before the pointer switches.
   */
  extras?: readonly TimingExtraFile[];
}

/**
 * Finishes the publication of a pair whose map is written: its other files,
 * when they are not all there, then the pointer. The pointer only ever moves
 * forward, and a revision it has reached is finished: nothing of it is
 * written again, so finishing an older revision never takes the pointer off
 * a newer one. Answers whether anything was written.
 */
export async function finishTimingPublication(directory: string, baseName: string, map: TimingMap, extras: readonly TimingExtraFile[] = []): Promise<boolean> {
  const pointerFile = path.join(directory, timingPointerName(baseName));
  const current = await readIfThere(pointerFile);
  if (current && (JSON.parse(current.toString('utf8')) as TimingPointer).revision >= map.revision) return false;
  if (!await timingFilesAreThere(directory, extras.map(extra => extra.name))) {
    const files = extras.map(extra => ({ file: path.join(directory, path.basename(extra.name)), content: extra.content }));
    // The set is written again from the start. Its last file goes first, so a set stopped part of the way again is still not whole.
    await rm(files[files.length - 1].file, { force: true });
    for (const { file, content } of files) await writeWhole(file, content);
  }
  const pointer: TimingPointer = { revision: map.revision, audio: path.basename(map.audio.file), map: timingPairNames(baseName, map.revision).map };
  await writeWhole(pointerFile, `${JSON.stringify(pointer, null, 2)}\n`);
  return true;
}

export async function publishTimingPair(directory: string, baseName: string, pair: PublishedPair): Promise<'published' | 'already-published'> {
  await mkdir(directory, { recursive: true });
  const mapFile = path.join(directory, pair.names.map);
  const existing = await readMap(mapFile);
  if (existing) {
    // A revision is published once its map is written, and is never written over.
    if (existing.builtFrom !== pair.map.builtFrom || existing.audio.sha256 !== pair.map.audio.sha256) {
      throw new Error(`${pair.names.audio} is already published and is never written over. Build the next revision instead.`);
    }
  } else {
    // No map: nothing was published under this revision. An audio file left by a build that stopped before its map is replaced.
    await writeWhole(path.join(directory, pair.names.audio), pair.audio);
    await writeWhole(mapFile, `${JSON.stringify(pair.map, null, 2)}\n`);
  }
  // New, or the same build stopped before it finished: its other files and the pointer follow.
  const wrote = await finishTimingPublication(directory, baseName, existing ?? pair.map, pair.extras);
  return existing && !wrote ? 'already-published' : 'published';
}
