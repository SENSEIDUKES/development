#!/usr/bin/env node
/**
 * Walks the NovelExpanded app in Chromium at phone (390px) and laptop (1440px)
 * widths against a running dev server, with both APIs stubbed:
 *
 * `/app` → empty Home in the Library Shell (the app's two places, Home and
 * Create, on the phone strip or the laptop sidebar, and the footer) → Create
 * (Story Seed in the shell's workspace mode, with the music note) →
 * Story Settings in Create's Settings (the CAPA skill slots and media the story starts with) →
 * token sheet → World Blueprint (Arc 1 only,
 * the hidden look-ahead nowhere on screen, every blank Seed slot filled) → Manifest
 * Story → Story View → Start Story under the veil → Chapter 1 with its Sound
 * Cue and its own soundtrack (the app's theme songs on every page before it,
 * the chapter's fighting music and battlefield atmosphere in the Reader, the
 * app's music again after it, never carried into the Reader) → Listen (three voices from the writer's speaker tags, the spoken
 * sentence lit, Pause and Resume, the ghost note (mute, long-press to Audio),
 * Reader Settings → Audio (with Scene: the reader's own piece kept on the
 * device) and Narration with the speed
 * kept on the device) → Holdings → Rewrite this chapter with a note (the new
 * version under the veil, the Holdings fixer's one quiet call settling its
 * holdings, nothing of it on screen) → reload (no new request, nothing reads by itself) →
 * Back (its World Info, then the book in Create, Made in SEN, a draft) → Info → Publish (asked once) → Home → its card → World Info's Settings card (closed until opened: language, Reading Mode, CAPA skills, media) →
 * Manifest on the cover (one or three; three unseal, then the picker; the kept cover on World Info and on Home's card) → Export story (the whole story as one file) → Back
 * → Home card, its music note, the Reader's own (tap mutes; hold or ArrowUp opens the quick Master volume) → browser Back and Forward →
 * Create from the navigation (on laptops, a minimized sidebar stays minimized after a reload) → a missing story goes Home.
 * World Info sits in the shell; the Reader never does. The music note floats just above the bottom bar's right end
 * on phones, as the Reader's note does above its Listen bar, and sits in the header on laptops.
 *
 * Then, in a Chromium that starts no sound before the reader's first tap (as phones and browsers do), the
 * sound rules: Home's music waits for that tap, the first tap anywhere on Home starts it, and leaving the page
 * (another tab, another app) never stops it.
 *
 * Headless Chromium has no voices, so a stand-in for the browser's speech is
 * installed before the app loads; each line ends on its own after a moment,
 * or waits for the walk while `__speechHold` is set. SEIHouse's audio files are
 * answered with ten seconds of silence, so the walk sees which music and
 * atmosphere the app asks for without downloading them.
 *
 * It fails on any page error, any memory request, and any module request into
 * the Workshop, the older Reader (its narration included) or the old
 * production Codex, or the HARNESS developer page. The Reader's Codex is
 * its own panel, on the story's record.
 *
 * Usage: start `npm run dev -- --host 127.0.0.1`, then
 *   node scripts/verifyNovelExpandedApp.browser.mjs [base URL]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

/**
 * True when the page can be dragged sideways: the document is wider than the
 * screen, or a region that scrolls up and down (the shell's page, a sheet) is
 * also wider than itself. Rows meant to slide (tabs, rails) only scroll
 * sideways, never up and down, so they never count.
 */
const slidesSideways = () => document.documentElement.scrollWidth > window.innerWidth
  || [...document.querySelectorAll('*')].some(element => {
    const style = getComputedStyle(element);
    return /auto|scroll/.test(style.overflowX) && element.scrollHeight - element.clientHeight > 1
      && element.scrollWidth - element.clientWidth > 1;
  });
const BASE = (process.argv[2] ?? process.env.NOVEL_EXPANDED_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const OUTPUT = 'output/playwright/novel-expanded';
const TOKEN = 'browser-walk-token';
const VIEWPORTS = [{ name: 'phone', width: 390, height: 844 }, { name: 'laptop', width: 1280, height: 800 }];
const SHARED_READER_CONTRACTS = /\/src\/components\/reader-(?:chamber\/shared\/(?:readerLanguage|manifestationEligibility|cinematicScroll\/anchors|cinematicScroll\/useSemanticReadingPosition)|codex\/shared\/types)\.ts/;
const FORBIDDEN_MODULE = /\/src\/(?:workshop\/|library\/generation\/|components\/reader-(?:chamber|codex)\/|host\/reader\/webSpeechNarration)/;

const receipt = { provider: 'gemini', model: 'fixture', generatedAt: '2026-10-01T12:00:00.000Z', usage: { source: 'unavailable' } };
const SOUNDSCAPES = JSON.parse(readFileSync('src/host/media/data/sen-soundscapes-v1.json', 'utf8')).entries;
const MENU_PIECES = JSON.parse(readFileSync('src/host/media/data/menu-music-v1.json', 'utf8')).pieces;
const ATMOSPHERES = JSON.parse(readFileSync('src/host/media/data/sen-atmospheres-v1.json', 'utf8')).entries;
/** Menu songs or the Reader's pieces that answer a mood, by their file names. */
const piecesOf = mood => new Set((mood === 'menu' ? MENU_PIECES : SOUNDSCAPES.filter(piece => piece.mood === mood || piece.moods.includes(mood))).map(piece => new URL(piece.url).pathname));
const SOUNDSCAPE_PATH = /\/SEN\/AUDIO\/SOUNDSCAPE\/(?:Volumn%201|Theme%20Songs)\//;
/** The stand-in cover the cover server answers with. */
const COVER = readFileSync('public/card-workshop/test-images/lotus_lake_pavilion_portrait.jpg');
const BATTLEFIELD = new URL(ATMOSPHERES.find(bed => bed.label === 'Ancient Battlefield 1').url).pathname;
/** Ten seconds of silence (8-bit mono, 8 kHz WAV), answering every SEIHouse audio file. */
const SILENCE = (() => {
  const samples = 8000 * 10;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples, 4); wav.write('WAVE', 8); wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(samples, 40);
  return wav;
})();
/**
 * The chapter as the writer hands it back, and the notes the tagger writes for
 * it. The writer is taught no tags (SENSEI, 2026-10-24), and the tagger writes
 * in the margin and never returns the chapter (SENSEI, 2026-10-29): each note
 * names a paragraph, the exact words, and the tag, and the HARNESS places it
 * on the chapter's own words. What reaches the Reader, the Codex and the
 * Holdings fixer is the tagger's work, from the one call below.
 */
const chapter = {
  title: 'Low Tide',
  paragraphs: [
    'The tide pulled back from the drowned gate, and the beast roared across the causeway.',
    'Mara counted the bells that no longer rang. She turned the old key in her palm.',
    '“Ring the bells,” Ye Chen said.',
    '“They are drowned,” she whispered.',
    // The rest of the chapter: a reply under a quarter of the 1,800-word minimum is a failed write and is never saved.
    Array.from({ length: 35 }, () => 'The night went on, and the town kept its quiet watch until dawn.').join(' '),
  ],
  // The writer's own closing list, the one thing beside the prose it is still
  // asked for: one name no tag recorded, so the Codex has one record check.
  // Ye Chen opens the story holding the Jade Token (his Blueprint card), and
  // the Codex checks read the whole record, Chapter 0 included (2026-11-14),
  // so the list names it as the writer is told to.
  mainCharacterHoldings: ["Ninth Prince's Jade Token", 'Bell Key', 'Silver Bell'],
  arcCompletion: { goalId: 'none', completed: false, evidence: '' },
  recap: 'Mara returns to the drowned city.',
  chapterFunction: 'progression',
  nextProgression: 'Mara climbs the bell tower.',
  nextWorldBuilding: 'The keeper explains the drowned law.',
  nextConflict: 'The tide wardens seize the causeway.',
};
const notes = [
  // The chapter's music and atmosphere, once, on its first paragraph with no
  // words; a sound on the words where it happens, naming one of the Library's sound words.
  { paragraph: 1, words: '', tag: '[[soundtrack: fighting | ancient battlefield]]' },
  { paragraph: 1, words: 'the beast roared', tag: '[[sound: beast roar | high]]' },
  // Who and what first steps onto the page, and what changes in what a character has, on the sentence that shows it.
  { paragraph: 2, words: 'Mara counted the bells that no longer rang.', tag: '[[appears: MC | character]]' },
  { paragraph: 2, words: 'Mara counted the bells that no longer rang.', tag: '[[gained: MC | Bell Key]]' },
  { paragraph: 2, words: 'She turned the old key in her palm.', tag: '[[appears: Bell Key | thing]]' },
  { paragraph: 2, words: 'She turned the old key in her palm.', tag: '[[equipped: MC | Bell Key]]' },
  // Who speaks: the main character with their own tag, then someone else by name.
  { paragraph: 3, words: '“Ring the bells,”', tag: '[[@MC]]' },
  { paragraph: 4, words: '“They are drowned,” she whispered.', tag: '[[appears: Junior Sister Han | character]]' },
  { paragraph: 4, words: '“They are drowned,”', tag: '[[@Junior Sister Han]]' },
];

/** Chapter 1 written again at the reader's request: the key is gained twice, which the Holdings fixer settles. */
const rewritten = {
  ...chapter,
  title: 'The Hidden Key',
  paragraphs: [
    'The tide pulled back from the drowned gate, and the beast roared across the causeway.',
    'Mara found the bell key under the gate. She hid it in her sleeve.',
    'Later she touched the bell key again to be sure.',
    '“Ring the bells,” Ye Chen said.',
    chapter.paragraphs.at(-1),
  ],
  mainCharacterHoldings: ["Ninth Prince's Jade Token", 'Bell Key'],
  recap: 'Mara hides the bell key.',
};
const rewrittenNotes = [
  { paragraph: 1, words: 'the beast roared', tag: '[[sound: beast roar | high]]' },
  { paragraph: 2, words: 'Mara found the bell key under the gate.', tag: '[[gained: MC | Bell Key]]' },
  // A status, so Create mode's dotted Status underline shows in the screenshots.
  { paragraph: 2, words: 'She hid it in her sleeve.', tag: '[[status: MC | hiding the key]]' },
  { paragraph: 3, words: 'Later she touched the bell key again to be sure.', tag: '[[gained: MC | Bell Key]]' },
  { paragraph: 4, words: '“Ring the bells,”', tag: '[[@MC]]' },
];
const REWRITE_NOTE = 'Let Mara keep the key hidden.';

const check = (condition, message) => { if (!condition) throw new Error(message); };

/**
 * The browser's speech, for a headless browser that has none: Apple-like
 * voices, lines that start and end on their own, and a log of what was spoken.
 */
function installSpeechStandIn() {
  // Exercise the Familiar's touch/typing fallback without opening a real microphone in CI.
  Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true });
  Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true });
  const voices = [['Samantha', 'en-US', true], ['Bubbles', 'en-US', false], ['Daniel', 'en-GB', false], ['Rishi', 'en-IN', false], ['Kyoko', 'ja-JP', false]]
    .map(([name, lang, isDefault]) => ({ voiceURI: `fake:${name}`, name, lang, localService: true, default: isDefault }));
  const spoken = [];
  let current = null;
  let queue = [];
  let ending = 0;
  window.__spoken = spoken;
  window.__cancels = 0;
  const synth = {
    speaking: false, pending: false, paused: false,
    getVoices: () => voices.slice(),
    addEventListener() {}, removeEventListener() {},
    speak(utterance) {
      spoken.push({ text: utterance.text, voice: utterance.voice ? utterance.voice.name : null, lang: utterance.lang, rate: utterance.rate });
      queue.push(utterance);
      if (!current) next();
    },
    cancel() {
      window.__cancels += 1;
      clearTimeout(ending);
      const dropped = [current, ...queue].filter(Boolean);
      current = null;
      queue = [];
      synth.speaking = false;
      for (const utterance of dropped) utterance.onerror?.({ error: 'interrupted' });
    },
    pause() {}, resume() {},
  };
  const finish = utterance => {
    if (current !== utterance) return;
    current = null;
    synth.speaking = false;
    utterance.onend?.({});
    // The player usually speaks its next line from onend; only an idle queue moves on here.
    if (!current) next();
  };
  function next() {
    current = queue.shift() ?? null;
    synth.speaking = Boolean(current);
    if (!current) return;
    const utterance = current;
    setTimeout(() => { if (current === utterance) utterance.onstart?.({}); }, 10);
    if (!window.__speechHold) ending = setTimeout(() => finish(utterance), 150);
  }
  window.__finishLine = () => current && finish(current);
  class Utterance {
    constructor(text) { Object.assign(this, { text, voice: null, lang: '', rate: 1, pitch: 1, volume: 1, onstart: null, onend: null, onerror: null, onboundary: null }); }
  }
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true, writable: true });
}

