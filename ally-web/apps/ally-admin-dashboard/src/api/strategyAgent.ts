import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import type {
  StrategyAgentMe,
  StrategyAgentState,
  StrategyAnswerBody,
  StrategyBudgetView,
  StrategyDocument,
  StrategyDocumentResponse,
  StrategyEvidence,
  StrategyQuestionView,
  StrategyRefreshResponse,
  StrategyRun,
  StrategySettings,
  StrategySettingsPatch,
  StrategyVersionSummary,
} from "@types";

import { baseAPI } from "./baseApi";

/** The answer call: the card's id plus the body the contract names, and nothing else. */
export type StrategyAnswerInput = StrategyAnswerBody & { id: string };

/** Only the contract's fields go on the wire, whatever the caller passed along. */
export const strategyAnswerBodyOf = ({
  kind,
  choice,
  freeText,
  confidence,
}: StrategyAnswerInput): StrategyAnswerBody => ({
  kind,
  ...(choice !== undefined ? { choice } : {}),
  ...(freeText !== undefined ? { freeText } : {}),
  ...(confidence !== undefined ? { confidence } : {}),
});

/**
 * Roadmap → Strategy (`docs/strategy-agent/api.md`). The owner's answer replaces the cached feed
 * with the refreshed one the server returns (the slot is already refilled there), so answering
 * never waits on a refetch. Everything else invalidates, and the `/strategy-agent` socket plus a
 * 30 s poll of `/state` keep the page current.
 */
