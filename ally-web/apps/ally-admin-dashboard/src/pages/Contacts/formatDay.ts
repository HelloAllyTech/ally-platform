/**
 * "26 Nov, 3:42 pm" from a server timestamp, in the viewer's own timezone. The year is added only
 * when it isn't this year, which keeps the line short enough not to wrap on a phone.
 */
export const formatTimestamp = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

/**
 * "26 Nov 2026" from a calendar date ("YYYY-MM-DD"). Built from its parts rather than
 * `new Date(iso)`, which reads a bare date as UTC midnight and shows the previous day to anyone
 * west of Greenwich.
 */
export const formatDay = (isoDate: string): string => {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};
