import { describe, expect, it } from 'vitest';
import {
  HARNESS_PACKAGE_VERSION,
  assertPromptSkeleton,
  assembleCapaPrompt,
  assembleRequiredSlotSkills,
  cloneHarnessValue,
  composePromptParts,
  createHarnessSkillCatalog,
  defaultHarnessRuntime,
  estimateSectionTokens,
  freezeHarnessSkillLoadout,
  harnessSkillKey,
  isProtectedSection,
  managedCapaSkillSignature,
  measureSection,
  promptSkeletonParts,
  resolveHarnessSkill,
  stableHarnessId,
  validateHarnessSkillManifest,
  type CapaSlotDefinition,
  type HarnessSkillManifest,
} from '@seihouse/harness';

type StudioSlot = 'producer' | 'arrangement' | 'phase' | 'setup';
type StudioReader = 'session' | 'template';
type StudioManager = 'session-phase';

const STUDIO_SCHEMA: readonly CapaSlotDefinition<StudioSlot, StudioReader, StudioManager>[] = [
  { id: 'producer', label: 'Producer', description: 'Guides artistic direction.', readBy: 'session', installable: true },
  { id: 'arrangement', label: 'Arrangement', description: 'Shapes dynamics and structure.', readBy: 'session', installable: true },
  { id: 'phase', label: 'Phase', description: 'Follows Tracking, Mix, or Master mode.', readBy: 'session', managedBy: 'session-phase', installable: false },
  { id: 'setup', label: 'Setup', description: 'Builds the initial template.', readBy: 'template', installable: false },
];

const SESSION_SLOTS = STUDIO_SCHEMA.filter(slot => slot.readBy === 'session');
const TEMPLATE_SLOTS = STUDIO_SCHEMA.filter(slot => slot.readBy === 'template');

const producerSkill: HarnessSkillManifest<StudioSlot> = {
  id: 'studio.producer',
  version: '1.0.0',
  name: 'Warm Tape Producer',
  description: 'Balances warmth and clarity.',
  slot: 'producer',
  applications: ['generation'],
  instructions: 'Keep lead vocals forward and preserve natural drum transients.',
  source: { packageId: 'pkg-producer', packageVersion: '1.0.0', path: 'skills/producer.md', sha256: 'abc123' },
};

const mixPhaseSkill: HarnessSkillManifest<StudioSlot> = {
  id: 'studio.phase.mix',
  version: '1.0.0',
  name: 'Mix Phase',
  description: 'Applies mixing pass constraints.',
  slot: 'phase',
  applications: ['generation'],
  instructions: 'Check headroom before adding bus compression.',
};

