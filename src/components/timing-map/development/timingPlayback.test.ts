import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../shared/fingerprint';
import { TIMING_MAP_FORMAT, type TimingMap } from '../shared/format';
import { audibleClock, checkTimingPair, loadTimingPair, type ClockContext } from './timingPlayback';

const AUDIO = new Uint8Array([73, 68, 51, 4, 0, 0, 0, 0, 0, 21, 255, 251, 144, 100]);
const OTHER_AUDIO = new Uint8Array([73, 68, 51, 4, 0, 0, 0, 0, 0, 21, 255, 251, 144, 101]);

async function mapFor(file: string, audio: Uint8Array | null): Promise<TimingMap> {
  return {
    format: TIMING_MAP_FORMAT, id: 'ne:test:scene:en:voice', revision: 1, builtAt: '2026-12-06T00:00:00.000Z', builtFrom: 'sha256:0',
    audio: { file, sha256: audio ? await sha256Hex(audio) : '', durationMs: 1_000, sampleRate: 48_000, codec: 'mp3', bitrate: 'cbr-96k', mix: 'voice' },
    source: { app: 'novel-expanded', work: 'test', unit: 'scene', language: 'en' },
    speakers: [], sections: [], lines: [], moments: [], layers: [],
  };
}

/** A server that holds some files, by address. */
function server(files: Record<string, Uint8Array<ArrayBuffer> | string | undefined>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const file = files[String(input)];
    return file === undefined ? new Response('missing', { status: 404 }) : new Response(file, { status: 200, headers: { 'content-type': 'audio/mpeg; charset=binary' } });
  }) as typeof fetch;
}
const ADDRESS = { map: '/scene/scene.r1.timing.json', audio: '/scene/scene.r1.mp3' };

describe('loading a pair', () => {
  it('trusts a map that names the file and carries its fingerprint, and hands over the bytes it checked', async () => {
    const map = await mapFor('scene.r1.mp3', AUDIO);
    const pair = await loadTimingPair(ADDRESS, { fetch: server({ [ADDRESS.audio]: AUDIO, [ADDRESS.map]: JSON.stringify(map) }) });
    expect(pair.check).toEqual({ ok: true });
    expect(pair.map).toEqual(map);
    expect(pair.audio.type).toBe('audio/mpeg');
    expect(new Uint8Array(await pair.audio.arrayBuffer())).toEqual(AUDIO);
  });

  it('reads the file name through a query and an encoded address', async () => {
    const map = await mapFor('shore gate.r1.mp3', AUDIO);
    expect(await checkTimingPair(map, 'https://cdn.example/a/shore%20gate.r1.mp3?v=2#t=1', AUDIO.buffer)).toEqual({ ok: true });
  });

  it('does not trust a map that names another file, even one of the same length', async () => {
    const map = await mapFor('scene.r1.mp3', AUDIO);
    const pair = await loadTimingPair({ map: ADDRESS.map, audio: '/scene/scene.r2.mp3' }, { fetch: server({ '/scene/scene.r2.mp3': AUDIO, [ADDRESS.map]: JSON.stringify(map) }) });
    expect(pair.check).toMatchObject({ ok: false, why: 'wrong-file' });
    // The audio still plays; the map is there to be read, never to be used.
    expect(pair.audio.size).toBe(AUDIO.length);
  });

  it('does not trust a map whose fingerprint is not the file’s, or that carries none', async () => {
    const built = await mapFor('scene.r1.mp3', AUDIO);
    const swapped = await loadTimingPair(ADDRESS, { fetch: server({ [ADDRESS.audio]: OTHER_AUDIO, [ADDRESS.map]: JSON.stringify(built) }) });
    expect(swapped.check).toMatchObject({ ok: false, why: 'wrong-fingerprint' });
    const bare = await loadTimingPair(ADDRESS, { fetch: server({ [ADDRESS.audio]: AUDIO, [ADDRESS.map]: JSON.stringify(await mapFor('scene.r1.mp3', null)) }) });
    expect(bare.check).toMatchObject({ ok: false, why: 'wrong-fingerprint', detail: 'The map carries no fingerprint for its file.' });
  });

  it('plays the audio alone when the map is missing, unreadable or from another version', async () => {
    const missing = await loadTimingPair(ADDRESS, { fetch: server({ [ADDRESS.audio]: AUDIO }) });
    expect(missing.check).toMatchObject({ ok: false, why: 'no-map' });
    expect(missing.map).toBeUndefined();
    const broken = await loadTimingPair(ADDRESS, { fetch: server({ [ADDRESS.audio]: AUDIO, [ADDRESS.map]: '<html>' }) });
    expect(broken.check).toMatchObject({ ok: false, why: 'map-refused' });
    const later = { ...(await mapFor('scene.r1.mp3', AUDIO)), format: 'seihouse.timing/2' };
    const newer = await loadTimingPair(ADDRESS, { fetch: server({ [ADDRESS.audio]: AUDIO, [ADDRESS.map]: JSON.stringify(later) }) });
    expect(newer.check).toMatchObject({ ok: false, why: 'map-refused', detail: 'This player reads seihouse.timing/1; the map is seihouse.timing/2.' });
    expect(newer.map).toBeUndefined();
  });

  it('fails when there is no audio to play', async () => {
    await expect(loadTimingPair(ADDRESS, { fetch: server({}) })).rejects.toThrow('The audio file could not be loaded (404).');
    // A request that never arrives is told in plain words, not the browser's.
    const offline = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
    await expect(loadTimingPair(ADDRESS, { fetch: offline })).rejects.toThrow('The audio file could not be reached. Check the connection.');
  });

  it('says the audio failed at once, without waiting for a map request that is still on its way', async () => {
    // The map's request never answers.
    const stalledMap = (held: typeof fetch): typeof fetch => ((input: RequestInfo | URL) => (String(input) === ADDRESS.map ? new Promise<Response>(() => undefined) : held(input))) as typeof fetch;
    await expect(loadTimingPair(ADDRESS, { fetch: stalledMap(server({})) })).rejects.toThrow('The audio file could not be loaded (404).');
    const offline = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
    await expect(loadTimingPair(ADDRESS, { fetch: stalledMap(offline) })).rejects.toThrow('The audio file could not be reached. Check the connection.');
  });
});

