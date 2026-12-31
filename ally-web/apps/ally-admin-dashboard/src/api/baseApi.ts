import {
  BaseQueryFn,
  createApi,
  FetchArgs,
  fetchBaseQuery,
  FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react";
import { toast } from "sonner";

import { ApiEndpoints, HttpMethod, LOCAL_STORAGE_KEYS, TAG_TYPES, en } from "@constants";
import { RefreshResponse } from "@types";

import { hasOwnSignIn, loginPathWithNext } from "../utils/loginRedirect";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export const handleLogout = () => {
  const wasSignedIn = localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED) === "true";
  localStorage.removeItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN);
  localStorage.removeItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN);
  localStorage.removeItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED);

  // A session that ran out mid-use: reload the page they are on. Signed out, the admin shows the
  // login screen at this same URL and logging in leaves them here, so they keep their place with
  // no redirect to /login. (Not for someone who was never signed in: reloading there would just
  // repeat the failing request, so they take the redirect below.)
  if (wasSignedIn) {
    window.location.reload();
    return;
  }

  // Raw window.location bypasses the router basename - prefix the Vite base
  // (the app lives under /admin in production, / everywhere else). `next` brings them back to
  // the page they were on once they log in again (A1).
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const { pathname, search, hash } = window.location;
  const inApp = base && pathname.startsWith(base) ? pathname.slice(base.length) || "/" : pathname;
  // Ally Storypot is already showing its own sign-in screen at this address: stay on it.
  if (hasOwnSignIn(inApp)) return;
  window.location.href = base + loginPathWithNext(inApp, search, hash);
};

const baseQuery = fetchBaseQuery({
  baseUrl: `${API_BASE_URL}/api`,
  prepareHeaders: headers => {
    const token = localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN);
    if (token) {
      headers.set("authorization", `Bearer ${token}`);
    }
    return headers;
  },
});

/**
 * Reads whose 403 is expected for some roles and handled by the caller: no toast. A function, not
 * a constant: read at module load it breaks every suite that mocks `@constants` wholesale.
 */
export const silentForbiddenReads = (): string[] => [
  ApiEndpoints.AUTH.GET_USER_PREFERENCES,
  // Product Manual's "Save to my drafts": a 403 means no Idea role, and the tray says so in words.
  ApiEndpoints.PRODUCT_MANUAL.DRAFTS,
  // UX2 (§9): the sign-in screen says why in its own words; two toasts for one error otherwise.
  ApiEndpoints.AUTH.GENERATE_OTP,
  ApiEndpoints.AUTH.VERIFY_OTP,
  // The daily email's pick page: a pair sent to someone else is a 403 the page explains.
  ApiEndpoints.ROADMAP_PAIRS.PICK_SUFFIX,
  ApiEndpoints.ROADMAP_PAIRS.SKIP_SUFFIX,
  // The board's own error state says it; a second toast for the same 403 is noise.
  ApiEndpoints.ROADMAP_PAIRS.NEXT,
  // FX21 TA-11: every builder's header asks whether to show Demos; a refusal just hides it.
  "/v1/demos/access",
];

/**
 * This function wraps the base query to handle authentication token refresh.
 * When a 401 error is received, it attempts to refresh the access token using
 * the refresh token. If successful, it retries the original request.
 */