/** The Workshop's own sample seed and Blueprint, built in a separate page so the app's page never loads Workshop code. */
async function sampleSeed(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/favicon.jpg`);
  const sample = await page.evaluate(async () => {
    // The React dev preamble an HTML page served by Vite would install.
    const { injectIntoGlobalHook } = await import('/@react-refresh');
    injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {};
    window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;
    const { createMockStorySeedRecord, createMockSeedSlotAnswer } = await import('/src/workshop/previews/story-seed/previewData.ts');
    const { readGeneratedSeedSlots } = await import('/src/components/story-seed/shared/storySeedSchema.ts');
    const record = createMockStorySeedRecord({ id: 'seed-browser-walk', userId: 'novelexpanded-reader' });
    // A Regular Reader story: Start Story writes Chapter 1 at once.
    record.seed.story.optional.fateSurvival = { ...record.seed.story.optional.fateSurvival, enabled: false };
    const { blueprint, ...withoutBlueprint } = record;
    // The server's answer: Arc 1, a look-ahead only the arc planner may read, and the slots for the Seed's blanks.
    const answer = { ...blueprint, arcLookahead: [{ arcNumber: 2, direction: 'LOOKAHEAD_HIDDEN The prince walks the court road.' }], generatedSeedSlots: readGeneratedSeedSlots(createMockSeedSlotAnswer()) };
    return { record: withoutBlueprint, blueprint: answer };
  });
  await context.close();
  return sample;
}

/** Verify the app's complete reading and creation journey at one viewport, saving visual evidence along the way. */
async function walk(browser, viewport, sample) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  await context.addInitScript(installSpeechStandIn);
  // The Familiar floats by default; this walk keeps it in the header (Settings → Familiar), where its recall is checked.
  // Settings turns the choice off and on again below.
  await context.addInitScript(() => {
    // This reader has met their Familiar already; its first-meeting welcome has its own tests.
    if (!localStorage.getItem('novelexpanded-reader-profile')) localStorage.setItem('novelexpanded-reader-profile', JSON.stringify({ familiarInHeader: true, familiarWelcomed: true }));
  });
  const page = await context.newPage();
  const problems = [];
  const counts = { chapters: 0, memory: 0, blueprints: 0, chaptersWithToken: 0, rewrites: [], fixes: [], looks: [], tags: [], covers: [], pictures: [] };
  let releaseFirstChapter;
  const firstChapterReady = new Promise(resolve => { releaseFirstChapter = resolve; });
  page.on('pageerror', error => problems.push(`page error: ${error.message}`));
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/\.[cm]?[jt]sx?$/.test(path) && FORBIDDEN_MODULE.test(path) && !SHARED_READER_CONTRACTS.test(path)) problems.push(`module request: ${path}`);
  });
  // Every SEIHouse audio file is answered with silence; what was asked for is kept, in order.
  const audioAsked = [];
  await context.route('https://media.seihouse.org/**', async route => {
    const url = route.request().url();
    const path = new URL(url).pathname;
    // The Library emblem is an image there too: fetched for real when the network allows, so the pictures show it.
    if (/\.(?:jpe?g|png|webp|svg)$/i.test(path)) {
      try {
        const response = await fetch(url);
        await route.fulfill({ status: response.status, contentType: response.headers.get('content-type') ?? 'image/jpeg', body: Buffer.from(await response.arrayBuffer()) });
      } catch {
        await route.fulfill({ status: 404, body: '' });
      }
      return;
    }
    if (!path.startsWith('/SEN/AUDIO/')) return route.continue();
    audioAsked.push(path);
    await route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' }, body: SILENCE });
  });
  const pieces = () => audioAsked.filter(path => SOUNDSCAPE_PATH.test(path));
  /** Waits until the music asks for a piece of this mood, after the given number of audio requests. */
  const musicOf = async (mood, after = 0) => {
    const wanted = piecesOf(mood);
    for (let tries = 0; tries < 60; tries += 1) {
      const asked = audioAsked.slice(after).filter(path => SOUNDSCAPE_PATH.test(path));
      if (asked.some(path => wanted.has(path))) return asked.filter(path => wanted.has(path));
      await page.waitForTimeout(100);
    }
    throw new Error(`The music should play a ${mood} piece, asked for ${JSON.stringify(audioAsked.slice(after))}.`);
  };
  await context.route('**/api/generate-blueprint', async route => {
    counts.blueprints += 1;
    const authorized = route.request().headers().authorization === `Bearer ${TOKEN}`;
    await route.fulfill(authorized
      ? { status: 200, contentType: 'application/json', body: JSON.stringify(sample.blueprint) }
      : { status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'A valid Development Story Seed access token is required.' }) });
  });
  // The cover server returns either cover art or a Codex picture after a short delay.
  await context.route('**/api/story-cover', async route => {
    const request = route.request();
    // A Codex card's picture rides the cover route; it carries the card.
    const body = request.postDataJSON();
    if (!body.card) {
      check(body.story.characters?.[0]?.role === 'protagonist', 'A cover must attach the protagonist first.');
      check(body.story.characters[0].image.data.length > 0, 'A cover must carry actual image bytes.');
      check(body.story.characters[1]?.name === 'Junior Sister Han', 'The cover must attach the selected second character.');
    }
    (body.card ? counts.pictures : counts.covers).push({ body, token: request.headers().authorization === `Bearer ${TOKEN}` });
    await new Promise(resolve => setTimeout(resolve, 1500));
    const model = body.model ?? (body.card ? 'minimax/MiniMax-H3-Image' : 'openai/gpt-image-2.6-flare');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ image: COVER.toString('base64'), mimeType: 'image/jpeg', model }) });
  });
  await context.route('**/api/harness-generation', async route => {
    const request = route.request();
    if (request.method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ provider: 'gemini', configured: true, models: [{ id: 'fixture', label: 'Fixture' }], defaultModel: 'fixture' }) });
      return;
    }
    const body = request.postDataJSON();
    if (body.operation === 'plan-arc') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rawProviderResponse: JSON.stringify({ plan: { goals: [{ text: 'Reach the gate.', chapters: 30 }] }, lookahead: [], destinedEnding: 'Mara reclaims her name.' }), providerReceipt: receipt }) });
      return;
    }
    // The Holdings fixer's one small call after a chapter: it settles the key gained twice.
    if (body.operation === 'fix-holdings') {
      counts.fixes.push({ cases: body.cases, token: request.headers().authorization === `Bearer ${TOKEN}` });
      const fixes = body.cases.map(entry => (entry.tags?.includes('gained: MC | Bell Key')
        ? { case: entry.id, outcome: 'record', tags: '[[has: MC | Bell Key]]', reason: 'She already had it.' }
        : { case: entry.id, outcome: 'fine', reason: 'Nothing to change.' }));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rawProviderResponse: JSON.stringify({ fixes }), providerReceipt: receipt }) });
      return;
    }
    // The look writer's one small call, only when something needs one entry's full look: it writes it down from that entry's passages.
    if (body.operation === 'describe-looks') {
      counts.looks.push({ subjects: body.subjects, token: request.headers().authorization === `Bearer ${TOKEN}` });
      const looks = body.subjects.map(subject => ({ id: subject.id, summary: `${subject.name}, as the drowned city first saw them.`, traits: subject.entity === 'thing' ? { material: 'old bronze' } : { hair: 'salt-white' } }));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rawProviderResponse: JSON.stringify({ looks }), providerReceipt: receipt }) });
      return;
    }
    // The tagger's one call per chapter, after the chapter is written: it reads the finished prose
    // and writes the app's tags for it as notes in the margin. This stand-in answers the way a good
    // tagger would, a note on the words each tag belongs to, so the Reader, the Codex and the
    // Holdings fixer downstream are reading the tagger's work and nothing else.
    if (body.operation === 'tag-chapter') {
      counts.tags.push({ chapterNumber: body.chapterNumber, subjects: body.subjects, focus: body.focus, token: request.headers().authorization === `Bearer ${TOKEN}` });
      const written = body.paragraphs.some(paragraph => paragraph.startsWith('Mara found the bell key')) ? rewrittenNotes : notes;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rawProviderResponse: JSON.stringify({ notes: written }), providerReceipt: receipt }) });
      return;
    }
    if (!body.immediateChapterRequest) {
      counts.memory += 1;
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Memory is read only on request.' }) });
      return;
    }
    counts.chapters += 1;
    // The token given for the Blueprint rides with chapters too, lifting the visitor limit.
    if (request.headers().authorization === `Bearer ${TOKEN}`) counts.chaptersWithToken += 1;
    if (body.immediateChapterRequest.rewrite) counts.rewrites.push(body.immediateChapterRequest);
    // Chapter 1 now starts in World Info. Hold the fixture until the walk has
    // observed its pending journey, rather than racing screenshots on a busy runner.
    if (counts.chapters === 1) await firstChapterReady;
    else await new Promise(resolve => setTimeout(resolve, 1200));
    const reply = body.immediateChapterRequest.rewrite ? rewritten : chapter;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rawProviderResponse: JSON.stringify(reply), providerReceipt: receipt }) });
  });
  const shot = name => page.screenshot({ path: `${OUTPUT}/${viewport.name}-${name}.png`, fullPage: false });
  const address = () => { const url = new URL(page.url()); return `${url.pathname}${url.search}`; };
  const visibleButton = name => page.getByRole('button', { name }).filter({ visible: true }).first();

  // 1. `/app` lands on the app's empty Home.
  await page.goto(`${BASE}/app`);
  await page.getByTestId('novel-expanded-home').waitFor();
  check(address() === '/app/', `/app should land on /app/, got ${address()}`);
  check((await page.textContent('body')).includes('Your stories appear here'), 'The empty Home should say where stories appear.');
  await shot('1-home-empty');
  // The Library Shell: the app's places (the strip on phones, the Pathways sidebar on laptops), the footer, the note.
  const laptop = viewport.width >= 1024;
  const navigation = () => (laptop ? page.locator('[data-slot="app-shell-sidebar"] nav[aria-label="Library pathways"]')
    : page.locator('nav[aria-label="Library global navigation"]'));
  // Settings sits beside Profile, in the sidebar's footer on laptops.
  const places = (await navigation().getByRole('button').allTextContents()).map(text => text.trim()).filter(text => text !== 'Settings');
  check(JSON.stringify(places) === JSON.stringify(['Home', 'Create', 'Discover', 'Profile']), `The navigation should offer Home, Create, Discover and Profile, got ${JSON.stringify(places)}.`);
  check(await navigation().isVisible(), `The ${laptop ? 'Pathways sidebar' : 'bottom strip'} should show.`);
  if (laptop) check(await page.locator('[data-slot="app-shell-sidebar"]').getByRole('button', { name: 'Settings' }).isVisible(), 'Settings should sit beside Profile in the sidebar.');
  // The music note: floating just above the bottom bar's right end on phones (as the Reader's note floats above its
  // Listen bar), in the header on laptops, and only ever once.
  const musicNote = () => page.locator(laptop ? 'header .header-sound-control button' : '[data-library-sound-slot] .header-sound-control button')
    .filter({ visible: true });
  // Story Seed's creator pins Back / Next above its bar, so there the note floats just above that footer instead.
  const noteInPlace = async (where, above = '.library-global-navigation') => {
    check(await musicNote().count() === 1, `${where} should carry the music note ${laptop ? 'in its header' : 'just above its bottom bar'}.`);
    check(await page.locator('.header-sound-control button').filter({ visible: true }).count() === 1, `${where} should show the music note once.`);
    if (laptop) return;
    const note = await musicNote().boundingBox();
    const bar = await page.locator(above).filter({ visible: true }).boundingBox();
    check(note && bar && note.y + note.height <= bar.y && bar.y - (note.y + note.height) <= 16 && viewport.width - (note.x + note.width) <= 24,
      `${where}'s music note should float just above the bar's right end, got ${JSON.stringify({ note, bar })}.`);
  };
  await noteInPlace('Home');
  check(!(await page.evaluate(slidesSideways)), 'The shell must never scroll sideways.');
  await page.locator('#novel-expanded-main').evaluate(main => main.scrollTo({ top: main.scrollHeight }));
  await page.locator('[data-library-footer]').waitFor();
  const footerWordmark = page.locator('[data-library-footer]').getByRole('img', { name: 'NovelExpanded', exact: true });
  await footerWordmark.waitFor();
  check(await footerWordmark.evaluate(image => image.complete && image.naturalWidth > 0), 'The footer NovelExpanded wordmark should load.');
  check((await page.locator('[data-library-footer] .library-footer-statement').textContent()) === 'An Experience by SEIHouse',
    'The footer should carry the SEIHouse experience credit.');
  await shot('1b-home-footer');
  await page.locator('#novel-expanded-main').evaluate(main => main.scrollTo({ top: 0 }));

  // 2. Create, from a banked Story Seed, asks for the token before its Blueprint.
  await page.evaluate(record => localStorage.setItem('novelexpanded-story-seeds-v1', JSON.stringify([record])), sample.record);
  await visibleButton('Create A World').click();
  await page.getByTestId('novel-expanded-create').waitFor();
  await noteInPlace('Story Seed', '[data-seed-creator-footer]');
  // The app's theme songs start with the first tap, with no model.
  await musicOf('menu');
  check(pieces().every(path => piecesOf('menu').has(path)), `The app's menu music should use its theme songs, got ${JSON.stringify(pieces())}.`);
  check(address() === '/app/?page=create&seed=new', `Create A World should open a new Story Seed, got ${address()}`);
  // Story Settings in Create: Story Seed's Settings holds the language and Reading Mode, then the media the
  // story will start with; Plugins holds its Writer CAPA skill slots.
  const seedUtility = async name => {
    const more = page.getByRole('button', { name: 'Sections', exact: true });
    if (await more.isVisible()) await more.click();
    await visibleButton(name).click();
  };
  await seedUtility(/^Plugins$/);
  const createPlugins = page.getByTestId('create-story-plugins').filter({ visible: true }).first();
  await createPlugins.waitFor();
  check(await createPlugins.locator('#harness-skill-author').count() === 1, 'Create\'s Plugins should offer the Author skill slot.');
  check(!(await page.evaluate(slidesSideways)), 'Create\'s Plugins must never scroll sideways.');
  await page.waitForTimeout(400);
  await shot('2a-create-story-plugins');
  await page.keyboard.press('Escape');
  await createPlugins.waitFor({ state: 'hidden' });
  await seedUtility(/^Settings$/);
  const createSettings = page.getByTestId('create-story-settings').filter({ visible: true }).first();
  await createSettings.waitFor();
  check((await createSettings.innerText()).includes('The Library’s own Sound Cues'), 'Create\'s Story Settings should show the Library\'s own sounds.');
  check(!(await page.evaluate(slidesSideways)), 'Create\'s Settings must never scroll sideways.');
  await page.waitForTimeout(400);
  await shot('2b-create-story-settings');
  await page.keyboard.press('Escape');
  await createSettings.waitFor({ state: 'hidden' });
  await seedUtility(/^Story Bank$/);
  await visibleButton(/^Use Seed$/).click();
  await visibleButton(/^Refine Details$/).click();
  // Every Create step scrolls up and down only, never sideways, as an app does.
  for (const step of ['origin', 'world', 'arc']) {
    await page.locator(`[data-seed-creator-strip] button[data-step="${step}"]`).click();
    await page.waitForTimeout(300);
    check(!(await page.evaluate(slidesSideways)), `Create's ${step} step must never scroll sideways.`);
  }
  // Create's one Create button sits on the creator's last step.
  await page.locator('[data-seed-creator-strip] button[data-step="manifest"]').click();
  await page.getByRole('button', { name: /^Create World Blueprint/ }).and(page.locator(':enabled')).filter({ visible: true }).first().click();
  const sheet = page.getByTestId('access-token-sheet');
  await sheet.waitFor();
  check(counts.blueprints === 0, 'No Blueprint request should leave before the token is given.');
  // Let the sheet finish opening before the picture.
  await page.waitForTimeout(600);
  await shot('2-token-sheet');
  await sheet.locator('input[type="password"]').fill(TOKEN);
  await sheet.getByRole('button', { name: 'Continue' }).click();

  // 3. The Blueprint, then Create Story, then Story View and Start Story under the veil.
  await visibleButton(/^Create Story/).waitFor();
  check(!(await page.evaluate(slidesSideways)), 'The Blueprint must never scroll sideways.');
  check(counts.blueprints === 1, `One Blueprint request expected, saw ${counts.blueprints}.`);
  // The Blueprint's pages: Story, Cast, World and Arcs. Arc 1 and the story's length are on Arcs.
  await page.getByRole('tab', { name: 'Arcs' }).click();
  // Arc 1 and the story's length, nothing about later arcs; the look-ahead stays the planner's.
  const arcGoals = page.getByTestId('blueprint-arc-goals').filter({ visible: true }).first();
  await arcGoals.waitFor();
  const arcText = await arcGoals.textContent();
  check(arcText.includes('Arc 1') && !/Arc [2-9]/.test(arcText), `The Blueprint should show Arc 1 only, got: ${arcText}`);
  check(await page.getByTestId('blueprint-story-length').filter({ visible: true }).count() === 1, 'The Blueprint should show the story length.');
  // Every page's text, as each one shows it, plus the cast's names on their portraits.
  const pageTexts = [];
  for (const tab of ['Story', 'Cast', 'World', 'Arcs']) {
    await page.getByRole('tab', { name: tab }).click();
    pageTexts.push(await page.evaluate(() => document.body.innerText));
  }
  const screenText = await page.evaluate(texts => [...texts,
    ...[...document.querySelectorAll('[data-testid="blueprint-cast"] [role="group"] button')].map(button => button.getAttribute('aria-label') ?? ''),
    ...[...document.querySelectorAll('input, textarea')].map(field => field.value)].join('\n'), pageTexts);
  check(!screenText.includes('LOOKAHEAD_HIDDEN'), 'The look-ahead must never appear on screen.');
  // Blank slots are filled; what the creator wrote is unchanged.
  for (const filled of ['Cannot trust anyone who has not died beside him', 'Junior Sister Han', 'Deep Sea Alliance', 'Rebuilds his meridians from the scars of failed timelines']) {
    check(screenText.includes(filled), `The Blueprint should fill a blank Seed slot with “${filled}”.`);
  }
  check(screenText.includes('Born as the son of a fallen patriarch'), "The creator's own Biography must stay.");
  check(!screenText.includes('A laborer in the outer quarry'), "The model's Biography must not replace the creator's.");
  await page.getByRole('tab', { name: 'Cast', exact: true }).click();
  await shot('3-blueprint-before-portrait');
  await page.getByRole('button', { name: /^Manifest .+ portrait$/ }).click();
  await page.getByRole('button', { name: /^Manifest .+ portrait$/ }).filter({ hasText: 'Manifest again' }).waitFor();
  check(counts.pictures.length === 1, 'Blueprint manifestation should make exactly one portrait.');
  await page.getByRole('button', { name: 'Junior Sister Han', exact: true }).click();
  await page.getByRole('button', { name: 'Manifest Junior Sister Han portrait' }).click();
  await page.getByRole('button', { name: 'Manifest Junior Sister Han portrait' }).filter({ hasText: 'Manifest again' }).waitFor();
  await page.getByRole('button', { name: 'Ye Chen, main character', exact: true }).click();
  await shot('3-blueprint-portrait');
  await shot('3-blueprint');
  // Create Story keeps the new book in Create: its World Info opens first, its creator's; Start Story
  // opens the creator's Reader, which writes Chapter 1 under the veil.
  await visibleButton(/^Create Story/).click();
  await page.getByTestId('harness-world-info').waitFor();
  const infoAddress = address();
  check(/^\/app\/\?page=create&world=[^&]+&info=1$/.test(infoAddress), `Create Story should open the book's World Info in Create, got ${infoAddress}`);
  const storyId = new URLSearchParams(infoAddress.split('?')[1]).get('world');
  const worldAddress = `/app/?page=create&world=${storyId}`;
  const storyAddress = `/app/?story=${storyId}`;
  check(await page.locator('[data-testid="novel-expanded-shell"] [data-testid="harness-world-info"]').count() === 1, 'World Info should sit in the Library Shell.');
  await shot('4-story-view');
  // The creator's World Info has the Blueprint row above Portal; it opens the creator's Blueprint, and Back returns here.
  const creatorTools = await page.locator('.world-card-info-tools .world-card-info-tool-title').allTextContents();
  check(creatorTools[0] === 'Blueprint' && creatorTools[1] === 'Portal', `The creator's World Info should offer Blueprint above Portal, got ${JSON.stringify(creatorTools)}`);
  await page.getByTestId('world-info-blueprint').evaluate(row => row.scrollIntoView({ block: 'center' }));
  await shot('4-story-view-blueprint-row');
  await page.getByTestId('world-info-blueprint').click();
  await page.getByTestId('harness-story-blueprint').waitFor();
  check(address() === `${worldAddress}&blueprint=1`, `The Blueprint row should open the creator's Blueprint, got ${address()}`);
  await page.goBack();
  await page.getByTestId('harness-world-info').waitFor();
  await page.locator('[data-world-info-chapters="action"]').click();
  await page.locator('[data-testid="generation-overlay"][data-familiar-id="quill"] [aria-label="Quill, Waving"]').waitFor();
  check(address() === `${worldAddress}&read=1`, `Start Story should open the creator's Reader, got ${address()}`);
  check(await page.getByTestId('novel-expanded-shell').count() === 0, 'The Reader must stay outside the Library Shell.');
  const veil = page.getByTestId('generation-overlay');
  const familiarStyle = await veil.evaluate(element => {
    const style = getComputedStyle(element);
    const ring = element.querySelector('[data-celestial-foreground] > .z-0 > svg circle');
    return { accent: style.getPropertyValue('--veil-accent').trim(), ring: ring && getComputedStyle(ring).stroke,
      artwork: element.querySelector('.familiar-sprite-atlas')?.getAttribute('src') };
  });
  check(familiarStyle.accent === '#2589ff' && familiarStyle.ring === 'rgb(37, 137, 255)', `Quill's veil and chamber should share its Lightning palette: ${JSON.stringify(familiarStyle)}`);
  check(familiarStyle.artwork === '/familiars/quill/spritesheet.webp', 'The veil should use Quill’s supplied animation atlas.');
  const startProgress = Number(await veil.getAttribute('data-journey-progress'));
  const travelerX = () => veil.locator('svg[aria-label^="Generation"] > g').last().evaluate(element =>
    new DOMMatrix(getComputedStyle(element).transform).m41);
  const startX = await travelerX();
  await page.waitForFunction(start => {
    const veil = document.querySelector('[data-testid="generation-overlay"]');
    const progress = Number(veil?.getAttribute('data-journey-progress'));
    return progress > start && progress < 1;
  }, startProgress);
  check(!(await veil.textContent()).match(/\d+%/), 'A whole-response writer must not show an invented percentage.');
  await shot('5-veil');
  releaseFirstChapter();
  await page.waitForFunction(() => document.querySelector('[data-testid="generation-overlay"]')?.getAttribute('data-journey-progress') === '1');
  check(await veil.isVisible(), 'The veil should remain while the traveler arrives.');
  // Observe the actual SVG arrival, rather than sleeping through it on a busy runner.
  // The shared UI stops the traveler just before the gate (95% of the path).
  await page.waitForFunction(() => {
    const veil = document.querySelector('[data-testid="generation-overlay"]');
    const svg = veil?.querySelector('svg[aria-label="Generation complete"]');
    const traveler = svg?.lastElementChild;
    const gate = traveler?.previousElementSibling;
    if (!traveler || !gate) return false;
    const x = new DOMMatrix(getComputedStyle(traveler).transform).m41;
    const gateX = new DOMMatrix(getComputedStyle(gate).transform).m41;
    if (x < gateX - 20) return false;
    window.__veilArrival = { x, opacity: Number(getComputedStyle(veil).opacity) };
    return true;
  });
  const arrival = await page.evaluate(() => window.__veilArrival);
  check(arrival.x > startX + 250, `The traveler should reach the destination before closing (${startX} → ${arrival.x}).`);
  check(arrival.opacity >= 0.95, `The veil should not fade until the traveler has arrived, got opacity ${arrival.opacity}.`);
  await shot('5b-veil-arrived');
  await page.locator('[data-chapter-number="1"]').waitFor({ timeout: 20_000 });
  await page.locator('[data-chapter-number="1"] [data-action-type="world-cue"][data-sound]').first().waitFor();
  await veil.waitFor({ state: 'hidden', timeout: 10_000 });
  await shot('6-chapter-1');
  check(counts.chapters === 1, `One chapter request expected, saw ${counts.chapters}.`);
  // The chapter's own scene, as its writer chose it: fighting music and the battlefield.
  await musicOf('fighting');
  for (let tries = 0; tries < 40 && !audioAsked.includes(BATTLEFIELD); tries += 1) await page.waitForTimeout(100);
  check(audioAsked.includes(BATTLEFIELD), `The chapter's atmosphere should be Ancient Battlefield 1, asked for ${JSON.stringify(audioAsked)}.`);

  // 3b. Listen: three voices, the spoken sentence lit, Pause and Resume, Reader Settings → Narration.
  const spoken = () => page.evaluate(() => window.__spoken.map(line => ({ ...line })));
  const lastSpoken = async () => (await spoken()).at(-1);
  // Ends the line being spoken, then waits for the player to speak its next one. The player leaves a gap of its own
  // between lines, so a fixed wait can end first; the next line would then be ended before the walk had seen it.
  const finishLine = async () => {
    const before = await page.evaluate(() => { const count = window.__spoken.length; window.__finishLine(); return count; });
    await page.waitForFunction(count => window.__spoken.length > count, before, { timeout: 2_000 }).catch(() => undefined);
    await page.waitForTimeout(60);
  };
  await page.evaluate(() => { window.__speechHold = true; });
  check(!(await page.textContent('body')).includes('[['), 'No tag may reach the page.');
  await visibleButton(/^Listen$/).click();
  await page.locator('h1[data-speaking]').waitFor();
  check(JSON.stringify(await lastSpoken()) === JSON.stringify({ text: 'Chapter 1. Low Tide', voice: 'Daniel', lang: 'en-GB', rate: 1 }),
    `Listen should read the title in Daniel's voice, got ${JSON.stringify(await lastSpoken())}.`);
  await finishLine();
  check(await page.locator('[data-overlay-id="read-aloud"]').count() > 0, 'The sentence being read should be lit.');
  for (let guard = 0; guard < 10 && !(await lastSpoken()).text.startsWith('“Ring'); guard += 1) await finishLine();
  const protagonist = await lastSpoken();
  check(protagonist.text === '“Ring the bells,”' && protagonist.voice === 'Rishi', `The main character's line should use the Protagonist voice (Rishi), got ${JSON.stringify(protagonist)}.`);
  check((await page.getByTestId('read-aloud-speaker').textContent()) === 'Ye Chen', 'The player should name who is speaking.');
  await shot('6b-listening');
  // Scrolled away from the spoken sentence, Back to narration floats in the audio note's glass.
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight }));
  const backToNarration = page.getByTestId('back-to-narration-float').getByRole('button', { name: 'Back to narration' });
  if (await backToNarration.waitFor({ timeout: 3_000 }).then(() => true, () => false)) {
    const surface = await backToNarration.evaluate(button => getComputedStyle(button).backgroundImage);
    check(surface.includes('gradient'), `Back to narration should wear the note's glass, got ${surface}.`);
    await shot('6b-back-to-narration');
    await backToNarration.click();
    await page.waitForTimeout(400);
  }
  for (let guard = 0; guard < 6 && !(await lastSpoken()).text.startsWith('“They'); guard += 1) await finishLine();
  const side = await lastSpoken();
  check(side.text === '“They are drowned,”' && side.voice === 'Samantha', `Someone else's line should use the Side voice (Samantha), got ${JSON.stringify(side)}.`);
  await visibleButton('Pause').click();
  check(await page.getByTestId('read-aloud-player').getAttribute('data-status') === 'paused', 'Pause should pause.');
  await visibleButton('Resume').click();
  await page.waitForTimeout(60);
  check((await lastSpoken()).text === '“They are drowned,”', 'Resume should read the same line again from its start.');
  // The ghost note: the soundtrack's one control in the Reader, sitting above the bottom bar.
  const note = page.getByTestId('story-audio-note').getByRole('button', { name: /story audio/ });
  await note.waitFor();
  const noteBox = await note.boundingBox();
  const barBox = await page.getByTestId('reader-bottom-bar').boundingBox();
  check(noteBox && barBox && noteBox.y + noteBox.height <= barBox.y + 1 && noteBox.x + noteBox.width <= viewport.width,
    `The note should sit above the bottom bar, inside the screen (${JSON.stringify({ noteBox, barBox })}).`);
  // A tap mutes the whole soundtrack, and the reader's mix is kept on the device.
  await note.click();
  // The mixer saves a moment after the last change (and at once when the page is hidden).
  await page.waitForTimeout(450);
  const mutedMix = JSON.parse(await page.evaluate(() => localStorage.getItem('novelexpanded-reader-audio-mixer')) ?? '{}');
  check(mutedMix.masterEnabled === true && mutedMix.masterMuted === true, `A tap should mute without disabling Master or hiding the note, got ${JSON.stringify(mutedMix)}.`);
  check(await page.getByTestId('story-audio-note').getByRole('button', { name: 'Unmute story audio' }).count() === 1, 'The muted note should offer to unmute.');
  await page.getByTestId('story-audio-note').getByRole('button', { name: 'Unmute story audio' }).click();
  // Hold/right-click opens the quick Master fader; zero keeps the icon and unmute restores volume.
  await page.getByTestId('story-audio-note').getByRole('button').click({ button: 'right' });
  const quickMaster = page.getByRole('slider', { name: 'Quick master volume', exact: true });
  await quickMaster.waitFor();
  await quickMaster.press('Home');
  for (let step = 0; step < 37; step++) await quickMaster.press('ArrowUp');
  check(await quickMaster.inputValue() === '37', 'The quick Master fader should set 37%.');
  await quickMaster.press('Home');
  check(await page.getByTestId('story-audio-note').getByRole('button', { name: 'Unmute story audio' }).count() === 1, 'Zero must leave the note available.');
  await page.getByTestId('story-audio-note').getByRole('button', { name: 'Unmute story audio' }).click();
  check(await quickMaster.inputValue() === '37', 'Unmute should restore the last nonzero Master level.');
  await quickMaster.press('Escape');
  await visibleButton('Reader Settings').click();
  const settings = page.getByRole('dialog', { name: 'Reader Settings' });
  await settings.waitFor();
  check(JSON.stringify(await settings.getByRole('tab').allTextContents()) === '["Text","Highlights","Audio","Narration"]', 'Reader Settings should offer Text, Highlights, Audio, and Narration categories.');
  await settings.getByRole('tab', { name: 'Audio', exact: true }).click();
  const audio = settings.getByTestId('reader-settings-audio');
  await audio.locator('.sap-reader-mixer').waitFor();
  check(await audio.getByRole('switch').count() > 0 && await audio.getByRole('slider').count() > 0, 'Audio should show the approved switches and sliders.');
  const settingsMaster = audio.getByRole('slider', { name: 'Master volume', exact: true });
  check(await settingsMaster.inputValue() === '37', 'Settings should reflect the quick Master fader.');
  await settingsMaster.press('Home');
  for (let step = 0; step < 62; step++) await settingsMaster.press('ArrowRight');
  await audio.getByRole('switch', { name: 'Master', exact: true }).press('Space');
  await page.getByTestId('story-audio-note').getByRole('button').waitFor({ state: 'hidden' });
  check(await page.getByTestId('story-audio-note').getByRole('button').count() === 0, 'Only Settings Master off hides the note.');
  await audio.getByRole('switch', { name: 'Master', exact: true }).press('Space');
  await page.getByTestId('story-audio-note').getByRole('button').waitFor();
  await visibleButton('Close Reader Settings').click();
  await page.getByTestId('story-audio-note').getByRole('button').click({ button: 'right' });
  await quickMaster.waitFor();
  check(await quickMaster.inputValue() === '62', 'The quick Master fader should reflect Settings changes.');
  await quickMaster.press('Escape');
  await visibleButton('Reader Settings').click();
  await settings.waitFor();
  await settings.getByRole('tab', { name: 'Audio', exact: true }).click();
  await audio.locator('.sap-reader-mixer').waitFor();
  check(await audio.getByText('Atmosphere', { exact: true }).count() > 0, 'Audio should offer the Atmosphere layer.');
  check(await audio.getByText('Soundscapes', { exact: true }).count() > 0, 'Audio should offer the Soundscapes layer.');
  // Scene: Automatic until the reader keeps a piece of their own, on this device.
  const scene = audio.getByTestId('reader-soundtrack-choice');
  check(await scene.locator('#reader-soundtrack-piece').inputValue() === 'automatic' && await scene.locator('#reader-soundtrack-atmosphere').inputValue() === 'automatic',
    'Scene should start on Automatic.');
  const lament = SOUNDSCAPES.find(piece => piece.mood === 'sad');
  const beforeChoice = audioAsked.length;
  await scene.locator('#reader-soundtrack-piece').selectOption(lament.id);
  const choice = JSON.parse(await page.evaluate(() => localStorage.getItem('novelexpanded-reader-soundtrack-choice')) ?? '{}');
  check(choice.soundscape?.pieceId === lament.id, `The reader's own piece should be kept on the device, got ${JSON.stringify(choice)}.`);
  for (let tries = 0; tries < 40 && !audioAsked.slice(beforeChoice).includes(new URL(lament.url).pathname); tries += 1) await page.waitForTimeout(100);
  check(audioAsked.slice(beforeChoice).includes(new URL(lament.url).pathname), 'The reader\'s own piece should play at once.');
  await scene.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await shot('6c-reader-scene');
  await scene.locator('#reader-soundtrack-piece').selectOption('automatic');
  check(!(await page.evaluate(slidesSideways)), 'Reader Settings must not scroll sideways.');
  await page.waitForTimeout(300);
  await shot('6c-reader-audio');
  // Text: SEIHouse Sans for the chapter and SEIHouse Display for its title, from the font repo; the reader's choices kept on the device.
  const prose = page.locator('[data-chapter-number="1"]');
  const proseFont = () => prose.evaluate(element => ({ family: getComputedStyle(element).fontFamily, size: getComputedStyle(element).fontSize,
    title: getComputedStyle(element.querySelector('h1')).fontFamily }));
  await page.evaluate(() => document.fonts.ready);
  const before = await proseFont();
  check(before.family.startsWith('"SEIHouse Sans"') && before.size === '17.2px' && before.title.startsWith('"SEIHouse Display Ink"'),
    `The chapter should read in SEIHouse Sans at 17.2px under a Display Ink title, got ${JSON.stringify(before)}.`);
  check(await page.evaluate(() => document.fonts.check('17px "SEIHouse Sans"') && [...document.fonts].some(face => face.family.replaceAll('"', '') === 'SEIHouse Sans' && face.status === 'loaded')),
    'SEIHouse Sans should load from the app.');
  const text = settings.getByTestId('reader-settings-text');
  await settings.getByRole('tab', { name: 'Text', exact: true }).click();
  await text.scrollIntoViewIfNeeded();
  await text.locator('label').filter({ has: page.locator('input[name="reader-text-size"][value="larger"]') }).click();
  await text.locator('label').filter({ has: page.locator('input[name="reader-title-font"][value="seihouse-display-edge"]') }).click();
  const after = await proseFont();
  check(after.size === '20px' && after.title.startsWith('"SEIHouse Display Edge"'), `Larger text and the Edge title should apply at once, got ${JSON.stringify(after)}.`);
  const kept = JSON.parse(await page.evaluate(() => localStorage.getItem('novelexpanded-reader-text-settings')) ?? '{}');
  check(kept.size === 'larger' && kept.titleFont === 'seihouse-display-edge', `The text settings should be kept on the device, got ${JSON.stringify(kept)}.`);
  check(!(await page.evaluate(slidesSideways)), 'Reader Settings → Text must not scroll sideways.');
  await shot('6c-reader-text');
  await text.getByRole('button', { name: 'Reset text' }).click();
  await settings.getByRole('tab', { name: 'Narration', exact: true }).click();
  await settings.getByTestId('reader-settings-narration').scrollIntoViewIfNeeded();
  check(await settings.locator('select[data-voice-role]').count() === 3, 'Narration should offer three voices.');
  await settings.locator('label').filter({ hasText: '1.25×' }).click();
  const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('novelexpanded-reader-read-aloud')) ?? '{}');
  check(saved.rate === 1.25, `The speed should be kept on the device, got ${JSON.stringify(saved)}.`);
  await shot('6c-reader-narration');
  await settings.getByRole('button', { name: 'Close Reader Settings' }).click();
  await visibleButton('Pause').click();
  check(await visibleButton('Resume').isVisible(), 'The main playback button should offer Resume after Pause.');
  check(await visibleButton('Stop').count() === 0, 'Playback should have no separate Stop button.');
  // The bar never covers the chapter's own controls, and the page never scrolls sideways.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(100);
  // A panel closed just before slides the frame back to full width; measure once it has.
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.reader-frame')).paddingRight === '0px', null, { timeout: 2000 }).catch(() => undefined);
  const layout = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="reader-bottom-bar"]').getBoundingClientRect();
    const codex = document.querySelector('[data-testid="reader-codex-button"]').getBoundingClientRect();
    return {
      end: document.querySelector('[data-testid="reader-chapter-end"]').getBoundingClientRect().bottom,
      bar: bar.top, barCenter: bar.left + bar.width / 2, codexCenter: codex.left + codex.width / 2,
      wide: document.documentElement.scrollWidth > window.innerWidth,
      // The frame fills the screen: both bars run edge to edge, and match in height.
      barWidth: bar.width, top: document.querySelector('[data-testid="reader-top-bar"]').getBoundingClientRect().width,
      // The frame spans the page (less any scrollbar the browser draws beside it).
      frame: document.querySelector('.reader-frame').getBoundingClientRect().width, page: window.innerWidth,
      heights: ['reader-top-bar', 'reader-bottom-bar'].map(id => document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect().height),
    };
  });
  check(layout.frame >= layout.page - 24 && layout.barWidth >= layout.frame - 1 && layout.top >= layout.frame - 1,
    `Both Reader bars should run edge to edge (${JSON.stringify(layout)}).`);
  check(Math.abs(layout.heights[0] - layout.heights[1]) <= 2, `The Reader's top and bottom bars should match in height (${JSON.stringify(layout)}).`);
  check(layout.end <= layout.bar + 1, `The bottom bar should not cover the chapter's end (${JSON.stringify(layout)}).`);
  check(Math.abs(layout.codexCenter - layout.barCenter) <= 2, `Codex should sit in the middle of the bottom bar (${JSON.stringify(layout)}).`);
  check(!layout.wide, 'The Reader must not scroll sideways.');
  // Downward reading clears the top bar; a small upward scroll brings the controls back.
  // Start from the top: on a wide screen the Reader can already rest at the bottom,
  // and scrolling to where it already is reads no movement.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(220);
  check(await page.getByTestId('reader-top-bar').getAttribute('data-scroll-hidden') === 'true', 'The top bar should clear the page on downward scroll.');
  const noteAlignment = await page.evaluate(() => {
    const note = document.querySelector('[data-testid="story-audio-note"] button').getBoundingClientRect();
    const slot = document.querySelector('[data-testid="reader-create-slot"]').getBoundingClientRect();
    return Math.abs((note.left + note.width / 2) - (slot.left + slot.width / 2));
  });
  check(noteAlignment <= 1, 'The audio note should be centered above the bottom bar\'s right end.');
  await page.evaluate(() => window.scrollBy(0, -40));
  await page.waitForTimeout(220);
  check(await page.getByTestId('reader-top-bar').getAttribute('data-scroll-hidden') === 'false', 'The top bar should return on upward scroll.');
  // The returned top bar fits in one row; the prose keeps about 60 characters a line.
  // Measure once its 180 ms slide has finished; a loaded runner can still be mid-slide at 220 ms.
  await page.waitForFunction(() => Math.abs(document.querySelector('[data-testid="reader-top-bar"]').getBoundingClientRect().top) <= 1,
    null, { timeout: 2000 }).catch(() => undefined);
  const frame = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="reader-top-bar"]').getBoundingClientRect();
    const article = document.querySelector('[data-chapter-number]');
    return { barTop: bar.top, barHeight: bar.height, title: document.querySelector('[data-testid="reader-story-title"]').getBoundingClientRect().width,
      measure: article.getBoundingClientRect().width / parseFloat(getComputedStyle(article).fontSize) };
  });
  check(Math.abs(frame.barTop) <= 1 && frame.barHeight <= 80, `The returned top bar should fit at the top in one row (${JSON.stringify(frame)}).`);
  check(frame.title >= 80, `The story title should keep room in the top bar (${JSON.stringify(frame)}).`);
  // About 60 characters a line, up to about 66 on a wide screen.
  check(frame.measure <= 39, `The prose should keep a reading measure of 60 to 66 characters (${JSON.stringify(frame)}).`);
  check(await visibleButton('Fate and Create').isVisible() && await visibleButton('Reader Settings').isVisible() && await visibleButton('Open Codex').isVisible(),
    'Fate, the Codex and Reader Settings should be reachable at the chapter\'s end.');
  check(await page.getByTestId('reader-top-bar').getByTestId('reader-companion').getByRole('button', { name: /actions$/ }).isVisible(),
    'The Familiar\'s recall should sit in the Reader\'s top bar beside Reader Settings.');
  await shot('6c-reader-end');

  // The app-wide Familiar uses the same Fate command and confirmation on phones and laptops.
  const recallHelper = page.getByTestId('reader-top-bar').getByRole('button', { name: /actions$/ });
  await recallHelper.click();
  await page.getByRole('button', { name: 'Talk to Familiar', exact: true }).click();
  const helper = page.getByRole('dialog', { name: 'Familiar', exact: true });
  check(await helper.getAttribute('aria-modal') === 'false', 'The helper should leave the reading surface available.');
  const helperBox = await helper.boundingBox();
  const controlsBox = await page.getByTestId('reader-controls-row').boundingBox();
  check(helperBox.y >= 0 && helperBox.y + helperBox.height <= controlsBox.y, 'The helper must fit above the Reader controls.');
  await helper.getByRole('button', { name: 'Conflict', exact: true }).click();
  check((await helper.textContent()).includes(chapter.nextConflict), 'The Familiar should review the same writer suggestion as Fate.');
  await helper.getByRole('button', { name: 'Confirm', exact: true }).click();
  await helper.getByRole('status').filter({ hasText: 'Path saved for Chapter 2.' }).waitFor();
  await shot('6c-familiar-saved');
  await helper.getByRole('button', { name: 'Custom', exact: true }).click();
  await helper.getByRole('textbox', { name: 'Type to your Familiar' }).fill('Custom: This cancelled direction must not replace Conflict.');
  await helper.getByRole('button', { name: 'Send', exact: true }).click();
  await helper.getByRole('button', { name: 'Cancel', exact: true }).click();
  await helper.waitFor({ state: 'hidden' });
  check(await recallHelper.evaluate(element => document.activeElement === element), 'Closing the helper should return focus to the Familiar.');

  // 3c. Fate is a panel: the chapter stays on the page, readable beside (laptop) or above (phone) it.
  if (viewport.width < 640) {
    const targets = await page.getByTestId('reader-controls-row').getByRole('button').evaluateAll(buttons => buttons.map(button => {
      const rect = button.getBoundingClientRect();
      return { name: button.getAttribute('aria-label'), width: rect.width, height: rect.height };
    }));
    check(targets.every(target => target.width >= 43.5 && target.height >= 43.5), `Compact Reader controls need comfortable targets: ${JSON.stringify(targets)}.`);
    const readingPosition = await page.evaluate(() => window.scrollY);
    const playbackTarget = await visibleButton('Playback controls').boundingBox();
    check(playbackTarget, 'The playback trigger should be on screen.');
    // A direct pointer click avoids the test driver's automatic scroll-into-view.
    await page.mouse.click(playbackTarget.x + playbackTarget.width / 2, playbackTarget.y + playbackTarget.height / 2);
    const playbackStrip = page.getByRole('dialog', { name: 'Playback', exact: true });
    await playbackStrip.waitFor();
    check(Math.abs(await page.evaluate(() => window.scrollY) - readingPosition) <= 1, 'Opening playback must keep the reading position.');
    check((await playbackStrip.boundingBox()).height <= 60, 'Playback should occupy only one compact row.');
    check(await visibleButton('Narration speed: 1.5').count() === 0, 'Speed choices should stay hidden until requested.');
    await shot('6c-reader-playback-strip');
    await visibleButton('Playback controls').press('Escape');
    await playbackStrip.waitFor({ state: 'hidden' });
    await visibleButton('Chapter controls').click();
    check((await page.getByRole('dialog', { name: 'Chapters', exact: true }).boundingBox()).height <= 60, 'Chapter controls should occupy only one compact row.');
  }
  check(await page.getByTestId('reader-top-bar').getByTestId('reader-chapter-menu').count() === 0, 'Chapter selection belongs in the bottom controls.');
  await visibleButton('Select chapter: Chapter 1').click();
  const chapterPicker = page.getByTestId('reader-chapter-picker');
  await chapterPicker.waitFor();
  check(await chapterPicker.getByRole('button', { name: 'Chapter 1: Low Tide', exact: true }).getAttribute('aria-current') === 'page', 'The bottom chapter picker should mark the current chapter.');
  await page.keyboard.press('Escape');
  await chapterPicker.waitFor({ state: 'hidden' });
  if (viewport.width < 640) {
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Chapters', exact: true }).waitFor({ state: 'hidden' });
  }
  await visibleButton('Fate and Create').click();
  const actions = page.getByRole('dialog', { name: 'Fate and Create', exact: true });
  check(JSON.stringify(await actions.getByRole('button').allTextContents()) === JSON.stringify(['Fate', 'Create']), 'The shared chooser should contain only Fate and Create labels.');
  await visibleButton('Open Fate').click();
  await page.getByTestId('reader-panel-fate').waitFor();
  check((await page.getByTestId('fate-path-current').textContent()).includes(chapter.nextConflict), 'Fate must retain the confirmed Familiar choice after cancelling a later custom proposal.');
  await page.waitForTimeout(400);
  const beside = () => page.evaluate(() => {
    const panel = document.querySelector('[data-testid="reader-panel-fate"]').getBoundingClientRect();
    const article = document.querySelector('[data-chapter-number]').getBoundingClientRect();
    return { panelLeft: panel.left, panelTop: panel.top, articleRight: article.right, hidden: document.querySelector('[data-testid="harness-reader"]').hidden };
  });
  const open = await beside();
  check(!open.hidden, 'The chapter must stay on the page under the Fate panel.');
  await shot('6d-fate-panel');
  if (laptop) {
    check(open.articleRight <= open.panelLeft + 1, `On a laptop the chapter should sit beside the panel, not under it (${JSON.stringify(open)}).`);
  } else {
    await visibleButton('Show the chapter').click();
    await page.waitForTimeout(400);
    const peek = await beside();
    check(peek.panelTop >= viewport.height * 0.45, `Show the chapter should lower the sheet to half height (${JSON.stringify(peek)}).`);
    await page.mouse.wheel(0, 300);
    check(await page.getByTestId('reader-panel-fate').count() === 1, 'Scrolling the chapter must not close the panel.');
    await shot('6d-fate-peek');
  }
  await page.getByTestId('reader-panel-fate').getByRole('button', { name: 'Back to reading' }).click();

  // 3d. The Codex is a panel over the chapter: the main character's sheet (what they have now,
  // each change linked to its passage) and the record checks. A fact's link moves the chapter
  // behind the Codex to its passage and lights it, with the Codex still open.
  await visibleButton('Open Codex').click();
  const codex = page.getByTestId('reader-panel-codex');
  await codex.getByTestId('codex-character').first().waitFor();
  check(!(await page.evaluate(() => document.querySelector('[data-testid="harness-reader"]').hidden)), 'The chapter must stay on the page under the Codex.');
  check(!(await page.evaluate(slidesSideways)), 'The Codex must not scroll sideways.');
  // Two checks: the closing list's, and the appears tag the tagger gave the key. The key has no card in this
  // world, so that tag is left out and said here (2026-11-11); the key still steps onto the page by Mara's own tag.
  check((await codex.locator('[data-testid="codex-checks"] summary').textContent()).trim() === 'Record checks (2)', 'The closing list and the left-out appears tag should leave two checks.');
  check((await codex.getByTestId('codex-checks').textContent()).includes('‘Bell Key’ is not a card, so it steps onto the page only in a card character\'s own tag. [[appears: Bell Key | thing]] is left out.'),
    'The Codex should say which tag was left out, and why.');
  await shot('6d-codex');
  // Minor figures (2026-11-11): the key the chapter brought in has no card in this world, so it is
  // listed under Minor with the sentence that introduced it, never as an Items card, and offers Promote.
  check(await codex.getByRole('tab', { name: /^Items/ }).count() === 0, 'A thing the world has no card for must not be an Items card.');
  await codex.getByRole('tab', { name: /^Minor/ }).click();
  const minor = codex.getByTestId('codex-minor');
  await minor.first().waitFor();
  const minorText = await minor.allInnerTexts();
  check(minorText.length === 1 && minorText[0].includes('Bell Key') && minorText[0].includes('Item · Ch. 1') && minorText[0].includes('Mara counted the bells that no longer rang.'),
    `Minor should list the key with its chapter and the sentence that introduced it, got ${JSON.stringify(minorText)}.`);
  check(await minor.getByRole('button', { name: 'Promote Bell Key to a card' }).count() === 1, 'A minor figure should offer Promote to the story\'s creator.');
  check(!(await page.evaluate(slidesSideways)), 'The Minor list must not scroll sideways.');
  check(await codex.getByRole('tab', { name: /^Minor/ }).getAttribute('aria-selected') === 'true', 'Minor should be the open tab.');
  // The tab's highlight fades across; the picture waits for it.
  await page.waitForTimeout(300);
  await shot('6d-codex-minor');
  await codex.getByRole('tab', { name: /^Characters/ }).click();
  // A card's look is its card's own (2026-11-11): Junior Sister Han's card states her look, so her
  // sheet shows that, never the line of speech her appears tag sits on, and no look is written for it.
  await codex.getByTestId('codex-character').filter({ hasText: 'Junior Sister Han' }).click();
  const hanLook = await codex.getByTestId('codex-profile').getByTestId('codex-look').innerText();
  check(hanLook.includes('A slight girl in a patched outer-sect robe') && hanLook.includes('From its card') && !hanLook.includes('They are drowned'),
    `A card with a Look should show its card's look, got ${hanLook}.`);
  await codex.getByRole('button', { name: 'All characters' }).click();
  // The main character's card in this sample states no Look, so his sheet keeps the story's own words, below.
  await codex.getByTestId('codex-character').first().click();
  const codexSheet = codex.getByTestId('codex-profile');
  await codexSheet.waitFor();
  const equipped = await codexSheet.locator('[aria-label$=": Equipped"]').textContent();
  check(equipped.includes('Bell Key'), `The Bell Key should be equipped, got ${equipped}.`);
  const slot = codexSheet.getByTestId('codex-slot').first();
  // How it is now in one line; its changes one tap away, the newest first.
  check((await slot.getByTestId('codex-slot-state').textContent()) === 'In hand since Ch. 1', 'A held thing should say how it is held, and since when.');
  await slot.getByTestId('codex-history').locator('summary').click();
  check(JSON.stringify(await slot.getByTestId('codex-history').locator('button').allTextContents()) === '["Ch. 1 · took up","Ch. 1 · gained"]',
    'Each change should link to its chapter, the newest first.');
  check(!(await page.textContent('body')).includes('[['), 'No tag may reach the Codex.');
  // No call after a chapter: until something needs a full look, the sheet shows the story's own words for it.
  check(counts.looks.length === 0, `No look may be written after a chapter, saw ${JSON.stringify(counts.looks)}.`);
  const words = await codexSheet.getByTestId('codex-look-description').innerText();
  check(words.includes('Mara') && words.includes('In the story’s words.'), `The sheet should show the story's own words for the look, got ${words}.`);
  check(!(await page.evaluate(slidesSideways)), 'The character sheet must not scroll sideways.');
  await shot('6d-codex-profile');
  // What the main character carries: their card's condition, at the stage Chapter 1 finds it. The line the card wrote is never shown.
  const carried = codexSheet.getByTestId('codex-conditions');
  await carried.scrollIntoViewIfNeeded();
  const carriedText = await carried.innerText();
  check(carriedText.includes('Destroyed meridians') && carriedText.includes('cannot gather qi') && !carriedText.includes('|'),
    `The sheet should list the card's condition as it stands now, got ${carriedText}.`);
  check(!(await page.evaluate(slidesSideways)), 'The conditions must not make the sheet scroll sideways.');
  await shot('6d-codex-conditions');
  // Manifest first writes that one look (one quiet call with the token), then makes the card's picture from it, and the card wears it.
  const writtenLook = codexSheet.getByTestId('codex-look').filter({ hasText: ', as the drowned city first saw them.' });
  const pictureResponse = page.waitForResponse(response => {
    const request = response.request();
    return new URL(response.url()).pathname === '/api/story-cover' && request.postDataJSON()?.card?.subject === 'character';
  });
  await codexSheet.getByTestId('codex-manifest').getByRole('button', { name: 'Manifest' }).click();
  await writtenLook.waitFor();
  check(counts.looks.length === 1 && counts.looks[0].token && counts.looks[0].subjects.length === 1,
    `Manifest should write one look, in one quiet call with the token, got ${JSON.stringify(counts.looks)}.`);
  const look = await codexSheet.getByTestId('codex-look').innerText();
  check(look.includes(', as the drowned city first saw them.') && /hair/i.test(look) && look.includes('salt-white'), `The sheet should show the look written down, got ${look}.`);
  await pictureResponse;
  const picture = counts.pictures.at(-1);
  check(picture?.token && picture.body.card.subject === 'character' && picture.body.card.look.summary.includes(', as the drowned city first saw them.'),
    `Manifest should ask for one picture from the card's look, with the token, got ${JSON.stringify(picture)}.`);
  const manifestAgain = codexSheet.getByTestId('codex-manifest').getByRole('button');
  await manifestAgain.filter({ hasText: 'Manifest again' }).waitFor();
  // Its words, then the picture's Energy price riding on it.
  check((await manifestAgain.textContent()).startsWith('Manifest again'), 'A manifested card should offer Manifest again.');
  check(await manifestAgain.locator('[data-energy-action="image.generate"]').count() === 1, 'Manifest should carry a picture\'s Energy price.');
  await shot('6d-codex-manifested');
  await slot.getByRole('button', { name: /^Ch\. 1 · took up/ }).click();
  // A fact's link asks before it moves the chapter.
  await codex.getByTestId('codex-go-confirm').getByRole('button', { name: 'Go' }).click();
  await page.locator('[data-chapter-number="1"] [data-codex-lit]').waitFor();
  check(await codex.count() === 1, 'A change\'s link should keep the Codex open.');
  if (!laptop) check(await codex.getAttribute('data-stop') === 'half', 'A change\'s link should lower the Codex so the chapter shows.');
  await shot('6d-codex-passage');
  await codex.getByRole('button', { name: 'Back to reading' }).click();
  check(await page.getByTestId('reader-panel-codex').count() === 0, 'Back to reading should close the Codex.');
  // The tagger read this chapter as it was written: one quiet call with the token, told who and what
  // the story already holds so a tag cannot invent a second identity for one of them.
  check(counts.tags.length === 1 && counts.tags[0].chapterNumber === 1 && counts.tags[0].token,
    `The tagger should read Chapter 1 once, with the token, got ${JSON.stringify(counts.tags.map(tag => ({ ...tag, subjects: tag.subjects.length })))}.`);
  check(counts.tags[0].subjects.some(subject => subject.mainCharacter) && counts.tags[0].subjects.some(subject => subject.name === 'Elder Qin'),
    `The tagger should be told who the story already holds, got ${JSON.stringify(counts.tags[0].subjects)}.`);
  check(counts.fixes.length === 0, `A chapter whose only problem is a closing-list name it never mentions asks no fixer, saw ${counts.fixes.length}.`);

  // 3d. Rewrite this chapter: at the newest chapter's end, with a note; the new version under the veil.
  const rewriteLink = visibleButton('Rewrite this chapter');
  await rewriteLink.scrollIntoViewIfNeeded();
  await rewriteLink.click();
  const rewriteForm = page.getByRole('form', { name: 'Rewrite Chapter 1' });
  await rewriteForm.waitFor();
  await rewriteForm.locator('textarea').fill(REWRITE_NOTE);
  check(!(await page.evaluate(slidesSideways)), 'The rewrite box must not scroll sideways.');
  await shot('6e-rewrite');
  await rewriteForm.getByRole('button', { name: 'Rewrite Chapter 1' }).click();
  await veil.waitFor();
  await page.locator('[data-chapter-number="1"] h1', { hasText: 'The Hidden Key' }).waitFor({ timeout: 20_000 });
  await veil.waitFor({ state: 'hidden', timeout: 10_000 });
  check(counts.rewrites.length === 1 && counts.rewrites[0].chapterNumber === 1 && counts.rewrites[0].rewrite.note === REWRITE_NOTE
    && counts.rewrites[0].rewrite.previous.title === 'Low Tide', `The rewrite should ask for Chapter 1 again with the note, got ${JSON.stringify(counts.rewrites)}.`);
  check(counts.fixes.length === 1 && counts.fixes[0].token && counts.fixes[0].cases.length === 1,
    `The Holdings fixer should make one quiet call with the token, got ${JSON.stringify(counts.fixes)}.`);
  check(counts.tags.length === 2 && counts.tags[1].chapterNumber === 1 && counts.tags[1].token,
    `A chapter written again should be read again by the tagger, got ${counts.tags.length} taggings.`);
  const rewrittenText = await page.locator('[data-chapter-number="1"]').textContent();
  check(rewrittenText.includes('She hid it in her sleeve.') && !rewrittenText.includes('Mara counted the bells'), 'The new version should replace the old one.');
  const body = await page.textContent('body');
  check(!body.includes('[[') && !/fixer|Holdings fixer/i.test(body), 'Neither tags nor the fixer may reach the page.');
  check(await page.locator('[role="alert"]').count() === 0, 'A rewrite that worked shows no message.');
  await shot('6f-rewritten');

  // 4. A reload stays on Chapter 1, writes nothing, keeps the speed, and reads nothing by itself.
  await page.reload();
  await page.locator('[data-chapter-number="1"]').waitFor();
  check(counts.chapters === 2, `A reload must not write a chapter, saw ${counts.chapters} requests.`);
  await page.waitForTimeout(300);
  check((await spoken()).length === 0, 'Nothing should be read aloud until the reader taps Listen.');
  await visibleButton('Reader Settings').click();
  await page.getByRole('dialog', { name: 'Reader Settings' }).getByRole('tab', { name: 'Narration', exact: true }).click();
  check(await page.locator('input[name="read-aloud-rate"][value="1.25"]').isChecked(), 'The saved speed should come back after a reload.');
  await page.keyboard.press('Escape');

  // 5. Back to its World Info, then the book in Create; Publish it (asked once); then a reader's Story View from Home.
  const beforeLeaving = audioAsked.length;
  await visibleButton(/^Back$/).click();
  await page.getByTestId('harness-world-info').waitFor();
  // Leaving the Reader brings the app's theme songs back.
  await musicOf('menu', beforeLeaving);
  check(address() === infoAddress, `Back from the creator's Reader should return to its World Info, got ${address()}`);
  await visibleButton('Back to the World Space').click();
  await page.getByTestId('world-space').waitFor();
  check(address() === worldAddress, `World Info's Back should return to the book in Create, got ${address()}`);
  check((await page.getByTestId('world-space-origin').textContent()) === 'Made in SEN', 'The book should be marked Made in SEN.');
  // A draft is offered to no reader until its creator publishes it.
  check((await page.getByTestId('world-space-standing').textContent()).includes('Draft'), 'A new book should be a draft.');
  // Publish lives in Info, beside Export.
  await page.getByRole('tab', { name: 'Info' }).click();
  await page.getByTestId('world-space-info').waitFor();
  await page.getByTestId('world-space-publish').evaluate(button => button.click());
  const publishSheet = page.getByTestId('world-space-publish-sheet');
  await publishSheet.waitFor();
  await page.waitForTimeout(300);
  await shot('4-publish');
  await publishSheet.getByRole('button', { name: 'Publish', exact: true }).click();
  await publishSheet.waitFor({ state: 'detached' });
  check((await page.getByTestId('world-space-standing').textContent()).includes('Published'), 'Publish should publish the book.');
  check(!(await page.evaluate(slidesSideways)), 'The World Space must never scroll sideways.');
  // Info also holds when the book was created and last updated, and Export.
  check(await page.getByTestId('world-space-export').count() === 1, 'Info should offer Export.');
  check((await page.getByTestId('world-space-created').textContent()).trim().length > 0, 'Info should show when the book was created.');
  await shot('4-world-info-tab');
  // Published, the book is on Home; its card opens a reader's Story View.
  await navigation().getByRole('button', { name: 'Home' }).click();
  await page.getByTestId('novel-expanded-home').waitFor();
  await page.locator(`#home-world-${storyId} button[aria-label^="Open "]`).click();
  await page.getByTestId('harness-world-info').waitFor();
  check(address() === storyAddress, `Home's card should open Story View, got ${address()}`);
  check((await page.locator('[data-world-info-chapters="action"]').textContent()).trim() === 'Continue', 'Story View should say Continue.');
  check((await page.locator('[data-world-info-chapters="action"]').getAttribute('aria-label')).startsWith('Continue at Chapter 1'), 'Story View should continue at Chapter 1.');
  // World Info's four cards, then Settings: closed until opened, it holds the story's language, Reading Mode, CAPA skills and media.
  const cardTitles = await page.locator('.world-card-info-tools .world-card-info-tool-title').allTextContents();
  check(JSON.stringify(cardTitles) === JSON.stringify(['Portal', 'Information', 'Settings']),
    `World Info should show Portal, Information and Settings, got ${cardTitles.join(', ')}`);
  const settingsCard = page.locator('button.world-card-info-settings-card');
  await settingsCard.scrollIntoViewIfNeeded();
  check(await page.getByTestId('story-settings').count() === 0, 'Story Settings should stay closed until the reader opens Settings.');
  await settingsCard.click();
  await page.getByTestId('story-settings-language').waitFor();
  const storySettings = page.getByTestId('story-view-settings');
  check(await storySettings.locator('#harness-skill-author').count() === 1 && await storySettings.locator('[data-testid="harness-fate-slot"]').count() === 1,
    'World Info\'s Settings should show the hand and managed CAPA slots.');
  check(await storySettings.locator('[data-testid="harness-official-requirements"]').count() === 0, 'The developer page\'s inspection stays off Story View.');
  check(!(await page.evaluate(slidesSideways)), 'Settings must never scroll sideways.');
  await shot('4c-story-settings');
  await settingsCard.click();
  // Manifest on the cover: one cover or three; three unseal behind the veil, then the picker (one cover at a time), then World Info and Home wear the one kept.
  const coverManifest = page.locator('[data-world-card="info"] [aria-label="Manifest cover art"]');
  await coverManifest.scrollIntoViewIfNeeded();
  await shot('4d-cover-manifest');
  await coverManifest.click();
  const threeCovers = page.locator('.story-cover-option[data-count="3"]');
  await threeCovers.waitFor();
  await page.waitForFunction(() => !document.querySelector('.story-cover-option[data-count="3"]')?.disabled);
  check(counts.pictures.length >= 1, 'The cover should reuse the Blueprint protagonist portrait.');

  check(await page.locator('.story-cover-option[data-count="1"]').getByRole('img', { name: 'Costs 10 Energy', exact: true }).count() === 1, 'One Flare cover should show 10 Energy.');
  check(await threeCovers.getByRole('img', { name: 'Costs 30 Energy', exact: true }).count() === 1, 'Three Flare covers should show 30 Energy.');
  await page.getByRole('button', { name: 'Next cover character' }).click();
  await page.waitForTimeout(500);
  await shot('4e-cover-choice');
  await threeCovers.click();
  await page.locator('[data-testid="generation-overlay"]').waitFor();
  await page.getByTestId('story-cover-stage').waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1_000);
  await shot('4f-cover-picker');
  check(!(await page.evaluate(slidesSideways)), 'The cover picker must never scroll sideways.');
  await page.getByRole('button', { name: 'Next cover' }).click();
  check((await page.getByTestId('story-cover-stage').textContent())?.includes('Cover 2 of 3'), 'Next cover should show the second cover.');
  await visibleButton('Use this cover').click();
  await page.getByTestId('story-cover-stage').waitFor({ state: 'detached' });
  await page.waitForTimeout(500);
  check(counts.covers.length === 3, `Three cover requests expected, saw ${counts.covers.length}.`);
  check(counts.covers.every(cover => cover.token), 'Each cover should carry the owner\'s token, which lifts the visitor limit.');
  check(!JSON.stringify(counts.covers[0]?.body ?? {}).includes('Chapter 1'), 'A cover is made from the story\'s own words, never its chapters.');
  const infoCover = page.locator('[data-world-card="info-cover"] img');
  await infoCover.waitFor();
  check((await infoCover.getAttribute('src'))?.startsWith('blob:'), 'World Info should wear the new cover.');
  check(await infoCover.evaluate(image => image.complete && image.naturalWidth > 0), 'The cover should load on World Info.');
  const recast = page.locator('[data-world-card="info"] [aria-label="Manifest a new cover"]');
  check(await recast.count() === 1, 'A kept cover with chances left should keep a small Manifest in its corner.');
  await recast.click();
  check((await page.getByTestId('story-cover-chances').textContent())?.includes('2 of 3 chances left'), 'The cover sheet should say how many chances are left.');
  await shot('4f2-cover-chances');
  await page.keyboard.press('Escape');
  await page.getByTestId('story-cover-chances').waitFor({ state: 'detached' });
  check(await page.locator('[data-world-card="info"] [data-testid="story-cover"] a[download]').count() === 0, 'A kept cover should carry no download; the Codex recovers covers.');
  await page.locator('#novel-expanded-main').evaluate(main => main.scrollTo({ top: 0 }));
  await shot('4g-story-view-cover');
  // Export story saves the whole story as one file, with what the writer was given for each chapter.
  await page.getByTestId('story-export').scrollIntoViewIfNeeded();
  await shot('4b-story-export');
  const [exported] = await Promise.all([page.waitForEvent('download'), visibleButton('Export story').click()]);
  check(/\.json$/.test(exported.suggestedFilename()), `Export story should save a .json file, got ${exported.suggestedFilename()}`);
  const archive = JSON.parse(readFileSync(await exported.path(), 'utf8'));
  check(address().includes(archive.story?.id), 'Export story should save this story.');
  check(archive.chapters?.length === 1 && archive.attempts?.[0]?.storyInformation && archive.attempts[0].rawProviderResponse,
    'Export story should carry the chapter, its Story Information and the writer\'s reply.');
  // The set-aside version stays with its attempt, and the chapter carries the fixer's record.
  check(archive.attempts.length === 2 && archive.attempts[0].replacedByChapterId === archive.chapters[0].id,
    'Export story should keep the replaced version on its attempt.');
  check(archive.chapters[0].fixer?.fixes?.some(fix => fix.outcome === 'fixed-tags'), `Export story should carry the fixer's record, got ${JSON.stringify(archive.chapters[0].fixer)}.`);
  await visibleButton('Back to your stories').click();
  await page.getByTestId('novel-expanded-home').waitFor();
  check(address() === '/app/', `Back from Story View should go Home, got ${address()}`);
  await page.getByRole('button', { name: /^Open .+, 1 chapters/ }).first().waitFor();
  check((await page.locator('[id^="home-world-"] img').first().getAttribute('src'))?.startsWith('blob:'), 'Home\'s card should wear the story\'s cover.');
  await shot('7-home-with-story');

  // Home's music note (Menu music is on for a new reader) is the Reader's own: a tap mutes all sound, and holding it
  // (a finger) or ArrowUp (the keyboard) opens the quick Master volume, which sets Master's level in the saved mix.
  const savedMix = async () => JSON.parse(await page.evaluate(() => localStorage.getItem('novelexpanded-reader-audio-mixer')) ?? '{}');
  await noteInPlace('Home with a story');
  const headerNote = musicNote().first();
  check(await headerNote.getAttribute('aria-label') === 'Mute sound', `Home's music note should offer to mute, got ${await headerNote.getAttribute('aria-label')}.`);
  const headerNoteBox = await headerNote.boundingBox();
  check(headerNoteBox && headerNoteBox.width >= 44 && headerNoteBox.height >= 44 && headerNoteBox.x + headerNoteBox.width <= viewport.width,
    `The music note should be a 44px target inside the screen, got ${JSON.stringify(headerNoteBox)}.`);
  await shot('7b-home-sound');
  // The mix is saved a moment after it changes.
  const savedSoon = (test, what) => page.waitForFunction(test, null, { timeout: 5_000 }).catch(() => check(false, what));
  await headerNote.click();
  await savedSoon(() => { const mix = JSON.parse(localStorage.getItem('novelexpanded-reader-audio-mixer') ?? '{}'); return mix.masterEnabled === true && mix.masterMuted === true; }, 'A tap on the music note should mute sound without disabling Master.');
  check(await headerNote.getAttribute('aria-label') === 'Unmute sound', `Muted, the music note should offer to unmute, got ${await headerNote.getAttribute('aria-label')}.`);
  await headerNote.click();
  await savedSoon(() => { const mix = JSON.parse(localStorage.getItem('novelexpanded-reader-audio-mixer') ?? '{}'); return mix.masterEnabled === true && mix.masterMuted === false; }, 'A second tap should unmute.');
  check(await page.locator('.header-sound-control .reader-audio-control .reader-story-audio-note').count() >= 1, 'Home\'s music note should be the Reader\'s note.');
  if (viewport.width >= 1024) {
    await headerNote.focus();
    await page.keyboard.press('ArrowUp');
  } else {
    await headerNote.dispatchEvent('pointerdown', { pointerType: 'touch', button: 0, isPrimary: true });
    await page.waitForTimeout(650);
    await headerNote.dispatchEvent('pointerup', { pointerType: 'touch', button: 0, isPrimary: true });
  }
  const volume = page.locator('.header-sound-control input[type="range"]').first();
  await volume.waitFor();
  check((await savedMix()).masterEnabled === true, 'Opening the volume should never mute.');
  await volume.fill('60');
  await savedSoon(() => Math.abs((JSON.parse(localStorage.getItem('novelexpanded-reader-audio-mixer') ?? '{}').masterLevel ?? 0) - 0.6) < 0.01,
    'The slider should set Master\'s level in the saved mix.');
  const volumeBox = await page.locator('.header-sound-control .reader-audio-volume').boundingBox();
  check(volumeBox && volumeBox.x >= 0 && volumeBox.x + volumeBox.width <= viewport.width, `The volume should fit the screen, got ${JSON.stringify(volumeBox)}.`);
  // Floating above the bar on phones, the volume grows upward from the note, as in the Reader; in a laptop's header, downward.
  if (!laptop) check(volumeBox && volumeBox.y >= 0 && volumeBox.y < headerNoteBox.y && volumeBox.y + volumeBox.height <= headerNoteBox.y + headerNoteBox.height + 6,
    `On a phone the volume should open above the note, got ${JSON.stringify({ volumeBox, note: headerNoteBox })}.`);
  else check(volumeBox && volumeBox.y >= headerNoteBox.y - 6 && volumeBox.y + volumeBox.height > headerNoteBox.y + headerNoteBox.height && volumeBox.y + volumeBox.height <= viewport.height,
    `In the laptop header the volume should open below the note, got ${JSON.stringify({ volumeBox, note: headerNoteBox })}.`);
  await shot('7c-sound-slider');
  await page.keyboard.press('Escape');
  if (viewport.width < 1024) await page.locator('body').dispatchEvent('pointerdown', { pointerType: 'touch', button: 0 });
  await page.locator('.header-sound-control input[type="range"]').waitFor({ state: 'detached' });

  // 6. The browser's Back and Forward walk the same pages.
  await page.goBack();
  await page.getByTestId('harness-world-info').waitFor();
  check(address() === storyAddress, `Browser Back should return to Story View, got ${address()}`);
  await page.goForward();
  await page.getByTestId('novel-expanded-home').waitFor();
  check(address() === '/app/', `Browser Forward should return Home, got ${address()}`);

  // 6b. Create from the navigation opens the Creator Space; on laptops a minimized Pathways sidebar stays minimized.
  await navigation().getByRole('button', { name: 'Create' }).click();
  await page.getByTestId('novel-expanded-create-hub').waitFor();
  check(address() === '/app/?page=create', `Create in the navigation should open the Creator Space, got ${address()}`);
  // Edit opens the world's World Space, never its World Info.
  await page.getByTestId('novel-expanded-create-hub').getByRole('button', { name: 'Edit', exact: true }).click();
  const worldSpace = page.getByTestId('world-space');
  await worldSpace.waitFor();
  check(/^\/app\/\?page=create&world=[^&]+$/.test(address()), `Edit should open the world's World Space, got ${address()}`);
  // The browser's Back, so the walk's history stays as the steps below expect it.
  await page.goBack();
  await page.getByTestId('novel-expanded-create-hub').waitFor();
  // A world's card opens the same World Space: tagging lives here and nowhere else.
  await page.locator('[data-testid="novel-expanded-create-hub"] .creator-space-worlds li button').first().click();
  await worldSpace.waitFor();
  check(/^\/app\/\?page=create&world=[^&]+$/.test(address()), `A world's card should open its World Space, got ${address()}`);
  // The page is named, and shows one world: the chosen one, on its Feature card named Your World, and no list of the others.
  check((await worldSpace.locator('.world-card-banner-eyebrow').textContent()).trim() === 'Your World', 'The world card should be named Your World.');
  check((await worldSpace.getByRole('heading', { level: 1 }).textContent()) === 'World Space', 'The World Space should carry its name.');
  check((await worldSpace.locator('[data-testid="world-space-hero"] .world-card-banner-title').textContent()).trim().length > 0, 'The spotlight should name the world being worked on.');
  check(await worldSpace.locator('[data-world-card="compact"]').count() === 0, 'The World Space should show one world, never the list of them.');
  check(JSON.stringify(await worldSpace.getByRole('tab').allTextContents()) === JSON.stringify(['Blueprint', 'Chapters', 'Codex', 'Assets', 'Info']),
    'The world should show Blueprint, Chapters, Codex, Assets and Info.');
  check(await worldSpace.getByRole('button', { name: 'Sequential Art' }).isDisabled(), 'Sequential Art waits until it exists.');
  const firstChapter = worldSpace.locator('[data-testid="world-space-chapter"][data-chapter-number="1"]');
  await firstChapter.waitFor();
  check((await firstChapter.getByTestId('world-space-chapter-state').textContent()) === 'Tagged', 'Chapter 1 should show it was tagged as it was written.');
  check(!(await page.evaluate(slidesSideways)), 'The World Space must never scroll sideways.');
  await shot('7a-world-space');
  const taggedBefore = counts.tags.length;
  await firstChapter.locator('td').nth(2).click();
  await worldSpace.getByRole('button', { name: 'Tag 1 chapter' }).click();
  for (let waited = 0; waited < 100 && counts.tags.length === taggedBefore; waited += 1) await page.waitForTimeout(100);
  check(counts.tags.length === taggedBefore + 1 && counts.tags.at(-1).chapterNumber === 1 && counts.tags.at(-1).token,
    `Tag should read the checked chapter once, with the token, got ${counts.tags.length - taggedBefore} taggings.`);
  await worldSpace.getByRole('button', { name: 'Tag', exact: true }).waitFor();
  // A chapter opens in the creator's Reader, in Create mode: the Reader's own look, every tag lit, Media and Story info apart.
  await firstChapter.getByRole('button', { name: 'Open Chapter 1' }).click();
  const authoring = page.getByTestId('chapter-authoring');
  await authoring.waitFor();
  check(address().endsWith('&read=1&chapter=1&create=1'), `A chapter should open in Create mode at its own address, got ${address()}`);
  check((await authoring.getAttribute('data-chapter-number')) === '1', 'Chapter 1 should open in Create mode.');
  await authoring.locator('.sen-overlay-mark').first().waitFor();
  check((await page.getByTestId('create-mode-panel').getAttribute('data-lit')) === 'all', 'Create mode should open with every tag lit.');
  check(JSON.stringify(await page.locator('[data-testid="create-mode-panel"] [data-tag-group]').evaluateAll(groups => groups.map(group => group.getAttribute('data-tag-group')))) === '["media","info"]',
    'Create mode should hold Media and Story info apart.');
  check(!(await page.evaluate(slidesSideways)), 'Create mode must never scroll sideways.');
  for (const kind of await page.locator('[data-testid="create-mode-panel"] button').all()) {
    const box = await kind.boundingBox();
    check(!box || box.height >= 43.5, `A Create mode control should be at least 44px tall, got ${box && Math.round(box.height)}px: ${await kind.textContent()}`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0 }));
  await shot('7a-create-mode');
  // A kind lights alone; tapping it again lights every tag.
  await page.locator('[data-testid="create-mode-panel"] [data-tag-kind="speakers"]').click();
  check((await page.getByTestId('create-mode-panel').getAttribute('data-lit')) === 'speakers', 'A kind should light alone.');
  // Let the line that says what it holds finish opening.
  await page.waitForTimeout(400);
  await shot('7a-create-mode-speakers');
  // A media kind lit alone offers its sound read again on its own: one call, media only, nobody named.
  await page.locator('[data-testid="create-mode-panel"] [data-tag-kind="cues"]').click();
  const tagMedia = page.getByTestId('create-tag-media-inline');
  await tagMedia.waitFor();
  check(!(await page.evaluate(slidesSideways)), 'Tag media again must never push the page sideways.');
  await page.waitForTimeout(400);
  await shot('7a-create-mode-tag-media');
  const tagsBeforeMedia = counts.tags.length;
  await tagMedia.click();
  for (let waited = 0; waited < 100 && counts.tags.length === tagsBeforeMedia; waited += 1) await page.waitForTimeout(100);
  check(counts.tags.length === tagsBeforeMedia + 1 && counts.tags.at(-1).focus === 'media' && counts.tags.at(-1).subjects.length === 0,
    `Tag media again should read the chapter's media alone, once, got ${JSON.stringify(counts.tags.slice(tagsBeforeMedia))}`);
  // The page reopens with its new cues and keeps Sound Cues lit alone, so the button is back, ready again.
  await page.getByTestId('create-tag-media-inline').getByText('Tag media again').waitFor();
  check((await page.getByTestId('create-mode-panel').getAttribute('data-lit')) === 'cues', 'Sound Cues should stay lit alone after Tag media again.');
  // The eye hides every tag (the reader's page) and shows them again; Tag this chapter again lives in the ⋯ menu.
  await page.getByTestId('create-mode-show-tags').click();
  check((await page.getByTestId('create-mode-panel').getAttribute('data-lit')) === 'off', 'The eye should hide every tag.');
  check((await authoring.locator('.sen-overlay-mark').count()) === 0, 'Hidden tags should leave the page as a reader sees it.');
  await page.getByTestId('create-mode-show-tags').click();
  await page.getByTestId('create-mode-menu').click();
  await page.getByTestId('create-mode-tag').waitFor();
  await page.waitForTimeout(400);
  await shot('7a-create-mode-menu');
  await page.keyboard.press('Escape');
  await page.goBack();
  await worldSpace.locator('[data-testid="world-space-chapter"]').first().waitFor();
  await page.goBack();
  await page.getByTestId('novel-expanded-create-hub').waitFor();
  await page.goBack();
  await page.getByTestId('novel-expanded-home').waitFor();
  if (laptop) {
    const sidebarMode = () => page.evaluate(() => localStorage.getItem('novelexpanded-reader-library-sidebar-mode'));
    const doubleClickSidebar = async () => {
      const sidebar = page.locator('[data-slot="app-shell-sidebar"]');
      const box = await sidebar.boundingBox();
      // On the artwork, below the pathways and above Settings at the foot.
      await sidebar.dblclick({ position: { x: box.width / 2, y: box.height * 0.6 } });
    };
    await doubleClickSidebar();
    await page.waitForFunction(() => localStorage.getItem('novelexpanded-reader-library-sidebar-mode') === 'compact', null, { timeout: 5_000 })
      .catch(() => check(false, 'A double click should minimize the sidebar and keep the choice on this device.'));
    await page.waitForTimeout(400);
    await shot('7d-sidebar-compact');
    await page.reload();
    await page.getByTestId('novel-expanded-home').waitFor();
    check(await page.locator('[data-slot="app-shell"][data-sidebar-mode="compact"]').count() === 1, 'A minimized sidebar should stay minimized after a reload.');
    await doubleClickSidebar();
    await page.waitForFunction(() => localStorage.getItem('novelexpanded-reader-library-sidebar-mode') === 'pinned', null, { timeout: 5_000 })
      .catch(async () => check(false, `A second double click should open the sidebar again, got ${await sidebarMode()}.`));
  }

  // 6c. Profile: the Library's Cave for this device's reader, on the practice account (the most QI, every Familiar).
  await navigation().getByRole('button', { name: 'Profile' }).click();
  await page.getByTestId('novel-expanded-profile').waitFor();
  check(address() === '/app/?page=profile&cave=%2Fhome', `Profile in the navigation should open the Cave, got ${address()}`);
  await page.locator('[data-cave-qi]').filter({ hasText: '1,000,000 to spend' }).waitFor({ timeout: 10_000 });
  await noteInPlace('The Cave');
  check(!(await page.evaluate(slidesSideways)), 'The Cave must never scroll sideways.');
  // The Familiar's recall sits in the header, beside the music note on laptops and never on it.
  const boxesMeet = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const recall = page.locator('.workspace-header .familiar-recall').filter({ visible: true });
  check(await recall.count() === 1, 'The Familiar\'s recall should sit in the Cave\'s header.');
  if (laptop) check(!boxesMeet(await recall.boundingBox(), await musicNote().first().boundingBox()), 'The Familiar\'s recall and the music note should sit side by side.');
  await shot('8-profile');
  // Summoned, the Familiar floats clear of the bottom bar and the music note.
  await recall.click();
  await page.getByRole('button', { name: 'Expand Familiar' }).click();
  const companion = page.locator('.familiar-companion');
  await companion.waitFor();
  await page.waitForTimeout(400);
  const companionBox = await companion.boundingBox();
  check(companionBox && companionBox.x >= 0 && companionBox.x + companionBox.width <= viewport.width && companionBox.y >= 0
    && companionBox.y + companionBox.height <= viewport.height, `The Familiar should float inside the screen, got ${JSON.stringify(companionBox)}.`);
  if (!laptop) {
    const noteBox = await musicNote().first().boundingBox();
    check(!boxesMeet(companionBox, noteBox) && companionBox.y + companionBox.height <= noteBox.y,
      `On a phone the Familiar should start above the music note, got ${JSON.stringify({ companionBox, noteBox })}.`);
  }
  await shot('8b-profile-familiar');
  // The Familiar floats over the page, so it goes back to the header before the page under it is used.
  await companion.locator('.familiar-trigger').click();
  await page.getByRole('button', { name: 'Minimize Familiar' }).click();
  await companion.waitFor({ state: 'detached' });
  check(await recall.count() === 1, 'Minimized, the Familiar should return to the header.');
  // Settings: the reader's choices are kept on this device; what needs a server says it is not in the app yet.
  const settingsButton = visibleButton(/^Settings$/);
  // Centred, so the phone's bottom bar never covers it.
  await settingsButton.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await settingsButton.click();
  await page.locator('[data-cave-settings]').waitFor();
  check(address() === '/app/?page=profile&cave=%2Fsettings', `Settings should be the Cave's Settings page, got ${address()}`);
  await page.getByRole('tab', { name: 'Account' }).click();
  check(await visibleButton(/^Sever Link$/).isDisabled(), 'Sever Link should wait for accounts.');
  const accountNotes = await page.locator('[data-cave-not-yet-built]').filter({ visible: true }).allTextContents();
  check(accountNotes.length >= 3 && accountNotes.every(note => note === 'Not in the app yet.'), `The account pieces should each say they are not in the app yet, got ${JSON.stringify(accountNotes)}.`);
  await shot('8c-settings-account');
  await page.getByRole('tab', { name: 'Customization' }).click();
  await page.getByRole('tab', { name: 'Familiar' }).click();
  // Familiar settings live on the Familiar page now; Settings leads there.
  await visibleButton('Open the Familiar page').click();
  const stage = page.locator('[data-familiar-stage]');
  await stage.waitFor();
  check(address() === '/app/?page=profile&cave=%2Fhome%2Ffamiliar', `Open the Familiar page should open the Cave's Familiar page, got ${address()}`);
  check(!(await page.evaluate(slidesSideways)), 'The Familiar page must never scroll sideways.');
  await shot('8d-familiar-page');
  // The Familiar teaches the app from its Guides tab: one guide at a time, a dot for each, swiped or stepped through.
  await stage.locator('[data-familiar-tab="guides"]').click();
  const dots = stage.locator('[data-familiar-guides] [data-familiar-guide]');
  await stage.locator('[data-front-desk-guide-open]').waitFor();
  check(await dots.count() >= 3, `The Guides tab should show a dot for each of the Familiar's guides, saw ${await dots.count()}.`);
  check(Boolean((await stage.locator('[data-front-desk-guide-line]').textContent())?.trim()), 'An open guide should show what the Familiar says.');
  const firstGuide = await stage.locator('[data-front-desk-guide-open]').getAttribute('data-front-desk-guide-open');
  await stage.locator('[data-front-desk-guide-step="next"]').click();
  check(await stage.locator('[data-front-desk-guide-open]').getAttribute('data-front-desk-guide-open') !== firstGuide, 'Next should show the next guide.');
  check(!(await page.evaluate(slidesSideways)), 'The Guides tab must never scroll sideways.');
  await shot('8d-familiar-guides');
  await stage.locator('[data-familiar-tab="bond"]').click();
  // Closed again on a phone, where the open sheet covers the stage swiped next (wider screens show both side by side).
  const sheetToggle = stage.locator('[data-familiar-sheet-toggle]');
  if (await sheetToggle.isVisible()) {
    await sheetToggle.click();
    await page.waitForFunction(() => !document.querySelector('[data-familiar-stage]')?.hasAttribute('data-sheet-open'));
  }
  // Swipe (here, the Next button) to Phoenix and make it the Active Familiar.
  const slide = () => stage.locator('[data-familiar-slide]').getAttribute('data-familiar-slide');
  for (let step = 0; step < 13 && (await slide()) !== 'phoenix'; step++) await stage.getByRole('button', { name: 'Next Familiar' }).click();
  check((await slide()) === 'phoenix', `The Familiar page should reach Phoenix, got ${await slide()}.`);
  await stage.locator('[data-familiar-activate]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('novelexpanded-reader-profile') ?? '{}').familiarId === 'phoenix', null, { timeout: 5_000 })
    .catch(() => check(false, 'A Familiar made active on the Familiar page should be kept on this device.'));
  // The app's one Familiar becomes the one just chosen, and a new visit keeps it.
  await page.locator('.workspace-header [aria-label="Show Phoenix actions"]').filter({ visible: true }).waitFor({ timeout: 5_000 });
  // The companion's settings open over the whole app from the page's settings button.
  await stage.locator('[data-familiar-settings-open]').click();
  const menu = page.locator('[data-familiar-settings]');
  await menu.waitFor();
  await shot('8e-familiar-settings');
  // Keep in the header: off, the Familiar floats over the page; on, it waits in the header again.
  const keepInHeader = menu.getByRole('switch', { name: 'Keep in the header' });
  check(await keepInHeader.getAttribute('aria-checked') === 'true', 'Keep in the header should show the reader\'s choice.');
  await keepInHeader.click();
  await page.locator('.familiar-companion').waitFor({ timeout: 5_000 });
  check(await page.locator('.workspace-header [aria-label="Show Phoenix actions"]').filter({ visible: true }).count() === 0,
    'With Keep in the header off, the Familiar should float instead of sitting in the header.');
  await keepInHeader.click();
  await page.locator('.workspace-header [aria-label="Show Phoenix actions"]').filter({ visible: true }).waitFor({ timeout: 5_000 });
  await menu.locator('[data-familiar-settings-back]').click();
  await menu.waitFor({ state: 'detached' });
  await page.reload();
  await page.locator('[data-familiar-stage]').waitFor();
  check(await page.locator('.workspace-header [aria-label="Show Phoenix actions"]').filter({ visible: true }).count() === 1,
    'After a reload the header should recall the Phoenix the reader chose.');
  // On laptops the Cave's own pages (its Home among them) nest under Profile; the Library's Home comes first.
  await navigation().getByRole('button', { name: 'Home', exact: true }).first().click();
  await page.getByTestId('novel-expanded-home').waitFor();
  check(address() === '/app/', `Home in the Cave's navigation should go Home, got ${address()}`);

  // 7. A story the app does not have goes Home.
  await page.goto(`${BASE}/app/?story=hst_missing&read=1`);
  await page.getByTestId('novel-expanded-home').waitFor();
  check(address() === '/app/', `A missing story should go Home, got ${address()}`);

  check(counts.memory === 0, `Story memory must wait until asked, saw ${counts.memory} memory requests.`);
  check(counts.chapters > 0 && counts.chaptersWithToken === counts.chapters, `Every chapter should carry the saved access token, saw ${counts.chaptersWithToken} of ${counts.chapters}.`);
  await context.close();
  return problems;
}

