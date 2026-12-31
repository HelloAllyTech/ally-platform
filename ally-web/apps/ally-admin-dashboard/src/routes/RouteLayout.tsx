import React, { lazy, Suspense } from "react";

import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";

import { Permissions, ROUTES, FeatureToggleKey, OrgToggle } from "@constants";
import {
  CreateSimulation,
  Login,
  MagicLinkVerify,
  LiveSimulationPreview,
  SimulationStudio,
  UserManagement,
  OrganizationDetail,
  EventManagement,
  CharacterLibrary,
  CharacterInterview,
  ComponentLibrary,
  CreatePath,
  CreateTrack,
  CreateCase,
  ScenarioVoices,
  SttConfigs,
  AiTasks,
  AllyConsole,
  LlmModelCatalog,
  ScenarioLanguages,
  LanguageGlossary,
  GuardrailsManagement,
  SystemSkillsPage,
  UserBadges,
  TranslationManagement,
  TooltipManagement,
  BlogManagement,
  LandingPageEditor,
  LandingPages,
  AILab,
  RoadmapDraftsPage,
  RoadmapVotingPage,
  RoadmapAgentPage,
  RoadmapBugsRoute,
  RoadmapFrame,
  RoadmapGate,
  RoadmapNewIdeaPage,
  RoadmapIdeaPage,
  RoadmapLegacyRedirect,
  OldIdeaRoute,
  RoadmapHomeRoute,
  RoadmapSuggestedRoute,
  RoadmapPickPage,
  RoadmapQueuePage,
  ProductUpdatesRoute,
  RoadmapSettingsPage,
  RoadmapMeasuresPage,
  UserInterviewsRoute,
  Settings,
  Logs,
  MobileReleases,
  BugHunter,
  BugHunterV2ReportDetail,
  Builder,
  BuilderEval,
  BuilderKnowledge,
  BuilderPipeline,
  BuilderRoom,
  BuilderScoreboard,
  BuilderSession,
  BuilderSettings,
  CourseCopilotMetrics,
  CourseCopilotNew,
  CourseCopilotSession,
  CourseCopilotSessions,
  AgentTestCases,
  Competencies,
  DebriefConsole,
  DebriefSessionPage,
  AgentLogsPage,
  PmAgentPage,
  Contacts,
  DebriefSettingsPage,
  RoleplaySessionLogs,
  RoleplaySessionLogDetail,
  Terms,
  Privacy,
  EvaluateLogin,
  EvaluateRecords,
  EvaluateRecordDetail,
  BuilderHome,
} from "@pages";

// By path, not through `@pages`: onboarding (chunk 20a) needs nothing the barrel provides.

import { AdminShell } from "./AdminShell";
import { DebriefsPmAgentRedirect } from "./DebriefsPmAgentRedirect";
import { DefaultRedirect } from "./DefaultRedirect";
import { NotFound } from "./NotFound";
import { PmAgentRedirect } from "./PmAgentRedirect";
import { PrivateLayout } from "./PrivateLayout";
import { PublicRoute } from "./PublicRoute";
import { StorypotShell } from "../components/storypot/StorypotShell";
import { AssistantHome } from "../pages/AssistantHome";
import { AssistantInvite } from "../pages/AssistantInvite";
import { CreateGate } from "../pages/BuilderHome/CreateGate";
import { CHATBOT_SUPPORT_ROUTE, ChatbotSupport } from "../pages/ChatbotSupport/ChatbotSupport";
import { ALLY_MCP_PERMISSIONS } from "../pages/ConnectClaudeCode/connectSnippets";
import { Demos } from "../pages/Demos";
import { OrLearning } from "../pages/Learning/OrLearning";
import { NewAssistantSession, OnboardingStart } from "../pages/Onboarding";
import { hubPath } from "../pages/ProductHub/hubRoutes";
import { ManualHubRedirect } from "../pages/Roadmap/manual/ManualHubRedirect";
import { ManualRouteFallback } from "../pages/Roadmap/manual/ManualRouteFallback";
import { StrategyRouteFallback } from "../pages/Roadmap/strategy/StrategyRouteFallback";

/**
 * The Debrief console opens with the Analytics toggle or the clinical
 * advisor's own toggle, as ally-be's DebriefRead allows (CONSOLE_API "Roles").
 */
const DEBRIEF_CONSOLE_FEATURES = [
  FeatureToggleKey.ANALYTICS,
  FeatureToggleKey.DEBRIEF_CLINICAL_SIGN_OFF,
];

/**
 * `/inbox` (an owner's email from before the inbox moved): the assistants home. The Inbox tab is
 * gone (stage 2): each chatbot's Conversations section holds its chats.
 */
/** Where the staff screens that used to have their own sidebar items now live. */
const A = ROUTES.ASSISTANTS_ADMIN;
const LEGACY_STAFF_PATHS: [string, string][] = [
  [ROUTES.BILLING_MODELS, `${A}/pricing?view=models`],
  [ROUTES.BILLING_COSTS, `${A}/pricing?view=costs`],
  [ROUTES.BILLING_CREDITS, `${A}/credits`],
  [ROUTES.SAFETY_PACKS, `${A}/safety`],
  [ROUTES.ASSISTANT_DEFAULTS, `${A}/content`],
  [CHATBOT_SUPPORT_ROUTE, `${A}/support`],
];

const InboxRedirect: React.FC = () => <Navigate to={ROUTES.WHATSAPP_BOT} replace />;

/**
 * Links from before A1 (`/chatbots`, `/chatbots/:id?section=tools`, `/chatbots/new/…`, emails and
 * bookmarks): the same place under `/assistants`, with its query and hash.
 */
