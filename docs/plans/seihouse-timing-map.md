# SEIHouse Timing Map: the plan

- **Created:** 2026-12-06, from SENSEI's proposal "SEIHouse Timing Map: one audio
  file, every sound on time" (2026-12-03, updated 2026-12-05 with a second review
  and the speaker picker).
- **Owner:** SENSEI
- **Status:** steps 1 and 2 of the first build are built in the Workshop
  (2026-12-06). Step 3, the iPhone test, is SENSEI's. Step 4, one private Vault
  Radio episode, is not work for this repository.
- **Sources:** the proposal and its appendix for coding agents. The proposal is not
  kept in this repository, so this plan records its rules. The
  [feature guide](../../src/components/timing-map/README.md) says where each rule
  lives in the code.

## What it is

One finished audio file can still play a gong or change the atmosphere at the exact
moment, as long as a small timing map travels with it. The episode builder writes
that map while it joins the voice clips, so every time in it is measured, not
guessed. Nobody edits a time by hand: the author picks the moment and the builder
owns the clock.

Novel Expanded chapters and Vault Radio episodes share the one map format, and it
is made to carry over to SEIHouse Expanded Albums later.

1. **Running order.** The plan for one chapter or episode, with no times in it:
   each line and who says it, which words a sound cue hangs on, where the music or
   atmosphere changes, which song clip plays. Read Aloud already builds most of it.
2. **Episode builder.** It fetches or makes each voice clip, lays them end to end
   (or overlapping, when hosts talk over each other), adds any sounds that belong
   inside the file, and saves one finished file. Because it places every clip
   itself, it knows to the millisecond where each line starts.
3. **Timing map.** A small file saved beside the audio under the same name:
   `chapter-12.r3.mp3` and `chapter-12.r3.timing.json` for the third build. It
   lists every line, sound, music change, section and song clip with its start and
   end.
4. **Player.** It plays the file and reads the map to play the sounds kept out of
   the file on cue, show captions, light the line being read and list the sections
   to jump to.

## What the map holds

| Part | What it is | Novel Expanded | Vault Radio |
| --- | --- | --- | --- |
| File facts | Which audio file the map belongs to, checked by a fingerprint of the file's exact contents, plus its length and the map's revision | One chapter's file | One episode's file |
| Sections | Parts to jump between | The chapter, or its scenes | Cold open, one per track, sign-off |
| Lines | Each spoken line: who says it, the words, start and end, where it sits in the text | Narrator and character lines | Each host's lines |
| Moments | One-off sounds at a single point | A sound cue as its words begin, up to 10 a chapter | A sting between segments |
| Layers | Sounds that last: music, atmosphere, song clips, with fades | Opening music and one change; opening atmosphere and one change | A 30-second clip of the track under review |
| Captions | Made from the lines, plus a short label for each sound, such as "[gong strikes]" | Follow-along text and sound captions | The transcript podcast apps show |

Each line sits in a lane. When two hosts talk over each other the second voice uses
a second lane, so overlap is allowed and stays readable. Layers can dip under speech
on their own (ducking), worked out from where the lines are.

## The rules

### What is exact, and what is not yet

The builder never listens to the finished audio to guess where lines fall. It knows
where each line starts because it placed each clip, and it measures where the voice
begins inside each clip. **Line starts are exact.** Where a word lands inside a
line is not known until word timing arrives, so in version 1 **a sound cue plays as
its phrase begins**, which is how Read Aloud plays cues today.

Three habits keep line times exact:

- **Join raw sound, not MP3 files.** Every MP3 carries a sliver of silence at each
  end. MP3s stuck end to end leave tiny gaps that add up. The builder unpacks each
  clip to raw sound, joins those, and packs the whole file once.
- **Pack at a steady rate.** A constant bitrate lets a player jump to an exact time.
- **Ship the audio and the map as one pair.** Each build gets its own permanent
  file names, and the player switches to both at once. The map names its own audio
  file, so the two cannot be mixed up. Matching length is not proof: two different
  builds can be the same length.

### Sounds in the file, or played on top