describe('@seihouse/harness core', () => {
  it('provides pure runtime, cloning, and stable ID helpers', () => {
    expect(HARNESS_PACKAGE_VERSION).toBe('0.1.0');
    const source = { nested: { list: [1, 2, 3] } };
    const copy = cloneHarnessValue(source);
    copy.nested.list.push(4);
    expect(source.nested.list).toEqual([1, 2, 3]);
    expect(stableHarnessId('trk', 'vocal', 1)).toBe(stableHarnessId('trk', 'vocal', 1));
    expect(stableHarnessId('trk', 'vocal', 1)).not.toBe(stableHarnessId('trk', 'vocal', 2));
    expect(defaultHarnessRuntime.createId('run')).toMatch(/^run_/);
    expect(Date.parse(defaultHarnessRuntime.now())).not.toBeNaN();
  });

  it('validates, catalogs, freezes, and assembles skills on a non-novel schema', () => {
    const validated = validateHarnessSkillManifest(producerSkill, STUDIO_SCHEMA);
    const catalog = createHarnessSkillCatalog([validated, mixPhaseSkill], STUDIO_SCHEMA);
    expect(harnessSkillKey(producerSkill)).toBe('studio.producer@1.0.0');
    expect(resolveHarnessSkill(catalog, producerSkill)?.name).toBe('Warm Tape Producer');

    const frozen = freezeHarnessSkillLoadout({
      slots: SESSION_SLOTS,
      equipped: { producer: producerSkill },
      catalog,
      capturedAt: '2026-12-08T00:00:00.000Z',
      resolveManaged: () => mixPhaseSkill,
    });
    expect(frozen.skills.map(skill => skill.id)).toEqual(['studio.producer', 'studio.phase.mix']);
    expect(managedCapaSkillSignature(STUDIO_SCHEMA, frozen.skills)).toBe('phase=studio.phase.mix@1.0.0');

    const capa = assembleCapaPrompt({
      slots: SESSION_SLOTS,
      loadout: frozen,
      extraSectionText: skill => (skill.slot === 'producer' ? 'SESSION NOTE: 48 kHz.' : undefined),
      afterSkillsText: 'HOST RULES\nStay within session tempo.',
    });
    expect(capa.text).toContain('CAPA SKILL [Producer] — Warm Tape Producer v1.0.0\nKeep lead vocals forward');
    expect(capa.text).toContain('SESSION NOTE: 48 kHz.');
    expect(capa.text).toContain('CAPA SKILL [Phase] — Mix Phase v1.0.0');
    expect(capa.text.endsWith('HOST RULES\nStay within session tempo.')).toBe(true);
    expect(capa.skills[0].source).toEqual(producerSkill.source);

    const setupSkill: HarnessSkillManifest<StudioSlot> = {
      id: 'studio.setup',
      version: '2.0.0',
      name: 'Band Template',
      description: 'Creates buses.',
      slot: 'setup',
      applications: ['generation'],
      instructions: 'Create vocal, drum, and bass buses.',
    };
    expect(assembleRequiredSlotSkills({ slots: TEMPLATE_SLOTS, skills: [setupSkill] }))
      .toBe('[Setup] Band Template 2.0.0\nCreate vocal, drum, and bass buses.');
  });

  it('measures sections against budget and protected rules without naming a packet', () => {
    expect(estimateSectionTokens('12345678')).toBe(2);
    expect(isProtectedSection({ protected: true })).toBe(true);
    expect(measureSection('liveSession', '12345678', { tokens: 1, protected: false })).toEqual({
      section: 'liveSession',
      estimatedTokens: 2,
      budgetTokens: 1,
      protected: false,
      overBudget: true,
    });
    expect(measureSection('template', undefined, { protected: true })).toEqual({
      section: 'template',
      estimatedTokens: 0,
      protected: true,
      overBudget: false,
    });
  });

  it('composes and checks a fixed prompt skeleton and rejects out-of-skeleton parts', () => {
    const skeleton = {
      systemParts: ['role', 'how'] as const,
      userParts: ['world', 'task'] as const,
      headings: {
        role: '# ROLE',
        how: '# HOW TO WORK',
        world: '# LIVE SESSION',
        task: '# THIS PASS',
      },
    };
    expect(promptSkeletonParts(skeleton)).toEqual(['role', 'how', 'world', 'task']);
    const system = composePromptParts(skeleton.systemParts, skeleton.headings, {
      role: 'You assist in the studio.',
      how: ['Part A', 'Part B'],
    });
    expect(system).toBe('# ROLE\n\nYou assist in the studio.\n\n# HOW TO WORK\n\nPart A\n\nPart B');
    expect(() => assertPromptSkeleton(system, skeleton.systemParts, skeleton.headings)).not.toThrow();
    expect(() =>
      composePromptParts(skeleton.systemParts, skeleton.headings, {
        role: 'a',
        how: 'b',
        stray: 'c',
      } as unknown as Record<'role' | 'how', string>),
    ).toThrow('outside the prompt skeleton');
    expect(() =>
      composePromptParts(skeleton.systemParts, skeleton.headings, {
        role: 'a',
      } as unknown as Record<'role' | 'how', string>),
    ).toThrow('missing from the prompt skeleton');
  });
});
