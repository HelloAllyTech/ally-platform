import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "../../../api/baseApi";

/**
 * GR1: Settings → Safety rules. Shapes match ally-be `bot-draft/home/safety-rules.service.ts`.
 * Every change is staged in the working copy and reaches people through Publish changes.
 */

export type RuleLevel = "floor" | "protected" | "adjustable";
export type RuleKind =
  | "crisis"
  | "topic_never"
  | "decline_wording"
  | "disclaimer"
  | "escalation"
  | "audience"
  | "language"
  | "domain"
  | "honesty";
export type RuleStatus = "on" | "tightened" | "reworded" | "off";

export interface SafetyRuleView {
  id: string;
  name: string;
  does: string;
  kind: RuleKind;
  level: RuleLevel;
  rewordable: boolean;
  harm: string | null;
  consequence: string | null;
  tighten: { id: string; name: string }[];
  line: string | null;
  examples: number;
  status: RuleStatus;
  text: string | null;
  tightenId: string | null;
  reason: string | null;
  pending: boolean;
}

export type OwnRuleKind = "never" | "always" | "handover";

export interface OwnRuleView {
  id: string;
  kind: OwnRuleKind;
  when: string;
  say: string | null;
  examples: number;
  pending: boolean;
  legacy: boolean;
}

export interface SafetyRulesView {
  pack: { id: string; name: string } | null;
  rules: SafetyRuleView[];
  own: OwnRuleView[];
  version: string;
  neverVersion: string;
  handoverOn: boolean;
  pending: number;
}

export type SafetyRuleChange =
  | { op: "off"; ruleId: string; reason: string }
  | { op: "on"; ruleId: string }
  | { op: "tighten"; ruleId: string; tightenId?: string | null; text?: string | null }
  | { op: "reword"; ruleId: string; text: string }
  | { op: "standard"; ruleId: string }
  | {
      op: "add";
      kind: OwnRuleKind;
      when: string;
      say?: string;
      example?: { send: string; expect: string } | null;
    }
  | { op: "remove"; ruleId: string };

export interface TryRuleResult {
  reply: string;
  applies: boolean;
  followed: boolean;
  why: string | null;
  failed: boolean;
}

const url = (id: string) => `/v1/chatbots/${id}/safety-rules`;
const tag = (id: string) => ({ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:safety-rules` });

export const safetyRulesApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getSafetyRules: builder.query<SafetyRulesView, string>({
      query: id => ({ url: url(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [tag(id)],
    }),
    changeSafetyRule: builder.mutation<
      SafetyRulesView,
      { id: string; version: string; change: SafetyRuleChange }
    >({
      query: ({ id, version, change }) => ({
        url: url(id),
        method: HttpMethod.PATCH,
        body: { change, version },
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(safetyRulesApi.util.upsertQueryData("getSafetyRules", id, data));
        } catch {
          // The caller shows the refusal.
        }
      },
      // The header's "changes not published yet" follows every save (UX3 U10).
      invalidatesTags: r => (r ? [TAG_TYPES.CHECKLIST] : []),
    }),
    trySafetyRule: builder.mutation<
      TryRuleResult,
      { id: string; rule: { kind: OwnRuleKind; when: string; say?: string }; message: string }
    >({
      query: ({ id, ...body }) => ({ url: `${url(id)}/try`, method: HttpMethod.POST, body }),
    }),
  }),
});

export const { useGetSafetyRulesQuery, useChangeSafetyRuleMutation, useTrySafetyRuleMutation } =
  safetyRulesApi;