Each sound in the map is marked one of two ways. **Baked** sounds are mixed into
the audio file: they work in any player, podcast apps included, but the listener
cannot turn them down on their own. **Live** sounds are kept out of the file and
played on top by the SEIHouse player at the time the map gives.

| Where it plays | Voices | Sound cues | Music and atmosphere | Song clips |
| --- | --- | --- | --- | --- |
| Novel Expanded reader | Baked | Live | Live | None |
| Exported chapter (download, share, audiobook feed) | Baked | Baked | Baked | None |
| Vault Radio episode | Baked | Baked | Baked | Baked |

Keeping cues and music live in the reader keeps what readers have today: their own
levels for music, atmosphere and cues in the four-layer mixer, and the choice to
turn cues off. One build can make both files, the voice-only file for the reader
and a full mix for export, each with its own map.

### How the player lands a sound on time

A browser tells a page where its audio is only a few times a second, so a sound
fired when the page notices can land up to a quarter of a second late, which is
audible on a door slam. The player looks ahead instead: every 25 ms it checks what
is due in the next 100 ms or so and books it on the sound card's own clock.

The map can be right while playback is wrong, so 20 ms is a test target measured on
real phones, not a promise.

- **Jump anywhere:** one-off sounds are skipped, even when you land just after one.
- **Land in the middle of music or atmosphere:** it comes back at the right point
  with a short fade, as if it had been playing all along.
- **Narration stalls while loading:** sounds booked and not yet begun are cancelled
  the moment the voice stops, then booked again when it starts. One that has
  already begun plays out, and is not played a second time.
- **Pause:** the narration and every one-off sound stop, booked or already
  sounding. The atmosphere keeps playing, as it does in the Reader when Listen
  is paused (decision 5).
- **Speed changes:** the map stays in normal-speed time and the player converts.
- **Bookmarks:** the place is saved as a line plus a little extra, not a raw time,
  so after a rebuild the listener returns to the same sentence.

### When one line changes

Nobody edits times. The author changes the line and the builder rebuilds:

1. It compares the new running order with the old one.
2. It reuses every unchanged clip. Kokoro clips are kept by model, voice and words,
   so only the changed line is voiced again. Giving a line to another speaker
   counts as a change: that line alone gets the new voice.
3. It joins everything again and writes a fresh map with the revision raised by one.
4. Everything after the changed line moves on its own, because sounds are tied to
   their words, not to fixed times.

## Decisions

SENSEI's defaults (2026-12-05). Any of them can change later without redoing the
format.

1. **Name:** SEIHouse Timing Map.
2. **The reader's file:** voices in the file, cues and music played live so readers
   keep their levels. Exports get the full mix.
3. **Jumping past a sound:** one-off sounds are skipped; music and atmosphere pick
   up where they would be.
4. **A music or atmosphere change placed mid-sentence** starts at the beginning of
   the line it falls in, rather than splitting a good read.
5. **Word-by-word highlights:** a second step. Version 1 lights whole lines. The
   map already has room: each line can carry its words with their times.
6. **Vault song clips:** mixed into the episode, so it works in any podcast app.
7. **Loudness:** −16 LUFS, the level Apple asks podcasts for.
8. **Translations:** no cues for now, as today. Each language gets its own audio
   and map later.
9. **The player's own cue list:** the map exports to the shared player 5.2.0's cue
   format at first, and the player reads maps directly later.

## The first build

Start small, to prove the idea before building on it.

| Step | What | Status |
| --- | --- | --- |
| 1 | One Novel Expanded scene: two voices, a one-off sound and an atmosphere change. Narration is in the file and the sounds stay live, so the levels still work. The map also exports to the player's current cue format. | Built 2026-12-06 |
| 2 | Change one line and rebuild: make one line longer and check that the whole scene still lands without anyone touching a time. | Built 2026-12-06 |
| 3 | Test on an iPhone at 1× and 1.5×, including locking the screen and coming back. Line highlights only. | SENSEI's to run |
| 4 | One private Vault Radio episode: the same map with the hosts and song clips in the file. | Another repository, after the Vault's player work |

