import type { CrmContact } from "@api";

export type SortKey = "name" | "organization" | "jobTitle" | "manager" | "lastLogged";
export type SortDirection = "asc" | "desc";
export interface SortState {
  key: SortKey;
  direction: SortDirection;
}

/** "all" keeps everyone, "unassigned" keeps contacts with no manager, otherwise a user id. */
export type ManagerFilter = "all" | "unassigned" | string;
export type LoggedFilter = "any" | "7d" | "30d" | "stale30" | "never";

export interface ContactFilters {
  manager: ManagerFilter;
  logged: LoggedFilter;
}

export const NO_FILTERS: ContactFilters = { manager: "all", logged: "any" };
export const DEFAULT_SORT: SortState = { key: "name", direction: "asc" };

export const hasActiveFilters = (filters: ContactFilters): boolean =>
  filters.manager !== "all" || filters.logged !== "any";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** Whole days between a calendar date ("YYYY-MM-DD") and today, in the viewer's own timezone. */
export const daysSince = (isoDate: string, now: Date = new Date()): number => {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  const then = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - then) / 86_400_000);
};

export const filterContacts = (
  contacts: CrmContact[],
  filters: ContactFilters,
  now: Date = new Date(),
): CrmContact[] =>
  contacts.filter(contact => {
    if (filters.manager === "unassigned" && contact.relationshipManagerId != null) return false;
    if (
      filters.manager !== "all" &&
      filters.manager !== "unassigned" &&
      String(contact.relationshipManagerId) !== filters.manager
    )
      return false;

    if (filters.logged === "any") return true;
    if (filters.logged === "never") return contact.lastLoggedOn == null;
    const days = contact.lastLoggedOn == null ? Infinity : daysSince(contact.lastLoggedOn, now);
    if (filters.logged === "7d") return days <= 7;
    if (filters.logged === "30d") return days <= 30;
    // stale30: nobody has logged anything in 30+ days, including contacts never logged.
    return days > 30;
  });

const textOf = (contact: CrmContact, key: SortKey): string | null => {
  switch (key) {
    case "name":
      return contact.fullName;
    case "organization":
      return contact.organization || null;
    case "jobTitle":
      return contact.jobTitle || null;
    case "manager":
      return contact.relationshipManagerName || null;
    case "lastLogged":
      return contact.lastLoggedOn;
  }
};

/**
 * Sorts a copy. Blank organization / job title / manager always sort last so the useful rows stay
 * on top whichever way you sort. "Last logged" is the exception: a contact never logged counts as
 * the oldest, so "oldest first" lists who has gone quiet at the top.
 */
export const sortContacts = (contacts: CrmContact[], sort: SortState): CrmContact[] => {
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...contacts].sort((a, b) => {
    const av = textOf(a, sort.key);
    const bv = textOf(b, sort.key);
    if (av == null && bv == null) return collator.compare(a.fullName, b.fullName);
    if (sort.key === "lastLogged") {
      if (av == null) return -1 * sign;
      if (bv == null) return 1 * sign;
      // YYYY-MM-DD compares correctly as a string.
      const byDate = av < bv ? -1 : av > bv ? 1 : 0;
      return byDate !== 0 ? byDate * sign : collator.compare(a.fullName, b.fullName);
    }
    if (av == null) return 1;
    if (bv == null) return -1;
    const byText = collator.compare(av, bv) * sign;
    return byText !== 0 ? byText : collator.compare(a.fullName, b.fullName);
  });
};

/** First click sorts ascending; clicking the active column flips it. */
export const nextSort = (current: SortState, key: SortKey): SortState =>
  current.key === key
    ? { key, direction: current.direction === "asc" ? "desc" : "asc" }
    : { key, direction: "asc" };

/** The sort choices offered as a dropdown, which stands in for the column headers on a phone. */
export const SORT_CHOICES: SortState[] = [
  { key: "name", direction: "asc" },
  { key: "name", direction: "desc" },
  { key: "lastLogged", direction: "desc" },
  { key: "lastLogged", direction: "asc" },
  { key: "organization", direction: "asc" },
  { key: "manager", direction: "asc" },
];

export const sortToValue = (sort: SortState): string => `${sort.key}:${sort.direction}`;

export const valueToSort = (value: string): SortState => {
  const [key, direction] = value.split(":");
  return SORT_CHOICES.find(c => c.key === key && c.direction === direction) ?? DEFAULT_SORT;
};