describe('the audio clock as it is heard', () => {
  const context = (parts: Partial<ClockContext> & { currentTime: number }): ClockContext => parts;

  it('reads the moment leaving the speakers from the browser’s output timestamp, between its steps', () => {
    // The browser said 20 ms ago that 9.95 was leaving the speakers; 10 has been handed over.
    const clock = audibleClock(context({ currentTime: 10, getOutputTimestamp: () => ({ contextTime: 9.95, performanceTime: 1_000 }) }), () => 1_020);
    expect(clock.source()).toBe('output-timestamp');
    expect(clock.time()).toBeCloseTo(9.97, 6);
    expect(clock.delay()).toBeCloseTo(0.03, 6);
  });

  it('never puts what is heard ahead of what has been handed over', () => {
    const clock = audibleClock(context({ currentTime: 10, getOutputTimestamp: () => ({ contextTime: 9.99, performanceTime: 1_000 }) }), () => 1_012);
    expect(clock.source()).toBe('output-timestamp');
    expect(clock.time()).toBe(10);
    expect(clock.delay()).toBe(0);
  });

  it('falls back to the browser’s latency estimate when the timestamp is stale, empty or impossible', () => {
    const stale = audibleClock(context({ currentTime: 10, outputLatency: 0.02, getOutputTimestamp: () => ({ contextTime: 8, performanceTime: 1_000 }) }), () => 3_000);
    expect(stale.source()).toBe('output-latency');
    expect(stale.time()).toBeCloseTo(9.98, 6);
    expect(stale.delay()).toBe(0.02);
    // Before sound flows, some browsers answer with zeros.
    const empty = audibleClock(context({ currentTime: 10, outputLatency: 0.2, getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }) }), () => 1_000);
    expect(empty.source()).toBe('output-latency');
    expect(empty.delay()).toBe(0.2);
    // A stamp that would put the speakers far ahead of the audio clock is not believed.
    const ahead = audibleClock(context({ currentTime: 10, outputLatency: 0.01, getOutputTimestamp: () => ({ contextTime: 10.5, performanceTime: 1_000 }) }), () => 1_000);
    expect(ahead.source()).toBe('output-latency');
  });

  it('takes the delay as none when the browser reports nothing', () => {
    const clock = audibleClock(context({ currentTime: 10 }), () => 1_000);
    expect(clock.source()).toBe('none');
    expect(clock.time()).toBe(10);
    expect(clock.delay()).toBe(0);
    // An estimate longer than a second is not believed either.
    expect(audibleClock(context({ currentTime: 10, outputLatency: 4 }), () => 1_000).source()).toBe('none');
  });
});
