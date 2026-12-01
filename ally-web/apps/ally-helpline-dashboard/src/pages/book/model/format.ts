/** "3 Dec" — the short date the Handbook uses everywhere (PLAN §9.5). */
export const shortDate = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(d);
};

/** Minutes are never shown as 0: a short chapter is still "1 min". */
export const minutes = (n: number): number => Math.max(1, Math.round(n));

/** Path segments → the reader URL. Paths from the API have no leading slash. */
export const bookHref = (slug: string, path?: string): string =>
  path ? `/book/${slug}/${path.replace(/^\/+/, "")}` : `/book/${slug}`;