### What steps 1 and 2 built

It is a Workshop preview, **Timing Map** (`?preview=timing-map`), under Systems. It
plays a real built scene, "The Shore Gate":

- **Two voices** in one file: the narrator and Lin Yue, each line in its speaker's
  Kokoro voice.
- **A one-off sound**: the sect gong, as "The sect gong sounded" begins. The Library
  has no door-slam recording yet, so the gong stands in for the proposal's door slam.
- **An atmosphere change**: strong wind from the start, strong waves from the line
  that holds "roared".
- **The reader's own levels**: the gong plays at the Sound Cues level and the
  atmosphere at the Atmosphere level of the same mixer the Reader uses, and the
  atmosphere dips under the voices.
- **Follow-along text**: the line being spoken is lit, tapping a line jumps to it,
  and each sound shows its caption as it plays.
- **Revision 2**: the same scene with its second line made longer. Swiping between
  the two revisions keeps the listener's place.
- **A Device check panel**, for step 3: whether the file and map match, the sound
  clock, the output delay, and how many sounds played on time, started late or
  were missed.

Behind it:

- the map format and its reader, which refuses a map from another format version
  or with times that cannot be trusted;
- the running order and the Novel Expanded mapping from a chapter's own records
  (Read Aloud lines, Sound Cues, the atmosphere change);
- the episode builder, following the builder steps below for a voice-only file;
- the player's scheduler and the player rules below;
- the export to the shared player's `sap-cues/1` cue format;
- publishing: each build is a pair that is never written over, and a small pointer
  file switches to both at once.

### What the build showed

| | Revision 1 | Revision 2 |
| --- | --- | --- |
| Length | 18.172 s | 21.122 s |
| Loudness | −16.1 LUFS, −1.0 dBTP | −16.0 LUFS, −1.2 dBTP |
| Voice clips | 7 | 1 new, 6 reused |
| The gong | 6.588 s | 9.538 s |
| The waves begin | 16.096 s | 19.046 s |

Only the rewritten line was voiced again. Every line after it, the gong and the
change of atmosphere moved 2.95 s later on their own: nobody wrote a time. Both
files are constant bitrate (96 kbps, 48 kHz mono), and each was unpacked again
after packing to confirm its length and that the voices sit where the map says
(within 1 ms).

In desktop Chrome the gong is booked about 60 ms ahead on the audio clock, the
file's length matches the map to the millisecond, and the browser check passes at
phone and laptop sizes, on the dev server and on the built app. What an iPhone
does is step 3.

### Step 3: the iPhone test

Open the Workshop on the phone, then Systems → Timing Map. Play the scene at 1× and
at 1.5×, lock the screen during it, and come back. Then open the levels (the
sliders button beside Play); **Device check** is under them. Read:

- **Sounds**: on time, started on, late, missed. A sound is missed when the player
  found it too late to be worth playing, or could not play it at all: its
  recording had not loaded, or the phone's audio clock was not running. Missed
  sounds that appear only after locking the screen point at the phone stopping
  the page's timers, which is the thing to learn. Missed sounds with the screen
  on point at the recording or the connection instead. The four numbers count
  every time a sound was booked since the revision was opened, so a sound booked
  again after a pause, a speed change or the phone's audio starting over is
  counted again: they can add up to more than the gongs heard.
- **Output delay** and **Clock gap**: how far the phone's speakers and its two
  clocks are apart.
- **Clock jumps**: how many times the player found the narration somewhere other
  than where the audio clock had it, without being told. Left to play untouched,
  it should stay at 0. The player allows for a phone that reports the
  narration's place up to a third of a second stale. Simulated with the place
  refreshed every 0.4 s, sounds came up to 50 ms late; every 0.5 s, the count
  climbed and a few sounds were missed. A count that climbs on the phone is the
  thing to report.
- **Length**: the map's length against the length the phone reports. They should
  agree to a few hundredths of a second.

## Not built yet

- **The full mix**: baking cues, music and atmosphere into a second file for
  export, with ducking. The builder refuses baked sounds until it is.
