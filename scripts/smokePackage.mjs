/**
 * Packs a finished package artifact — `@seihouse/sen` or `@seihouse/library` —
 * installs it into a fresh local consumer alongside the packages it depends
 * on, then type-checks its public contracts and bundles every advertised
 * JavaScript entry with Vite. This validates the browser distribution
 * boundary rather than importing source files from the repo, and for Library
 * it proves the Library → SEN link resolves through the published packages.
 *
 * SEIHouse Front Desk (`@seihouse/front-desk`) is installed from its vendored
 * tarball, the build this repository locks; its own repository proves it stands alone.
 *
 * Usage: `node scripts/smokePackage.mjs <sen|library>`
 */
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { dirname, join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveTarget } from './packageTargets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolveTarget(process.argv[2]);
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('npm_execpath is unavailable; run this check through npm run test:package.');
const consumerDirectory = await mkdtemp(join(tmpdir(), 'seihouse-narrative-consumer-'));
const tarballs = [];

const run = (command, args, cwd) => execFileSync(command, args, {
  cwd,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
});
const runNpm = (args, cwd) => run(process.execPath, [npmCli, ...args], cwd);

/** Parses `npm pack --json` output across npm 10 (array) and npm 12 (package-keyed object). */
const parsePackResult = raw => {
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0];
};

/** Packs one built package and returns the tarball path. */
const pack = packageTarget => {
  const directory = join(root, packageTarget.distDirectory);
  const packed = parsePackResult(runNpm(['pack', '--json'], directory));
  const packedPaths = packed.files.map(file => file.path.replaceAll('\\', '/'));
  const forbiddenAsset = packedPaths.find(path => path.startsWith('dist/card-workshop/'));
  if (forbiddenAsset) throw new Error(`packed Workshop-only asset: ${forbiddenAsset}`);
  const tarballPath = join(directory, packed.filename);
  tarballs.push(tarballPath);
  return tarballPath;
};
/**
 * The SEIHouse audio player is installed from GitHub, not a registry, so the
 * consumer gets the exact build this repository locks, packed from
 * node_modules (never resolved by name from a public registry).
 */
const packAudioPlayer = async () => {
  const installed = join(root, 'node_modules/@seihouse/audio-player');
  const manifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
  const copy = join(consumerDirectory, '.audio-player');
  await mkdir(copy, { recursive: true });
  // Its published files only, and no scripts: packing must never rebuild it.
  for (const entry of manifest.files) await cp(join(installed, entry), join(copy, entry), { recursive: true });
  delete manifest.scripts;
  await writeFile(join(copy, 'package.json'), JSON.stringify(manifest, null, 2));
  const packed = parsePackResult(runNpm(['pack', '--json', '--pack-destination', consumerDirectory], copy));
  return join(consumerDirectory, packed.filename);
};