export const ChatbotsLegacyRedirect: React.FC = () => {
  const { pathname, search, hash } = useLocation();
  const rest = pathname.replace(/^\/chatbots/, "");
  return <Navigate to={`${ROUTES.WHATSAPP_BOT}${rest}${search}${hash}`} replace />;
};

/**
 * One assistant: the assistant home (chunk 20d), edge to edge. The classic tabbed page went in CL1;
 * an old `?view=classic` link opens the home, and its `tab=` still lands on the right section.
 */
// No Chatbots switch needed (chunk 6b): being on the assistant's team is enough, and ally-be answers
// 404 to anyone who isn't, which the home shows as "You don't have access".
const ChatbotDetailRoute: React.FC = () => (
  <PrivateLayout fullBleed>
    <AssistantHome />
  </PrivateLayout>
);

// Lazy-loaded (the shell's Suspense shows the loading state) so IBM Carbon + Carbon Charts (+ d3) and the scoped Carbon
// stylesheet ship as their own chunk, loaded only when the Analytics tab opens.
// Ally Storypot: its pages load only when someone opens them.
const StorypotHome = lazy(() =>
  import("../pages/Storypot/StorypotHome").then(m => ({ default: m.StorypotHome })),
);
const StorypotNew = lazy(() =>
  import("../pages/Storypot/StorypotNew").then(m => ({ default: m.StorypotNew })),
);
const StorypotVideo = lazy(() =>
  import("../pages/Storypot/StorypotVideo").then(m => ({ default: m.StorypotVideo })),
);
const StorypotIngredients = lazy(() =>
  import("../pages/Storypot/StorypotIngredients").then(m => ({ default: m.StorypotIngredients })),
);
const StorypotTeam = lazy(() =>
  import("../pages/Storypot/StorypotTeam").then(m => ({ default: m.StorypotTeam })),
);
const StorypotCredits = lazy(() =>
  import("../pages/Storypot/StorypotCredits").then(m => ({ default: m.StorypotCredits })),
);
const StorypotAccounts = lazy(() =>
  import("../pages/Storypot/StorypotAccounts").then(m => ({ default: m.StorypotAccounts })),
);
const StorypotAccountsReturn = lazy(() =>
  import("../pages/Storypot/StorypotAccountsReturn").then(m => ({
    default: m.StorypotAccountsReturn,
  })),
);
const StorypotAdmin = lazy(() =>
  import("../pages/StorypotAdmin/StorypotAdmin").then(m => ({ default: m.StorypotAdmin })),
);
const Analytics = lazy(() =>
  import("../pages/Analytics/Analytics").then(module => ({ default: module.Analytics })),
);

// Lazy-loaded: the Product Manual (Roadmap → Product Manual) carries markdown, the chat and, behind
// a second split, the xyflow map — none of which the other Roadmap pages need.
const RoadmapManualPage = lazy(() =>
  import("../pages/Roadmap/manual/RoadmapManualPage").then(module => ({
    default: module.RoadmapManualPage,
  })),
);

// Lazy-loaded: Roadmap → Strategy carries the question cards, the document with its history and
// diffs, and markdown, none of which the other Roadmap pages need.
const RoadmapStrategyPage = lazy(() =>
  import("../pages/Roadmap/strategy/RoadmapStrategyRoute").then(module => ({
    default: module.RoadmapStrategyRoute,
  })),
);

// Lazy-loaded (kept out of the eager @pages barrel): the Context Library is a large page that
// only admins with its toggle ever open.
const ContextLibrary = lazy(() =>
  import("../pages/ContextLibrary/ContextLibrary").then(module => ({
    default: module.ContextLibrary,
  })),
);

// Lazy-loaded: Connect Claude Code (profile menu), opened once per laptop or cloud environment.
const ConnectClaudeCode = lazy(() =>
  import("../pages/ConnectClaudeCode/ConnectClaudeCode").then(module => ({
    default: module.ConnectClaudeCode,
  })),
);
// Lazy-loaded: the Roleplay Lab (`roleplay_lab` toggle) brings in a LiveKit room for a few people.
const CourseLab = lazy(() =>
  import("../pages/CourseLab/CourseLab").then(module => ({ default: module.CourseLab })),
);
const RoleplayLab = lazy(() =>
  import("../pages/RoleplayLab/RoleplayLab").then(module => ({ default: module.RoleplayLab })),
);
// Lazy-loaded: the Handbook staff screen (`handbook` toggle) is opened by a handful of people.
const Handbook = lazy(() =>
  import("../pages/Handbook/Handbook").then(module => ({ default: module.Handbook })),
);
// Lazy-loaded: To-do (`staff_todo` toggle) is a staff screen, switched on per person.
const StaffTodo = lazy(() =>
  import("../pages/StaffTodo/StaffTodo").then(module => ({ default: module.StaffTodo })),
);

// Lazy-loaded: the Product Hub is owner-only while it is built, so nobody else downloads it.
const ProductHub = lazy(() =>
  import("../pages/ProductHub/ProductHub").then(module => ({ default: module.ProductHub })),
);

// The builder's Credits (stage 6): any signed-in user, for themselves.
const MyCredits = lazy(() =>
  import("../pages/Credits/MyCredits").then(module => ({ default: module.MyCredits })),
);
// Ally staff's one home for the Assistants product (credits, pricing, safety, defaults, support).
const Learning = lazy(() =>
  import("../pages/Learning").then(module => ({ default: module.Learning })),
);
const AssistantsAdmin = lazy(() =>
  import("../pages/AssistantsAdmin").then(module => ({ default: module.AssistantsAdmin })),
);

