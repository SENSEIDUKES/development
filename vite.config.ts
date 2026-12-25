import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { developmentApisPlugin } from './scripts/developmentApisPlugin.mjs';
import { packageAliases } from './scripts/packageAliases.mjs';

/**
 * `/app` is the NovelExpanded app's address; its pages live under `/app/`.
 * Without the slash the dev and preview servers would fall back to the
 * Workshop, so they send it on (vercel.json does the same when deployed).
 */
const novelExpandedAddress = (): Plugin => {
  const redirect: Connect.NextHandleFunction = (request, response, next) => {
    const [pathname, query] = (request.url ?? '').split(/\?(.*)/s, 2);
    if (pathname !== '/app') return next();
    response.statusCode = 308;
    response.setHeader('Location', `/app/${query ? `?${query}` : ''}`);
    response.end();
  };
  return {
    name: 'novel-expanded-address',
    configureServer: server => { server.middlewares.use(redirect); },
    configurePreviewServer: server => { server.middlewares.use(redirect); },
  };
};

/**
 * The production Reader snapshot (src/components/reader-chamber/reference/)
 * imports `firebase/auth` for its sign-in gate. The Workshop has no Firebase,
 * so for that folder only, the import resolves to its local stand-in.
 */
const productionReaderSnapshot = (): Plugin => {
  const snapshot = fileURLToPath(new URL('./src/components/reader-chamber/reference/', import.meta.url)).replaceAll('\\', '/');
  const firebaseAuth = fileURLToPath(new URL('./src/components/reader-chamber/reference/host/firebaseAuth.ts', import.meta.url));
  return {
    name: 'production-reader-snapshot',
    // The frozen Reader still uses the old delivery hosts. Adapt only its URLs
    // at the Workshop boundary, preserving file_path IDs and the original snapshot.
    transform(code, id) {
      if (!id.startsWith(snapshot) || !code.includes('https://')) return null;
      const media = 'https://media.seihouse.org/';
      const updated = code
        .replaceAll('https://celestialaudio.seihouse.org/DEFAULT/atmosphere/', media + 'SEN/AUDIO/SOUNDSCAPE/atmosphere/')
        .replaceAll('https://celestialaudio.seihouse.org/DEFAULT/', media + 'SEN/AUDIO/CUE/')
        .replaceAll('https://celestialaudio.seihouse.org/AUDIO', media + 'SEN/AUDIO/SOUNDSCAPE')
        .replaceAll('https://images.seihouse.org/AGENT%20EMBLEM/', media + 'SHARED/IMAGE/AGENT/')
        .replaceAll('https://pub-e482c2dbbb984c3c87ecdd8ae3a92183.r2.dev/LIBRARY/images/LIBRARY%20BACKDROPS/', media + 'SEN/IMAGE/BACKDROP/LIBRARY%20BACKDROPS/');
      return updated === code ? null : { code: updated, map: null };
    },
    enforce: 'pre',
    resolveId: (source, importer) =>
      source === 'firebase/auth' && importer?.startsWith(snapshot) ? firebaseAuth : null,
  };
};

export default defineConfig(({ mode }) => {
  const loadedEnvironment = loadEnv(mode, process.cwd(), '');
  const serverEnvironment = { ...loadedEnvironment, ...process.env };
  return {
    build: {
      rollupOptions: {
        input: {
          workshop: fileURLToPath(new URL('./index.html', import.meta.url)),
          libraryShell: fileURLToPath(new URL('./library-shell.html', import.meta.url)),
          app: fileURLToPath(new URL('./app/index.html', import.meta.url)),
        },
      },
    },
    plugins: [
      novelExpandedAddress(),
      productionReaderSnapshot(),
      react(),
      tailwindcss(),
      developmentApisPlugin(serverEnvironment),
    ],
    resolve: { alias: packageAliases },
    // Agent worktrees under .claude/ are other checkouts; their tests are not this one's.
    test: { exclude: [...configDefaults.exclude, '.claude/**'] },
  };
});
