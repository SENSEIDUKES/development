#!/usr/bin/env node
/**
 * The Timing Map preview (`?preview=timing-map`), phone + desktop, playing the
 * published Shore Gate pairs for real. No generation or provider calls;
 * SEIHouse media (the gong, the atmospheres) is answered with a short tone.
 *
 * Checks what the player promises: the map is used only with its own file;
 * nothing sounds before Play; the gong is booked on the audio clock ahead of
 * time, for the moment its line begins; the atmosphere holds for as long as
 * the map says, changes where it says and ends with the file; a jump skips a
 * one-off sound and a jump onto its line plays it; the speed is converted;
 * a sound booked before the audio clock is interrupted is heard once when the
 * clock comes back; a revision that does not arrive stops the scene and
 * offers to try again; another revision takes over at the listener's place;
 * closing the stage hands the mixer's atmosphere back; a map handed another
 * file leaves the audio playing alone.
 *
 * Run against the dev server, or the built app (`npm run preview`) by its
 * address: node scripts/verifyTimingMap.browser.mjs [base URL]
 * A Chromium other than Playwright's own: PLAYWRIGHT_CHROMIUM_EXECUTABLE.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:5173';
const output = 'artifacts/timing-map';
mkdirSync(output, { recursive: true });

const folder = 'public/timing-map/shore-gate';
const mapOf = revision => JSON.parse(readFileSync(`${folder}/shore-gate.r${revision}.timing.json`, 'utf8'));
const [first, second] = [mapOf(1), mapOf(2)];
const gong = first.moments[0];
const gongLine = first.lines.find(line => line.id === gong.line);
const lastLine = first.lines.at(-1);
const change = first.layers.find(layer => layer.startMs > 0);
assert(gong && gongLine && change && gong.atMs === gongLine.startMs, 'The published scene holds a gong on a line and an atmosphere change.');
// The atmospheres' files as the Workshop's reader mixer knows them, and the atmosphere it has before any scene plays.
const catalogue = JSON.parse(readFileSync('src/host/media/data/sen-atmospheres-v1.json', 'utf8')).entries;
const [wind, waves] = first.layers.map(layer => catalogue.find(entry => `atmosphere:${entry.id}` === layer.sound)?.url.split('/').pop());
assert(wind && waves, 'The reader mixer’s catalogue holds both of the scene’s atmospheres.');
const own = /DEFAULT_ATMOSPHERE_ID = '([^']+)'/.exec(readFileSync('src/host/media/atmosphereCatalog.ts', 'utf8'))?.[1];
assert(own, 'The host names the atmosphere a reader starts on.');
// The reader mixer auditions an atmosphere for ten seconds when it is only chosen, not started.
const AUDITION_S = 10;
assert(change.startMs / 1000 > AUDITION_S + 2, 'The opening atmosphere outlasts the mixer’s audition, so the check can tell them apart.');

// A two-second tone that dies away: a sound a browser can decode and loop.
const rate = 8000;
const tone = Buffer.alloc(44 + rate * 2 * 2);
tone.write('RIFF', 0); tone.writeUInt32LE(tone.length - 8, 4); tone.write('WAVE', 8);
tone.write('fmt ', 12); tone.writeUInt32LE(16, 16); tone.writeUInt16LE(1, 20); tone.writeUInt16LE(1, 22);
tone.writeUInt32LE(rate, 24); tone.writeUInt32LE(rate * 2, 28); tone.writeUInt16LE(2, 32); tone.writeUInt16LE(16, 34);
tone.write('data', 36); tone.writeUInt32LE(tone.length - 44, 40);
for (let index = 0; index < rate * 2; index += 1) tone.writeInt16LE(Math.round(6000 * Math.sin((2 * Math.PI * 330 * index) / rate) * Math.exp(-index / rate)), 44 + index * 2);

const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const label = String(viewport.width);
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    await context.addInitScript(() => {
      // Every one-off sound handed to the audio clock, and every media element that plays.
      window.__starts = [];
      window.__sources = [];
      window.__media = [];
      window.__plays = [];
      // The narration is the newest element playing a file handed over as bytes (a stage that was replaced leaves its own behind).
      window.__narration = () => window.__media.findLast(element => (element.currentSrc || element.src).startsWith('blob:'));
      // How long a sound handed to this audio clock takes to be heard, read the way the player reads it: sounds are booked that much ahead.
      const delayOf = clock => {
        const stamp = clock.getOutputTimestamp?.();
        if (stamp && stamp.contextTime > 0 && stamp.performanceTime > 0) {
          const age = (performance.now() - stamp.performanceTime) / 1000;
          const behind = clock.currentTime - (stamp.contextTime + age);
          if (age >= 0 && age < 1 && behind >= -0.005 && behind <= 1) return Math.max(0, behind);
        }
        return typeof clock.outputLatency === 'number' && clock.outputLatency > 0 && clock.outputLatency <= 1 ? clock.outputLatency : 0;
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (when, ...rest) {
        const narration = window.__narration();
        window.__sources.push(this);
        window.__starts.push({ when, now: this.context.currentTime, delay: delayOf(this.context), media: narration?.currentTime, rate: narration?.playbackRate, cancelled: false });
        return start.call(this, when, ...rest);
      };
      // A sound stopped before its time is never heard.
      const stop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.stop = function (...rest) {
        const booked = window.__starts[window.__sources.indexOf(this)];
        if (booked && this.context.currentTime < booked.when) booked.cancelled = true;
        return stop.apply(this, rest);
      };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (!window.__media.includes(this)) window.__media.push(this);
        window.__plays.push(this.currentSrc || this.src);
        return play.call(this);
      };
    });
    await context.route(/https:\/\/[^/]*seihouse[^/]*\/.*\.(mp3|wav|ogg|m4a)(\?.*)?$/i,
      route => route.fulfill({ contentType: 'audio/wav', body: tone, headers: { 'access-control-allow-origin': '*' } }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    await page.goto(`${base}/?preview=timing-map`);
    const stage = page.locator('[data-timing-stage]');
    const status = page.locator('[data-timing-status]');
    const play = page.locator('[data-timing-play]');
    const line = id => page.locator(`[data-timing-line="${id}"]`);
    const time = () => page.evaluate(() => window.__narration()?.currentTime ?? 0);
    const starts = () => page.evaluate(() => window.__starts);
    const reaches = seconds => page.waitForFunction(at => (window.__narration()?.currentTime ?? 0) >= at, seconds, { timeout: 30_000 });
    const playsOf = file => page.evaluate(name => window.__plays.filter(url => url.includes(name)).length, file);
    const sounding = file => page.evaluate(name => window.__media.some(element => (element.currentSrc || element.src).includes(name) && !element.paused && !element.ended), file);
    const shot = name => page.screenshot({ path: `${output}/${label}-${name}.png` });
    const fail = async error => {
      await shot('failure');
      console.error(label, errors, (await stage.innerText().catch(() => '')).slice(0, 1500));
      console.error('One-off sounds handed to the audio clock:', await starts().catch(() => []));
      throw error;
    };
    try {
      await page.waitForSelector('[data-timing-stage][data-status="ready"]', { timeout: 60_000 });
      await page.evaluate(() => document.fonts.ready);
      // 1. The pair is checked before anything is trusted, and nothing sounds before Play.
      assert.match(await status.innerText(), /The map belongs to this file/);
      assert.equal(await page.locator('[data-timing-line]').count(), first.lines.length);
      assert.match(await line(gong.line).innerText(), /gong strikes/);
      assert.equal((await starts()).length, 0);
      assert.equal(await page.evaluate(() => window.__plays.length), 0, 'Nothing plays before the listener presses Play.');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'Nothing scrolls the page sideways.');
      // The stage's own controls; the levels are the audio player's panel, with its own.
      const small = await stage.locator('button:visible, input:visible').evaluateAll(controls => controls
        .filter(control => !control.closest('.sap-reader-mixer'))
        .map(control => ({ name: control.getAttribute('aria-label') ?? control.textContent?.trim().slice(0, 30), box: control.getBoundingClientRect() }))
        .filter(({ box }) => box.width < 44 || box.height < 44).map(({ name, box }) => `${name} ${Math.round(box.width)}×${Math.round(box.height)}`));
      assert.deepEqual(small, [], 'Every control is at least 44px.');
      await stage.scrollIntoViewIfNeeded();
      await shot('ready');

      // 2. Play: the opening atmosphere starts, and the gong is booked ahead, for the moment its line begins.
      await play.click();
      await reaches(gong.atMs / 1000 + 0.4);
      assert.equal(await playsOf(wind), 1, 'The opening atmosphere started with the narration.');
      let booked = await starts();
      assert.equal(booked.length, 1, 'The gong was handed to the audio clock once.');
      const onTime = ({ when, now, delay, media, rate: speed }) => {
        assert(when >= now, `The gong was booked ahead of the audio clock (${when} ≥ ${now}).`);
        // The player books on the clock as it is heard: what has been handed over, less the output's delay.
        const expected = now - delay + (gong.atMs / 1000 - media) / speed;
        assert(Math.abs(when - expected) < 0.12, `The gong was booked for its line’s start (${when} against ${expected}, with ${Math.round(delay * 1000)} ms of output delay).`);
      };
      onTime(booked[0]);
      assert.equal(await page.locator('li[data-current] [data-timing-line]').getAttribute('data-timing-line'), gong.line, 'The line being spoken is lit.');
      assert.match(await page.locator('[data-timing-captions]').innerText(), /gong strikes/, 'The sound’s label shows while it plays.');
      await shot('playing');
      // The atmosphere is held, not auditioned: it is still sounding after the mixer's audition would have ended.
      await reaches(AUDITION_S + 1.5);
      assert.equal(await sounding(wind), true, 'The opening atmosphere plays for as long as the map says.');

      // 3. A jump past the gong skips it; landing after the change brings the new atmosphere in.
      await line(first.lines[0].id).click();
      await page.waitForFunction(() => window.__narration().currentTime < 1);
      await line(lastLine.id).click();
      await reaches(lastLine.startMs / 1000);
      await page.waitForFunction(name => window.__plays.some(url => url.includes(name)), waves, { timeout: 5_000 });
      assert.equal((await starts()).length, 1, 'A jump past the gong does not play it.');

      // 4. The file ends: its atmosphere ends with it, and the play button offers the scene again.
      await page.waitForFunction(() => window.__narration().ended, undefined, { timeout: 15_000 });
      await page.waitForFunction(() => document.querySelector('[data-timing-play]').getAttribute('aria-label') === 'Play again');
      await page.waitForFunction(() => window.__media.every(element => (element.currentSrc || element.src).startsWith('blob:') || element.paused), undefined, { timeout: 10_000 });

      // 5. A tap on the gong's own line plays from it, gong and all.
      await line(gong.line).click();
      await page.waitForFunction(() => window.__starts.length === 2, undefined, { timeout: 5_000 });
      assert((await time()) >= gong.atMs / 1000 - 0.05);

      // 6. Pause holds the place.
      await play.click();
      const paused = await time();
      await page.waitForTimeout(400);
      assert.equal(await time(), paused);
      assert.equal(await play.getAttribute('aria-label'), 'Play');

      // 7. At 1.5× the map's times are converted: the gong is still booked for its line's start.
      const speed = page.locator('[data-timing-speed]');
      await speed.click();
      assert.equal((await speed.innerText()).trim(), '1.5×');
      await line(first.lines[1].id).click();
      await page.waitForFunction(() => window.__starts.length === 3, undefined, { timeout: 15_000 });
      booked = await starts();
      assert.equal(booked[2].rate, 1.5);
      onTime(booked[2]);
      await speed.click();
      assert.equal((await speed.innerText()).trim(), '1×');

      // 8. The audio clock is interrupted and comes back before a booked sound is due (a call, a locked screen): the sound is heard once.
      const from = (gong.atMs - 1_800) / 1000;
      // The scrubber, moved the way a browser moves it, so the page hears of it.
      await page.getByRole('slider', { name: 'Place in the scene' }).evaluate((input, value) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(value));
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }, Math.round(from * 1000));
      await page.waitForFunction(([least, most]) => {
        const narration = window.__narration();
        return !narration.paused && !narration.seeking && narration.currentTime > least && narration.currentTime < most;
      }, [from + 0.05, from + 0.6]);
      // The page goes to the background, so the gong is booked from further away than usual.
      const heardBefore = (await starts()).length;
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForFunction(count => window.__starts.length === count + 1, heardBefore, { timeout: 2_000 });
      await page.evaluate(async () => {
        const clock = window.__sources.at(-1).context;
        await clock.suspend();
        await new Promise(resolve => { setTimeout(resolve, 150); });
        await clock.resume();
        delete document.visibilityState;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await reaches(gong.atMs / 1000 + 0.3);
      const again = (await starts()).slice(heardBefore);
      assert(again[0].when - again[0].now > 1, 'With the page in the background the gong is booked from further away.');
      assert.deepEqual(again.map(entry => entry.cancelled), [true, false], 'The gong booked on the clock that stopped is dropped, and it is booked once more on the clock that runs.');
      onTime(again[1]);

      // 9. A revision that does not arrive. While it loads, the one playing can still be paused; when it fails, the scene stops and offers to try again.
      const moved = second.lines.find(candidate => candidate.text === gongLine.text);
      const secondAudio = new RegExp(`${second.audio.file.replaceAll('.', '\\.')}$`);
      let lose;
      const lost = new Promise(resolve => { lose = resolve; });
      await context.route(secondAudio, async route => { await lost; await route.abort(); });
      await reaches(gongLine.startMs / 1000 + 0.8);
      await page.getByRole('button', { name: 'Later revision' }).click();
      await page.waitForSelector('[data-timing-stage][data-status="loading"]');
      assert.equal(await play.getAttribute('aria-label'), 'Pause');
      assert.equal(await play.isEnabled(), true, 'A revision that plays while another loads can be paused.');
      lose();
      await page.waitForSelector('[data-timing-stage][data-status="failed"]');
      assert.equal(await page.evaluate(() => window.__narration().paused), true, 'The first revision does not play on once the second has failed to load.');
      assert.equal(await page.locator('[data-timing-line]').count(), 0);
      assert.match(await status.innerText(), /could not be reached/);
      assert.equal(await play.isDisabled(), true);
      await shot('failed');
      const held = await time();
      await context.unroute(secondAudio);
      await page.getByRole('button', { name: 'Try again' }).click();
      await page.waitForFunction(count => document.querySelector('[data-timing-stage]').dataset.status === 'ready' && document.querySelectorAll('[data-timing-line]').length === count, second.lines.length, { timeout: 15_000 });
      // It waits for the listener at their place: the same distance into the same line.
      await page.waitForFunction(at => Math.abs(window.__narration().currentTime - at) < 0.05, moved.startMs / 1000 + held - gongLine.startMs / 1000, { timeout: 5_000 });
      assert.equal(await page.evaluate(() => window.__narration().paused), true, 'After a failure the scene waits for Play.');
      // Back to the first revision, playing, for the next step.
      await page.getByRole('button', { name: 'Earlier revision' }).click();
      await page.waitForSelector(`[data-timing-revision="${first.revision}"]`);
      await page.waitForFunction(count => document.querySelector('[data-timing-stage]').dataset.status === 'ready' && document.querySelectorAll('[data-timing-line]').length === count, first.lines.length);
      await play.click();

      // 10. Another revision takes over at the listener's place: the same line, the same distance in.
      await reaches(gongLine.startMs / 1000 + 0.8);
      const before = await time();
      // The first revision plays on while the second loads, so the second is known by its own file, not by the time.
      const outgoing = await page.evaluate(() => window.__narration().currentSrc);
      await page.getByRole('button', { name: 'Later revision' }).click();
      await page.waitForSelector(`[data-timing-revision="${second.revision}"]`);
      await page.waitForFunction(([was, at]) => {
        const narration = window.__narration();
        return narration.currentSrc !== was && !narration.paused && narration.currentTime >= at;
      }, [outgoing, moved.startMs / 1000], { timeout: 15_000 });
      const after = await time();
      const kept = (after - moved.startMs / 1000) - (before - gongLine.startMs / 1000);
      assert(kept > -0.05 && kept < 1.5, `The place was kept across the rebuild (${kept.toFixed(3)} s further into the same line).`);
      await page.waitForFunction(id => document.querySelector('li[data-current] [data-timing-line]')?.getAttribute('data-timing-line') === id, moved.id);
      // What the rebuild did is shown on each line: one rewritten, every later one moved by the same amount.
      assert.equal(await page.locator('.timing-stage-badge[data-change="rewritten"]').count(), 1);
      const shift = `+${((moved.startMs - gongLine.startMs) / 1000).toFixed(2)} s`;
      assert.equal(await line(moved.id).locator('.timing-stage-badge[data-change="moved"]').innerText(), shift);
      await play.click();
      await shot('revision-2');

      // 11. The levels are the reader's own mixer, with the narration as its Voice.
      if (viewport.width < 900) await page.locator('[data-timing-levels]').click();
      const levels = page.locator('.timing-stage-side');
      await levels.getByText('Sound Cues').first().waitFor();
      for (const name of ['Master', 'Atmosphere', 'Voice']) await levels.getByText(name, { exact: true }).first().waitFor();
      assert.match(await page.locator('[data-timing-check]').innerText(), /0 late · 0 missed/);
      await shot('levels');
      if (viewport.width < 900) await page.locator('[data-timing-levels]').click();

      // 12. Closing the stage hands the mixer's atmosphere back as it was found: the map's were this scene's only.
      const MIX = 'workshop.reader.audio-mixer';
      const playing = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}').atmosphereId, MIX);
      assert(second.layers.some(layer => layer.sound === `atmosphere:${playing}`), `The mixer plays the map’s atmosphere (${playing}).`);
      const controls = page.locator('[data-workshop-controls]');
      const wrong = controls.getByRole('button', { name: 'Wrong map for the file' });
      if (!(await wrong.isVisible())) await controls.getByRole('button', { name: 'Open' }).click();
      await wrong.click();
      await page.waitForSelector('[data-timing-audio-only]');
      await page.waitForFunction(([key, id]) => JSON.parse(localStorage.getItem(key) ?? '{}').atmosphereId === id, [MIX, own], { timeout: 5_000 });

      // 13. A map handed another file is not used: the audio plays alone.
      assert.match(await status.innerText(), /Audio only/);
      assert.equal(await page.locator('[data-timing-line]').count(), 0);
      const heard = await page.evaluate(() => ({ starts: window.__starts.length, plays: window.__plays.length }));
      await stage.scrollIntoViewIfNeeded();
      await play.click();
      await page.waitForFunction(() => { const narration = window.__narration(); return narration && !narration.paused && narration.currentTime > 1; }, undefined, { timeout: 15_000 });
      const alone = await page.evaluate(() => ({ starts: window.__starts.length, atmospheres: window.__plays.filter(url => !url.startsWith('blob:')).length }));
      assert.equal(alone.starts, heard.starts, 'No one-off sound is played over a file the map does not belong to.');
      assert.equal(alone.atmospheres, await page.evaluate(count => window.__plays.slice(0, count).filter(url => !url.startsWith('blob:')).length, heard.plays), 'No atmosphere is played either.');
      await shot('audio-only');
      await play.click();

      assert.deepEqual(errors, []);
      console.log(`✓ Timing Map preview at ${viewport.width}×${viewport.height}`);
    } catch (error) {
      await fail(error);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