- **Music layers**: the opening piece of music and its one change. Only the
  atmosphere and its change are mapped and played.
- **Song clips** (Vault Radio). The format and the running order have a place for
  them, but the builder refuses a running order that holds one until the full
  mix is built.
- **Lanes above the first in a real episode.** The builder places a line that is
  spoken over the one before it on the next lane and the player lights both;
  no episode uses it yet.
- **Word timing** (`words[]` per line).
- **The other exports**: WebVTT captions, Podcasting 2.0 transcript and chapters,
  ID3 chapters, LRC.
- **Translations**: no cues for now, by decision 8.
- **The app's Reader**: Listen in the app is unchanged. No chapter in the app is
  built into one file. See the first decision below.
- **A build service**: the scene is built by a script on a developer's machine.
  Two builds writing to the same folder at the same moment are not kept apart;
  the script is run by one person at a time. A service has to take that turn
  itself before it picks a revision.

## Known limits

- **The cue-format bridge is the old player's timing.** The `sap-cues/1` export
  plays through player 5.2.0, which fires a cue when it next reports its place:
  the cue is as late as that report is, with nothing booked ahead. After a jump
  back it keeps the later atmosphere. Its format has no way to stop an
  atmosphere either, and it holds one at a time: an atmosphere that ends before
  the file does plays on to the end unless one that began after it has taken
  over by then. The export names those (`unended`). Sounds land on time only in
  a player that reads the map itself.
- **A locked phone.** The narration keeps playing on the lock screen; one-off
  sounds depend on the page's timers, which a phone may stop. The player books
  what falls in the next 2.5 s as the page goes to the background.
- **A sound gets one try.** The player books each one-off sound once, a little
  before its time. If it cannot be booked then, because its recording is still
  loading or the phone's audio clock has not started, it counts as missed, even
  if it would have been ready by its time. It is tried again only when the
  player starts over before the sound's time has passed: a play, a jump, a
  speed change, or the audio clock starting. Step 3 shows whether a phone does
  this; the fix would be to keep such a sound due until it is too late to play.
- **The browser must honour the MP3's gapless header** for its clock to match the
  map. Chrome does. The Device check's Length row shows it on any device.
- **Line ids move.** A Novel Expanded line's id holds its paragraph's number and
  its position in that paragraph, so a paragraph added or removed renames every
  line after it, and an edit earlier in a paragraph renames the lines after it
  there. The listener's place is found without the id (below), and a sound cue
  keeps its own id.
- **Two lines with the very same words.** "she said." can be spoken many times in
  a chapter, from one voice clip. When one build takes over from another while
  it plays, the two builds' lines are paired in order, so the listener stays on
  the right one of them whatever was added, cut or renamed around it. A saved
  place has no other build to compare with: it keeps the line's voice clip and
  which of the lines spoken from it this is, counted from the start, so an
  identical line added or cut earlier in the chapter can put it on the wrong
  one. Saved places are not built yet. When they are, they need a line identity
  that does not move with the text, or the lines around the place saved with it.
  When one of two identical lines is dropped, alone or with what stood between
  them, nothing says which of the two went: the listener stays in the one that
  is left, at the same point in its words, and hears the sentence out.
- **Building needs ffmpeg**, which Vercel functions do not have. The voice server
  (Cloud Run), which already keeps the clips, is the natural home for a build
  service.
- **After a full page load the mixer keeps the scene's last atmosphere** as the
  saved one, as it does after a chapter in the Reader. Closing the preview within
  the page puts back the one it found.
- **The browser check is not in CI.** `scripts/verifyTimingMap.browser.mjs` is run
  by hand, against the dev server or the built app.

## Decisions for SENSEI

1. **`NOVEL_EXPANDED.md`'s voice rule.** It says never to propose "one long audio
   file of a chapter" as the way audio works, and to ask the owner. This build
   keeps inside it: it is a Workshop scene, it joins the same kept per-line clips
   in the free Kokoro voice, and Listen in the app is untouched. Before a
   chapter's one file becomes how the Reader plays, that rule needs SENSEI's word
   and its sentence changed.
