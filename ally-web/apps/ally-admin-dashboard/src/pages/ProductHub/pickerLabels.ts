import { personName } from "./copy";

/** A person in a Hub picker. `email` is used only when the list's API already sends it. */
export interface PickerPerson {
  userId: number;
  name: string | null;
  email?: string | null;
}

/**
 * How every Hub person picker names people. Each person reads as their name; where two or more
 * people in the same list share a name (two accounts, both "Sandeep Malhotra"), each of them reads
 * "name · email", or "name · #id" when the list carries no email, so the picker can tell them
 * apart. Names are compared trimmed and case-blind; one person listed twice is still one person.
 *
 * `base` is the picker's own wording for a name (and for someone without one).
 */
export const pickerLabeller = <P extends PickerPerson>(
  people: readonly P[],
  base: (p: P) => string = personName,
): ((p: P) => string) => {
  const key = (p: P) => base(p).trim().toLowerCase();
  const ids = new Map<string, Set<number>>();
  for (const p of people) {
    const k = key(p);
    if (!k) continue;
    ids.set(k, (ids.get(k) ?? new Set<number>()).add(p.userId));
  }
  return (p: P) => {
    const label = base(p);
    if ((ids.get(key(p))?.size ?? 0) < 2) return label;
    return `${label} · ${p.email?.trim() || `#${p.userId}`}`;
  };
};
