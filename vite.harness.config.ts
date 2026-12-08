import { createPackageBuildConfig } from './vite.package.shared';

/**
 * Build configuration for the `@seihouse/harness` npm package: the neutral
 * HARNESS core beneath SEN and other SEIHouse products.
 *
 * Only the entries in `src/package/harness/` are built. Nothing reachable from
 * them may import SEN, the Library, Front Desk, UI, React, an app, the
 * Workshop, or `src/server/`.
 */
export default createPackageBuildConfig({
  target: 'harness',
});
