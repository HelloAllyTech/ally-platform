import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * TE1 phase 1 (PLAN-TE1-PHASE1 steps 4–5): "Here's what I'll do", Put back to the template, the
 * owner's rules, See the prompt and the instruction check. The rules, prompt and check routes
 * answer 404 while Ally's switch (`ASSISTANT_SENTENCES_ENABLED`) is off: screens treat that as
 * "not here yet" and show nothing (`isSwitchedOff`).
 */
export interface AssistantPlan {
  template: { id: string; name: string } | null;
  /** Made from a template that isn't offered any more: nothing to put back. */
  gone: boolean;
  added: {
    lists: { key: string; name: string; line: string }[];
    answers: { n: number; names: string[] };
    checkups: { n: number; at_risk: boolean };
    pack: string | null;
  };
  behaves: { text: string; chip: "rule" | "fixed" }[];
  /** `text` may hold **bold**. */
  aims: { outcome: string; text: string }[];
  later: string;
  /** Rules and goals are saved but not used until Ally turns them on. */
  not_on: boolean;
  /** FIX-14DEC (UI4): on a template's preview only, the setup questions it will ask. */
  asks?: string[];
}

export interface PutBackItem {
  /** `instructions` or `skill:<list key>`. */
  block: string;
  name: string;
  now: string;
  template: string;
}

export interface PutBackOptions {
  gone: boolean;
  items: PutBackItem[];
}

export interface PutBackResult {
  done: string[];
  live: boolean;
  /** Pass back as `values` with the same blocks to undo. */
  undo: Record<string, unknown>;
}

export type AssistantRuleScope = { bot: true } | { list: string } | { procedure: string };

export interface AssistantRule {
  key: string;
  scope: AssistantRuleScope;
  def: Record<string, unknown>;
  hard: boolean;
  on: boolean;
  position: number;
  mode: "live" | "log_only";
  origin?: { template: string; version: number | null; block: string } | null;
  /** The rule as a sentence ("Every reply: ask at most 1 question."). */
  text: string;
  /** The same, as "Here's what I'll do" says it ("It asks one question at a time."). */
  plan: string;
}

export interface PromptSection {
  part: string;
  /** Ally's fixed part: greyed, with a lock. */
  locked: boolean;
  label: string;
  text: string;
}

export interface InstructionLint {
  code: string;
  level: "refuse" | "ask" | "note";
  message: string;
}

export interface InstructionCheck {
  refused: string | null;
  lints: InstructionLint[];
}

/** The switch is off (production): the route isn't there yet. */
export const isSwitchedOff = (error: unknown): boolean =>
  (error as { status?: unknown } | undefined)?.status === 404;

const BASE = (id: string) => `/v1/chatbots/${id}`;
const planTag = (id: string) => ({ type: TAG_TYPES.ASSISTANT_CONFIG, id: `${id}:plan` });
const rulesTag = (id: string) => ({ type: TAG_TYPES.ASSISTANT_CONFIG, id: `${id}:rules` });
const promptTag = (id: string) => ({ type: TAG_TYPES.ASSISTANT_CONFIG, id: `${id}:prompt` });

export const assistantPlanAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /**
     * FIX-14DEC (UI4): "What you get", read from a template before any bot is made: the same view
     * as Here's what I'll do, plus the setup questions it will ask.
     */
    getTemplatePreview: builder.query<AssistantPlan, string>({
      query: templateId => ({
        url: `/v1/assistant-templates/${encodeURIComponent(templateId)}/outline`,
        method: HttpMethod.GET,
      }),
    }),
    getAssistantPlan: builder.query<AssistantPlan, string>({
      query: id => ({ url: `${BASE(id)}/outline`, method: HttpMethod.GET }),
      // A saved setting (instructions, a rule) changes what it says.
      providesTags: (_r, _e, id) => [planTag(id), { type: TAG_TYPES.ASSISTANT_CONFIG, id }],
    }),

    getPutBackOptions: builder.query<PutBackOptions, string>({
      query: id => ({ url: `${BASE(id)}/put-back`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [planTag(id)],
    }),

    putBack: builder.mutation<
      PutBackResult,
      { id: string; blocks: string[]; values?: Record<string, unknown> }
    >({
      query: ({ id, ...body }) => ({
        url: `${BASE(id)}/put-back`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { id }) => [
        planTag(id),
        promptTag(id),
        { type: TAG_TYPES.ASSISTANT_CONFIG, id },
        { type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:lists` },
        TAG_TYPES.BOT_DRAFT,
        TAG_TYPES.CHECKLIST,
      ],
    }),

    getAssistantRules: builder.query<AssistantRule[], string>({
      query: id => ({ url: `${BASE(id)}/rules`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [rulesTag(id)],
    }),

    setAssistantRuleOn: builder.mutation<{ ok: true }, { id: string; key: string; on: boolean }>({
      query: ({ id, key, on }) => ({
        url: `${BASE(id)}/rules/${encodeURIComponent(key)}`,
        method: HttpMethod.PATCH,
        body: { on },
      }),
      invalidatesTags: (_r, _e, { id }) => [rulesTag(id), planTag(id), promptTag(id)],
    }),

    getAssistantPrompt: builder.query<{ sections: PromptSection[] }, string>({
      query: id => ({ url: `${BASE(id)}/prompt`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [promptTag(id), { type: TAG_TYPES.ASSISTANT_CONFIG, id }],
    }),

    checkAssistantInstruction: builder.mutation<InstructionCheck, { id: string; text: string }>({
      query: ({ id, text }) => ({
        url: `${BASE(id)}/instructions/check`,
        method: HttpMethod.POST,
        body: { text },
      }),
    }),
  }),
});

export const {
  useGetTemplatePreviewQuery,
  useGetAssistantPlanQuery,
  useGetPutBackOptionsQuery,
  usePutBackMutation,
  useGetAssistantRulesQuery,
  useSetAssistantRuleOnMutation,
  useGetAssistantPromptQuery,
  useCheckAssistantInstructionMutation,
} = assistantPlanAPI;
