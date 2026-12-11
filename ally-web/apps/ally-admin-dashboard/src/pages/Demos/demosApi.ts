import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "../../api/baseApi";

/** Good Bots → Demos. Shapes match ally-be `bot-draft/demos/demos.service.ts`. */
export interface DemoRow {
  /** The template's id. */
  id: string;
  name: string;
  oneLiner: string;
  forWhom: string;
  icon: string;
  group: string;
  /** The template's safety pack name: its ready-made category. Null when it has none. */
  pack: string | null;
  about: { what?: string; evidence?: string } | null;
  demo: {
    chatbotId: string;
    /** The public page's address id (`/chat/<id>`); null while the page is not live. */
    publicId: string | null;
    live: boolean;
    createdAt: string;
  } | null;
}

const DEMOS_TAG = { type: TAG_TYPES.GOOD_BOTS_DEMOS, id: "LIST" } as const;

export const demosApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** `allowed: false` for everyone not on the list; an error is read the same way. */
    getDemosAccess: builder.query<{ allowed: boolean }, void>({
      query: () => ({ url: "/v1/demos/access", method: HttpMethod.GET }),
    }),
    getDemos: builder.query<{ demos: DemoRow[] }, void>({
      query: () => ({ url: "/v1/demos", method: HttpMethod.GET }),
      providesTags: [DEMOS_TAG],
    }),
    /** Signs the viewer in to their own demo page, so it opens without an emailed code. */
    enterDemo: builder.mutation<{ entered: boolean }, string>({
      query: publicId => ({
        url: `/v1/demos/enter/${encodeURIComponent(publicId)}`,
        method: HttpMethod.POST,
        // The page's visitor cookie is set on this response.
        credentials: "include",
      }),
    }),
    makeDemo: builder.mutation<DemoRow, string>({
      query: templateId => ({ url: `/v1/demos/${templateId}`, method: HttpMethod.POST }),
      invalidatesTags: [DEMOS_TAG],
    }),
  }),
});

export const {
  useGetDemosAccessQuery,
  useGetDemosQuery,
  useMakeDemoMutation,
  useEnterDemoMutation,
} = demosApi;