const baseQueryWithReauth: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  store,
  extraOptions,
) => {
  try {
    let result;
    try {
      result = await baseQuery(args, store, extraOptions);
    } catch (error) {
      // The raw error (often a bare "TypeError: Failed to fetch") used to be
      // interpolated straight into the toast — a technical string with no
      // action the user can take. Keep the detail in the console for
      // debugging; show only the curated message.
      // eslint-disable-next-line no-console
      console.error(en.error.apiRequestFailed, error);
      toast.error(en.error.apiRequestFailed);
      throw error;
    }

    if (result.error && result.error.status === 401) {
      const accessToken = localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN);
      const refreshToken = localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN);

      if (!accessToken || !refreshToken) {
        handleLogout();
        return result;
      }

      try {
        const refreshResult = await baseQuery(
          { url: ApiEndpoints.AUTH.REFRESH, method: HttpMethod.POST, body: { refreshToken } },
          store,
          extraOptions,
        );

        if (!refreshResult.data) {
          // Only a refusal of the refresh token means the session is over. A network error or
          // 5xx is ally-be restarting (every deploy) — logging out then threw away a good
          // session. Hand back that error instead so the caller can retry once the API is up.
          const refreshStatus = refreshResult.error?.status;
          const isSessionRejected =
            typeof refreshStatus === "number" && refreshStatus >= 400 && refreshStatus < 500;
          if (refreshResult.error && !isSessionRejected) {
            return { error: refreshResult.error };
          }
          handleLogout();
          throw new Error(en.error.noRefreshDataReceived);
        }

        const tokens = refreshResult.data as RefreshResponse;

        localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN, tokens.accessToken);
        localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN, tokens.refreshToken);

        try {
          result = await baseQuery(args, store, extraOptions);
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error(en.error.tokenRefreshFailed, error);
          toast.error(en.error.tokenRefreshFailed);
          throw error;
        }
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error(en.error.tokenRefreshFailed, error);
        toast.error(en.error.tokenRefreshFailed);
        handleLogout();
        return result;
      }
    } else if (result.error && result.error.status === 403) {
      // Previously fell straight through with no handling at all — every
      // caller had to remember to check `isError` on its own to learn a
      // request was forbidden, which is exactly what let AI Lab's list tabs
      // render "forbidden" identically to "genuinely empty" (see
      // AiLabErrorState / the AI Lab tabs). One consistent toast here means
      // every endpoint gets a permission message even when the calling
      // component only checks `isError`.
      // Except a read every signed-in admin makes at start whose 403 is expected and handled:
      // the saved sidebar order (only holders of the preference grant have one; a clinical
      // advisor does not), which otherwise greeted them with this toast on every load.
      const url = typeof args === "string" ? args : args.url;
      // TF1 round 2 (Saathi B-11): the responder agreement is asked for in a dialog by the caller;
      // "You don't have permission" on top of it told an owner something untrue.
      const code = (result.error.data as { errorCode?: unknown } | undefined)?.errorCode;
      const handled = code === "responder_agreement_required";
      if (!handled && !silentForbiddenReads().some(path => url.split("?")[0].endsWith(path))) {
        toast.error(en.error.forbidden);
      }
    }

    return result;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(en.error.apiRequestFailed, error);
    toast.error(en.error.apiRequestFailed);
    return { error: { status: "FETCH_ERROR", error: String(error) } };
  }
};