try {
  const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
  const harnessCore = target.id === 'harness';
  const peers = harnessCore ? [] : ['react', 'react-dom', 'react-focus-lock', 'lucide-react', 'motion', '@types/react', '@types/react-dom'].map(name => name + '@' + lock.packages['node_modules/' + name].version);
  const dependencyTarballs = target.smokeDependencies.map(id => pack(resolveTarget(id)));
  const tarballPath = pack(target);
  const audioPlayer = harnessCore ? undefined : await packAudioPlayer();
  // Front Desk is vendored like the UI kit: the exact tarball the root manifest locks.
  const uiTarball = join(root, JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).dependencies['@seihouse/ui'].replace(/^file:/, ''));
  const frontDeskTarball = join(root, JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).dependencies['@seihouse/front-desk'].replace(/^file:/, ''));

  await writeFile(join(consumerDirectory, 'package.json'), JSON.stringify({
    name: `${target.id}-package-smoke-consumer`,
    private: true,
    type: 'module',
    ...(harnessCore ? {} : {
      // Validate the host overrides for consumers that pin older UI peers.
      overrides: { '@seihouse/audio-player': { '@seihouse/ui': `file:${uiTarball}` }, '@seihouse/front-desk': { '@seihouse/ui': `file:${uiTarball}` } },
    }),
  }, null, 2));
  runNpm(
    harnessCore
      ? ['install', '--ignore-scripts', tarballPath]
      : ['install', '--ignore-scripts', ...peers, uiTarball, join(root, 'vendor/seihouse-elemental-title-0.1.0.tgz'), ...(target.id === 'library' ? [join(root, 'vendor/library-studios-brand-0.1.0.tgz')] : []), audioPlayer, frontDeskTarball, ...dependencyTarballs, tarballPath],
    consumerDirectory,
  );

  if (harnessCore) {
    // Plain Node consumer with zero peers and no other SEIHouse packages.
    await writeFile(join(consumerDirectory, 'harness-smoke.mjs'), `
      import assert from 'node:assert/strict';
      import { HARNESS_PACKAGE_VERSION } from '@seihouse/harness';
      assert.equal(typeof HARNESS_PACKAGE_VERSION, 'string');
    `);
    run(process.execPath, ['harness-smoke.mjs'], consumerDirectory);
  }

  // Native ESM also proves Library's provider and SEN's root resolve the same
  // context across the package boundary, without a bundler alias or host CSS.
  if (!harnessCore) await writeFile(join(consumerDirectory, 'presentation-smoke.mjs'), `
    import assert from 'node:assert/strict';
    import { createElement } from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import { NarrativePresentationProvider, NarrativeTextBox } from '@seihouse/sen';
    ${target.id === 'library' ? "import { LibraryPresentationProvider, LibraryAtmosphereIcon, LibrarySoundscapeIcon, LIBRARY_ICON_CATALOG } from '@seihouse/library/presentation';" : ''}
    const field = createElement(NarrativeTextBox, { label: 'World', defaultValue: 'Astral' });
    const publisherBrand = props => createElement('label', { 'data-publisher-brand': 'independent' }, props.label, createElement('input', { defaultValue: props.defaultValue }));
    const html = renderToStaticMarkup(${target.id === 'library' ? 'createElement(LibraryPresentationProvider, { assets: { emblem: "https://library.example/emblem.svg" } }, field)' : 'createElement(NarrativePresentationProvider, { components: { NarrativeTextBox: publisherBrand } }, field)'});
    assert.match(html, /Astral/);
    ${target.id === 'library' ? `
    assert.equal(LIBRARY_ICON_CATALOG.length, 56);
    assert.equal(typeof LibraryAtmosphereIcon, 'function');
    assert.equal(typeof LibrarySoundscapeIcon, 'function');
    for (const icon of LIBRARY_ICON_CATALOG.filter(icon => icon.source === 'bundled')) {
      const markup = renderToStaticMarkup(createElement(icon.Icon, { size: 32, 'aria-label': icon.label }));
      assert.ok(markup.includes('width="32"') && markup.includes('role="img"') && markup.includes('currentColor'));
    }` : ''}

    assert.equal(html.includes('glass-field'), ${target.id === 'library'});
    assert.equal(html.includes('data-publisher-brand="independent"'), ${target.id === 'sen'});
  `);
  if (!harnessCore) run(process.execPath, ['presentation-smoke.mjs'], consumerDirectory);

  if (target.id === 'library') {
    await writeFile(join(consumerDirectory, 'model-router-smoke.mjs'), `
      import assert from 'node:assert/strict';
      import { createModelRouter, ModelRouterError } from '@seihouse/library/model-router-server';
      const fetchMock = async (_url, init) => {
        assert.equal(init.headers.Authorization, 'Bearer packed-key');
        return new Response(JSON.stringify({ choices: [{ message: { content: 'packed-result' } }] }), { status: 200 });
      };
      const router = createModelRouter({ credentials: { openrouter: 'packed-key' }, fetch: fetchMock });
      const result = await router.generate({ capability: 'text', model: 'openrouter/openai/gpt-6-luna', systemInstruction: 's', userPrompt: 'u', temperature: 0, maxOutputTokens: 100, timeoutMs: 1000, responseFormat: 'text' });
      assert.equal(result.text, 'packed-result');
      assert.equal(result.provider, 'openrouter');
      assert.equal(typeof ModelRouterError, 'function');
    `);
    run(process.execPath, ['model-router-smoke.mjs'], consumerDirectory);
  }

  const imports = [];
  const bindings = [];
  let bindingIndex = 0;
  for (const [specifier, names] of Object.entries(target.smokeExports)) {
    const specifierBindings = names.map(name => {
      const binding = `smoke${bindingIndex++}`;
      bindings.push(binding);
      return `${name} as ${binding}`;
    });
    imports.push(`import { ${specifierBindings.join(', ')} } from '${specifier}';`);
  }
  await writeFile(join(consumerDirectory, 'index.html'), '<div id="app"></div><script type="module" src="/src/main.js"></script>');
  await mkdir(join(consumerDirectory, 'src'));
  await writeFile(join(consumerDirectory, 'src/main.js'), [
    ...imports,
    // Retain the actual exports: a constant array length lets Vite erase every
    // import, including the entry styles this consumer is meant to exercise.
    `window.packageSmokeExports = [${bindings.join(', ')}];`,
    `document.querySelector('#app').textContent = String(window.packageSmokeExports.length);`,
  ].join('\n'));
  await writeFile(join(consumerDirectory, 'src/typecheck.ts'), target.smokeTypes);
  run(
    process.execPath,
    [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'],
    consumerDirectory,
  );

  if (target.id === 'library') {
    // External hosts must receive the title layers' styling without host theme.css.
    const libraryStyles = await readFile(join(consumerDirectory, 'node_modules/@seihouse/library/dist/library.css'), 'utf8');
    assert(libraryStyles.includes('.elemental-title'), 'Library must distribute Elemental Title styles');
    const assets = await readdir(join(consumerDirectory, 'dist/assets'));
    const consumerStyles = (await Promise.all(assets.filter(name => name.endsWith('.css'))
      .map(name => readFile(join(consumerDirectory, 'dist/assets', name), 'utf8')))).join('\n');
    assert(consumerStyles.includes('.elemental-title'), 'Library entries must load Elemental Title styles in a standalone consumer');
    // The Familiar's card is Front Desk's: the installed Library's Familiar loads Front Desk's own stylesheet, which holds the card's styles.
    const installed = join(consumerDirectory, 'node_modules/@seihouse');
    assert((await readFile(join(installed, 'library/dist/familiar.js'), 'utf8')).includes('import "@seihouse/front-desk/styles.css"'), "the Library's Familiar must load Front Desk's stylesheet");
    assert((await readFile(join(installed, 'front-desk/dist/front-desk.css'), 'utf8')).includes('.front-desk-card{'), "Front Desk's stylesheet must hold the card's styles");
    await writeFile(join(consumerDirectory, 'src/forbidden-browser-import.js'),
      "import { createModelRouter } from '@seihouse/library/model-router-server'; document.body.textContent = String(createModelRouter);");
    await writeFile(join(consumerDirectory, 'index.html'),
      '<div id="app"></div><script type="module" src="/src/forbidden-browser-import.js"></script>');
    run(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'silent'], consumerDirectory);
    const browserAssets = await readdir(join(consumerDirectory, 'dist/assets'));
    const browserScript = browserAssets.find(name => name.endsWith('.js'));
    assert(browserScript, 'browser smoke must produce a JavaScript bundle');
    const browserOutput = await readFile(join(consumerDirectory, 'dist/assets', browserScript), 'utf8');
    assert(browserOutput.includes('server-only'), 'browser import must include the server-only guard');
    assert(!browserOutput.includes('openrouter.ai') && !browserOutput.includes('api.elevenlabs.io') && !browserOutput.includes('generativelanguage.googleapis.com'), 'browser bundle must not contain provider implementations');
  }
  run(
    process.execPath,
    [
      join(root, 'node_modules/typescript/bin/tsc'),
      '--noEmit',
      '--ignoreConfig',
      '--moduleResolution', 'Bundler',
      '--module', 'ESNext',
      '--target', 'ES2020',
      '--skipLibCheck',
      'src/typecheck.ts',
    ],
    consumerDirectory,
  );

  const manifest = JSON.parse(await readFile(join(root, target.sourceDirectory, 'package.json'), 'utf8'));
  const installedManifest = JSON.parse(await readFile(
    join(consumerDirectory, 'node_modules', manifest.name, 'package.json'),
    'utf8',
  ));
  if (target.id === 'sen') {
    assert(!installedManifest.exports['./ui']);
    assert(!installedManifest.exports['./library']);
    assert(!JSON.stringify(installedManifest).includes('@seihouse/library'));
    assert(!(await import('node:fs')).existsSync(join(consumerDirectory, 'node_modules/@seihouse/library-ui')));
    // The SEIHouse audio player is SEN's sound (a peer), installed at the exact build this repository locks.
    const audioPlayer = JSON.parse(await readFile(join(consumerDirectory, 'node_modules/@seihouse/audio-player/package.json'), 'utf8'));
    assert.equal(audioPlayer.version, lock.packages['node_modules/@seihouse/audio-player'].version);
  }
  if (harnessCore) {
    assert(!/@seihouse\/(sen|library|ui|front-desk)/.test(JSON.stringify(installedManifest)));
    const { existsSync } = await import('node:fs');
    for (const other of ['sen', 'library', 'ui', 'front-desk', 'audio-player']) {
      assert(!existsSync(join(consumerDirectory, 'node_modules/@seihouse', other)), `@seihouse/${other} must not be installed`);
    }
  }
  const linked = target.smokeDependencies.length > 0
    ? ` linked against ${target.smokeDependencies.join(', ')},`
    : '';
  console.log(
    `[${target.id}-package-smoke] ${installedManifest.name}@${installedManifest.version} packed, installed,${linked} `
    + `type-checked, and bundled — ${Object.keys(installedManifest.exports).length} exports.`,
  );
} finally {
  const cleanupPath = relative(tmpdir(), consumerDirectory);
  assert(!cleanupPath.startsWith('..') && !isAbsolute(cleanupPath) && cleanupPath.startsWith('seihouse-narrative-consumer-'));
  await rm(consumerDirectory, { recursive: true, force: true });
  for (const tarball of tarballs) await rm(tarball, { force: true });
}
