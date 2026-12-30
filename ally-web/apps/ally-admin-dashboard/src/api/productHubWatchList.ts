import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

export type HubWatchKind = "competitor" | "partner" | "target" | "place";

export interface HubWatchSource {
  url: string;
  title: string;
}

export interface HubWatchChange {
  id: string;
  /** YYYY-MM-DD, the day it happened. */
  day: string;
  big: boolean;
  text: string;
  sources: HubWatchSource[];
}

/** A closer look someone, or the agent itself, asked for. */
export interface HubWatchDive {
  id: string;
  status: "waiting" | "working" | "done" | "failed";
  question: string;
  text: string;
  sources: HubWatchSource[];
  /** Null: the agent asked. */
  askedByName: string | null;
  createdAt: string;
}

export interface HubWatchItem {
  id: string;
  name: string;
  kind: HubWatchKind;
  url: string | null;
  why: string;
  byAgent: boolean;
  addedByName: string | null;
  /** Null: not looked at yet. */
  checkedAt: string | null;
  /** Newest first. */
  changes: HubWatchChange[];
  dives: HubWatchDive[];
}

export interface HubWatchList {
  canEdit: boolean;
  /** False while the agent, or its "Watch list" source, is off. */
  on: boolean;
  items: HubWatchItem[];
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const P = ApiEndpoints.PRODUCT_HUB;

export const productHubWatchListApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubWatchList: builder.query<HubWatchList, void>({
      query: () => P.WATCH_LIST,
      providesTags: [tag],
    }),
    addHubWatch: builder.mutation<
      HubWatchList,
      { name: string; kind: HubWatchKind; url?: string; why?: string }
    >({
      query: body => ({ url: P.WATCH_LIST, method: HttpMethod.POST, body }),
      invalidatesTags: (_r, error) => (error ? [] : [tag]),
    }),
    removeHubWatch: builder.mutation<HubWatchList, string>({
      query: id => ({ url: P.WATCH_ITEM(id), method: HttpMethod.DELETE }),
      invalidatesTags: (_r, error) => (error ? [] : [tag]),
    }),
    lookHubWatch: builder.mutation<HubWatchList, { id: string; question?: string }>({
      query: ({ id, ...body }) => ({ url: P.WATCH_LOOK(id), method: HttpMethod.POST, body }),
      invalidatesTags: (_r, error) => (error ? [] : [tag]),
    }),
  }),
});

export const {
  useGetHubWatchListQuery,
  useAddHubWatchMutation,
  useRemoveHubWatchMutation,
  useLookHubWatchMutation,
} = productHubWatchListApi;
