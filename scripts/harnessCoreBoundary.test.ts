import { describe, expect, it } from 'vitest';
// @ts-expect-error Shared executable tooling is plain ESM.
import { validateOwnership, validateSourcePolicy } from './ownershipGraph.mjs';
// @ts-expect-error Shared executable tooling is plain ESM.
import { ownershipOf } from './ownershipInventory.mjs';

describe('HARNESS core boundary rule', () => {
  it('classifies src/harness-core/ and src/package/harness/ under the harness owner', () => {
    expect(ownershipOf('src/harness-core/ids.ts')).toEqual({ owner: 'harness', capability: 'harness core' });
    expect(ownershipOf('src/package/harness/index.ts')).toEqual({ owner: 'harness', capability: 'public entries' });
    expect(ownershipOf('src/package/harness/package.json')).toEqual({ owner: 'tooling', capability: 'distribution manifest' });
  });

  it('rejects any import from SEN, Library, host, app, Workshop, React, UI, or Front Desk', () => {
    const graph = new Map([
      ['src/harness-core/skills.ts', [
        { specifier: '@seihouse/sen/harness-generation', target: 'src/package/sen/harness-generation.ts' },
        { specifier: '@seihouse/library/generation', target: 'src/package/library/generation.ts' },
        { specifier: '@seihouse/ui' },
        { specifier: '@seihouse/front-desk' },
        { specifier: 'react' },
        { specifier: '../narrative/generation', target: 'src/narrative/generation.ts' },
        { specifier: '../host/generation/capa/sppSkills', target: 'src/host/generation/capa/sppSkills.ts' },
        { specifier: '../novel-expanded/main', target: 'src/novel-expanded/main.tsx' },
        { specifier: '../workshop/manifest', target: 'src/workshop/manifest.ts' },
        { specifier: './ids', target: 'src/harness-core/ids.ts' },
      ]],
    ]);
    const failures = validateOwnership(graph, {}, ownershipOf, {}).failures;
    expect(failures).toEqual(expect.arrayContaining([
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> @seihouse/sen/harness-generation',
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> @seihouse/library/generation',
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> @seihouse/ui',
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> @seihouse/front-desk',
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> react',
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> ../narrative/generation',
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> ../host/generation/capa/sppSkills',
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> ../novel-expanded/main',
      'HARNESS_BOUNDARY src/harness-core/skills.ts -> ../workshop/manifest',
    ]));
    expect(failures.join('\n')).not.toContain('./ids');
  });

  it('allows SEN to import @seihouse/harness only by package name, never by source path, and forbids manifest dependencies on harness', () => {
    const graph = new Map([
      ['src/components/harness-generation/shared/skills.ts', [
        { specifier: '@seihouse/harness', target: 'src/package/harness/index.ts' },
        { specifier: '../../../harness-core/skills', target: 'src/harness-core/skills.ts' },
      ]],
    ]);
    const failures = validateOwnership(graph, {}, ownershipOf, {}).failures.join('\n');
    expect(failures).not.toContain('SEN_BOUNDARY src/components/harness-generation/shared/skills.ts -> @seihouse/harness');
    expect(failures).toContain('SOURCE_BYPASS src/components/harness-generation/shared/skills.ts -> src/harness-core/skills.ts');

    const packages = {
      harness: { manifest: { name: '@seihouse/harness', peerDependencies: { '@seihouse/sen': '*' } }, entries: {} },
    };
    expect(validateOwnership(new Map(), packages, ownershipOf, {}).failures).toContain(
      'PACKAGE_DIRECTION @seihouse/harness -> @seihouse/sen',
    );
    expect(validateSourcePolicy('const x = "@seihouse/sen";', 'src/harness-core/ids.ts', 'harness')).toContain(
      'HOST_LITERAL src/harness-core/ids.ts',
    );
  });
});
