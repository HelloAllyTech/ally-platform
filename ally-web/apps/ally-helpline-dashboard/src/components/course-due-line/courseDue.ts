/**
 * Where a learner stands against their organisation's due date for a course
 * (OPP-0916), from OPP-1055's due date (`dueAt`). Counted in calendar days:
 * due on the 15th means the whole of the 15th.
 */
export type CourseDueState =
  | { kind: "overdue"; date: Date }
  | { kind: "today"; date: Date }
  | { kind: "tomorrow"; date: Date }
  | { kind: "soon"; date: Date; days: number }
  | { kind: "later"; date: Date };

/** Within this many days the line counts down ("Due in 3 days") instead of naming the day. */
export const DUE_SOON_DAYS = 7;

/**
 * The day a due date falls on for this learner. The organisation saves the end
 * of the chosen day in its own time zone, so the learner's local day of that
 * moment is the day they were given.
 */
const dayOf = (value: string): Date | null => {
  const moment = new Date(value);
  if (Number.isNaN(moment.getTime())) return null;
  return new Date(moment.getFullYear(), moment.getMonth(), moment.getDate());
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * Null when there is nothing to show: no due date, or the course is finished
 * (a done course needs no deadline over it).
 */
export function courseDueState(
  dueAt: string | null | undefined,
  isComplete: boolean,
  now: Date = new Date(),
): CourseDueState | null {
  if (!dueAt || isComplete) return null;
  const date = dayOf(dueAt);
  if (!date) return null;
  const days = Math.round((date.getTime() - startOfDay(now).getTime()) / 86_400_000);
  if (days < 0) return { kind: "overdue", date };
  if (days === 0) return { kind: "today", date };
  if (days === 1) return { kind: "tomorrow", date };
  if (days <= DUE_SOON_DAYS) return { kind: "soon", date, days };
  return { kind: "later", date };
}