2. **Which lane owns it.** The map serves Novel Expanded, Vault Radio and later
   SEA, so it is neither SEN's nor the Library's alone. Until SENSEI chooses, the
   code is marked `deferred` and no package exports it. Recommended: the format,
   the scheduler and the player rules go to the shared audio player, which both
   products already use and which decision 9 has reading maps itself; the Novel
   Expanded mapping goes to SEN; the builder runs beside the voice server.
3. **Pacing.** Each Kokoro clip carries nearly half a second of silence at both
   ends. The builder trims it and the running order sets the pauses: 0.18 s inside
   a sentence, 0.45 s between sentences, 0.7 s between paragraphs, 0.9 s after the
   title. Listen to the scene and say whether it should breathe more or less.
4. **A door slam.** One recording in the cue catalogue, then one record in the
   scene.
5. **What Pause silences.** The proposal says a pause is the same as a stall,
   which is about one-off sounds. Built: Pause stops the narration and any
   one-off sound, and the atmosphere keeps playing, because it is the Reader's
   own atmosphere and the Reader keeps it on while Listen is paused. If Pause
   should mean silence, the player stops the atmosphere too and brings it back
   on Play.

## The technical spec (for coding agents)

Format id `seihouse.timing/1`. A UTF-8 JSON sidecar named
`<audio basename>.timing.json`, with the revision in both file names
(`ch-12.r3.mp3`, `ch-12.r3.timing.json`). Each build is an immutable pair, and
clients switch to both together. The builder is its only writer.

### Conventions

- Times are whole milliseconds from the start of the decoded playback timeline
  (player time 0). Intentional leading silence counts; encoder delay and padding do
  not. The builder works in samples and converts once:
  `round(samples × 1000 ÷ sampleRate)`.
- Points use `atMs`; spans use `startMs` and `endMs`, with `startMs ≤ endMs`. Each
  array is sorted by start.
- Lines in lane 0 never overlap; overlapping speech uses lane 1 and up.
- Ids are meant to stay the same across rebuilds when content is unchanged. As
  built, cue and speaker ids do; a Novel Expanded line id does not always. Line
  ids are the Read Aloud keys (`{blockId}:{start}-{end}`), which hold the line's
  place in its paragraph, so an edit earlier in the paragraph renames the
  unchanged lines after it. Whatever keeps a place must not rely on a line id
  alone (see Known limits). Cue ids are the sound-cue attachment ids; speaker
  ids are the Codex card keys Create mode's speaker portraits use
  (`speakerCardKey`), and narration is `narrator`.
- `render` is `baked` or `live`. Players fire only `live` entries; `baked` entries
  feed captions, sections and now playing.
- Readers ignore unknown fields and kinds. Additions keep `seihouse.timing/1`; a
  breaking change becomes `/2`.

A map holds `format`, `id`, `revision`, `builtAt`, `builtFrom`, `audio` (`file`,
`sha256`, `durationMs`, `sampleRate`, `codec`, `bitrate`, `mix`, `loudness`),
`source` (`app`, `work`, `unit`, `language`), `speakers`, `sections`, `lines`
(`id`, `section`, `speaker`, `lane`, `startMs`, `endMs`, `text`, `anchor`, `clip`
with `key`, `placedMs`, `leadInMs`), `moments` (`id`, `kind`, `atMs`, `line`,
`sound`, `render`, `caption`, `onSeek`) and `layers` (`id`, `kind`, `startMs`,
`endMs`, `fromLine`, `anchor`, `snap`, `sound`, `loop`, `inMs`, `fadeInMs`,
`fadeOutMs`, `duckUnderSpeech`, `render`, `caption`, `nowPlaying`). The two
published maps in `public/timing-map/shore-gate/` are real examples.

### Running order (builder input, no times)

Format id `seihouse.order/1`. Items are `line` (`id`, `speaker`, `text`), `pause`
(`ms`) or `clip` (`id`, `sound`, `inMs`, `outMs`). Each follows the item before it
after `gapMs`, or overlaps it by `overlapMs` on the next lane.

### Builder steps

