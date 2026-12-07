# Timing Map

One audio file with every sound on time. An **episode builder** joins a chapter's
(or an episode's) voice clips into one file and writes the **SEIHouse Timing Map**
beside it: a small file that says when each line, one-off sound, change of
atmosphere and section begins. A **player** plays the file and reads the map to
play the sounds kept out of the file on cue, show captions and light the line
being spoken. Nobody writes a time: sounds are tied to their words, and a rebuild
moves them.

The [plan](../../../docs/plans/seihouse-timing-map.md) holds SENSEI's proposal:
the rules, the decisions, the technical spec, what is built and what is open.
Read it before changing anything here.

- Created: **2026-12-06**
- Lifecycle: first build (steps 1 and 2 of the plan), in the Workshop only
- Source: this Development repository; no production replica or source comparison
- Workshop: `?preview=timing-map` (Systems)
- Package: none yet. Ownership is `deferred` until SENSEI chooses its lane (the
  map serves Novel Expanded, Vault Radio and later SEA), so no package entry
  exports it and the NovelExpanded app does not reach it.

## Parts

`shared/` is plain TypeScript with no browser, React, Reader or server code: the
format, the builder and the scheduler run anywhere, and take what they need from
their host.

| Part | File | Owns |
| --- | --- | --- |
| Map format | `shared/format.ts` | `seihouse.timing/1`: its types; `parseTimingMap`, which refuses another format version or times that cannot be trusted; the lines being spoken; a listener's place as a line plus an offset (or how far into the pause after it), found again after a rebuild; two builds' lines paired in order, so the place holds between them even among lines with the very same words; captions; a pair's file names; what a rebuild did to each line |
| Running order | `shared/runningOrder.ts` | `seihouse.order/1`, the builder's input with no times: lines, pauses and clips, one-off sounds and layers tied to lines, sections; its checks; the canonical form its fingerprint is taken from |
| Sound arithmetic | `shared/pcm.ts` | Samples to milliseconds (converted once); where the voice begins and ends in a clip (the first and last 10 ms window above −50 dBFS); mixing; the peak limiter; how far an encoder moved the sound |
| Episode builder | `shared/builder.ts` | The plan's builder steps for the voice-only file: clips by content key, sample-exact placement, −16 LUFS and −1 dBTP, one encode, the file unpacked again to confirm its length and position, the map with its revision and fingerprints. It refuses baked sounds and song clips until the full mix is built, and a file it cannot bring to the loudness asked for |
| Fingerprint, MP3 header | `shared/fingerprint.ts`, `shared/mp3Info.ts` | SHA-256 of a file's bytes; reading an MP3's gapless header |
| Scheduler | `shared/scheduler.ts` | The player rules with no browser code: every 25 ms, book what is due on the audio clock, each sound once; pause, stall, jump and speed; which layers should be sounding; what became of each sound (on time, started on, late, missed) |
| Cue export | `shared/sapCues.ts` | The map as the shared player 5.2.0's `sap-cues/1` manifest, the bridge until the player reads maps itself; it names the atmospheres that format cannot stop |
| Novel Expanded mapping | `development/chapterRunningOrder.ts`, `development/soundNames.ts` | A chapter's own records as a running order: Read Aloud lines, Sound Cues as one-off sounds, the opening atmosphere and its one change as layers; the pacing between lines |
| The scene | `development/shoreGateScene.ts` | "The Shore Gate", written as the records a saved chapter keeps, in two revisions |
| Loading and clocks | `development/timingPlayback.ts` | Loading a pair and checking the map against the exact file; the audio clock as it is heard; the one-off sounds' own audio output |
| Player | `development/timingMapPlayback.ts`, `development/useTimingMapPlayer.ts` | One audio element for the narration, the scheduler, and the reader mixer: the narration is the mixer's Voice, one-off sounds play at its Sound Cues level, atmospheres are its Atmosphere layer, dipped under speech. It hands the mixer back as it found it |
| Stage | `development/TimingMapStage.tsx`, `development/timingMapStage.css` | The player as a page, phone first: the lines with the one being spoken lit, sounds marked on their words, one Play button, speed, the reader's levels, the Device check, and a swipe between revisions |

Outside this folder:

| Part | File | Owns |
| --- | --- | --- |
| Voice clips | `src/server/timing-map/kokoroClips.ts` | A line's voice from SEIHouse's Kokoro voice server, which keeps every line it has made by model, voice and words. Registered in the Model Router as **Timing Map Builder** |
| Sound tools | `src/server/timing-map/ffmpegAudio.ts` | Unpacking, loudness measurement and constant-bitrate MP3 packing, through ffmpeg |
| Publishing | `src/server/timing-map/publishPair.ts` | A build's files under names that carry the revision, never written over, then the pointer (`<name>.current.json`) switched to both. Written in one order (audio, map, cue export, pointer), so a build stopped part-way can be finished. The cue export is one set: left part-written, it is written again from the start. The pointer only moves forward, and nothing of a revision it has reached is written again |
| Chapter build | `src/server/timing-map/chapterBuild.ts`, `shoreGateBuild.ts` | One chapter built and published with its cue export: it reads what is published first, refuses a build that would not be the revision asked for before making or writing anything, then finishes a build that was stopped part-way (fetching no recording when its cue export is whole); the scene's two revisions |
| Scene build script | `scripts/buildTimingMapScene.mjs` | `npm run build:timing-map-scene` |
| Published scene | `public/timing-map/shore-gate/` | Both revisions: audio, map, cue export, and the pointer |
| Workshop preview | `src/workshop/previews/timing-map/TimingMapWorkspace.tsx` | The preview's two states |
| Browser check | `scripts/verifyTimingMap.browser.mjs` | Plays the preview at 390×844 and 1280×800 |
| Test helpers | `src/test-utils/timingMapPorts.ts` | A stand-in voice, decoder and encoder for the builder's tests |

## Preview boundaries

`?preview=timing-map` plays the real published pair, not a simulation. The
narration is the built audio file; the gong and the atmospheres are fetched from
SEIHouse media and played through the **Workshop's real reader mixer**, at the
levels saved on this device. Changing a level there changes it for the Reader
previews too.

Only one state is staged: **Wrong map for the file** hands revision 1's map
revision 2's audio, to show that the player then plays the audio alone.

While the scene plays, its atmosphere is the mixer's own; closing the preview
puts back the one it found. Leaving by a full page load keeps the scene's last
atmosphere saved, as the Reader does after a chapter.

## Building the scene

The two revisions in `public/timing-map/shore-gate/` are committed, so the preview
needs no build. To build them again:

```bash
KOKORO_SERVER_URL=… KOKORO_SERVER_TOKEN=… npm run build:timing-map-scene
```

It needs ffmpeg on the machine and a Kokoro voice server
([`services/kokoro-voice`](../../../services/kokoro-voice/README.md)), with the
address and key the app's server reads. The script prints each line's start, and
for a rebuild how far each line moved.

A published pair is never written over. The script tells whether a revision is
already built by the fingerprint of its running order, which holds the words,
the voices, the sounds and the pauses between lines:

- **The scene's words, sounds or pauses changed**: the published pairs no longer
  match it, and the script says so and stops. Build from nothing.
- **Only the silence kept at a clip's edges (`CHAPTER_PACING.edges`) or the
  builder changed**: the fingerprint is the same, so the script reports both
  pairs as already published and leaves the old audio in place. Build from
  nothing.
- **A build was stopped part-way**: run it again. A revision whose map was
  written is finished (its cue export and the pointer) without voicing or
  packing anything again; audio left without a map is replaced, and a cue
  export left part-written is written again whole.

A run that voices nothing, because everything is published or only needs
finishing, does not ask for the voice server and needs no address or key.

To build from nothing, which removes the whole output folder first:

```bash
KOKORO_SERVER_URL=… KOKORO_SERVER_TOKEN=… npm run build:timing-map-scene -- --fresh
```

## Checks

- Unit tests sit beside each file (`npx vitest run src/components/timing-map
  src/server/timing-map`). `shoreGatePublished.test.ts` reads the committed pairs:
  each map names its file and carries its fingerprint, each was built from the
  scene as it is written now, and revision 2 moved every later line and sound by
  the same amount. When it fails after the scene, the pacing or the builder
  changed, build the scene again from nothing (`-- --fresh`, above).
- The browser check plays the preview for real, against the dev server or, given
  its address, the built app (`npm run preview`):

  ```bash
  node scripts/verifyTimingMap.browser.mjs [base URL]
  ```

  It is not in `npm run test:browser` or CI. With a Chromium other than
  Playwright's own, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

## History

- 2026-12-06: first build. The map format, the running order, the episode builder
  for a voice-only file, the scheduler and player, the `sap-cues/1` export, the
  Shore Gate scene in two revisions, and the Workshop preview.
- 2026-12-07: what the reviews of the first build found. A sound is booked once:
  no second gong after the phone's audio is interrupted, after a speed change
  on slow speakers, or after a stall. A sound the listener starts on plays
  however long the speakers take. A revision that fails to load says so, with
  Try again, and a pause or a jump made while the next revision loads is kept.
  A saved place in the pause after a line stays in that pause, and between two
  builds the place is found by pairing their lines in order, so two lines with
  the very same words are told apart. The builder keeps an overlap exact at the
  start of a file and refuses a file it cannot bring to the loudness asked for.
  A build stopped part-way is finished by the next one, the pointer only moves
  forward, and the cue export names the atmospheres the old player cannot stop.
  Then the second review: a sound plays again after a jump back that lands just
  short of it; the place holds in a chapter of over a thousand lines, and beside
  an identical line that was dropped; voices too quiet to measure are refused;
  a failed audio load says so at once; a cue export is written as one set, and a
  build that is not the revision asked for is refused before anything is
  written. The plan now says what Pause does: the atmosphere keeps playing.
  Then the third review: a sound that began just before a slip of up to a
  quarter of a second was found is no longer stopped and begun again, and
  neither is one that began before the player knew the narration had stopped
  or was dragging, however far the audio clock had run on by then.
