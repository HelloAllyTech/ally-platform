/**
 * TE1 (PLAN-TE1-PHASE1 §3.3): owner screens, agent tools and every list read see only tables of
 * kind `list`. Keys starting with `_` are kept for Ally (`_people`), refused for owners, and never
 * loaded by key through the owner or agent paths.
 */
export const LIST_KIND = 'list' as const;
export const PEOPLE_KEY = '_people';
export const isReservedListKey = (key: string): boolean => key.startsWith('_');

/**
 * TE1 phase 1: owners don't author worked-out or counted columns (the Lists section shows them
 * read-only). The request body isn't whitelisted, so these keys are dropped here.
 */
export function ownerField<T extends object>(field: T): T {
  const out = { ...field } as Record<string, unknown>;
  delete out.formula;
  delete out.summary;
  delete out.scale;
  return out as T;
}
