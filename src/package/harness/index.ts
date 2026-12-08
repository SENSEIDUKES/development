/**
 * `@seihouse/harness`: the neutral HARNESS core.
 *
 * Owns CAPA slot definitions, skill manifests and catalogs, loadout freezing,
 * in-order CAPA Prompt assembly, section budgeting, and prompt skeleton
 * composition. Product-specific slots, skills, packet sections, prose, and
 * durable story state belong to each consuming host (such as SEN or Riff).
 */
export * from '../../harness-core/index';
