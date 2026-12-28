import type { HubFeedQuery, HubFeedItem as HubNote, HubNoteSort } from "@api/productHubNotes";

/** Who the feed is narrowed to: everyone, my notes, the old Roadmap's ideas, or one person. */
export const FILTER_ALL = "all";
export const FILTER_MINE = "mine";
export const FILTER_OLD = "old";
const PERSON = "person:";

export const personFilter = (userId: number) => `${PERSON}${userId}`;

/** What to ask the server for: it searches, filters and sorts every note (12-28). */
export const feedQuery = (search: string, filter: string, sort: HubNoteSort): HubFeedQuery => ({
  ...(search.trim() ? { q: search.trim() } : {}),
  ...(filter === FILTER_MINE ? { mine: true } : {}),
  ...(filter === FILTER_OLD ? { oldRoadmap: true } : {}),
  ...(filter.startsWith(PERSON) ? { author: Number(filter.slice(PERSON.length)) } : {}),
  ...(sort === "newest" ? {} : { sort }),
});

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

/** A note's words on its card, without empty lines, so three lines say as much as they can. */
export const feedWords = (body: string): string => body.replace(/\n\s*\n/g, "\n");
