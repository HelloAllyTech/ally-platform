import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** MESH3: when a part's own model writes the turn it leads. */
export type PartWhen = "always" | "hard" | "asked";

export interface PartAi {
  model?: string;
  when?: PartWhen;
  steps?: number;
}

/** The screen part a recipe part belongs to (FX15 F8's part list). */
export type ScreenPart =
  | "knowledge"
  | "instructions"
  | "lists"
  | "flows"
  | "safety"
  | "languages"
  | "channels"
  | "memory"
  | "rules";

export interface PartAiView {
  ref: string;
  screenPart: ScreenPart;
  label: string | null;
  hasModel: boolean;
  locked: boolean;
  setting: PartAi | null;
  effective: { model: string | null; source: ModelSource };
  /** MESH3-FX D: why its own model can't be chosen now, or null. */
  pickReason: PickReason | null;
  /** FX20 B2: the bot's models this part can't run, with the server's reason. */
  cannotRun?: { model: string; reason: string; message: string }[];
  /** FX17 D5: a saved model takes effect once model routing is on ("routing"); null: now. */
  waitsFor?: "routing" | null;
  /** Null for anyone but the bot's creator (only the payer sees amounts). */
  costPerReplyMicros: number | null;
  pricedOn: string;
  /** MESH5: a model Ally approved for this part's job (only where the builder chose their own). */
  suggestion?: {
    model: string;
    why: "cheaper" | "better";
    testedOn: string;
    sources: Array<"live" | "bench">;
  } | null;
}

/** MESH5: the four helpers, in the order they run. */
export type RecipeHelper = "fact_check" | "translate" | "tone" | "summarise";

/** MESH5: the helpers card, while the helpers switch is on. */
export interface HelpersView {
  on: RecipeHelper[];
  options: Array<{
    id: RecipeHelper;
    /** Seconds it may add to a reply; 0 for the summariser (after the chat). */
    addsS: number;
    /** Null for anyone but the bot's creator. */
    costPerReplyMicros: number | null;
  }>;
}

export interface RecipeView {
  enabled: true;
  readOnly: boolean;
  parts: PartAiView[];
  helpers?: HelpersView;
  bot: { time_s: number | null; maxTimeS: number; minTimeS: number };
  embedding: {
    model: string;
    /** MESH3-FX B: the bot's latest re-read job, or null when it never had one. */
    job: RereadJob | null;
  };
  models: Array<{
    model: string;
    costPerReplyMicros: number | null;
    /** MESH3-FX D: false with a reason the picker shows. */
    available: boolean;
    reason: PickReason | null;
  }>;
}

/** MESH3-FX D: where a part's model comes from. Labels are written from it. */
export type ModelSource = "part" | "bot" | "ally";
export type PickReason = "router_off" | "not_routed" | "unpriced";

/** MESH3-FX D (M3-6): which platform switches are on, from the server. */
export interface PlatformSwitches {
  recipe: boolean;
  wallet: boolean;
  router: boolean;
  /** MESH4: the Copilot's model and cost tools, and Undo to last published. */
  copilotModels?: boolean;
  /** MESH5: the shelf, the four helpers, the part designer and shared model wisdom. */
  shelf?: boolean;
  helpers?: boolean;
  designer?: boolean;
  wisdom?: boolean;
}

export type RereadJobState = "queued" | "running" | "succeeded" | "failed" | "cancelled";

/** One re-read, as the server records it. `done` and `total` are live passages. */
export interface RereadJob {
  id: string;
  model: string;
  state: RereadJobState;
  done: number;
  total: number;
  failureReason: "documents_failed" | "lease_expired" | "error" | "interrupted" | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface StagedRecipe {
  parts: Record<string, PartAi>;
  bot?: { time_s?: number; steps?: number };
}

/**
 * FX17 F3 (T16-1): only what changes. A key or part given as null goes back to the bot's default;
 * parts and keys not named stay exactly as they are (the server's `patchRecipe`).
 */
export interface RecipePatch {
  parts?: Record<string, { [K in keyof PartAi]?: PartAi[K] | null } | null>;
  bot?: { time_s?: number | null; steps?: number | null } | null;
  /** MESH5: the whole helpers list; null takes them all away. */
  helpers?: RecipeHelper[] | null;
}

/** The patch that sets one part to `next` exactly (every key it lacks back to the default). */
export const partPatch = (ref: string, next: PartAi): RecipePatch => ({
  parts: {
    [ref]: Object.keys(next).length
      ? { model: next.model ?? null, when: next.when ?? null, steps: next.steps ?? null }
      : null,
  },
});

export interface RereadEstimate {
  model: string;
  current: string;
  documents: number;
  passages: number;
  tokens: number;
  costMicros: number;
  pricedOn: string;
  allowed: boolean;
  reason: string | null;
}

const R = () => ApiEndpoints.RECIPE;
const recipeTag = (id: string) => ({ type: TAG_TYPES.CREDITS, id: `recipe:${id}` });

export const recipeApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getPlatformSwitches: builder.query<PlatformSwitches, void>({
      query: () => ({ url: R().SWITCHES, method: HttpMethod.GET }),
    }),
    getRecipe: builder.query<RecipeView, string>({
      // A running re-read polls it (`pollingInterval` at the call site) for its progress.
      query: id => ({ url: R().VIEW(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => [recipeTag(id)],
    }),
    stageRecipe: builder.mutation<unknown, { id: string; patch: RecipePatch }>({
      query: ({ id, patch }) => ({ url: R().VIEW(id), method: HttpMethod.PUT, body: { patch } }),
      invalidatesTags: (_r, _e, { id }) => [recipeTag(id)],
    }),
    getRereadEstimate: builder.query<RereadEstimate, { id: string; model: string }>({
      query: ({ id, model }) => ({
        url: R().REREAD(id),
        method: HttpMethod.GET,
        params: { model },
      }),
    }),
    startReread: builder.mutation<
      { estimate: RereadEstimate; jobId: string | null },
      { id: string; model: string }
    >({
      query: ({ id, model }) => ({ url: R().REREAD(id), method: HttpMethod.POST, body: { model } }),
      invalidatesTags: (_r, _e, { id }) => [recipeTag(id)],
    }),
  }),
});

export const {
  useGetPlatformSwitchesQuery,
  useGetRecipeQuery,
  useStageRecipeMutation,
  useGetRereadEstimateQuery,
  useStartRereadMutation,
} = recipeApi;
