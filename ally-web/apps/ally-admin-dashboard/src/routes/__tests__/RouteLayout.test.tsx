import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";

import { FeatureToggleKey, Permissions, ROUTES } from "@constants";

import { RouteLayout } from "../RouteLayout";

// Pass-through wrappers for layouts. PrivateLayout also records the gate each route asked for, so a
// route's access rule can be asserted without standing up the entitlement queries behind it.
const privateLayoutCalls = vi.hoisted(() => ({
  props: [] as {
    requiredFeature?: string | string[];
    requiredPermissions?: string[];
    alsoRequiredFeatures?: string[];
  }[],
  /** Mount order of the legacy redirect and the toggle gate (parents mount before children). */
  mounts: [] as string[],
}));
vi.mock("../PrivateLayout", () => ({
  PrivateLayout: (props: {
    children: React.ReactNode;
    requiredFeature?: string | string[];
    requiredPermissions?: string[];
    alsoRequiredFeatures?: string[];
  }) => {
    privateLayoutCalls.props.push(props);
    privateLayoutCalls.mounts.push("gate");
    return <>{props.children}</>;
  },
}));
// The shell (sidebar, palette) has its own suite; here it is just the layout route's outlet.
vi.mock("../AdminShell", async () => {
  const { Outlet } = await import("react-router-dom");
  return { AdminShell: () => <Outlet /> };
});
vi.mock("../PublicRoute", () => ({
  PublicRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
// Stub DefaultRedirect (it depends on RTK Query/store); its own behavior is
// covered by DefaultRedirect.test.tsx.
vi.mock("../DefaultRedirect", () => ({
  DefaultRedirect: () => <div>DefaultRedirectPage</div>,
}));

// Stub out pages referenced by the router
vi.mock("@pages", () => ({
  CreateSimulation: () => <div>CreateSimulationPage</div>,
  LanguageGlossary: () => <div>LanguageGlossaryPage</div>,
  CreatePath: () => <div>CreatePathPage</div>,
  CreateTrack: () => <div>CreateTrackPage</div>,
  CreateCase: () => <div>CreateCasePage</div>,
  BlogManagement: () => <div>BlogManagementPage</div>,
  LandingPages: () => <div>LandingPagesPage</div>,
  LandingPageEditor: () => <div>LandingPageEditorPage</div>,
  ProductUpdates: () => <div>ProductUpdatesPage</div>,
  Login: () => <div>LoginPage</div>,
  MagicLinkVerify: () => <div>MagicLinkVerifyPage</div>,
  LiveSimulationPreview: () => <div>LiveSimulationPreviewPage</div>,
  SimulationStudio: () => <div>RolePlaysPage</div>,
  UserManagement: () => <div>UserManagementPage</div>,
  OrganizationDetail: () => <div>OrganizationDetailPage</div>,
  EventManagement: () => <div>EventManagementPage</div>,
  CharacterLibrary: () => <div>CharacterLibraryPage</div>,
  CharacterInterview: () => <div>CharacterInterviewPage</div>,
  ComponentLibrary: () => <div>ComponentLibraryPage</div>,
  ScenarioVoices: () => <div>ScenarioVoicesPage</div>,
  SttConfigs: () => <div>SttConfigsPage</div>,
  LlmConfigs: () => <div>LlmConfigsPage</div>,
  LlmModelCatalog: () => <div>LlmModelCatalogPage</div>,
  AiTasks: () => <div>AiTasksPage</div>,
  AllyConsole: () => <div>AllyConsolePage</div>,
  ScenarioLanguages: () => <div>ScenarioLanguagesPage</div>,
  SystemSkillsPage: () => <div>SystemSkillsPage</div>,
  UserBadges: () => <div>UserBadgesPage</div>,
  GuardrailsManagement: () => <div>GuardrailsManagementPage</div>,
  TranslationManagement: () => <div>TranslationManagementPage</div>,
  TooltipManagement: () => <div>TooltipManagementPage</div>,
  AgentTestCases: () => <div>AgentTestCasesPage</div>,
  DebriefConsole: () => <div>DebriefConsolePage</div>,
  DebriefSessionPage: () => <div>DebriefSessionPage</div>,
  AgentLogsPage: () => <div>AgentLogsPage</div>,
  BugHunterV2ReportDetail: () => <div>BugHunterV2ReportDetailPage</div>,
  PmAgentPage: () => <div>PmAgentPage</div>,
  DebriefSettingsPage: () => <div>DebriefSettingsPage</div>,
  Competencies: () => <div>CompetenciesPage</div>,
  RoleplaySessionLogs: () => <div>RoleplaySessionLogsPage</div>,
  RoleplaySessionLogDetail: () => <div>RoleplaySessionLogDetailPage</div>,
  Settings: () => <div>SettingsPage</div>,
  Logs: () => <div>LogsPage</div>,
  EmailLogs: () => <div>EmailLogsPage</div>,
  MobileReleases: () => <div>MobileReleasesPage</div>,
  BuilderHome: () => <div>BuilderHomePage</div>,
  Terms: () => <div>TermsPage</div>,
  Privacy: () => <div>PrivacyPage</div>,
  AILab: () => <div>AILabPage</div>,
  ProductRoadmap: () => <div>ProductRoadmapPage</div>,
  RoadmapGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoadmapQueuePage: () => <div>RoadmapQueuePage</div>,
  ProductUpdatesRoute: () => <div>ProductUpdatesPage</div>,
  RoadmapIdeaPage: () => <div>RoadmapIdeaPage</div>,
  RoadmapDraftsPage: () => <div>RoadmapDraftsPage</div>,
  RoadmapVotingPage: () => <div>RoadmapVotingPage</div>,
  RoadmapNewIdeaPage: () => <div>RoadmapNewIdeaPage</div>,
  RoadmapPickPage: () => <div>RoadmapPickPage</div>,
  RoadmapFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  // Pass-through: the redirect's own mapping is covered in pages/Roadmap/__tests__.
  RoadmapLegacyRedirect: ({ children }: { children: React.ReactNode }) => {
    privateLayoutCalls.mounts.push("redirect");
    return <>{children}</>;
  },
  RoadmapAgentPage: () => <div>RoadmapAgentPage</div>,
  RoadmapSettingsPage: () => <div>RoadmapSettingsPage</div>,
  RoadmapMeasuresPage: () => <div>RoadmapMeasuresPage</div>,
  RoadmapBugsPage: () => <div>RoadmapBugsPage</div>,
  RoadmapBugsRoute: () => <div>RoadmapBugsPage</div>,
  UserInterviewsPage: () => <div>UserInterviewsPage</div>,
  UserInterviewsRoute: () => <div>UserInterviewsPage</div>,
  EvaluateLogin: () => <div>EvaluateLoginPage</div>,
  EvaluateRecords: () => <div>EvaluateRecordsPage</div>,
  EvaluateRecordDetail: () => <div>EvaluateRecordDetailPage</div>,
  BugHunter: () => <div>BugHunterPage</div>,
  Builder: () => <div>BuilderPage</div>,
  PmAgentFeed: () => <div>PmAgentFeedPage</div>,
  RoadmapSuggestedPage: () => <div>RoadmapSuggestedPage</div>,
  // The route wrapper that sends a Product Hub holder to the Hub (2026-12-20); same stand-in.
  OldIdeaRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoadmapHomeRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoadmapSuggestedRoute: () => <div>RoadmapSuggestedPage</div>,
  Contacts: () => <div>ContactsPage</div>,
  BuilderRoom: () => <div>BuilderRoomPage</div>,
  BuilderSession: () => <div>BuilderSessionPage</div>,
  BuilderSettings: () => <div>BuilderSettingsPage</div>,
  BuilderDecisions: () => <div>BuilderDecisionsPage</div>,
  BuilderPipeline: () => <div>BuilderPipelinePage</div>,
  BuilderScoreboard: () => <div>BuilderScoreboardPage</div>,
  BuilderKnowledge: () => <div>BuilderKnowledgePage</div>,
  BuilderEval: () => <div>BuilderEvalPage</div>,
  CourseCopilotSessions: () => <div>CourseCopilotSessionsPage</div>,
  CourseCopilotMetrics: () => <div>CourseCopilotMetricsPage</div>,
  CourseCopilotNew: () => <div>CourseCopilotNewPage</div>,
  CourseCopilotSession: () => <div>CourseCopilotSessionPage</div>,
}));

// Onboarding pulls in the QR-code library; the router only needs the two entry components.
// The old-page-to-Ally-Learning forward reads the signed-in user; its own tests cover it.
vi.mock("../../pages/Learning/OrLearning", () => ({
  OrLearning: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../../pages/AssistantsAdmin", () => ({
  AssistantsAdmin: () => <div>AssistantsAdminPage</div>,
}));
vi.mock("../../pages/ChatbotSupport/ChatbotSupport", () => ({
  CHATBOT_SUPPORT_ROUTE: "/admin/chatbot-support",
  ChatbotSupport: () => <div>ChatbotSupportPage</div>,
}));
vi.mock("../../pages/Onboarding", () => ({
  OnboardingStart: () => <div>OnboardingStartPage</div>,
  OnboardingSession: () => <div>OnboardingSessionPage</div>,
  // UX3 Part 2: the new onboarding's entry components.
  NewAssistantSession: () => <div>NewAssistantSessionPage</div>,
}));

// The Handbook is lazy-loaded; its own suite covers the screen.
vi.mock("../../pages/ProductHub/ProductHub", () => ({
  ProductHub: () => <div>ProductHubPage</div>,
}));
vi.mock("../../pages/Handbook/Handbook", () => ({
  Handbook: () => <div>HandbookPage</div>,
}));
// To-do is lazy-loaded too; its own suite covers the screen.
vi.mock("../../pages/StaffTodo/StaffTodo", () => ({
  StaffTodo: () => <div>StaffTodoPage</div>,
}));

// The assistant home (chunk 20d) stands in for its real page, which needs the store.
vi.mock("../../pages/AssistantHome", () => ({
  AssistantHome: () => <div>AssistantHomePage</div>,
}));
describe("RouteLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens an assistant on its home, and an old ?view=classic link on the home too", () => {
    for (const path of [
      "/chatbots/bot-1",
      "/chatbots/bot-1?view=classic",
      "/chatbots/bot-1?view=classic&tab=usage",
    ]) {
      window.history.pushState({}, "", path);
      const { unmount } = render(<RouteLayout />);
      expect(screen.getByText("AssistantHomePage")).toBeInTheDocument();
      unmount();
    }
  });

  it("redirects old chatbot links to /assistants, keeping the section and query (A1)", () => {
    for (const [from, to] of [
      ["/chatbots", "/assistants"],
      ["/chatbots/bot-1?section=lists&tool=memory", "/assistants/bot-1?section=lists&tool=memory"],
      ["/chatbots/bot-1?section=share", "/assistants/bot-1?section=share"],
      ["/chatbots/bot-1?section=conversations", "/assistants/bot-1?section=conversations"],
      ["/whatsapp-bot", "/assistants"],
    ]) {
      window.history.pushState({}, "", from);
      const { unmount } = render(<RouteLayout />);
      expect(`${window.location.pathname}${window.location.search}`).toBe(to);
      unmount();
    }
  });

  it("opens an assistant at /assistants/:id edge to edge, inside the admin sidebar", () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", "/assistants/bot-1?section=lists");
    render(<RouteLayout />);
    expect(screen.getByText("AssistantHomePage")).toBeInTheDocument();
    const last = privateLayoutCalls.props.at(-1) as { shell?: string; fullBleed?: boolean };
    expect(last.fullBleed).toBe(true);
    expect(last.shell).toBeUndefined();
  });

  it("has no sign-up: /signup and /sign-up go to the login screen (A1)", () => {
    for (const path of ["/signup", "/sign-up"]) {
      window.history.pushState({}, "", path);
      const { unmount } = render(<RouteLayout />);
      expect(screen.getByText("LoginPage")).toBeInTheDocument();
      expect(window.location.pathname).toBe(ROUTES.LOGIN);
      unmount();
    }
  });

  it("renders Login route", () => {
    window.history.pushState({}, "", ROUTES.LOGIN);
    render(<RouteLayout />);
    expect(screen.getByText("LoginPage")).toBeInTheDocument();
  });

  it("renders MagicLinkVerify route", () => {
    window.history.pushState({}, "", ROUTES.MAGIC_VERIFY);
    render(<RouteLayout />);
    expect(screen.getByText("MagicLinkVerifyPage")).toBeInTheDocument();
  });

  it("renders Simulation Studio route", () => {
    window.history.pushState({}, "", ROUTES.SIMULATION_STUDIO);
    render(<RouteLayout />);
    expect(screen.getByText("RolePlaysPage")).toBeInTheDocument();
  });

  it("renders the landing pages list, gated on its toggle and permission", () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", ROUTES.LANDING_PAGES);
    render(<RouteLayout />);
    expect(screen.getByText("LandingPagesPage")).toBeInTheDocument();
    const gate = privateLayoutCalls.props.at(-1);
    expect(gate?.requiredFeature).toBe(FeatureToggleKey.LANDING_PAGES);
    expect(gate?.requiredPermissions).toEqual([Permissions.VIEW_LANDING_PAGES]);
  });

  it("opens one landing page in the editor, edge to edge, behind the same gate", () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", "/landing-pages/abc-123");
    render(<RouteLayout />);
    expect(screen.getByText("LandingPageEditorPage")).toBeInTheDocument();
    expect(screen.queryByText("LandingPagesPage")).not.toBeInTheDocument();
    const gate = privateLayoutCalls.props.at(-1) as { fullBleed?: boolean };
    expect(gate?.requiredFeature).toBe(FeatureToggleKey.LANDING_PAGES);
    expect(gate?.requiredPermissions).toEqual([Permissions.VIEW_LANDING_PAGES]);
    expect(gate?.fullBleed).toBe(true);
  });

  it("renders the PM Agent inside the Roadmap as Suggested drafts, gated on the pm_agent and Roadmap toggles", () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", ROUTES.ROADMAP_SUGGESTED);
    render(<RouteLayout />);
    expect(screen.getByText("RoadmapSuggestedPage")).toBeInTheDocument();
    const gate = privateLayoutCalls.props.at(-1) as {
      requiredFeature?: string;
      alsoRequiredFeatures?: string[];
    };
    expect(gate?.requiredFeature).toBe(FeatureToggleKey.PM_AGENT);
    expect(gate?.alsoRequiredFeatures).toEqual([FeatureToggleKey.PRODUCT_ROADMAP]);
  });

  it("sends the old /pm-agent address to Suggested drafts and keeps the query", () => {
    window.history.pushState({}, "", `${ROUTES.PM_AGENT}?view=tracking`);
    render(<RouteLayout />);
    expect(screen.getByText("RoadmapSuggestedPage")).toBeInTheDocument();
    expect(window.location.pathname).toBe(ROUTES.ROADMAP_SUGGESTED);
    expect(window.location.search).toBe("?view=tracking");
  });

  it("renders Contacts at /contacts, gated on the crm_contacts toggle", () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", ROUTES.CRM_CONTACTS);
    render(<RouteLayout />);
    expect(screen.getByText("ContactsPage")).toBeInTheDocument();
    expect(privateLayoutCalls.props.at(-1)?.requiredFeature).toBe(FeatureToggleKey.CRM_CONTACTS);
  });

  it("renders To-do at /todo, gated on the staff_todo toggle alone", async () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", ROUTES.STAFF_TODO);
    render(<RouteLayout />);
    expect(await screen.findByText("StaffTodoPage")).toBeInTheDocument();
    const gate = privateLayoutCalls.props.at(-1);
    expect(gate?.requiredFeature).toBe(FeatureToggleKey.STAFF_TODO);
    expect(gate?.requiredPermissions).toBeUndefined();
  });

  it("renders To-do at a task's own address, behind the same gate", async () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", ROUTES.STAFF_TODO_TASK("3f1c"));
    render(<RouteLayout />);
    expect(await screen.findByText("StaffTodoPage")).toBeInTheDocument();
    expect(privateLayoutCalls.props.at(-1)?.requiredFeature).toBe(FeatureToggleKey.STAFF_TODO);
  });

  it("renders the Handbook at /book/ai, gated on the handbook toggle alone", async () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", ROUTES.HANDBOOK);
    render(<RouteLayout />);
    expect(await screen.findByText("HandbookPage")).toBeInTheDocument();
    const gate = privateLayoutCalls.props.at(-1);
    expect(gate?.requiredFeature).toBe(FeatureToggleKey.HANDBOOK);
    expect(gate?.requiredPermissions).toBeUndefined();
  });

  it.each([
    ROUTES.PRODUCT_HUB,
    `${ROUTES.PRODUCT_HUB}/needs-you`,
    `${ROUTES.PRODUCT_HUB}/settings/types`,
  ])("renders the Product Hub at %s, gated on the product_hub toggle alone", async path => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", path);
    render(<RouteLayout />);
    expect(await screen.findByText("ProductHubPage")).toBeInTheDocument();
    const gate = privateLayoutCalls.props.at(-1);
    expect(gate?.requiredFeature).toBe(FeatureToggleKey.PRODUCT_HUB);
    expect(gate?.requiredPermissions).toBeUndefined();
    expect(gate?.alsoRequiredFeatures).toBeUndefined();
  });

  it("renders the Builder tab (Now · Rules · History) at /builder", () => {
    window.history.pushState({}, "", ROUTES.BUILDER);
    render(<RouteLayout />);
    expect(screen.getByText("BuilderRoomPage")).toBeInTheDocument();
  });

  // An Owner without the `builder` toggle must still be redirected to Needs you: the redirect has to
  // mount before the toggle gate, or the gate answers "This page is not accessible" first.
  it("mounts the legacy redirect outside the builder toggle gate", () => {
    privateLayoutCalls.mounts.length = 0;
    window.history.pushState({}, "", ROUTES.BUILDER);
    render(<RouteLayout />);
    const builderMounts = privateLayoutCalls.mounts.slice(
      privateLayoutCalls.mounts.indexOf("redirect"),
    );
    expect(builderMounts.slice(0, 2)).toEqual(["redirect", "gate"]);
    expect(privateLayoutCalls.props.at(-1)?.requiredFeature).toBe(FeatureToggleKey.BUILDER);
  });

  it("renders mission control's full session list at /builder/sessions, not the session route", () => {
    window.history.pushState({}, "", ROUTES.BUILDER_ALL_SESSIONS);
    render(<RouteLayout />);
    expect(screen.getByText("BuilderPage")).toBeInTheDocument();
    expect(screen.queryByText("BuilderSessionPage")).not.toBeInTheDocument();
  });

  // The session route is a separate assertion from the list route because the
  // two differ only by a path param — a mistyped param pattern would leave the
  // list route passing while every session link 404s.
  it("renders Builder session route with id", () => {
    window.history.pushState({}, "", ROUTES.BUILDER_SESSION("abc-123"));
    render(<RouteLayout />);
    expect(screen.getByText("BuilderSessionPage")).toBeInTheDocument();
  });

  it("renders Builder settings route", () => {
    window.history.pushState({}, "", ROUTES.BUILDER_SETTINGS);
    render(<RouteLayout />);
    expect(screen.getByText("BuilderSettingsPage")).toBeInTheDocument();
  });

  // Slack messages still link /builder/decisions; it lands on the Builder tab.
  it("sends the old decisions route to the Builder tab, not the session route", () => {
    window.history.pushState({}, "", ROUTES.BUILDER_DECISIONS);
    render(<RouteLayout />);
    expect(screen.getByText("BuilderRoomPage")).toBeInTheDocument();
    expect(screen.queryByText("BuilderSessionPage")).not.toBeInTheDocument();
  });

  it("renders Builder pipeline route", () => {
    window.history.pushState({}, "", ROUTES.BUILDER_PIPELINE);
    render(<RouteLayout />);
    expect(screen.getByText("BuilderPipelinePage")).toBeInTheDocument();
  });

  it("renders Builder scoreboard route", () => {
    window.history.pushState({}, "", ROUTES.BUILDER_SCOREBOARD);
    render(<RouteLayout />);
    expect(screen.getByText("BuilderScoreboardPage")).toBeInTheDocument();
  });

  it("renders Builder knowledge route", () => {
    window.history.pushState({}, "", ROUTES.BUILDER_KNOWLEDGE);
    render(<RouteLayout />);
    expect(screen.getByText("BuilderKnowledgePage")).toBeInTheDocument();
  });

  it("renders Builder eval route", () => {
    window.history.pushState({}, "", ROUTES.BUILDER_EVAL);
    render(<RouteLayout />);
    expect(screen.getByText("BuilderEvalPage")).toBeInTheDocument();
  });

  it("renders Course Copilot sessions route", () => {
    window.history.pushState({}, "", ROUTES.COURSE_COPILOT);
    render(<RouteLayout />);
    expect(screen.getByText("CourseCopilotSessionsPage")).toBeInTheDocument();
  });

  // `new` is a static segment beside `:sessionId`; this fails if the two are ever mis-ordered or
  // the param pattern swallows it, which would send every "Course with Copilot" click to a
  // session lookup for an id of "new".
  it("renders Course Copilot new route, not the session route", () => {
    window.history.pushState({}, "", `${ROUTES.COURSE_COPILOT_NEW}?trackId=abc`);
    render(<RouteLayout />);
    expect(screen.getByText("CourseCopilotNewPage")).toBeInTheDocument();
    expect(screen.queryByText("CourseCopilotSessionPage")).not.toBeInTheDocument();
  });

  it("renders Course Copilot session route with id", () => {
    window.history.pushState({}, "", ROUTES.COURSE_COPILOT_SESSION("abc-123"));
    render(<RouteLayout />);
    expect(screen.getByText("CourseCopilotSessionPage")).toBeInTheDocument();
  });

  it("gates every Bug Hunter v2 route on the bug_hunter_v2_verdicts toggle", () => {
    for (const [path, page] of [
      [ROUTES.BUG_HUNTER_V2, "BugHunterPage"],
      [ROUTES.BUG_HUNTER_V2_REPORT(7), "BugHunterV2ReportDetailPage"],
    ] as const) {
      privateLayoutCalls.props.length = 0;
      window.history.pushState({}, "", path);
      render(<RouteLayout />);
      expect(screen.getByText(page)).toBeInTheDocument();
      expect(privateLayoutCalls.props.at(-1)?.requiredFeature).toBe(
        FeatureToggleKey.BUG_HUNTER_V2_VERDICTS,
      );
    }
  });

  // The old Bug Hunter's address now opens v2's page, keeping the query (a ?bug= link).
  it("sends /bug-hunter to the Bug Hunter v2 page, query and all", () => {
    window.history.pushState({}, "", `${ROUTES.BUG_HUNTER}?bucket=done`);
    render(<RouteLayout />);
    expect(screen.getByText("BugHunterPage")).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe(
      `${ROUTES.BUG_HUNTER_V2}?bucket=done`,
    );
  });

  it("renders a run's Agent logs at /debriefs/sessions/:runId/logs, not the session route", () => {
    window.history.pushState({}, "", ROUTES.DEBRIEF_SESSION_LOGS("r1"));
    render(<RouteLayout />);
    expect(screen.getByText("AgentLogsPage")).toBeInTheDocument();
    expect(screen.queryByText("DebriefSessionPage")).not.toBeInTheDocument();
  });

  // CONSOLE_API "Roles": the Analytics toggle or the clinical advisor's toggle opens the console,
  // as ally-be's DebriefRead allows; an advisor has only the second.
  it("opens the Debrief console with the Analytics or the clinical-advisor toggle", () => {
    for (const path of [ROUTES.DEBRIEFS, ROUTES.DEBRIEF_SESSION("r1")]) {
      privateLayoutCalls.props.length = 0;
      window.history.pushState({}, "", path);
      render(<RouteLayout />);
      expect(privateLayoutCalls.props.at(-1)?.requiredFeature).toEqual([
        FeatureToggleKey.ANALYTICS,
        FeatureToggleKey.DEBRIEF_CLINICAL_SIGN_OFF,
      ]);
    }
  });

  describe("Ally Console route", () => {
    it("renders at /ally", () => {
      window.history.pushState({}, "", ROUTES.ALLY_CONSOLE);
      render(<RouteLayout />);
      expect(screen.getByText("AllyConsolePage")).toBeInTheDocument();
    });

    // The pair ally-be checks on the console's routes. The permission alone reaches every
    // platform admin since the role collapse, so the toggle is the gate that matters here.
    it("is gated on the ally_guide toggle AND the view permission", () => {
      privateLayoutCalls.props.length = 0;
      window.history.pushState({}, "", ROUTES.ALLY_CONSOLE);
      render(<RouteLayout />);

      const gate = privateLayoutCalls.props.at(-1);
      expect(gate?.requiredFeature).toBe(FeatureToggleKey.ALLY_GUIDE);
      expect(gate?.requiredPermissions).toEqual([Permissions.VIEW_ALLY_GUIDE]);
    });

    it("is not gated on the edit permission, which narrows controls inside the page instead", () => {
      privateLayoutCalls.props.length = 0;
      window.history.pushState({}, "", ROUTES.ALLY_CONSOLE);
      render(<RouteLayout />);

      expect(privateLayoutCalls.props.at(-1)?.requiredPermissions).not.toContain(
        Permissions.EDIT_ALLY_GUIDE,
      );
    });
  });

  describe("assistants home (stage 2)", () => {
    it("renders the builder home at /assistants", () => {
      window.history.pushState({}, "", ROUTES.WHATSAPP_BOT);
      render(<RouteLayout />);
      expect(screen.getByText("BuilderHomePage")).toBeInTheDocument();
    });

    it("sends the old /inbox link, and any ?tab=, to the home (the Inbox tab is gone)", () => {
      window.history.pushState({}, "", "/inbox?tab=inbox&conversation=c1");
      render(<RouteLayout />);
      expect(window.location.pathname).toBe("/assistants");
      expect(window.location.search).toBe("");
      expect(screen.getByText("BuilderHomePage")).toBeInTheDocument();
    });

    it("opens Assistants admin on its Overview when no section is given", async () => {
      window.history.pushState({}, "", ROUTES.ASSISTANTS_ADMIN);
      render(<RouteLayout />);
      expect(window.location.pathname).toBe(`${ROUTES.ASSISTANTS_ADMIN}/overview`);
      expect(await screen.findByText("AssistantsAdminPage")).toBeInTheDocument();
    });

    // The page checks each section's own grant, so the route itself asks for none: a staff member
    // with only the safety-pack grant must still get in.
    it("lets any signed-in admin reach Assistants admin; the page filters its sections", async () => {
      privateLayoutCalls.props.length = 0;
      window.history.pushState({}, "", `${ROUTES.ASSISTANTS_ADMIN}/safety`);
      render(<RouteLayout />);
      expect(await screen.findByText("AssistantsAdminPage")).toBeInTheDocument();
      const gate = privateLayoutCalls.props.at(-1);
      expect(gate?.requiredPermissions ?? []).toEqual([]);
      expect(gate?.requiredFeature).toBeUndefined();
    });

    it.each([
      [ROUTES.BILLING_MODELS, "/assistants-admin/pricing", "?view=models"],
      [ROUTES.BILLING_COSTS, "/assistants-admin/pricing", "?view=costs"],
      [ROUTES.BILLING_CREDITS, "/assistants-admin/credits", ""],
      [ROUTES.SAFETY_PACKS, "/assistants-admin/safety", ""],
      [ROUTES.ASSISTANT_DEFAULTS, "/assistants-admin/content", ""],
      ["/admin/chatbot-support", "/assistants-admin/support", ""],
    ])("sends the old staff path %s to its section in Assistants admin", (from, path, search) => {
      window.history.pushState({}, "", from);
      render(<RouteLayout />);
      expect(window.location.pathname).toBe(path);
      expect(window.location.search).toBe(search);
    });

    it("keeps the read-only chatbot view on its own path, gated on system:access", () => {
      privateLayoutCalls.props.length = 0;
      window.history.pushState({}, "", "/admin/chatbot-support/b1");
      render(<RouteLayout />);
      const gate = privateLayoutCalls.props.at(-1);
      expect(gate?.requiredPermissions).toEqual([Permissions.SYSTEM_ACCESS]);
      expect(gate?.requiredFeature).toBeUndefined();
    });
  });

  it("renders Component Library route", () => {
    window.history.pushState({}, "", ROUTES.COMPONENT_LIBRARY);
    render(<RouteLayout />);
    expect(screen.getByText("ComponentLibraryPage")).toBeInTheDocument();
  });

  it("renders User Management route", () => {
    window.history.pushState({}, "", ROUTES.USER_MANAGEMENT);
    render(<RouteLayout />);
    expect(screen.getByText("UserManagementPage")).toBeInTheDocument();
  });

  it("renders Organization Detail route with id", () => {
    const path = ROUTES.ORGANIZATION_DETAIL("123");
    window.history.pushState({}, "", path);
    render(<RouteLayout />);
    expect(screen.getByText("OrganizationDetailPage")).toBeInTheDocument();
  });

  it("renders Create Simulation route", () => {
    window.history.pushState({}, "", ROUTES.CREATE_SIMULATION);
    render(<RouteLayout />);
    expect(screen.getByText("CreateSimulationPage")).toBeInTheDocument();
  });

  it("renders Simulation Preview route with id", () => {
    const path = ROUTES.SIMULATION_PREVIEW("123");
    window.history.pushState({}, "", path);
    render(<RouteLayout />);
    expect(screen.getByText("LiveSimulationPreviewPage")).toBeInTheDocument();
  });

  it("opens a card from the daily email's pairs full screen, gated on the vote permission alone", () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", ROUTES.ROADMAP_PICK("pick-1", "opp-2"));
    render(<RouteLayout />);
    expect(screen.getByText("RoadmapPickPage")).toBeInTheDocument();
    const gate = privateLayoutCalls.props.at(-1);
    expect(gate?.requiredPermissions).toEqual([Permissions.VOTE_PRODUCT_ROADMAP]);
    expect(gate?.requiredFeature).toBeUndefined();
  });

  it("opens Voting inside the Roadmap frame, for people who can vote and have Roadmap access", () => {
    privateLayoutCalls.props.length = 0;
    window.history.pushState({}, "", ROUTES.ROADMAP_VOTING);
    render(<RouteLayout />);
    expect(screen.getByText("RoadmapVotingPage")).toBeInTheDocument();
    const gate = privateLayoutCalls.props.at(-1);
    expect(gate?.requiredPermissions).toEqual([Permissions.VOTE_PRODUCT_ROADMAP]);
    expect(gate?.requiredFeature).toBe(FeatureToggleKey.PRODUCT_ROADMAP);
  });

  it("renders Edit Simulation route with id", () => {
    const path = ROUTES.EDIT_SIMULATION("999");
    window.history.pushState({}, "", path);
    render(<RouteLayout />);
    expect(screen.getByText("CreateSimulationPage")).toBeInTheDocument();
  });

  it("renders Event Management route", () => {
    window.history.pushState({}, "", ROUTES.MANAGE_EVENTS);
    render(<RouteLayout />);
    expect(screen.getByText("EventManagementPage")).toBeInTheDocument();
  });

  it("renders Scenario Voices route", () => {
    window.history.pushState({}, "", ROUTES.MANAGE_SCENARIO_VOICES);
    render(<RouteLayout />);
    expect(screen.getByText("ScenarioVoicesPage")).toBeInTheDocument();
  });

  it("renders Manage Prompts route", () => {
    window.history.pushState({}, "", ROUTES.MANAGE_PROMPTS);
    render(<RouteLayout />);
    expect(screen.getByText("SystemSkillsPage")).toBeInTheDocument();
  });

  it("renders DefaultRedirect at the root route", () => {
    window.history.pushState({}, "", "/");
    render(<RouteLayout />);
    expect(screen.getByText("DefaultRedirectPage")).toBeInTheDocument();
  });

  it("shows a 404 with a link home for an unknown route, instead of redirecting", () => {
    window.history.pushState({}, "", "/unknown-path");
    render(<RouteLayout />);
    expect(screen.queryByText("RolePlaysPage")).not.toBeInTheDocument();
    expect(screen.getByTestId("admin-not-found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to your home page" })).toHaveAttribute("href", "/");
    expect(window.location.pathname).toBe("/unknown-path");
    expect(document.title).toBe("Page not found · Ally Admin");
  });

  it("draws the 404 inside PrivateLayout, so the sidebar loads its access like any other page", () => {
    window.history.pushState({}, "", "/unknown-path");
    privateLayoutCalls.props.length = 0;
    render(<RouteLayout />);
    expect(screen.getByTestId("admin-not-found")).toBeInTheDocument();
    // One gate, asking for nothing: it only loads the permissions and switches the sidebar reads.
    expect(privateLayoutCalls.props).toHaveLength(1);
    expect(privateLayoutCalls.props[0].requiredPermissions).toBeUndefined();
  });
});