// The one design system's read-only tab. Lazy so its tokens and fonts load only on this route.
const DesignSystemTab = lazy(() => import("../pages/DesignSystemTab/DesignSystemTab"));
// Onboarding's screens from fixtures, for review and the Playwright tests (chunk 20d).
const DevOnboarding = import.meta.env.DEV ? lazy(() => import("../pages/DevOnboarding")) : null;
const DevInbox = import.meta.env.DEV ? lazy(() => import("../pages/DevInbox")) : null;
// The resources directory (its own area, like Assistants). Lazy: only its users open it.
const Directory = lazy(() =>
  import("../pages/Directory/Directory").then(module => ({ default: module.Directory })),
);
const CollectionDetail = lazy(() =>
  import("../pages/Directory/CollectionDetail").then(module => ({
    default: module.CollectionDetail,
  })),
);
const PublicDirectory = lazy(() =>
  import("../pages/Directory/PublicDirectory").then(module => ({
    default: module.PublicDirectory,
  })),
);

const DevAssistantHome = import.meta.env.DEV
  ? lazy(() => import("../pages/DevAssistantHome"))
  : null;

/** `/bug-hunter?…` → `/bug-hunter-v2?…`, keeping the query (`?bug=`, `?bucket=`). */
const BugHunterAddressRedirect: React.FC = () => {
  const { search } = useLocation();
  return <Navigate to={`${ROUTES.BUG_HUNTER_V2}${search}`} replace />;
};