1. Resolve the running order. Moments anchor to a line id plus an optional
   character offset; in version 1 a moment fires at its line's `startMs`. Layers
   run from one anchor to another; a layer anchored mid-line snaps to the start of
   that line (`snap: "line-start"`).
2. Get each clip by content key (model, voice, sha256 of the text) and generate
   only misses. The voice comes from the line's speaker record, so a new speaker is
   a new key.
3. Decode every clip to PCM at one rate (48 kHz mono for voice). Never
   byte-concatenate MP3s.
4. Measure each clip's lead-in, the silence before speech starts (the first 10 ms
   window above −50 dBFS). Place clips by sample count; record `clip.placedMs` and
   `clip.leadInMs`, and set each line's `startMs` to where its voice begins and
   `endMs` to where its speech ends.
5. Full mix only: mix baked moments and layers, ducking layers under line spans.
6. Normalize loudness (−16 LUFS integrated, −1 dBTP true peak).
7. Encode once at constant bitrate with a gapless info header (LAME/Xing tag).
8. Decode the output, confirm its length within one frame, hash it, and write the
   map with `revision` + 1 and `builtFrom` set to the hash of the resolved running
   order.
9. Publish the pair under immutable revisioned names (`<base>.r<revision>.mp3`,
   `<base>.r<revision>.timing.json`), then switch whatever points at the current
   build to both at once. Never overwrite a published pair.
10. Later: optional `words[]` per line, from ElevenLabs timestamps for cast voices
    and per-line forced alignment for Kokoro clips, shifted by the clip's
    `placedMs`. With `words[]`, moments and layer changes may anchor to their exact
    word.

Built: steps 1 to 4 and 6 to 9. Step 5 and step 10 are open.

- Step 4: a line spoken over the one before it keeps its overlap exactly. At the
  very start of a file the builder cuts into the clip's own leading silence to
  do so, and refuses when the voice itself would begin before the file does.
- Step 6: the builder refuses a file it cannot bring to the loudness asked for
  under the peak asked for, rather than publish one that is off. Only digital
  silence is published without a loudness; voices too quiet to measure (under
  −70 LUFS) are refused.
- Step 9: the files are written in one order: audio, map, cue export, pointer. A
  revision is published once its map is written, and finished once the pointer
  has reached it. A build stopped before the pointer moved is finished by the
  next build, which builds nothing again; audio left without a map is
  replaced. The cue export is one set, its sheet of sounds written before the
  manifest that names it: a set that is whole is left alone and no recording
  is fetched for it, and a set left part-written is written again from the
  start, so the two never come from different recordings. The pointer only
  moves forward, and nothing of a revision it has reached is written again. A
  build told which revision it must be refuses when it would be another,
  before it makes, publishes or finishes anything.

### Player rules

1. Load the map; check the format's major version, and that `audio.file` and
   `audio.sha256` match the exact file loaded. Duration alone never authorizes live
   sounds: on a mismatch or a missing hash, play the audio only, with no live
   sounds and no highlights.
2. Preload live sounds due in the next 10 s.
3. Schedule on the AudioContext clock: tick every 25 ms, look ahead 100 to 150 ms.
   Never fire from `timeupdate`. Test target: live sounds within 20 ms of their
   mapped time, measured on device; a target, not a guarantee.
4. Stall (`waiting`, `stalled`, or `readyState` dropping below HAVE_FUTURE_DATA) or
   pause: cancel every scheduled sound at once. On `playing`, re-anchor media time
   to AudioContext time and schedule again.
5. Seek: cancel scheduled sounds; start layers where `startMs ≤ t < endMs` at their
   offset with a 100 ms fade; skip moments. `onSeek` defaults to `skip`;
   `replay-if-close` with `graceMs` is an opt-in per moment, unused in version 1.
6. A rate change rescales the mapping from media time to AudioContext time.
7. Active line at time t: binary search over `lines`. Store resume positions as
   `{lineId, offsetMs}`.
8. Test on iPhone Safari at 1× and 1.5×, including lock screen and resume, and on
   desktop Chrome.

Built: rules 1 to 7 with the differences below, and desktop Chrome for rule 8.

