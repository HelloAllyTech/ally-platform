import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Notes (12-15): saved from Home's Note kind through the composer (`kind: "note"`), listed in
 * Recent chats through the composer's chats list (`kind: "note"`), and read by everyone with the
 * Hub in the feed (12-22) or opened read-only here. A note is never edited; its author may withdraw one, which
 * hides it and keeps its words. ally-be `src/product-hub/notes`; needs the `product_hub` toggle.
 */
export type HubNoteInput = "typed" | "spoken" | "plan";

export interface HubNote {
  id: string;
  title: string;
  body: string;
  /** Who wrote it: a person, or (later) the product PM Agent. */
  source: "person" | "pm_agent";
  /** How the words came in. `plan`: a plan saved from Claude Code, copied in from the plans branch. */
  input: HubNoteInput;
  /** A saved plan's file on the plans branch of the private repository; null for any other note. */
  planPath?: string | null;
  authorName: string | null;
  /** When it was posted; an old Roadmap idea (12-28): when it was first written there. */
  createdAt: string;
  /** 12-28: the old Roadmap item it was; null or missing on any other note. */
  oldRoadmapCode?: string | null;
  withdrawnAt: string | null;
  /** The reader wrote it. Missing from an older ally-be, which only served your own notes. */
  mine?: boolean;
  /** The reader wrote it and the agent has not read it yet (12-22). */
  canWithdraw?: boolean;
  /** 12-28: an old Roadmap idea the reader, a product owner, can move to the Roadmap. */
  canMove?: boolean;
  /** 12-24: what happened to it. Missing from an older ally-be. */
  journey?: HubNoteJourney;
}

/** Where a note stands (12-24). ally-be `notes/note-journey.rules.ts` works it out. */
export type HubNoteStatus =
  | "unread"
  | "read"
  | "watching"
  | "bug"
  | "bug_reported"
  | "shortlisted"
  | "with_owner"
  | "declined"
  | "roadmap"
  | "building"
  | "released";

/** One thing the system, or a product owner, did with a note. */
export type HubNoteStep = { at: string } & (
  | { kind: "posted" | "read" | "bug" | "passed" | "released" | "stopped" }
  /** 12-25: what someone said when asked whether it is a bug. */
  | { kind: "bug_reported"; by: string | null; reportId: string | null; code: string | null }
  | { kind: "not_a_bug"; by: string | null }
  | {
      kind: "grouped";
      topic: string;
      others: { id: string; authorName: string | null; body: string; createdAt: string }[];
    }
  | { kind: "not_enough"; needNotes: number; needSignals: number }
  /** 12-25: written up, but refused by the agent's checks: only the kind of problem. */
  | {
      /** `left_out` (12-25): read, and never written up. */
      kind: "not_written" | "left_out";
      why:
        | "unsourced"
        | "already_there"
        | "turned_down"
        | "too_little"
        | "not_good"
        | "off_strategy"
        | "shipped"
        | "not_doing"
        | "strategy_question"
        | "unfinished";
    }
  | { kind: "shortlisted"; title: string }
  /** 12-25: a person is asked what is missing; `no_answer`: nobody could say. */
  | { kind: "asked" | "no_answer"; missing: string }
  /** 12-25: an answer ended the idea. `words` as `declined`'s reason. */
  | { kind: "not_a_problem"; by: string | null; words: string | null }
  | { kind: "same_as"; by: string | null; code: string; title: string | null }
  /** `draftId` only for a product owner, who may open it. */
  | { kind: "proposed"; title: string; draftId: string | null; sources: number }
  /** `reason` only for the note's author and the product owners. */
  | { kind: "declined"; by: string | null; reason: string | null }
  | { kind: "accepted"; by: string | null; title: string; code: string | null }
  /** 12-28: a product owner moved an old Roadmap idea to the Roadmap, without a proposal. */
  | { kind: "moved"; by: string | null; code: string }
  | { kind: "building"; leader: string | null }
);

export interface HubNoteJourney {
  status: HubNoteStatus;
  steps: HubNoteStep[];
  /** How often the Hub agent reads new notes. */
  reads: "daily" | "weekly" | "off";
  /** 12-25: who is being asked whether it is a bug; missing from an older ally-be. */
  bugAsked?: { who: "you" | "writer" | "owners"; name: string | null } | null;
}

/** A row of the team's feed: a note, or an Opportunity whose interview is finished. */
export interface HubFeedItem {
  kind: "note" | "interview";
  /** The note's id, or the idea's. */
  id: string;
  /** Null for an old Roadmap idea with no writer to name. */
  authorUserId: number | null;
  authorName: string | null;
  body: string;
  input: HubNoteInput;
  at: string;
  mine: boolean;
  /** A note of the reader's that the agent has not read yet. */
  canWithdraw: boolean;
  /** 12-24: where a note stands; null on an interview, missing from an older ally-be. */
  status?: HubNoteStatus | null;
  /** 12-28: the old Roadmap item it was. */
  oldRoadmapCode?: string | null;
}

export interface HubFeedPerson {
  userId: number;
  name: string | null;
  count: number;
}

export type HubNoteSort = "newest" | "oldest" | "author";

/** 12-28: what the feed shows, worked out over every note, not only the ones on screen. */
export interface HubFeedQuery {
  q?: string;
  author?: number;
  mine?: boolean;
  oldRoadmap?: boolean;
  sort?: HubNoteSort;
}

/** Home starts with the newest five, and each Show more adds ten (owner, 12-28). */
export const FEED_FIRST = 5;
export const FEED_MORE = 10;

interface HubFeedPageParam {
  offset: number;
  limit: number;
}

export interface HubFeedPage {
  items: HubFeedItem[];
  /** Everyone in the feed, whoever it is filtered to. */
  people: HubFeedPerson[];
  /** How many rows match the search and filter, and how many the old Roadmap left. */
  total: number;
  oldRoadmap: number;
}

// Notes share the ideas tag: a withdraw refreshes Recent chats (the composer's chats list).
const all = [TAG_TYPES.PRODUCT_HUB_IDEAS];

export const productHubNotesApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubNotesFeed: builder.infiniteQuery<HubFeedPage, HubFeedQuery, HubFeedPageParam>({
      infiniteQueryOptions: {
        initialPageParam: { offset: 0, limit: FEED_FIRST },
        getNextPageParam: (page, pages) => {
          const offset = pages.reduce((n, p) => n + p.items.length, 0);
          return page.items.length && offset < page.total
            ? { offset, limit: FEED_MORE }
            : undefined;
        },
      },
      query: ({ queryArg, pageParam }) => ({
        url: ApiEndpoints.PRODUCT_HUB.NOTES_FEED,
        method: HttpMethod.GET,
        params: { ...queryArg, ...pageParam },
      }),
      providesTags: all,
    }),
    getHubNote: builder.query<HubNote, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.NOTE(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    /** 12-28: an old Roadmap idea goes to To build, with its PRD, its number and a leader. */
    moveHubNote: builder.mutation<{ code: string }, { id: string; leaderUserId: number }>({
      query: ({ id, leaderUserId }) => ({
        url: ApiEndpoints.PRODUCT_HUB.NOTE_MOVE(id),
        method: HttpMethod.POST,
        body: { leaderUserId },
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    withdrawHubNote: builder.mutation<HubNote, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.NOTE_WITHDRAW(id), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
  }),
});

export const {
  useGetHubNotesFeedInfiniteQuery,
  useGetHubNoteQuery,
  useMoveHubNoteMutation,
  useWithdrawHubNoteMutation,
} = productHubNotesApi;
