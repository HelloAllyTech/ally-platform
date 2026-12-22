import { PART_JOBS } from './recipe.types';

/**
 * FX20 G4 (T20-17): the recipe part a call belongs to, from its job, by the recipe's own map
 * (`PART_JOBS`): a job that one part owns (memory's, translation's, each helper's) is that part's.
 * The agent step belongs to whichever part led the turn, so only its caller (ally-ai) knows it:
 * null here. `ModelCallService.record` fills `part` from this when a caller didn't, so tone,
 * summarise and translate are never left out of cost by part again.
 */
const OWNER: ReadonlyMap<string, string> = (() => {
  const owners = new Map<string, Set<string>>();
  for (const [part, jobs] of Object.entries(PART_JOBS))
    for (const job of jobs)
      owners.set(job, (owners.get(job) ?? new Set()).add(part));
  return new Map(
    [...owners]
      .filter(([, parts]) => parts.size === 1)
      .map(([job, parts]) => [job, [...parts][0]]),
  );
})();

export function callPart(job: string | null | undefined): string | null {
  return job ? (OWNER.get(job) ?? null) : null;
}
