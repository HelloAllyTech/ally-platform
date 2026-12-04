/**
 * Body-driven check: does a main-agent prompt variant use authored states, i.e. does its
 * auto-reconciled `availableVariables` list include `state_x_guidelines`? Falls back to the
 * legacy `hasStates` flag only when the list is empty / null (a row that predates
 * auto-reconcile and has never been re-saved).
 *
 * The one definition shared by the scenario save path (pruning and pairing) and the course pass
 * rule, mirroring the runtime gate in ai-learn and the UI gate in StatesEditor.
 */
export function promptReferencesStates(prompt: {
  availableVariables?: unknown;
  hasStates?: boolean | null;
}): boolean {
  const list = Array.isArray(prompt.availableVariables)
    ? (prompt.availableVariables as Array<
        string | { name?: string; label?: string; required?: boolean }
      >)
    : [];
  if (list.length > 0) {
    return list.some((entry) => {
      const name = typeof entry === 'string' ? entry : entry?.name;
      return name === 'state_x_guidelines';
    });
  }
  // Empty / missing list → legacy row; honor the flag.
  return Boolean(prompt.hasStates);
}