- Rule 3: the look-ahead is 120 ms, and longer when the speakers report a longer
  delay (Bluetooth) or the ticks come slowly. A sound is booked once: one that
  has begun, or has been handed to the speakers, is not booked again by a speed
  change, a stall or a slip between the two clocks, however far the audio clock
  ran on before the player knew the narration had stopped or fallen behind. A
  slip is the narration found a quarter of a second behind the audio clock or
  less, going by the freshest of the last readings of its place, or starting
  again that close before the place a stall held it at. Further back, it went
  back without the player being told: the sounds ahead of where it is stop,
  and play again at their time.
- Rule 4: a stall cancels the sounds that have not begun and lets one already
  sounding play out, as does the end of the file. A pause stops that one too.
  The atmosphere plays through a pause (decision 5).
- Rule 5: an atmosphere's elapsed offset is not restored. After a jump, a changed
  atmosphere comes in with the 100 ms fade, not at the point it would have
  reached, and one that was already playing carries on.
- Rule 7: every line that has started is looked at, so a long line under several
  short ones on another lane is still found. A saved place is
  `{lineId, offsetMs, pauseMs?, clip?}`: `pauseMs` when the place is in the pause
  after a line, and `clip`, the line's voice clip, which finds a line that a
  rebuild renamed. When one build takes over from another, the place is found
  by pairing the two builds' lines in order (the same words by the same
  speaker) instead: the same place in the line when it is the same recording,
  the line's beginning when it was voiced again, and the start of what follows
  the last line both builds hold when it was rewritten. A line that was dropped
  keeps its place in the very same words when the nearest line both builds
  hold, before it or after it, has them: side by side, or with what stood
  between the two dropped as well. Builds too long to compare line against
  line (past about a thousand changed lines on each side) are cut at the lines
  that are said only once, and each stretch between them is paired in its
  turn.

### Mapping from today's code

- `ReadAloudLine` → `lines[]` (key → id, role and speaker record → speaker, keyed
  by Codex card key, sentence offsets → anchor).
- `SoundCueAttachment` → `moments[]`; `atMs` is the `startMs` of the line that
  starts at the cue's `startOffset`, guaranteed because `buildReadAloudScript` cuts
  lines at cue starts.
- Soundtrack changes → `layers[]`, starting at the start of the line that holds
  their anchor word (no extra cut).
- Kokoro key (`model/voice/sha256(text)`) → `lines[].clip.key`; the Vault's
  `clipKey` likewise.
- Player 5.2.0's `sap-cues/1` cue manifest → generated from live moments and layers
  (time triggers with `sprite.play` and `ambience.crossfade`) as a bridge until the
  player reads maps directly.

### Exports from one map

| Target | Built from | Status |
| --- | --- | --- |
| `sap-cues/1` | live `moments` and `layers` | Built |
| WebVTT captions | `lines` (speaker as a voice span) and moment captions | Open |
| Podcasting 2.0 transcript JSON | `lines`, in seconds | Open |
| Podcasting 2.0 chapters JSON | `sections` marked `toc` | Open |
| ID3 CHAP and CTOC frames in the MP3 | `sections` | Open |
| LRC for the player's lyrics view | `lines` | Open |

### Vault Radio (step 4, for whoever builds it)

A two-host album review reads like this in the running order, with no times: a cold
open (host A, then host B); for each track, a 30-second clip of the track with
fades, host A's reaction, then host B cutting in over A's last words on a second
lane; a sign-off. The builder voices each line, cuts the song clips, dips them under
the hosts, evens the loudness and writes one episode file with its map. The map
gives the Vault player a section per track, a transcript of who said what, and "now
playing" during each song clip (`nowPlaying` with the track's id), so a listener
can tap straight into the full song. A song clip is a layer of kind `song-clip`
with `inMs` for where in the track it starts, and `render: "baked"`.

## History

- 2026-12-03: SENSEI's proposal. 2026-12-05: updated with a second review and the
  speaker picker.
- 2026-12-06: steps 1 and 2 of the first build, in the Workshop.
