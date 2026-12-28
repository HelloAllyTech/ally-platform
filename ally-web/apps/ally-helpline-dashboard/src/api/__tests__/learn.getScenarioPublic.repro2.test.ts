import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the baseAPI
const mockInjectEndpoints = vi.fn();
const mockBaseAPI = {
  injectEndpoints: mockInjectEndpoints,
};

vi.mock("../baseAPI", () => ({
  baseAPI: mockBaseAPI,
}));

// Mock constants
vi.mock("@constants", () => ({
  ApiEndpoints: {
    LEARN: {
      GET_SCENARIOS: "/learn/scenarios",
      GET_SCENARIOS_PRIVATE: "/learn/scenarios/private",
      GET_SCENARIO: (scenarioId: string) => `/learn/scenarios/${scenarioId}`,
      GET_SCENARIO_PUBLIC: (scenarioId: string) => `/learn/scenarios/public/${scenarioId}`,
      START_SIMULATION: "/learn/simulations/start",
      END_SIMULATION: (sessionId: string) => `/learn/simulations/end/${sessionId}`,
      GET_SIMULATION_LOGS: "/learn/simulations/logs",
      GET_ADMIN_SIMULATION_LOGS: "/learn/simulations/admin/logs",
      GET_SIMULATION_SUMMARY: (sessionId: string) => `/learn/simulations/summary/${sessionId}`,
      SUBMIT_SIMULATION_FEEDBACK: (sessionId: string) => `/learn/simulations/feedback/${sessionId}`,
      GET_SIMULATION_TRANSCRIPT: (sessionId: string) =>
        `/learn/simulations/transcript/${sessionId}`,
      GET_AVAILABLE_LANGUAGES: "/learn/scenario-languages",
      GET_SCENARIO_PATHWAYS: "/learn/scenario-pathways",
      GET_SCENARIO_PATHWAY_DETAILS: (pathwayId: string) => `/learn/scenario-pathways/${pathwayId}`,
      GET_UP_COMING_CASE_SIMULATION: (sessionId: string) =>
        `/learn/simulations/upcoming-case/${sessionId}`,
      GET_UP_COMING_SIMULATION: (sessionId: string) => `/learn/simulations/upcoming/${sessionId}`,
      START_PATHWAY_SIMULATION: (pathwayId: string) =>
        `/learn/scenario-pathways/${pathwayId}/start`,
      SCENARIO_SESSION_BY_PATH_ITEM: (pathSessionItemId: string) =>
        `/learn/scenario-session/path-item/${pathSessionItemId}`,
      GET_SCENARIO_CASES: "/learn/scenario-cases",
      GET_SCENARIO_CASE_DETAILS: (caseId: string) => `/learn/scenario-cases/${caseId}`,
      SCENARIO_SESSION_BY_CASE_ITEM: (caseSessionItemId: string) =>
        `/learn/scenario-session/case-item/${caseSessionItemId}`,
      START_CASE_SIMULATION: (caseId: string) => `/learn/scenario-cases/${caseId}/start`,
      GET_SIMULATION_CHECKLIST: (sessionId: string) => `/learn/simulations/checklist/${sessionId}`,
      GET_SIMULATION_SKILLS: (sessionId: string) => `/learn/simulations/skills/${sessionId}`,
      CHAT_HISTORY: (sessionId: string) => `/learn/simulations/chat-history/${sessionId}`,
      GET_AUDIO_URL: (sessionId: string) => `/learn/simulations/audio/${sessionId}`,
    },
  },
  HttpMethod: {
    GET: "GET",
    POST: "POST",
  },
  TAG_TYPES: {
    SCENARIOS: "SCENARIOS",
    SIMULATION_LOGS: "SIMULATION_LOGS",
    SIMULATION_CREDITS: "SIMULATION_CREDITS",
    PRACTICE_STREAK: "PRACTICE_STREAK",
    SCENARIO_PATHWAY_DETAILS: "SCENARIO_PATHWAY_DETAILS",
    SCENARIO_CASE_DETAILS: "SCENARIO_CASE_DETAILS",
    SIMULATION_SUMMARY: "SIMULATION_SUMMARY",
  },
}));

// Mock types
vi.mock("@types", () => ({
  ScenariosResponse: {},
  ScenarioResponse: {},
  SimulationResponse: {},
  SimulationLogsResponse: {},
  SimulationSummaryResponse: {},
  SimulationFeedbackResponse: {},
  SimulationTranscriptResponse: {},
  AvailableLanguagesResponse: {},
  pageType: { CASE: "CASE" },
}));

describe("learn API learner scenario detail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInjectEndpoints.mockImplementation(config => config);
  });

  it("uses the scenarios collection endpoint for public learner scenario detail so learners get the latest published version text", async () => {
    await import("../learn");

    expect(mockInjectEndpoints).toHaveBeenCalled();

    const injectedConfig = mockInjectEndpoints.mock.calls[0][0];
    const builder = {
      query: vi.fn(definition => definition),
      mutation: vi.fn(definition => definition),
    };

    const endpoints = injectedConfig.endpoints(builder);
    const queryConfig = endpoints.getScenario.query({
      scenarioId: "scenario-123",
      isPrivate: false,
      languageCode: "en",
    });

    expect(queryConfig).toEqual({
      url: "/learn/scenarios",
      method: "GET",
      params: { scenarioId: "scenario-123", languageCode: "en" },
    });
  });
});
