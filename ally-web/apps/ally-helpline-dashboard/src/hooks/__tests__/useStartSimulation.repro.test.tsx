import { renderHook, act } from "@testing-library/react";
import { useNavigate } from "react-router-dom";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { useEndSimulationMutation, useStartSimulationMutation } from "@api";
import userSlice from "@reducer/userReducer";

import { useStartSimulation } from "../useStartSimulation";

vi.mock("sonner");
vi.mock("react-router-dom");
vi.mock("@ally-ui-mono/ui-shared", () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
  },
  FEATURE_FLAGS_MAP: {
    PEER_REVIEW_FLAG: false,
  },
}));

const mockGetUser = vi.fn();
// The engine lookup a start makes when the caller didn't say: a Simulation unless a test says so.
const mockGetScenario = vi.fn((_args?: unknown, _cache?: boolean) => ({
  unwrap: () => Promise.resolve({ engine: "SIMULATION" }),
}));
const mockGetPermissions = vi.fn();

vi.mock("@api", () => ({
  useStartSimulationMutation: vi.fn(),
  useEndSimulationMutation: vi.fn(),
  useLazyGetScenarioQuery: () => [mockGetScenario],
  useLazyGetUserQuery: () => [mockGetUser, { isLoading: false }],
  useLazyGetPermissionsQuery: () => [mockGetPermissions, { isLoading: false }],
  useLazyGetUserPreferencesQuery: () => [
    vi.fn().mockResolvedValue({ data: { data: {} } }),
    { isLoading: false },
  ],
  useUpdateUserPreferencesMutation: () => [vi.fn()],
  useGetProfileImageUrlMutation: () => [vi.fn()],
  useDeleteProfileImageMutation: () => [vi.fn()],
  useUploadProfileImageMutation: () => [vi.fn()],
  useGetLogoUrlQuery: () => ({ data: null }),
  baseAPI: {
    reducerPath: "baseAPI",
    reducer: (state = {}, action: any) => state,
    middleware: (getDefaultMiddleware: any) => getDefaultMiddleware(),
    util: {
      resetApiState: vi.fn(),
    },
  },
}));

const createTestStore = () =>
  configureStore({
    reducer: {
      user: userSlice.reducer,
    },
    preloadedState: {
      user: {
        isAuthenticated: true,
        user: { name: "Test User", id: 123, userId: 123 },
        permissions: [],
        availableChatTypes: [],
      },
    },
  });

describe("useStartSimulation reserved title characters", () => {
  const mockNavigate = vi.fn();
  const mockStartSimulationMutation = vi.fn();
  const mockEndSimulation = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    (useNavigate as ReturnType<typeof vi.fn>).mockReturnValue(mockNavigate);
    (useStartSimulationMutation as ReturnType<typeof vi.fn>).mockReturnValue([
      mockStartSimulationMutation,
    ]);
    (useEndSimulationMutation as ReturnType<typeof vi.fn>).mockReturnValue([mockEndSimulation]);
    localStorage.clear();
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={createTestStore()}>{children}</Provider>
  );

  it.each([
    ["common slash in the middle", "Escalation/De-escalation", "Escalation%2FDe-escalation"],
    ["query marker inside the title", "Triage?Next steps", "Triage%3FNext%20steps"],
    ["fragment marker at the end", "Wrap-up#", "Wrap-up%23"],
  ])("encodes %s before navigating", async (_label, title, encodedTitle) => {
    mockStartSimulationMutation.mockResolvedValue({
      data: {
        scenarioSession: { id: "session-123", startedAt: "2024-01-01T00:00:00Z" },
        accessToken: { token: "token-123", serverUrl: "https://server.example.com" },
      },
      error: null,
    });

    const { result } = renderHook(() => useStartSimulation(), { wrapper });

    await act(async () => {
      await result.current.startSimulation({
        params: {
          scenarioId: 1,
        },
        metadata: { title },
      });
    });

    expect(mockNavigate).toHaveBeenCalledWith(`/simulation/session-123/${encodedTitle}`, {
      replace: false,
    });
  });
});
