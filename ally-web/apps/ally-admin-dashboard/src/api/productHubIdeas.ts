import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Ideas, notes and capture on Hub Home (docs/product-hub/chunks/chunk-04.md; CHUNK-04-NOTES.md
 * "API"). ally-be `src/product-hub/capture`, `/v1/product-hub/ideas/*`. Every route needs the
 * per-user `product_hub` toggle and touches only the caller's own captures. Value lists mirror
 * ally-be `capture.constants.ts`.
 */

export type HubCaptureKind = "idea" | "note";
export type HubIdeaStatus = "new" | "ready_for_interview";
export type HubCaptureSource = "typed" | "spoken";

export interface HubTypeOption {
  id: string;
  key: string;
  name: string;
}

export interface HubIdea {
  id: string;
  kind: HubCaptureKind;
  status: HubIdeaStatus | null;
  title: string;
  words: string;
  source: HubCaptureSource;
  type: HubTypeOption | null;
  area: string | null;
  readyForInterviewAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HubSimilar {
  id: string;
  kind: HubCaptureKind;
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
    kind: HubCaptureKind;
    title: string;
    ownerName: string | null;
    linkedAt: string;
  }[];
  similar: HubSimilar[];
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
    getHubIdeas: builder.query<HubIdea[], HubCaptureKind>({
      query: kind => ({
        url: ApiEndpoints.PRODUCT_HUB.IDEAS,
        method: HttpMethod.GET,
        params: { kind },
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
    /** Saves the words as an idea first, then says what was understood. */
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
    hubIdeaAction: builder.mutation<
      HubIdea,
      { id: string; action: "keep-as-note" | "make-idea" | "start-interview" }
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
  useLinkHubIdeaMutation,
  useUnlinkHubIdeaMutation,
  useHubDictateMutation,
} = productHubIdeasApi;
