/** Where an idea came from when no person wrote it: an agent filed it and an admin accepted it. */
export const AGENT_IDEA_SOURCES = ['pm_agent', 'debrief'] as const;

/**
 * Who wrote the idea a plan belongs to, for the checks that give its author a say (answering,
 * choosing between answers, the author relation, reading the plan). The plan session's
 * `createdBy` is not always that person: for a PM Agent or Debrief idea the session is created
 * by the admin who accepted it, and that admin is not the author. Agent ideas have no human
 * author, so this is null for them.
 *
 * - `plan.authorUserId`, when stamped (new sessions), wins: null means "no human author".
 * - Otherwise an agent source means none.
 * - Otherwise the session's creator, as before.
 */
export function planAuthorId(facts: {
  createdBy: number | null;
  plan?: { authorUserId?: number | null } | null;
  source?: string | null;
}): number | null {
  const stamped = facts.plan?.authorUserId;
  if (stamped !== undefined) return stamped === null ? null : Number(stamped);
  if (
    facts.source &&
    (AGENT_IDEA_SOURCES as readonly string[]).includes(facts.source)
  ) {
    return null;
  }
  return facts.createdBy ?? null;
}
