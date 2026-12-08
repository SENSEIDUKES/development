import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Shared executable tooling is plain ESM.
import { validateOwnership } from './ownershipGraph.mjs';
// @ts-expect-error Shared executable tooling is plain ESM.
import { ownershipOf } from './ownershipInventory.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

describe('HARNESS core vendored boundary rule', () => {
  it('treats @seihouse/harness as an installed package that SEN uses by package name, as declared', () => {
    const graph = new Map([
      ['src/components/harness-generation/shared/skills.ts', [{ specifier: '@seihouse/harness' }]],
      ['src/components/harness-generation/shared/packetBudget.ts', [{ specifier: '@seihouse/harness' }]],
      ['src/narrative/generation.ts', [{ specifier: '@seihouse/harness' }]],
    ]);
    const failures = validateOwnership(graph, {}, ownershipOf, {}).failures.join('\n');
    expect(failures).not.toMatch(/SEN_BOUNDARY|LIBRARY_BOUNDARY|MISSING_EXPORT|SOURCE_BYPASS/);

    const packages = { sen: { manifest: { name: '@seihouse/sen', peerDependencies: {} }, entries: {} } };
    const undeclared = validateOwnership(
      new Map([['src/components/harness-generation/shared/skills.ts', [{ specifier: '@seihouse/harness' }]]]),
      packages,
      ownershipOf,
      {},
    ).failures;
    expect(undeclared).toContain('UNDECLARED_DEPENDENCY src/components/harness-generation/shared/skills.ts -> @seihouse/harness');
  });

  it('declares @seihouse/harness as a SEN peer and pins its vendored provenance record', () => {
    const rootManifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    const senManifest = JSON.parse(readFileSync(resolve(root, 'src/package/sen/package.json'), 'utf8'));
    const provenance = JSON.parse(readFileSync(resolve(root, 'vendor/harness-artifacts.json'), 'utf8'));

    expect(senManifest.peerDependencies['@seihouse/harness']).toBe('0.1.0');
    expect(provenance.repository).toBe('https://github.com/SENSEIDUKES/seihouse-harness');
    expect(rootManifest.dependencies['@seihouse/harness']).toBe(`file:${provenance.artifacts['@seihouse/harness'].file}`);
  });
});