/**
 * The sound rules, in a Chromium that starts no sound before the reader's first tap (scrolling does not count),
 * as phones and browsers do: Home's music waits for that tap, the first tap anywhere on Home starts it, and
 * leaving the page (another tab, another app) never stops it.
 */
async function soundRules(strict, viewport) {
  const touch = viewport.width < 1024;
  const context = await strict.newContext({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: touch });
  // A reader who has met their Familiar: the welcome would take the first tap.
  await context.addInitScript(() => {
    if (!localStorage.getItem('novelexpanded-reader-profile')) localStorage.setItem('novelexpanded-reader-profile', JSON.stringify({ familiarWelcomed: true }));
  });
  // Every media element the app plays, so the walk can tell what is sounding.
  await context.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    window.__played = new Set();
    HTMLMediaElement.prototype.play = function () { window.__played.add(this); return play.call(this); };
  });
  await context.route('https://media.seihouse.org/**', route => (/\.(?:jpe?g|png|webp|svg|mp4)$/i.test(new URL(route.request().url()).pathname)
    ? route.fulfill({ status: 404, body: '' })
    : route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*' }, body: SILENCE })));
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(`page error: ${error.message}`));
  try {
    /** The music piece sounding now, with where it is in the piece, or null. */
    const music = () => page.evaluate(source => {
      const playing = [...window.__played].find(element => !element.paused && new RegExp(source).test(element.currentSrc));
      return playing ? { time: playing.currentTime } : null;
    }, SOUNDSCAPE_PATH.source);
    const note = page.locator('.header-sound-control button').filter({ visible: true }).first();
    await page.goto(`${BASE}/app/`);
    await page.getByTestId('novel-expanded-home').waitFor();
    await page.waitForTimeout(1_500);
    check(await music() === null, 'No music may sound before the reader\'s first tap.');
    check(await note.getAttribute('aria-label') === 'Tap to start sound', `Before the first tap the note should say to tap, got ${await note.getAttribute('aria-label')}.`);

    // The first tap anywhere on Home (here its empty top corner, no control there) starts the music.
    const home = await page.getByTestId('novel-expanded-home').boundingBox();
    if (touch) await page.touchscreen.tap(home.x + home.width - 8, home.y + 6);
    else await page.mouse.click(home.x + home.width - 8, home.y + 6);
    let started = null;
    for (let tries = 0; tries < 50 && !started; tries += 1) {
      started = await music();
      if (!started) await page.waitForTimeout(100);
    }
    check(started, 'The first tap anywhere on Home should start the music.');
    // The note follows the mixer a moment after the sound starts, so its label is given a short while to change.
    await note.and(page.locator('[aria-label="Mute sound"]')).waitFor({ timeout: 3_000 }).catch(() => undefined);
    check(await note.getAttribute('aria-label') === 'Mute sound', `Once the music plays the note should offer to mute, got ${await note.getAttribute('aria-label')}.`);

    // Leaving the page (another tab, another app to send a text) never stops it.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const away = await music();
    await page.waitForTimeout(1_500);
    const still = await music();
    check(away && still && still.time > away.time, `The music should play on while the page is hidden, got ${JSON.stringify({ away, still })}.`);
    await page.evaluate(() => {
      delete document.visibilityState;
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    check(await music(), 'The music should still be playing back on the page.');
  } catch (error) {
    problems.push(error.message);
  }
  await context.close();
  return problems;
}

mkdirSync(OUTPUT, { recursive: true });
const launchOptions = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {};
const browser = await chromium.launch(launchOptions);
// Phones and browsers start no sound before the reader's first tap; this one follows that rule.
const strict = await chromium.launch({ ...launchOptions, args: ['--autoplay-policy=document-user-activation-required'] });
try {
  const sample = await sampleSeed(browser);
  const problems = [];
  for (const viewport of VIEWPORTS) {
    const found = await walk(browser, viewport, sample);
    problems.push(...found.map(problem => `${viewport.name}: ${problem}`));
    console.log(`[novel-expanded] ${viewport.name} ${viewport.width}px: walked Home → Create → Story View → Reader → Home${found.length ? ` with ${found.length} problem(s)` : ''}`);
    const sound = await soundRules(strict, viewport);
    problems.push(...sound.map(problem => `${viewport.name} (sound rules): ${problem}`));
    console.log(`[novel-expanded] ${viewport.name} ${viewport.width}px: sound rules (first tap starts the music; leaving the page keeps it)${sound.length ? ` with ${sound.length} problem(s)` : ''}`);
  }
  if (problems.length) {
    for (const problem of problems) console.error(`  ${problem}`);
    process.exitCode = 1;
  } else {
    console.log(`[novel-expanded] Browser walk passed; screenshots in ${OUTPUT}/`);
  }
} finally {
  await browser.close();
  await strict.close();
}
