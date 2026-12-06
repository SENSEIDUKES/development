/**
 * Builds the Timing Map preview's scene (The Shore Gate) into
 * public/timing-map/shore-gate/: revision 1, then revision 2 with one line
 * made longer. Each revision is one audio file and its Timing Map, published
 * as a pair that is never written over, plus the map in the shared player's
 * current cue format.
 *
 * Run it (`npm run build:timing-map-scene`) with ffmpeg on the machine and a
 * Kokoro voice server to ask: the server's address and key in the environment,
 * as the app's server reads them (see src/server/audio/kokoroVoice.ts). For a
 * local voice server, see services/kokoro-voice/README.md. `--fresh` removes
 * the published pairs first and builds both again.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { packageAliases } from './packageAliases.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, 'public/timing-map/shore-gate');
// The builder is TypeScript that reaches the SEN package by name; Vite loads it as the app's own server code is loaded.
const server = await createServer({
  configFile: false, root, appType: 'custom', logLevel: 'error',
  // Nothing is watched: the files this build writes must not wake the loader.
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  resolve: { alias: packageAliases },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const seconds = ms => (ms / 1000).toFixed(3).padStart(7);
try {
  const { buildShoreGate } = await server.ssrLoadModule('/src/server/timing-map/shoreGateBuild.ts');
  const reports = await buildShoreGate({ directory, environment: process.env, fresh: process.argv.includes('--fresh') });
  for (const report of reports) {
    const { map } = report;
    console.log(`\nRevision ${report.revision}: ${map.audio.file} (${report.status}) · ${seconds(map.audio.durationMs)} s · ${map.audio.loudness.lufs} LUFS, ${map.audio.loudness.truePeakDb} dBTP`);
    if (report.check) {
      console.log(`  made ${report.made.length} clip(s), reused ${report.reused.length}; decoded ${report.check.decodedSamples} of ${report.check.mixedSamples} samples, offset ${report.check.offsetSamples}; gain ${report.check.gainDb} dB`);
    }
    for (const line of map.lines) {
      const change = report.changes?.find(candidate => candidate.id === line.id);
      const moved = change?.wasMs === undefined ? '' : change.wasText ? `  (rewritten; began at ${seconds(change.wasMs)})` : `  (${change.nowMs - change.wasMs >= 0 ? '+' : ''}${change.nowMs - change.wasMs} ms)`;
      console.log(`  ${seconds(line.startMs)} → ${seconds(line.endMs)}  ${line.speaker.padEnd(18)} ${line.text}${moved}`);
    }
    for (const moment of map.moments) console.log(`  ${seconds(moment.atMs)}            ${moment.caption ?? moment.sound}  on ${moment.line}`);
    for (const layer of map.layers) console.log(`  ${seconds(layer.startMs)} → ${seconds(layer.endMs)}  ${layer.caption ?? layer.sound}`);
  }
} finally {
  await server.close();
}
