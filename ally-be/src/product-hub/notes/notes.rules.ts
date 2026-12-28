/** Notes (12-15): limits and the pure rules, defined once. */

export const NOTE_LIMITS = {
  /** How many of my notes Recent chats lists. */
  MINE_MAX: 50,
  /** How many rows one page of the team's feed carries. */
  FEED_PAGE: 50,
  /** The most notes one batch read returns (the weekly generator pages by (createdAt, id)). */
  BATCH_MAX: 500,
  /** The most characters a feed search may carry. */
  SEARCH_MAX: 200,
  /** A note's title in Recent chats: its first words, on one line. */
  TITLE_CHARS: 80,
} as const;

/** Who wrote a note: a person, or (later) the product PM Agent, whose findings arrive as notes. */
export const NOTE_SOURCES = ['person', 'pm_agent'] as const;
export type NoteSource = (typeof NOTE_SOURCES)[number];

/**
 * How a person's words came in: typed or spoken into Home's box, or (12-23) as a plan saved from
 * a Claude Code session, copied in from the private repository (`plans/plan-import.service.ts`).
 */
export const NOTE_INPUTS = ['typed', 'spoken', 'plan'] as const;
export type NoteInput = (typeof NOTE_INPUTS)[number];

/** 12-28: how Home's feed may be sorted. */
export const NOTE_SORTS = ['newest', 'oldest', 'author'] as const;
export type NoteSort = (typeof NOTE_SORTS)[number];

/** A note's title: its words on one line, cut at a word. The words themselves never change. */
export const noteTitle = (body: string): string => {
  const line = body.replace(/\s+/g, ' ').trim();
  if (line.length <= NOTE_LIMITS.TITLE_CHARS) return line;
  const cut = line.slice(0, NOTE_LIMITS.TITLE_CHARS);
  const space = cut.lastIndexOf(' ');
  return `${(space > 40 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

/** What Home's box may say about its own words: never `plan`, which only the plan import writes. */
export const noteInput = (input: unknown): NoteInput =>
  input === 'spoken' ? 'spoken' : 'typed';
