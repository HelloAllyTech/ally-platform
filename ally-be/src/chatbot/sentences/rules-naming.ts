import type { SentenceDef, SentenceScope } from './sentence.types';

/**
 * FX20 D5 (T20-6): the lists a rule names, wherever it names them: its scope ("for Registrations")
 * or any part's `list` setting ("When a new entry is added to Registrations"). Deleting a list
 * reads this, so no rule is left pointing at a list that is gone (Home kept showing one for the
 * deleted `claim_help_appointments`).
 */
export function listsNamedBy(rule: {
  scope: SentenceScope | null | undefined;
  definition: SentenceDef | null | undefined;
}): string[] {
  const found = new Set<string>();
  if (rule.scope && 'list' in rule.scope && rule.scope.list)
    found.add(rule.scope.list);
  const def = rule.definition;
  const parts = def
    ? [def.when, def.check, ...(def.then ?? [])].filter(Boolean)
    : [];
  for (const part of parts) {
    const list = part?.settings?.list;
    if (typeof list === 'string' && list) found.add(list);
  }
  return [...found];
}