export const RouteLayout: React.FC = () => {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <Routes>
        {/* Public Routes */}
        <Route
          path={ROUTES.LOGIN}
          element={
            <PublicRoute>
              <Login />
            </PublicRoute>
          }
        />

        <Route
          path={ROUTES.MAGIC_VERIFY}
          element={
            <PublicRoute>
              <MagicLinkVerify />
            </PublicRoute>
          }
        />

        {/* The emailed team invite: public, whether or not they are signed in (not a PublicRoute). */}
        <Route path={ROUTES.ASSISTANT_INVITE} element={<AssistantInvite />} />

        {/* A directory collection's public page: no sign-in, outside the admin shell. */}
        <Route
          path={ROUTES.DIRECTORY_PUBLIC}
          element={
            <Suspense fallback={null}>
              <PublicDirectory />
            </Suspense>
          }
        />

        {/* Legal pages — fully public, accessible whether or not signed in */}
        <Route path={ROUTES.TERMS} element={<Terms />} />
        <Route path={ROUTES.PRIVACY} element={<Privacy />} />

        {/* The old public gallery lived here; the design system is now one admin tab. */}
        <Route
          path={ROUTES.DESIGN_SYSTEM_LEGACY}
          element={<Navigate to={ROUTES.DESIGN_SYSTEM} replace />}
        />

        {DevOnboarding && (
          <Route
            path="/dev/onboarding"
            element={
              <Suspense fallback={null}>
                <DevOnboarding />
              </Suspense>
            }
          />
        )}
        {DevInbox && (
          <Route
            path="/dev/inbox"
            element={
              <Suspense fallback={null}>
                <DevInbox />
              </Suspense>
            }
          />
        )}
        {DevAssistantHome && (
          <Route
            path="/dev/assistant-home/*"
            element={
              <Suspense fallback={null}>
                <DevAssistantHome />
              </Suspense>
            }
          />
        )}

        {/* Evaluator micro-app — its own email+password session (NOT admin
            auth); the pages gate themselves on the evaluator token. */}
        <Route path={ROUTES.EVALUATE} element={<EvaluateLogin />} />
        <Route path={ROUTES.EVALUATE_RECORDS} element={<EvaluateRecords />} />
        <Route path={ROUTES.EVALUATE_RECORD(":assignmentId")} element={<EvaluateRecordDetail />} />

        {/* Bare preview: no shell to preserve. */}
        <Route
          path={ROUTES.SIMULATION_PREVIEW(":id")}
          element={
            <PrivateLayout isPreview={true} requiredPermissions={[Permissions.VIEW_ADMIN_SCENARIO]}>
              <LiveSimulationPreview />
            </PrivateLayout>
          }
        />
        {/* A card from the daily email's pairs, full screen: no sidebar, no Roadmap frame. Signed
            out, PrivateLayout draws the login screen at this same URL, and signing in leaves them
            here, so the pick records then. Not behind the Roadmap role gate: picking needs the
            vote permission, which the server checks too. */}
        <Route
          path={ROUTES.ROADMAP_PICK(":pickId", ":opportunityId")}
          element={
            <PrivateLayout
              isPreview={true}
              requiredPermissions={[Permissions.VOTE_PRODUCT_ROADMAP]}
            >
              <RoadmapHomeRoute>
                <RoadmapPickPage />
              </RoadmapHomeRoute>
            </PrivateLayout>
          }
        />
        {/* Ally Storypot: an organisation's own area. Outside the admin shell on purpose: no
            admin sidebar for anyone, its own sign-in screen and its own slim header. ally-be
            checks team membership and role on every request. */}
        <Route path={ROUTES.STORYPOT} element={<StorypotShell />}>
          <Route index element={<StorypotHome />} />
          <Route path="new" element={<StorypotNew />} />
          <Route path="videos/:id" element={<StorypotVideo />} />
          <Route path="ingredients" element={<StorypotIngredients />} />
          <Route path="accounts" element={<StorypotAccounts />} />
          <Route path="accounts/return/:platform" element={<StorypotAccountsReturn />} />
          <Route path="team" element={<StorypotTeam />} />
          <Route path="credits" element={<StorypotCredits />} />
          <Route path="*" element={<Navigate to={ROUTES.STORYPOT} replace />} />
        </Route>

        {/* Private Routes: one shared layout route, so the sidebar, palette and scroll area stay
            mounted across navigation. Each page's PrivateLayout only gates access. */}
        <Route element={<AdminShell />}>
          <Route
            path={ROUTES.SIMULATION_STUDIO}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_ADMIN_SCENARIO]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
              >
                <OrLearning>
                  <SimulationStudio />
                </OrLearning>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.USER_MANAGEMENT}
            element={
              // Any-of: Admin User Management keeps the page, since its Ally admins
              // list is where every toggle — the Users one included — is edited.
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_USER, Permissions.VIEW_USERS]}
                requiredFeature={[FeatureToggleKey.USERS, FeatureToggleKey.ADMIN_USER_MANAGEMENT]}
              >
                <UserManagement />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ORGANIZATION_DETAIL(":id")}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_USER, Permissions.VIEW_USERS]}
                requiredFeature={FeatureToggleKey.USERS}
              >
                <OrganizationDetail />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CREATE_SIMULATION}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_SCENARIO]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
                alsoRequiredFeatures={[FeatureToggleKey.CREATE_ROLEPLAYS]}
              >
                <CreateSimulation />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.EDIT_SIMULATION(":id")}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_SCENARIO]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
                // Read-only admins open roleplays through VIEW_SIMULATION instead.
                alsoRequiredFeatures={[FeatureToggleKey.CREATE_ROLEPLAYS]}
              >
                <CreateSimulation />
              </PrivateLayout>
            }
          />
          {/* Read-only View Details: same editor surface, but nothing is ever
            saved, so a published simulation stays published. View permission
            only — no edit:scenario required. */}
          <Route
            path={ROUTES.VIEW_SIMULATION(":id")}
            element={
              <PrivateLayout requiredPermissions={[Permissions.VIEW_ADMIN_SCENARIO]}>
                <CreateSimulation viewMode />
              </PrivateLayout>
            }
          />

          <Route
            path={ROUTES.MANAGE_EVENTS}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_EVENT]}
                requiredFeature={FeatureToggleKey.EVENTS}
              >
                <OrLearning>
                  <EventManagement />
                </OrLearning>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.USER_BADGES}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.USER_BADGES}>
                <OrLearning>
                  <UserBadges />
                </OrLearning>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CHARACTER_LIBRARY}
            element={
              /* Platform admins get here on the feature-toggle path. A
               tenant's own ADMINs get here on the org-toggle path, and see
               only the characters their org created. */
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_CHARACTER_LIBRARY]}
                requiredFeature={FeatureToggleKey.CHARACTER_LIBRARY}
                requiredOrgToggle={OrgToggle.CHARACTER_LIBRARY}
              >
                <OrLearning>
                  <CharacterLibrary />
                </OrLearning>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CHARACTER_LIBRARY_INTERVIEW}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.CREATE_CHARACTER_LIBRARY]}
                requiredFeature={FeatureToggleKey.CHARACTER_LIBRARY}
                requiredOrgToggle={OrgToggle.CHARACTER_LIBRARY}
              >
                <CharacterInterview />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MANAGE_SCENARIO_VOICES}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_SCENARIO]}
                requiredFeature={FeatureToggleKey.SCENARIO_VOICES}
              >
                <ScenarioVoices />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MANAGE_STT_CONFIGS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.MANAGE_STT_CONFIGS}>
                <SttConfigs />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MANAGE_LLM_MODEL_CATALOG}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.MANAGE_LLM_MODEL_CATALOG}>
                <LlmModelCatalog />
              </PrivateLayout>
            }
          />
          {/* Learning: one home for courses, roleplays, the library and learners (learning_hub
              switch). Each view opens only when its screen's own sidebar item would show. */}
          <Route
            path={ROUTES.LEARNING}
            element={<Navigate to={`${ROUTES.LEARNING}/overview`} replace />}
          />
          <Route
            path={`${ROUTES.LEARNING}/:section`}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.LEARNING_HUB}>
                <Learning />
              </PrivateLayout>
            }
          />
          {/* Ally Storypot's staff page: staff only, behind the Storypot toggle. */}
          <Route
            path={ROUTES.STORYPOT_ADMIN}
            element={<Navigate to={`${ROUTES.STORYPOT_ADMIN}/organisations`} replace />}
          />
          <Route
            path={`${ROUTES.STORYPOT_ADMIN}/:section`}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.STORYPOT}>
                <StorypotAdmin />
              </PrivateLayout>
            }
          />
          {/* Assistants admin: Ally staff's one home for the Assistants product. Each section
              checks its own grant inside the page; the old per-screen paths still work. */}
          <Route
            path={ROUTES.ASSISTANTS_ADMIN}
            element={<Navigate to={`${ROUTES.ASSISTANTS_ADMIN}/overview`} replace />}
          />
          <Route
            path={`${ROUTES.ASSISTANTS_ADMIN}/:section`}
            element={
              <PrivateLayout>
                <AssistantsAdmin />
              </PrivateLayout>
            }
          />
          {LEGACY_STAFF_PATHS.map(([from, to]) => (
            <Route key={from} path={from} element={<Navigate to={to} replace />} />
          ))}
          <Route
            path={ROUTES.MY_CREDITS}
            element={
              <PrivateLayout fullBleed>
                <MyCredits />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.AI_TASKS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.AI_TASKS}>
                <AiTasks />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MANAGE_SCENARIO_LANGUAGES}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.MANAGE_SCENARIO_LANGUAGES}>
                <ScenarioLanguages />
              </PrivateLayout>
            }
          />
          <Route
            // Reached from the Languages list, so it matches that tab's gate —
            // narrowing it here would dead-end a plain super-admin.
            path={ROUTES.MANAGE_LANGUAGE_GLOSSARY(":id")}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.MANAGE_SCENARIO_LANGUAGES}>
                <LanguageGlossary />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MANAGE_PROMPTS}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_PROMPT]}
                requiredFeature={FeatureToggleKey.PROMPTS}
              >
                <SystemSkillsPage />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CREATE_PATH}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_EVENT]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
              >
                <CreatePath />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.EDIT_PATH(":id")}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_EVENT]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
              >
                <CreatePath />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CREATE_TRACK}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_EVENT]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
                alsoRequiredFeatures={[FeatureToggleKey.CREATE_COURSES]}
              >
                <CreateTrack />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.EDIT_TRACK(":id")}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_EVENT]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
              >
                <CreateTrack />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.COMPONENT_LIBRARY}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_ADMIN_TRACK]}
                requiredFeature={FeatureToggleKey.COMPONENT_LIBRARY}
              >
                <OrLearning>
                  <ComponentLibrary />
                </OrLearning>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CREATE_CASE}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_EVENT]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
                alsoRequiredFeatures={[FeatureToggleKey.CREATE_CASES]}
              >
                <CreateCase />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.EDIT_CASE(":id")}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_EVENT]}
                requiredFeature={FeatureToggleKey.CONTENT_MANAGEMENT}
              >
                <CreateCase />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MANAGE_GUARDRAILS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.MANAGE_GUARDRAILS}>
                <GuardrailsManagement />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MANAGE_TRANSLATIONS}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_I18N_TRANSLATIONS]}
                requiredFeature={FeatureToggleKey.TRANSLATIONS}
              >
                <TranslationManagement />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MANAGE_TOOLTIPS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.MANAGE_TOOLTIPS}>
                <TooltipManagement />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.BLOG}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_BLOGS]}
                requiredFeature={FeatureToggleKey.BLOG}
              >
                <BlogManagement />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.LANDING_PAGES}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_LANDING_PAGES]}
                requiredFeature={FeatureToggleKey.LANDING_PAGES}
              >
                <LandingPages />
              </PrivateLayout>
            }
          />
          {/* The editor is the page itself, so it takes the whole width. */}
          <Route
            path={ROUTES.LANDING_PAGE}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_LANDING_PAGES]}
                requiredFeature={FeatureToggleKey.LANDING_PAGES}
                fullBleed
              >
                <LandingPageEditor />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.PRODUCT_UPDATES}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.EDIT_BLOG]}
                requiredFeature={FeatureToggleKey.PRODUCT_UPDATES}
                fullBleed
              >
                {/* A page of the Roadmap's top menu; without a Roadmap role it is the page alone.
                    A Product Hub holder lands on the Hub's Updates (chunk 10k). */}
                <ProductUpdatesRoute />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.PRODUCT_ROADMAP}
            element={
              // Permission-gated, not role-gated: SUPER_ADMIN can view and vote, while the
              // manage surface inside the page is gated on EDIT_PRODUCT_ROADMAP.
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
              >
                {/* Old Product Roadmap links land on the Roadmap (§5.7). Someone with no Roadmap
                    role is sent there too: the Roadmap's own gate answers them with not-found. */}
                <RoadmapLegacyRedirect from="productRoadmap">
                  <Navigate to={ROUTES.ROADMAP} replace />
                </RoadmapLegacyRedirect>
              </PrivateLayout>
            }
          />
          {/* Roadmap v2 (plans/roadmap-builder-merge). The gate asks /v1/roadmap/me/role: a role of
            none (or a failed read) makes these URLs the ordinary not-found page. Product Roadmap
            and Builder above are untouched. */}
          <Route
            path={ROUTES.ROADMAP}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <RoadmapHomeRoute>
                      <RoadmapQueuePage />
                    </RoadmapHomeRoute>
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ROADMAP_DRAFTS}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <RoadmapHomeRoute to={hubPath.home()}>
                      <RoadmapDraftsPage />
                    </RoadmapHomeRoute>
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          {/* Voting: the Queue row's last tab. The vote permission is what the pick and skip calls
              need, so it gates the page; the server checks it too. */}
          <Route
            path={ROUTES.ROADMAP_VOTING}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VOTE_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <RoadmapHomeRoute>
                      <RoadmapVotingPage />
                    </RoadmapHomeRoute>
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ROADMAP_NEW_IDEA}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <RoadmapHomeRoute to={hubPath.home()}>
                      <RoadmapNewIdeaPage />
                    </RoadmapHomeRoute>
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ROADMAP_IDEA(":code")}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <OldIdeaRoute>
                      <RoadmapIdeaPage />
                    </OldIdeaRoute>
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          {/* Agent (Builders read, Owners edit), Settings (Owners) and Bugs: each page checks the
            role itself and sends anyone else to the Queue. */}
          {[ROUTES.ROADMAP_AGENT, ROUTES.ROADMAP_AGENT_SECTION(":section")].map(path => (
            <Route
              key={path}
              path={path}
              element={
                <PrivateLayout
                  requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                  requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                  fullBleed
                >
                  <RoadmapGate fallback={<NotFound />}>
                    <RoadmapFrame>
                      <RoadmapAgentPage />
                    </RoadmapFrame>
                  </RoadmapGate>
                </PrivateLayout>
              }
            />
          ))}
          <Route
            path={ROUTES.ROADMAP_SETTINGS}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <RoadmapSettingsPage />
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          {/* Measures (P8): Owners only; the page sends anyone else to the Queue. */}
          <Route
            path={ROUTES.ROADMAP_MEASURES}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <RoadmapHomeRoute>
                      <RoadmapMeasuresPage />
                    </RoadmapHomeRoute>
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          {/* Product Manual: a guide to the whole product, its chat and map (product_manual). */}
          <Route
            path={ROUTES.ROADMAP_MANUAL}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_MANUAL}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  {/* A Product Hub holder lands on the Hub's Manual (chunk 10j). */}
                  <ManualHubRedirect>
                    <RoadmapFrame>
                      <Suspense fallback={<ManualRouteFallback />}>
                        <RoadmapManualPage />
                      </Suspense>
                    </RoadmapFrame>
                  </ManualHubRedirect>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ROADMAP_MANUAL_PAGE(":slug")}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_MANUAL}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <ManualHubRedirect>
                    <RoadmapFrame>
                      <Suspense fallback={<ManualRouteFallback />}>
                        <RoadmapManualPage />
                      </Suspense>
                    </RoadmapFrame>
                  </ManualHubRedirect>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          {/* Strategy: the strategy agent's document for every Roadmap reader; its questions and
              settings for the owner only (GET /v1/strategy-agent/me, the strategy_agent toggle). */}
          <Route
            path={ROUTES.ROADMAP_STRATEGY}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <Suspense fallback={<StrategyRouteFallback />}>
                      <RoadmapStrategyPage />
                    </Suspense>
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ROADMAP_BUGS}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  {/* Product Hub holders go to the Hub's Bugs (chunk 10l); everyone else, as before. */}
                  <RoadmapBugsRoute />
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          {/* User Interviews, out of the Roadmap into its own entry (D14), for anyone with a Roadmap role. */}
          <Route
            path={ROUTES.USER_INTERVIEWS}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PRODUCT_ROADMAP}
              >
                <RoadmapGate fallback={<NotFound />}>
                  {/* A Product Hub holder lands on the Hub's Interviews (chunk 10e). */}
                  <UserInterviewsRoute />
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.AI_LAB}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.AI_LAB}>
                <AILab />
              </PrivateLayout>
            }
          />
          {/* The one design system, read-only: every platform admin, same gate as Connect Claude Code. */}
          <Route
            path={ROUTES.DESIGN_SYSTEM}
            element={
              <PrivateLayout requiredPermissions={ALLY_MCP_PERMISSIONS}>
                <Suspense fallback={null}>
                  <DesignSystemTab />
                </Suspense>
              </PrivateLayout>
            }
          />
          {/* Connect Claude Code: every platform admin, the same gate as ally-be's key routes. */}
          <Route
            path={ROUTES.CONNECT_CLAUDE_CODE}
            element={
              <PrivateLayout requiredPermissions={ALLY_MCP_PERMISSIONS}>
                <ConnectClaudeCode />
              </PrivateLayout>
            }
          />
          {/* Roleplay Lab: play code-authored roleplays by voice. Its own toggle, nothing else. */}
          <Route
            path={ROUTES.ROLEPLAY_LAB}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.ROLEPLAY_LAB}>
                <RoleplayLab />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ANALYTICS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.ANALYTICS}>
                <Analytics />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.SETTINGS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.SETTINGS}>
                <Settings />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CONTEXT_LIBRARY}
            element={
              // Platform admins, or an organisation's admins (the Ally organisation-settings
              // toggle), who see only their organisation's entries.
              <PrivateLayout
                requiredFeature={[
                  FeatureToggleKey.CONTEXT_LIBRARY,
                  FeatureToggleKey.ALLY_GUIDE_ORG,
                ]}
              >
                <ContextLibrary />
              </PrivateLayout>
            }
          />
          {/* The Handbook: documents in, a public handbook out. Its own toggle, nothing else. */}
          <Route
            path={ROUTES.HANDBOOK}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.HANDBOOK}>
                <Handbook />
              </PrivateLayout>
            }
          />
          {/* The Product Hub: its own per-user toggle and nothing else (Dark, owner-only while it is
              built). Its pages route inside it (pages/ProductHub/ProductHub.tsx). */}
          <Route
            path={`${ROUTES.PRODUCT_HUB}/*`}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.PRODUCT_HUB} fullBleed>
                <ProductHub />
              </PrivateLayout>
            }
          />
          {/* The old Bug Hunter's address (and its ?bug= links in old PRs and chats) now
              opens Bug Hunter v2, its page since the old engine was removed (2026-11-23). */}
          <Route path={ROUTES.BUG_HUNTER} element={<BugHunterAddressRedirect />} />
          {/* Bug Hunter: the old page's components on v2's data, and v2's reports. */}
          <Route
            path={ROUTES.BUG_HUNTER_V2}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.BUG_HUNTER_V2_VERDICTS}>
                <BugHunter />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.BUG_HUNTER_V2_REPORT(":id")}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.BUG_HUNTER_V2_VERDICTS}>
                <BugHunterV2ReportDetail />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CRM_CONTACTS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.CRM_CONTACTS}>
                <Contacts />
              </PrivateLayout>
            }
          />
          {/* To-do: the team's shared task list. Its own toggle, nothing else. One route for the
              list and for a task's own address (`/todo/:todoId`), so opening a task keeps the
              list's search and filters. */}
          <Route
            path={ROUTES.STAFF_TODO_TASK(":todoId?")}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.STAFF_TODO}>
                <StaffTodo />
              </PrivateLayout>
            }
          />
          {/* The PM Agent is part of the Roadmap now: Suggested drafts. The old address lands there. */}
          <Route path={ROUTES.PM_AGENT} element={<PmAgentRedirect />} />
          <Route
            path={ROUTES.ROADMAP_SUGGESTED}
            element={
              <PrivateLayout
                requiredPermissions={[Permissions.VIEW_PRODUCT_ROADMAP]}
                requiredFeature={FeatureToggleKey.PM_AGENT}
                alsoRequiredFeatures={[FeatureToggleKey.PRODUCT_ROADMAP]}
                fullBleed
              >
                <RoadmapGate fallback={<NotFound />}>
                  <RoadmapFrame>
                    <RoadmapSuggestedRoute />
                  </RoadmapFrame>
                </RoadmapGate>
              </PrivateLayout>
            }
          />
          {/* The Builder tab: Now · Rules · History. Mission control's full list moved to
            /builder/sessions, and /builder/decisions (linked from Slack) lands here. The legacy
            redirect wraps the toggle gate, not the other way round: an Owner without the `builder`
            toggle who follows an old link still lands on Needs you instead of "not accessible". */}
          <Route
            path={ROUTES.BUILDER}
            element={
              <RoadmapLegacyRedirect from="builder">
                <PrivateLayout requiredFeature={FeatureToggleKey.BUILDER}>
                  <BuilderRoom />
                </PrivateLayout>
              </RoadmapLegacyRedirect>
            }
          />
          <Route
            path={ROUTES.BUILDER_ALL_SESSIONS}
            element={
              <RoadmapLegacyRedirect from="builder">
                <PrivateLayout requiredFeature={FeatureToggleKey.BUILDER}>
                  <Builder />
                </PrivateLayout>
              </RoadmapLegacyRedirect>
            }
          />
          <Route
            path={ROUTES.BUILDER_SESSION(":sessionId")}
            element={
              <RoadmapLegacyRedirect from="builder">
                <PrivateLayout requiredFeature={FeatureToggleKey.BUILDER}>
                  <BuilderSession />
                </PrivateLayout>
              </RoadmapLegacyRedirect>
            }
          />
          <Route
            path={ROUTES.BUILDER_DECISIONS}
            element={<Navigate to={ROUTES.BUILDER} replace />}
          />
          <Route
            path={ROUTES.BUILDER_SETTINGS}
            element={
              <RoadmapLegacyRedirect from="builder">
                <PrivateLayout requiredFeature={FeatureToggleKey.BUILDER}>
                  <BuilderSettings />
                </PrivateLayout>
              </RoadmapLegacyRedirect>
            }
          />
          <Route
            path={ROUTES.BUILDER_PIPELINE}
            element={
              <RoadmapLegacyRedirect from="builder">
                <PrivateLayout requiredFeature={FeatureToggleKey.BUILDER}>
                  <BuilderPipeline />
                </PrivateLayout>
              </RoadmapLegacyRedirect>
            }
          />
          <Route
            path={ROUTES.BUILDER_SCOREBOARD}
            element={
              <RoadmapLegacyRedirect from="builder">
                <PrivateLayout requiredFeature={FeatureToggleKey.BUILDER}>
                  <BuilderScoreboard />
                </PrivateLayout>
              </RoadmapLegacyRedirect>
            }
          />
          <Route
            path={ROUTES.BUILDER_KNOWLEDGE}
            element={
              <RoadmapLegacyRedirect from="builder">
                <PrivateLayout requiredFeature={FeatureToggleKey.BUILDER}>
                  <BuilderKnowledge />
                </PrivateLayout>
              </RoadmapLegacyRedirect>
            }
          />
          <Route
            path={ROUTES.BUILDER_EVAL}
            element={
              <RoadmapLegacyRedirect from="builder">
                <PrivateLayout requiredFeature={FeatureToggleKey.BUILDER}>
                  <BuilderEval />
                </PrivateLayout>
              </RoadmapLegacyRedirect>
            }
          />
          {/* Gated on the toggle AND the edit grant (one gate — a view-only session list is
            pointless without the chat). `new` is registered before `:sessionId`: React Router
            ranks static segments above params, but the order keeps that obvious to a reader. */}
          <Route
            path={ROUTES.COURSE_COPILOT}
            element={
              <PrivateLayout
                requiredFeature={FeatureToggleKey.COURSE_COPILOT}
                requiredPermissions={[Permissions.EDIT_COURSE_COPILOT]}
                alsoRequiredFeatures={[FeatureToggleKey.CREATE_COURSES]}
              >
                <OrLearning>
                  <CourseCopilotSessions />
                </OrLearning>
              </PrivateLayout>
            }
          />
          {/* Platform admins only (the endpoint is @PlatformAdminOnly); the page shows the error
            notice to anyone else who types the URL. */}
          {/* Course Lab: for the people who build with the Lab, so behind its toggle, and
            the course edit permission its endpoint needs. */}
          <Route
            path={ROUTES.COURSE_LAB}
            element={
              <PrivateLayout
                requiredFeature={FeatureToggleKey.ROLEPLAY_LAB}
                requiredPermissions={[Permissions.EDIT_ADMIN_TRACK]}
              >
                <CourseLab />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.COURSE_COPILOT_METRICS}
            element={
              <PrivateLayout
                requiredFeature={FeatureToggleKey.COURSE_COPILOT}
                requiredPermissions={[Permissions.VIEW_COURSE_COPILOT]}
              >
                <CourseCopilotMetrics />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.COURSE_COPILOT_NEW}
            element={
              <PrivateLayout
                requiredFeature={FeatureToggleKey.COURSE_COPILOT}
                requiredPermissions={[Permissions.EDIT_COURSE_COPILOT]}
                alsoRequiredFeatures={[FeatureToggleKey.CREATE_COURSES]}
              >
                <CourseCopilotNew />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.COURSE_COPILOT_SESSION(":sessionId")}
            element={
              <PrivateLayout
                requiredFeature={FeatureToggleKey.COURSE_COPILOT}
                requiredPermissions={[Permissions.EDIT_COURSE_COPILOT]}
                alsoRequiredFeatures={[FeatureToggleKey.CREATE_COURSES]}
              >
                <CourseCopilotSession />
              </PrivateLayout>
            }
          />
          {/* The toggle AND the view grant, as ally-be checks them; every edit control inside the page
            narrows further on EDIT_ALLY_GUIDE. */}
          <Route
            path={ROUTES.ALLY_CONSOLE}
            element={
              <PrivateLayout
                requiredFeature={FeatureToggleKey.ALLY_GUIDE}
                requiredPermissions={[Permissions.VIEW_ALLY_GUIDE]}
              >
                <AllyConsole />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.LOGS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.LOGS}>
                <Logs />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.MOBILE_RELEASES}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.MOBILE_RELEASES}>
                <MobileReleases />
              </PrivateLayout>
            }
          />
          <Route path={ROUTES.INBOX} element={<InboxRedirect />} />
          <Route
            path={ROUTES.WHATSAPP_BOT}
            element={
              // Full bleed, as the assistant home: the page draws its own background to the edges.
              // Open to anyone signed in (chunk 6b): it lists only the assistants they're on.
              <PrivateLayout fullBleed>
                <BuilderHome />
              </PrivateLayout>
            }
          />
          {/* Good Bots → Demos: the server answers 404 to everyone but one account. Static, before `:botId`. */}
          <Route
            path={ROUTES.GOOD_BOTS_DEMOS}
            element={
              <PrivateLayout fullBleed>
                <Demos />
              </PrivateLayout>
            }
          />
          {/* Staff only (stage 8): find any chatbot and open it read-only; every read is logged. */}
          <Route
            path={`${CHATBOT_SUPPORT_ROUTE}/:botId`}
            element={
              <PrivateLayout fullBleed requiredPermissions={[Permissions.SYSTEM_ACCESS]}>
                <ChatbotSupport />
              </PrivateLayout>
            }
          />
          {/* Onboarding (chunk 20a), before `:botId` so `new` is never read as a bot id. */}
          <Route
            path={ROUTES.CHATBOT_NEW}
            element={
              <PrivateLayout
                requiredFeature={FeatureToggleKey.WHATSAPP_BOT}
                requiredPermissions={[Permissions.EDIT_WHATSAPP_BOT]}
                fullBleed
              >
                {/* Good Bots phase 3: a new bot starts in the copilot. The draft is made here and opened. */}
                <CreateGate>
                  <OnboardingStart />
                </CreateGate>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.CHATBOT_NEW_SESSION(":draftId")}
            element={
              <PrivateLayout
                requiredFeature={FeatureToggleKey.WHATSAPP_BOT}
                requiredPermissions={[Permissions.EDIT_WHATSAPP_BOT]}
                fullBleed
              >
                <NewAssistantSession />
              </PrivateLayout>
            }
          />
          <Route path={ROUTES.CHATBOT_DETAIL} element={<ChatbotDetailRoute />} />
          {/* Open to anyone signed in: ownership, not a permission, decides what they can change. */}
          <Route
            path={ROUTES.DIRECTORY}
            element={
              <PrivateLayout fullBleed>
                <Directory />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.DIRECTORY_COLLECTION}
            element={
              <PrivateLayout fullBleed>
                <CollectionDetail />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.WHATSAPP_BOT_LEGACY}
            element={<Navigate to={ROUTES.WHATSAPP_BOT} replace />}
          />
          <Route path={ROUTES.CHATBOTS_LEGACY} element={<ChatbotsLegacyRedirect />} />
          <Route path={`${ROUTES.CHATBOTS_LEGACY}/*`} element={<ChatbotsLegacyRedirect />} />
          <Route
            path={ROUTES.DEBRIEFS}
            element={
              <PrivateLayout requiredFeature={DEBRIEF_CONSOLE_FEATURES}>
                <OrLearning>
                  <DebriefConsole />
                </OrLearning>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.DEBRIEF_SESSION(":runId")}
            element={
              <PrivateLayout requiredFeature={DEBRIEF_CONSOLE_FEATURES}>
                <DebriefSessionPage />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.DEBRIEF_SESSION_LOGS(":runId")}
            element={
              <PrivateLayout requiredFeature={DEBRIEF_CONSOLE_FEATURES}>
                <AgentLogsPage />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.DEBRIEFS_CHANGES}
            element={
              <PrivateLayout requiredFeature={DEBRIEF_CONSOLE_FEATURES}>
                <PmAgentPage />
              </PrivateLayout>
            }
          />
          <Route path={ROUTES.DEBRIEFS_PM_AGENT} element={<DebriefsPmAgentRedirect />} />
          <Route
            path={ROUTES.DEBRIEFS_SETTINGS}
            element={
              <PrivateLayout requiredFeature={DEBRIEF_CONSOLE_FEATURES}>
                <DebriefSettingsPage />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.AGENT_TEST_CASES}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.AGENT_TEST_CASES}>
                <AgentTestCases />
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.COMPETENCIES}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.COMPETENCIES}>
                <OrLearning>
                  <Competencies />
                </OrLearning>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ROLEPLAY_SESSION_LOGS}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.ROLEPLAY_SESSION_LOGS}>
                <OrLearning>
                  <RoleplaySessionLogs />
                </OrLearning>
              </PrivateLayout>
            }
          />
          <Route
            path={ROUTES.ROLEPLAY_SESSION_LOG_DETAIL(":id")}
            element={
              <PrivateLayout requiredFeature={FeatureToggleKey.ROLEPLAY_SESSION_LOGS}>
                <RoleplaySessionLogDetail />
              </PrivateLayout>
            }
          />
          {/* Anything else under the shell is a real 404 with a way home, not a silent redirect.
              Inside PrivateLayout (no gate asked) so the sidebar gets the same permissions and
              switches as on every other page, and is the narrow rail rather than an empty wide one. */}
          <Route
            path="*"
            element={
              <PrivateLayout>
                <NotFound />
              </PrivateLayout>
            }
          />
        </Route>
        <Route path="/" element={<DefaultRedirect />} />
        {/* No sign-up (A1): accounts are made by Ally admin or an owner's invite. */}
        <Route path={ROUTES.SIGN_UP} element={<Navigate to={ROUTES.LOGIN} replace />} />
        <Route path={ROUTES.SIGN_UP_ALT} element={<Navigate to={ROUTES.LOGIN} replace />} />
      </Routes>
    </BrowserRouter>
  );
};
