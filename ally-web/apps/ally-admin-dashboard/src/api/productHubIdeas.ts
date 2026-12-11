import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Ideas and capture on Hub Home (docs/product-hub/chunks/chunk-04.md; CHUNK-04-NOTES.md "API").
 * ally-be `src/product-hub/capture`, `/v1/product-hub/ideas/*`. Every route needs the per-user
 * `product_hub` toggle and touches only the caller's own ideas. Ideas only (plan HP10): every idea
 * has a state. Value lists mirror ally-be `capture.constants.ts`.
 */

export type HubIdeaState = "not_started" | "in_interview" | "opportunity" | "closed";
export type HubCaptureSource = "typed" | "spoken";

export interface HubTypeOption {
  id: string;
  key: string;
  name: string;
}

export interface HubIdea {
  id: string;
  state: HubIdeaState;
  title: string;
  words: string;
  source: HubCaptureSource;
  type: HubTypeOption | null;
  area: string | null;
  readyForInterviewAt: string | null;
  /** Copied from the old Roadmap (chunk 10a): its old code. Absent on an older ally-be. */
  fromOldRoadmap?: { code: string } | null;
  createdAt: string;
  updatedAt: string;
  /** Latest activity, a question asked or answered included: the Roadmap list's order (chunk 10d). */
  activityAt?: string;
}

export interface HubSimilar {
  id: string;
  state: HubIdeaState;
  title: string;
  ownerName: string | null;
  mine: boolean;
  createdAt: string;
  linked: boolean;
}

export interface HubUnderstood {
  called: boolean;
  skipped: "daily_cap" | "failed" | null;
  title: boolean;
  type: boolean;
  area: boolean;
}

export interface HubCaptureResult {
  idea: HubIdea;
  understood: HubUnderstood;
  similar: HubSimilar[];
}

export interface HubIdeaDetail {
  idea: HubIdea;
  links: {
    id: string;
    state: HubIdeaState;
    title: string;
    ownerName: string | null;
    linkedAt: string;
  }[];
  similar: HubSimilar[];
  /** Its Opportunity, while it is one (absent from an older ally-be). */
  opportunity?: { code: string } | null;
  /**
   * Chunk 10i: the owner may delete it for good (never an Opportunity, never an old Roadmap
   * import). Absent from an older ally-be: no delete offered.
   */
  canDelete?: boolean;
  /** Hub-fixes 12-10: the owner may close it (Not started or In interview, no Opportunity). */
  canClose?: boolean;
  /** The owner may reopen it (Closed, and not closed on the old Roadmap). */
  canReopen?: boolean;
  /** Revamp R6: false when someone else's idea is read (its draft PRD); absent on older reads. */
  mine?: boolean;
}

export interface HubIdeaEdit {
  id: string;
  title?: string;
  typeId?: string | null;
  area?: string | null;
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const all = [tag];
/** Refetch only after a write that went through: a refused one changed nothing. */
const onSuccess = (_r: unknown, error: unknown) => (error ? [] : all);

export const productHubIdeasApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** My ideas, newest first: every state (null) or one. */
    getHubIdeas: builder.query<HubIdea[], HubIdeaState | null>({
      query: state => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEAS,
        method: HttpMethod.GET,
        params: state ? { state } : {},
      }),
      providesTags: all,
    }),
    getHubIdea: builder.query<HubIdeaDetail, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.IDEA(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubIdeaOptions: builder.query<{ types: HubTypeOption[]; areas: string[] }, void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.IDEAS_OPTIONS, method: HttpMethod.GET }),
      providesTags: all,
    }),
    /** Saves the words as a Not started idea first, then says what was understood. */
    captureHubIdea: builder.mutation<HubCaptureResult, { words: string; source: HubCaptureSource }>(
      {
        query: body => ({ url: ApiEndpoints.PRODUCT_HUB.IDEAS, method: HttpMethod.POST, body }),
        invalidatesTags: onSuccess,
      },
    ),
    editHubIdea: builder.mutation<HubIdea, HubIdeaEdit>({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA(id),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    /**
     * Chunk 10f: the first reply in a Not started note's chat starts it. Anything but "go" joins
     * its words; with no type, the likely one is picked and named.
     */
    startHubIdeaFromChat: builder.mutation<
      { idea: HubIdea; pickedType: string | null },
      { id: string; words: string }
    >({
      query: ({ id, words }) => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA_ACTION(id, "start-from-chat"),
        method: HttpMethod.POST,
        body: { words },
      }),
      invalidatesTags: onSuccess,
    }),
    /** Not started → In interview; Closed → Not started (reopen); close (hub-fixes 12-10). */
    hubIdeaAction: builder.mutation<
      HubIdea,
      { id: string; action: "start-interview" | "reopen" | "close" }
    >({
      query: ({ id, action }) => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA_ACTION(id, action),
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
    linkHubIdea: builder.mutation<void, { id: string; linkedId: string }>({
      query: ({ id, linkedId }) => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA_LINKS(id),
        method: HttpMethod.POST,
        body: { linkedId },
      }),
      invalidatesTags: onSuccess,
    }),
    unlinkHubIdea: builder.mutation<void, { id: string; linkedId: string }>({
      query: ({ id, linkedId }) => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEA_LINK(id, linkedId),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: onSuccess,
    }),
    /** Chunk 10i: the owner deletes the idea for good, with its chat, answers and pieces. */
    deleteHubIdea: builder.mutation<void, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.IDEA(id), method: HttpMethod.DELETE }),
      invalidatesTags: onSuccess,
    }),
    /** The Home mic: one clip to editable text. Needs only the Hub toggle. */
    hubDictate: builder.mutation<{ text: string; durationMs: number }, FormData>({
      query: body => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEAS_DICTATION,
        method: HttpMethod.POST,
        body,
      }),
    }),
  }),
});

export const {
  useGetHubIdeasQuery,
  useGetHubIdeaQuery,
  useGetHubIdeaOptionsQuery,
  useCaptureHubIdeaMutation,
  useEditHubIdeaMutation,
  useHubIdeaActionMutation,
  useStartHubIdeaFromChatMutation,
  useLinkHubIdeaMutation,
  useUnlinkHubIdeaMutation,
  useDeleteHubIdeaMutation,
  useHubDictateMutation,
} = productHubIdeasApi;