export const strategyAgentAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getStrategyAgentMe: builder.query<StrategyAgentMe, void>({
      query: () => ({ url: ApiEndpoints.STRATEGY_AGENT.ME, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STRATEGY_AGENT_ME],
    }),

    getStrategyAgentDocument: builder.query<StrategyDocumentResponse, void>({
      query: () => ({ url: ApiEndpoints.STRATEGY_AGENT.DOCUMENT, method: HttpMethod.GET }),
      transformResponse: (response: Partial<StrategyDocumentResponse> | null) => ({
        document: response?.document ?? null,
        scoreTrend: response?.scoreTrend ?? [],
        openIssues: response?.openIssues ?? [],
        ownerSeenVersion: response?.ownerSeenVersion ?? null,
      }),
      providesTags: [{ type: TAG_TYPES.STRATEGY_AGENT_DOCUMENT, id: "LATEST" }],
    }),

    getStrategyAgentVersions: builder.query<StrategyVersionSummary[], void>({
      query: () => ({ url: ApiEndpoints.STRATEGY_AGENT.VERSIONS, method: HttpMethod.GET }),
      transformResponse: (response: { versions?: StrategyVersionSummary[] } | null) =>
        response?.versions ?? [],
      providesTags: [{ type: TAG_TYPES.STRATEGY_AGENT_DOCUMENT, id: "VERSIONS" }],
    }),

    /**
     * One version's document. api.md says "the same `document` shape as above": accept either the
     * bare document or `{ document }`, so the history works whichever the server sends.
     */
    getStrategyAgentVersion: builder.query<StrategyDocument | null, number>({
      query: version => ({
        url: ApiEndpoints.STRATEGY_AGENT.VERSION(version),
        method: HttpMethod.GET,
      }),
      transformResponse: (
        response: StrategyDocument | { document?: StrategyDocument | null } | null,
      ) => {
        if (!response) return null;
        if ("document" in response) return response.document ?? null;
        return response as StrategyDocument;
      },
      // A version never changes once written.
      keepUnusedDataFor: 600,
    }),

    getStrategyAgentEvidence: builder.query<StrategyEvidence, string>({
      query: id => ({ url: ApiEndpoints.STRATEGY_AGENT.EVIDENCE(id), method: HttpMethod.GET }),
      keepUnusedDataFor: 600,
    }),

    /**
     * Owner: the version now seen. It deliberately invalidates nothing, so the "changed since you
     * last looked" marks stay up for the rest of this visit.
     */
    markStrategyDocumentSeen: builder.mutation<unknown, { version: number }>({
      query: ({ version }) => ({
        url: ApiEndpoints.STRATEGY_AGENT.DOCUMENT_SEEN,
        method: HttpMethod.POST,
        body: { version },
      }),
    }),

    getStrategyAgentState: builder.query<StrategyAgentState, void>({
      query: () => ({ url: ApiEndpoints.STRATEGY_AGENT.STATE, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STRATEGY_AGENT_STATE],
    }),

    answerStrategyQuestion: builder.mutation<{ feed: StrategyQuestionView[] }, StrategyAnswerInput>(
      {
        query: input => ({
          url: ApiEndpoints.STRATEGY_AGENT.ANSWER(input.id),
          method: HttpMethod.POST,
          body: strategyAnswerBodyOf(input),
        }),
        async onQueryStarted(_input, { dispatch, queryFulfilled }) {
          try {
            const { data } = await queryFulfilled;
            if (!Array.isArray(data?.feed)) return;
            dispatch(
              strategyAgentAPI.util.updateQueryData("getStrategyAgentState", undefined, state => {
                state.feed = data.feed;
              }),
            );
          } catch {
            // The card shows the refusal; a 409 refetches the state there.
          }
        },
      },
    ),

    refreshStrategyAgent: builder.mutation<StrategyRefreshResponse, void>({
      query: () => ({ url: ApiEndpoints.STRATEGY_AGENT.REFRESH, method: HttpMethod.POST }),
      invalidatesTags: [TAG_TYPES.STRATEGY_AGENT_STATE, TAG_TYPES.STRATEGY_AGENT_RUNS],
    }),

    /** An edit to an element, or a new statement when `elementId` is absent. */
    editStrategySection: builder.mutation<
      { editId: string },
      { sectionKey: string; elementId?: string; text: string }
    >({
      query: ({ sectionKey, elementId, text }) => ({
        url: ApiEndpoints.STRATEGY_AGENT.SECTION_EDIT(sectionKey),
        method: HttpMethod.POST,
        body: elementId ? { elementId, text } : { text },
      }),
      invalidatesTags: [
        { type: TAG_TYPES.STRATEGY_AGENT_DOCUMENT, id: "LATEST" },
        TAG_TYPES.STRATEGY_AGENT_STATE,
      ],
    }),

    commentStrategySection: builder.mutation<
      { editId: string },
      { sectionKey: string; text: string }
    >({
      query: ({ sectionKey, text }) => ({
        url: ApiEndpoints.STRATEGY_AGENT.SECTION_COMMENT(sectionKey),
        method: HttpMethod.POST,
        body: { text },
      }),
      invalidatesTags: [TAG_TYPES.STRATEGY_AGENT_STATE],
    }),

    getStrategyAgentSettings: builder.query<StrategySettings, void>({
      query: () => ({ url: ApiEndpoints.STRATEGY_AGENT.SETTINGS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STRATEGY_AGENT_SETTINGS],
    }),

    updateStrategyAgentSettings: builder.mutation<StrategySettings, StrategySettingsPatch>({
      query: body => ({
        url: ApiEndpoints.STRATEGY_AGENT.SETTINGS,
        method: HttpMethod.PATCH,
        body,
      }),
      // The spending limit and the pause switch show in the state's budget and status strip.
      invalidatesTags: [TAG_TYPES.STRATEGY_AGENT_SETTINGS, TAG_TYPES.STRATEGY_AGENT_STATE],
    }),

    getStrategyAgentBudget: builder.query<StrategyBudgetView, void>({
      query: () => ({ url: ApiEndpoints.STRATEGY_AGENT.BUDGET, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.STRATEGY_AGENT_STATE],
    }),

    getStrategyAgentRuns: builder.query<StrategyRun[], { limit?: number } | void>({
      query: arg => ({
        url: ApiEndpoints.STRATEGY_AGENT.RUNS,
        method: HttpMethod.GET,
        params: { limit: (arg && arg.limit) || 20 },
      }),
      transformResponse: (response: { runs?: StrategyRun[] } | null) => response?.runs ?? [],
      providesTags: [TAG_TYPES.STRATEGY_AGENT_RUNS],
    }),
  }),
});

export const {
  useGetStrategyAgentMeQuery,
  useGetStrategyAgentDocumentQuery,
  useGetStrategyAgentVersionsQuery,
  useGetStrategyAgentVersionQuery,
  useGetStrategyAgentEvidenceQuery,
  useMarkStrategyDocumentSeenMutation,
  useGetStrategyAgentStateQuery,
  useAnswerStrategyQuestionMutation,
  useRefreshStrategyAgentMutation,
  useEditStrategySectionMutation,
  useCommentStrategySectionMutation,
  useGetStrategyAgentSettingsQuery,
  useUpdateStrategyAgentSettingsMutation,
  useGetStrategyAgentBudgetQuery,
  useGetStrategyAgentRunsQuery,
} = strategyAgentAPI;
