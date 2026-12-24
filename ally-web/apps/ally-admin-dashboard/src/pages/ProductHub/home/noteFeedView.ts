import type { HubFeedItem as HubNote } from "@api/productHubNotes";

/** Who the feed is narrowed to: everyone, my notes, or one person (by name). */
export const FILTER_ALL = "all";
export const FILTER_MINE = "mine";
const PERSON = "person:";

export type NoteSort = "newest" | "oldest" | "author";

export const personFilter = (name: string) => `${PERSON}${name}`;

/** The distinct authors in the feed, A to Z, for the filter's options. */
export const authorsOf = (notes: HubNote[]): string[] =>
  [...new Set(notes.map(n => n.authorName).filter((n): n is string => !!n))].sort((a, b) =>
    a.localeCompare(b),
  );

/** 12-23: a plan saved from Claude Code, copied in as its author's note. */
export const isPlan = (n: Pick<HubNote, "kind" | "input">): boolean =>
  n.kind === "note" && n.input === "plan";

/** A plan's note is its title, a blank line, then its summary: the feed shows the title. */
export const planTitle = (body: string): string => body.split("\n", 1)[0].trim() || body;

/** The same note without its title line, for the page that already shows the title above. */
export const planSummary = (body: string): string => {
  const rest = body.slice(body.split("\n", 1)[0].length).trim();
  return rest || body;
};

const stamp = (n: HubNote) => new Date(n.at).getTime();

/** Search (words or author, any case), then the filter, then the sort. Never changes the notes. */
export const viewNotes = (
  notes: HubNote[],
  { query, filter, sort }: { query: string; filter: string; sort: NoteSort },
): HubNote[] => {
  const q = query.trim().toLowerCase();
  const kept = notes.filter(n => {
    if (filter === FILTER_MINE && !n.mine) return false;
    if (filter.startsWith(PERSON) && n.authorName !== filter.slice(PERSON.length)) return false;
    if (!q) return true;
    return n.body.toLowerCase().includes(q) || (n.authorName ?? "").toLowerCase().includes(q);
  });
  const by: Record<NoteSort, (a: HubNote, b: HubNote) => number> = {
    newest: (a, b) => stamp(b) - stamp(a),
    oldest: (a, b) => stamp(a) - stamp(b),
    author: (a, b) => (a.authorName ?? "").localeCompare(b.authorName ?? "") || stamp(b) - stamp(a),
  };
  return [...kept].sort(by[sort]);
};
