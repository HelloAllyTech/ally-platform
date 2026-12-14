/**
 * Behaviours that count per state (IDEA-0930). A state may list behaviour
 * library ids; while the learner is in it, only behaviour rows containing one
 * of them change the score. Empty means every behaviour counts.
 *
 * The list holds behaviour ids, not behaviour-row ids: Studio saves every row
 * under a new id, but a behaviour's library id never changes.
 */

export interface CountedBehaviourOption {
  id: string;
  label: string;
}

interface BehaviourTag {
  id?: string;
  name?: string;
}

interface BehaviourRowLike {
  category?: string;
  behaviors?: unknown;
}

const tagsOf = (row: BehaviourRowLike): BehaviourTag[] =>
  Array.isArray(row?.behaviors)
    ? (row.behaviors as unknown[])
        .map(tag => (typeof tag === "string" ? { id: tag, name: tag } : (tag as BehaviourTag)))
        .filter(tag => typeof tag?.id === "string" && tag.id.length > 0)
    : [];

/**
 * Every behaviour used in the roleplay's behaviour rows, once each, labelled
 * with its category so a trainer can tell helpful from unhelpful.
 */
export function countedBehaviourOptions(
  rows: BehaviourRowLike[] | undefined,
  labels: { shouldDo: string; shouldNotDo: string },
): CountedBehaviourOption[] {
  const seen = new Map<string, CountedBehaviourOption>();
  for (const row of rows ?? []) {
    const kind =
      row?.category === "SHOULD_NOT_DO"
        ? labels.shouldNotDo
        : row?.category === "SHOULD_DO"
          ? labels.shouldDo
          : "";
    for (const tag of tagsOf(row)) {
      if (seen.has(tag.id as string)) continue;
      const name = tag.name?.trim() || (tag.id as string);
      seen.set(tag.id as string, {
        id: tag.id as string,
        label: kind ? `${name} (${kind})` : name,
      });
    }
  }
  return [...seen.values()];
}

/**
 * Drop counted ids no longer used by any behaviour row, so a saved state never
 * points at a behaviour the trainer can't see. A list emptied this way means
 * every behaviour counts again, which the picker then shows.
 */
export function pruneCountedBehaviourIds<T extends { countedBehaviorIds?: string[] }>(
  states: T[] | undefined,
  rows: BehaviourRowLike[] | undefined,
): T[] | undefined {
  if (!Array.isArray(states)) return states;
  const used = new Set(rows?.flatMap(row => tagsOf(row).map(tag => tag.id as string)) ?? []);
  return states.map(state => {
    if (!Array.isArray(state?.countedBehaviorIds)) return state;
    const kept = [...new Set(state.countedBehaviorIds.filter(id => used.has(id)))];
    if (kept.length === state.countedBehaviorIds.length) return state;
    const next = { ...state };
    if (kept.length) next.countedBehaviorIds = kept;
    else delete next.countedBehaviorIds;
    return next;
  });
}
