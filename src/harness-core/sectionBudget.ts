/**
 * Section budgeting machinery.
 *
 * The core names no product-specific packet (SEN keeps Story Information
 * Packet; other hosts name their own). It owns only the budget rule per
 * section, token estimation, the protected-section rule, and section
 * measurement.
 */

export interface SectionBudget {
  /** Soft token allocation. Absent for sections that are never measured against one. */
  tokens?: number;
  /** Protected sections are never removed or compacted, whatever their size. */
  protected: boolean;
}

export interface SectionMeasurement<TSection extends string = string> {
  section: TSection;
  estimatedTokens: number;
  budgetTokens?: number;
  protected: boolean;
  overBudget: boolean;
}

/** Default characters-per-token heuristic used before the provider boundary measures the serialized request. */
export const DEFAULT_CHARACTERS_PER_TOKEN = 4;

/** Estimates tokens for any section value using `charactersPerToken` (default 4). */
export const estimateSectionTokens = (
  value: unknown,
  charactersPerToken: number = DEFAULT_CHARACTERS_PER_TOKEN,
): number =>
  Math.max(1, Math.ceil((typeof value === 'string' ? value : JSON.stringify(value)).length / charactersPerToken));

/** Protected sections are never removed or compacted, whatever their size. */
export const isProtectedSection = (budget: SectionBudget): boolean => budget.protected;

/** Measures one section against its declared budget rule. */
export const measureSection = <TSection extends string>(
  section: TSection,
  value: unknown,
  budget: SectionBudget,
  charactersPerToken: number = DEFAULT_CHARACTERS_PER_TOKEN,
): SectionMeasurement<TSection> => {
  const estimatedTokens = value === undefined ? 0 : estimateSectionTokens(value, charactersPerToken);
  return {
    section,
    estimatedTokens,
    ...(budget.tokens !== undefined ? { budgetTokens: budget.tokens } : {}),
    protected: isProtectedSection(budget),
    overBudget: budget.tokens !== undefined ? estimatedTokens > budget.tokens : false,
  };
};