export const baseAPI = createApi({
  reducerPath: "baseAPI",
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    TAG_TYPES.PARTNER_SSO,
    TAG_TYPES.NOTIFICATIONS,
    TAG_TYPES.GOOD_BOTS_DEMOS,
    TAG_TYPES.ROADMAP_PAIR_NEXT,
    TAG_TYPES.ASSISTANT_COPILOT_THREAD,
    TAG_TYPES.ASSISTANT_MISTAKES,
    TAG_TYPES.ASSISTANT_COPILOT_CHECK,
    TAG_TYPES.ASSISTANT_CHANGE_HISTORY,
    TAG_TYPES.ASSISTANT_CONFIG,
    TAG_TYPES.ASSISTANT_INTERVIEW,
    TAG_TYPES.USERS,
    TAG_TYPES.BOT_DRAFT,
    TAG_TYPES.CHECKLIST,
    TAG_TYPES.CHECKUP,
    TAG_TYPES.SOURCES,
    TAG_TYPES.SCORECARD,
    TAG_TYPES.INBOX,
    TAG_TYPES.TENANTS,
    TAG_TYPES.SESSION_EVENTS,
    TAG_TYPES.SESSION_EVENT_TAGS,
    TAG_TYPES.SIMULATION,
    TAG_TYPES.SCENARIO_VERSIONS,
    TAG_TYPES.SIMULATION_EVENTS,
    TAG_TYPES.SIMULATION_PATHS,
    TAG_TYPES.SCENARIO_PATHS,
    TAG_TYPES.EACH_SESSION,
    TAG_TYPES.TRIGGER_WARNINGS,
    TAG_TYPES.LANGUAGE_GLOSSARY,
    TAG_TYPES.GLOSSARY_ADHERENCE,
    TAG_TYPES.HELPER_TAGS,
    TAG_TYPES.FILLER_TAGS,
    TAG_TYPES.COMPETENCIES,
    TAG_TYPES.COMPETENCY_BEHAVIOURS,
    TAG_TYPES.COMPETENCY_CLUSTERS,
    TAG_TYPES.AGENT_TEST_CASES,
    TAG_TYPES.ADMIN_TENANTS,
    TAG_TYPES.CUSTOM_FIELD_TYPES,
    TAG_TYPES.CUSTOM_FIELDS_ENABLED,
    TAG_TYPES.CHARACTER_LIBRARY_ENABLED,
    TAG_TYPES.PROGRESS_DASHBOARD_ENABLED,
    TAG_TYPES.TEXT_CHAT_ROLEPLAY_ENABLED,
    TAG_TYPES.SCRIBE_NOTE_CREATION_ENABLED,
    TAG_TYPES.I18N_TRANSLATIONS,
    TAG_TYPES.SETTINGS,
    TAG_TYPES.USER_PREFERENCES,
    TAG_TYPES.ROLEPLAY_SESSION_LOGS,
    TAG_TYPES.COHORTS,
    TAG_TYPES.COHORT_MEMBERS,
    TAG_TYPES.COHORT_RESTRICTIONS,
    TAG_TYPES.COMFORT_AUDIO_LIBRARY,
    TAG_TYPES.WHATSAPP_BOT_DOCUMENTS,
    TAG_TYPES.WHATSAPP_BOT_STATS,
    TAG_TYPES.WHATSAPP_BOT_TEMPLATES,
    TAG_TYPES.ASSISTANT_TEMPLATES_ADMIN,
    TAG_TYPES.WHATSAPP_BOT_SETTINGS,
    TAG_TYPES.WHATSAPP_BOT_NUMBERS,
    TAG_TYPES.CHATBOTS,
    TAG_TYPES.DIRECTORY_ENTRIES,
    TAG_TYPES.DIRECTORY_COLLECTIONS,
    TAG_TYPES.CHATBOT_DETAIL,
    TAG_TYPES.CONNECTORS,
    TAG_TYPES.WHATSAPP_BOT_CONVERSATIONS,
    TAG_TYPES.WHATSAPP_BOT_UNANSWERED,
    TAG_TYPES.WHATSAPP_BOT_ANALYTICS,
    TAG_TYPES.WHATSAPP_BOT_PHONE_MAPPINGS,
    TAG_TYPES.TRACKS_V2,
    TAG_TYPES.COMPONENT_LIBRARY,
    TAG_TYPES.COURSE_DISCUSSION,
    TAG_TYPES.BLOGS,
    TAG_TYPES.LANDING_PAGES,
    TAG_TYPES.STORYPOT,
    TAG_TYPES.STORYPOT_ADMIN,
    TAG_TYPES.BLOG_REVIEW,
    TAG_TYPES.PRODUCT_UPDATES,
    TAG_TYPES.CRM_CONTACTS,
    TAG_TYPES.STAFF_TODOS,
    TAG_TYPES.IMAGE_LIBRARY,
    TAG_TYPES.IMAGE_STUDIO_HISTORY,
    TAG_TYPES.IMAGE_STUDIO_CAST_SHEETS,
    TAG_TYPES.SUPER_DUPER_ADMINS,
    TAG_TYPES.PRODUCT_ROADMAP_OPPORTUNITIES,
    TAG_TYPES.PRODUCT_ROADMAP_VOTE_BUDGET,
    TAG_TYPES.PRODUCT_ROADMAP_BREADTH,
    TAG_TYPES.PRODUCT_ROADMAP_FACETS,
    TAG_TYPES.PRODUCT_ROADMAP_GOALS,
    TAG_TYPES.PRODUCT_ROADMAP_STRATEGY_GOALS,
    TAG_TYPES.PRODUCT_ROADMAP_RANK_WEIGHTS,
    TAG_TYPES.PRODUCT_ROADMAP_STRATEGY_CONTEXT,
    TAG_TYPES.PRODUCT_ROADMAP_GOAL_IMPACT,
    TAG_TYPES.PRODUCT_ROADMAP_OWNERS,
    TAG_TYPES.PRODUCT_ROADMAP_COMMENTS,
    TAG_TYPES.PRODUCT_ROADMAP_VOTERS,
    TAG_TYPES.PRODUCT_ROADMAP_INTERVIEWS,
    TAG_TYPES.PRODUCT_ROADMAP_IDEA_DRAFTS,
    TAG_TYPES.PRODUCT_ROADMAP_SAVED_VIEWS,
    TAG_TYPES.ROADMAP_V2_ROLES,
    TAG_TYPES.ROADMAP_V2_RELEASE,
    TAG_TYPES.ROADMAP_V2_ROLE,
    TAG_TYPES.ROADMAP_V2_ITEMS,
    TAG_TYPES.PRODUCT_ROADMAP_VIEW_ORDER,
    TAG_TYPES.AI_LAB_SKILLS,
    TAG_TYPES.AI_LAB_VARIABLES,
    TAG_TYPES.AI_LAB_VALUES,
    TAG_TYPES.AI_LAB_RUNS,
    TAG_TYPES.AI_LAB_EVALUATORS,
    TAG_TYPES.AI_LAB_ASSIGNMENTS,
    TAG_TYPES.AI_LAB_AUTO_EVALS,
    TAG_TYPES.AI_LAB_QUESTION_SETS,
    TAG_TYPES.ANALYTICS_AGENT_CONVERSATIONS,
    TAG_TYPES.ANALYTICS_AGENT_AUDITS,
    TAG_TYPES.ANALYTICS_AGENT_AUTOMATION,
    TAG_TYPES.PM_AGENT_STATE,
    TAG_TYPES.PM_AGENT_CARDS,
    TAG_TYPES.PM_AGENT_TRACKING,
    TAG_TYPES.PM_AGENT_SETTINGS,
    TAG_TYPES.PM_AGENT_MEMORY,
    TAG_TYPES.PM_AGENT_HISTORY,
    TAG_TYPES.PM_AGENT_HEALTH,
    TAG_TYPES.STRATEGY_AGENT_ME,
    TAG_TYPES.STRATEGY_AGENT_STATE,
    TAG_TYPES.STRATEGY_AGENT_DOCUMENT,
    TAG_TYPES.STRATEGY_AGENT_SETTINGS,
    TAG_TYPES.STRATEGY_AGENT_RUNS,
    TAG_TYPES.STRATEGY_AGENT_TARGETS,
    TAG_TYPES.ANALYTICS_CHART_PREFERENCES,
    TAG_TYPES.BUG_HUNTER_V2_REPORTS,
    TAG_TYPES.BUG_HUNTER_SETTINGS,
    TAG_TYPES.BUG_HUNTER_MODEL_SETTINGS,
    TAG_TYPES.VALIDATED_AGENT_TURNS,
    TAG_TYPES.MODEL_ROUTER,
    TAG_TYPES.MODEL_BENCH,
    TAG_TYPES.BUG_HUNTER_RUNS,
    TAG_TYPES.BUG_HUNTER_FINDINGS,
    TAG_TYPES.UX_SIGNAL_SCANS,
    TAG_TYPES.BUG_HUNTER_FEATURE_MAP,
    TAG_TYPES.BUG_HUNTER_DECISION_OWNERS,
    TAG_TYPES.BUILDER_SESSIONS,
    TAG_TYPES.BUILDER_SESSION,
    TAG_TYPES.BUILDER_PRD_VERSIONS,
    TAG_TYPES.BUILDER_SETTINGS,
    TAG_TYPES.BUILDER_NOTIFICATIONS,
    TAG_TYPES.BUILDER_DECISIONS,
    TAG_TYPES.BUILDER_EXEMPLARS,
    TAG_TYPES.BUILDER_EVAL_FIXTURES,
    TAG_TYPES.BUILDER_EVAL_SUITES,
    TAG_TYPES.BUILDER_NOW,
    TAG_TYPES.BUILDER_UP_NEXT,
    TAG_TYPES.BUILDER_HISTORY,
    TAG_TYPES.BUILDER_RULES,
    TAG_TYPES.BUILDER_THREAD,
    TAG_TYPES.COURSE_COPILOT_SESSIONS,
    TAG_TYPES.COURSE_COPILOT_SESSION,
    TAG_TYPES.COURSE_COPILOT_SOURCES,
    TAG_TYPES.ALLY_GUIDE_SETTINGS,
    TAG_TYPES.ALLY_GUIDE_RELEASES,
    TAG_TYPES.ALLY_GUIDE_CRISIS_RESPONSES,
    TAG_TYPES.ALLY_GUIDE_ORG_PROFILE,
    TAG_TYPES.ALLY_GUIDE_ALERTS,
    TAG_TYPES.ALLY_GUIDE_BASELINE,
    TAG_TYPES.ALLY_GUIDE_CONFIG,
    TAG_TYPES.ALLY_GUIDE_ADVICE,
    TAG_TYPES.ALLY_GUIDE_REVIEWS,
    TAG_TYPES.ALLY_GUIDE_EVALS,
    TAG_TYPES.ALLY_GUIDE_NOTES,
    TAG_TYPES.ALLY_GUIDE_DELEGATION,
    TAG_TYPES.ALLY_GUIDE_LESSONS,
    TAG_TYPES.ALLY_GUIDE_SHADOW,
    TAG_TYPES.ALLY_GUIDE_SYNTHETIC,
    // These four were used in providesTags/invalidatesTags but never declared
    // here, so RTK Query silently ignored them and the invalidation never
    // fired — saving a voice or a config left the list showing stale data
    // until something else forced a refetch.
    TAG_TYPES.SCENARIO_VOICES,
    TAG_TYPES.STT_CONFIGS,
    TAG_TYPES.LLM_CONFIGS,
    TAG_TYPES.SCENARIO_LANGUAGES,
    TAG_TYPES.LLM_MODEL_CATALOG,
    TAG_TYPES.LLM_MODELS,
    TAG_TYPES.BILLING_MODELS,
    TAG_TYPES.BILLING_WHATSAPP_RATES,
    TAG_TYPES.BILLING_COSTS,
    TAG_TYPES.BILLING_FIXED_COSTS,
    TAG_TYPES.CREDITS,
    TAG_TYPES.CUSTOM_LOGINS,
    TAG_TYPES.MY_FEATURE_TOGGLES,
    TAG_TYPES.FEATURE_TOGGLE_REGISTRY,
    TAG_TYPES.USER_FEATURE_TOGGLES,
    TAG_TYPES.PLATFORM_ADMINS,
    TAG_TYPES.CLINICAL_ADVISORS,
    TAG_TYPES.MOBILE_RELEASE_RUNS,
    TAG_TYPES.MIN_APP_VERSION,
    TAG_TYPES.HELPLINE_ADMIN_SETTINGS,
    TAG_TYPES.SKILL_EXPERIMENTS,
    TAG_TYPES.DEBRIEF_CONSOLE,
    TAG_TYPES.DEBRIEF_EXPERT_REVIEW,
    TAG_TYPES.PUBLIC_ROADMAP,
    TAG_TYPES.CONTEXT_LIBRARY_COLLECTIONS,
    TAG_TYPES.CONTEXT_LIBRARY_QUEUE,
    TAG_TYPES.CONTEXT_LIBRARY_SOURCES,
    TAG_TYPES.CONTEXT_LIBRARY_CHUNKS,
    TAG_TYPES.CONTEXT_LIBRARY_USE_CASES,
    TAG_TYPES.CONTEXT_LIBRARY_INSIGHTS,
    TAG_TYPES.CONTEXT_LIBRARY_LOOPS,
    TAG_TYPES.BUILDER_PRINCIPLES,
    TAG_TYPES.PRODUCT_MANUAL_TREE,
    TAG_TYPES.PRODUCT_MANUAL_PAGE,
    TAG_TYPES.PRODUCT_MANUAL_CHANGES,
    TAG_TYPES.PRODUCT_MANUAL_STATE,
    TAG_TYPES.PRODUCT_MANUAL_CONVERSATIONS,
    TAG_TYPES.PRODUCT_MANUAL_ADMIN,
    TAG_TYPES.HANDBOOK_OVERVIEW,
    TAG_TYPES.HANDBOOK_SOURCES,
    TAG_TYPES.HANDBOOK_RUN,
    TAG_TYPES.HANDBOOK_VERSIONS,
    TAG_TYPES.HANDBOOK_OUTLINE,
    TAG_TYPES.HANDBOOK_FLAGS,
    TAG_TYPES.HANDBOOK_SETTINGS,
    TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS,
    TAG_TYPES.ROLEPLAY_LAB_RUNS,
    TAG_TYPES.ALLY_MCP_KEYS,
    TAG_TYPES.ROLEPLAY_LAB_RELEASES,
    TAG_TYPES.ROLEPLAY_LAB_BUILDS,
    TAG_TYPES.COURSE_LAB_BUILDS,
    TAG_TYPES.ROLEPLAY_LAB_VOICE,
    TAG_TYPES.PRODUCT_HUB_SETTINGS,
    TAG_TYPES.PRODUCT_HUB_OLD_ROADMAP,
    TAG_TYPES.PRODUCT_HUB_IDEAS,
  ],
  endpoints: () => ({}),
});

export { baseQuery, baseQueryWithReauth };
