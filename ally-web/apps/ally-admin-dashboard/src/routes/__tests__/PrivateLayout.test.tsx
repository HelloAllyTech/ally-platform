import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { describe, it, expect, afterAll, afterEach, beforeEach, vi } from "vitest";

import { LOCAL_STORAGE_KEYS, ROUTES, OrgToggle, Permissions } from "@constants";
import reportUploadReducer from "@reducer/reportUploadReducer";

import * as api from "@api";

import {
  ENTITLEMENT_RETRY_DELAYS_MS,
  ENTITLEMENT_RETRY_STEADY_MS,
  PrivateLayout,
} from "../PrivateLayout";
import { ShellContext } from "../ShellContext";

vi.mock("@components", async importOriginal => {
  const actual = await importOriginal<typeof import("@components")>();
  return {
    ...actual,
    Sidebar: () => <div>Sidebar</div>,
    AccessDenied: ({ title }: { title?: string }) => (
      <div>{title ?? "This page is not accessible"}</div>
    ),
  };
});

vi.mock("@pages/Login/Login", async () => {
  const { useLocation } = await import("react-router-dom");
  return {
    Login: () => {
      const { pathname, search, hash } = useLocation();
      return <div data-testid="login-screen" data-at={`${pathname}${search}${hash}`} />;
    },
  };
});
vi.mock("@components/notification-bell/NotificationBell", () => ({
  NotificationBell: () => null,
}));
// Mock ReportUploadProgressDialog to avoid API dependency
vi.mock("@components/report-upload-progress-dialog/ReportUploadProgressDialog", () => ({
  default: () => null,
}));

// Mock ScenarioReportsSocketProvider so it doesn't use the real store (getState().reportUpload)
vi.mock("@components/scenario-reports-socket-provider/ScenarioReportsSocketProvider", () => ({
  ScenarioReportsSocketProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@store", () => ({
  store: {
    dispatch: vi.fn(),
    getState: vi.fn(),
    subscribe: vi.fn(),
  },
}));

const refetchSpy = vi.fn();
vi.mock("@api", () => ({
  useGetUserQuery: vi.fn(() => ({
    data: { id: 1 },
    isLoading: false,
    isError: false,
    refetch: refetchSpy,
  })),
  useGetPermissionsQuery: vi.fn(() => ({
    data: [Permissions.EDIT_USER],
    isLoading: false,
    isError: false,
    refetch: refetchSpy,
  })),
  useGetFeatureTogglesQuery: vi.fn(() => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: refetchSpy,
  })),
  useGetCharacterLibraryEnabledQuery: vi.fn(() => ({ data: false, isLoading: false })),
  useGetRoadmapMeRoleQuery: vi.fn(() => ({ data: undefined, isLoading: false })),
  useGetUserPreferencesQuery: () => ({ data: undefined, isLoading: false }),
  useLazyGetUserQuery: () => [vi.fn().mockResolvedValue({ data: { id: 1 } }), { isLoading: false }],
  useLazyGetPermissionsQuery: () => [
    vi.fn().mockResolvedValue({ data: [Permissions.EDIT_USER] }),
    { isLoading: false },
  ],
  useCancelReportGenerationMutation: () => [
    (params: any) => ({
      unwrap: async () => Promise.resolve(),
    }),
    { isLoading: false },
  ],
  baseAPI: {
    reducerPath: "baseAPI",
    reducer: vi.fn(),
    middleware: vi.fn(),
    util: { resetApiState: vi.fn() },
  },
}));

vi.mock("@utils", async importOriginal => {
  const actual = await importOriginal<typeof import("@utils")>();
  return {
    ...actual,
    hasPermissions: vi.fn(() => true),
  };
});

describe("PrivateLayout", () => {
  let mockStore: ReturnType<typeof configureStore>;

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();

    // Create a mock store for each test
    mockStore = configureStore({
      reducer: {
        user: () => ({
          isAuthenticated: false,
          user: null,
          userStatus: "offline",
          permissions: [Permissions.EDIT_USER],
          availableChatTypes: [],
        }),
        reportUpload: reportUploadReducer.reducer,
      },
      preloadedState: {
        reportUpload: {
          uploads: [],
          currentScenarioId: undefined,
        },
      },
    });
  });

  it("shows the login screen, not the page, when not authenticated", () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "false");

    render(
      <Provider store={mockStore}>
        <MemoryRouter initialEntries={["/protected"]}>
          <Routes>
            <Route
              path="/protected"
              element={
                <PrivateLayout>
                  <div>ProtectedContent</div>
                </PrivateLayout>
              }
            />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.getByTestId("login-screen")).toBeInTheDocument();
    expect(screen.queryByText("ProtectedContent")).not.toBeInTheDocument();
  });

  it("draws the login screen at the deep link they opened, so logging in leaves them there (A1)", () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "false");
    render(
      <Provider store={mockStore}>
        <MemoryRouter initialEntries={["/assistants/b1?section=lists&tool=memory"]}>
          <Routes>
            <Route
              path="/assistants/:botId"
              element={
                <PrivateLayout>
                  <div>Assistant</div>
                </PrivateLayout>
              }
            />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );
    expect(screen.getByTestId("login-screen")).toHaveAttribute(
      "data-at",
      "/assistants/b1?section=lists&tool=memory",
    );
  });

  it("draws the assistants area inside the admin sidebar, like every other page", () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
    render(
      <Provider store={mockStore}>
        <MemoryRouter initialEntries={["/assistants"]}>
          <Routes>
            <Route
              path="/assistants"
              element={
                <PrivateLayout>
                  <div>Your list</div>
                </PrivateLayout>
              }
            />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );
    expect(screen.getByText("Your list")).toBeInTheDocument();
    expect(screen.getByText("Sidebar")).toBeInTheDocument();
  });

  it("renders children when authenticated and has permissions", () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");

    render(
      <Provider store={mockStore}>
        <MemoryRouter initialEntries={["/protected"]}>
          <Routes>
            <Route
              path="/protected"
              element={
                <PrivateLayout requiredPermissions={[Permissions.EDIT_USER]}>
                  <div>AllowedContent</div>
                </PrivateLayout>
              }
            />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.getByText("AllowedContent")).toBeInTheDocument();
  });

  it("renders AccessDenied when lacking permissions", async () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");

    const { hasPermissions } = await import("@utils");
    (hasPermissions as unknown as ReturnType<typeof vi.fn>).mockReturnValue(false);

    render(
      <Provider store={mockStore}>
        <MemoryRouter initialEntries={["/protected"]}>
          <Routes>
            <Route
              path="/protected"
              element={
                <PrivateLayout requiredPermissions={[Permissions.EDIT_EVENT]}>
                  <div>BlockedContent</div>
                </PrivateLayout>
              }
            />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.queryByText("BlockedContent")).not.toBeInTheDocument();
    expect(screen.getByText("This page is not accessible")).toBeInTheDocument();
  });

  it("returns children directly in preview mode when permitted", async () => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");

    const { hasPermissions } = await import("@utils");
    (hasPermissions as unknown as ReturnType<typeof vi.fn>).mockReturnValue(true);

    render(
      <Provider store={mockStore}>
        <MemoryRouter initialEntries={["/preview"]}>
          <Routes>
            <Route
              path="/preview"
              element={
                <PrivateLayout isPreview requiredPermissions={[Permissions.VIEW_ADMIN_SCENARIO]}>
                  <div>PreviewContent</div>
                </PrivateLayout>
              }
            />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.getByText("PreviewContent")).toBeInTheDocument();
  });

  describe("requiredFeature", () => {
    it("grants access when the caller holds the toggle", async () => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");

      const { useGetFeatureTogglesQuery } = await import("@api");
      (useGetFeatureTogglesQuery as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
        data: ["settings"],
        isLoading: false,
      });

      render(
        <Provider store={mockStore}>
          <MemoryRouter initialEntries={["/protected"]}>
            <Routes>
              <Route
                path="/protected"
                element={
                  <PrivateLayout requiredFeature="settings">
                    <div>FeatureGrantedContent</div>
                  </PrivateLayout>
                }
              />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );

      expect(screen.getByText("FeatureGrantedContent")).toBeInTheDocument();
    });

    it("denies access when the caller lacks the toggle", async () => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");

      const { useGetFeatureTogglesQuery } = await import("@api");
      (useGetFeatureTogglesQuery as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
        data: [],
        isLoading: false,
      });

      render(
        <Provider store={mockStore}>
          <MemoryRouter initialEntries={["/protected"]}>
            <Routes>
              <Route
                path="/protected"
                element={
                  <PrivateLayout requiredFeature="settings">
                    <div>GatedContent</div>
                  </PrivateLayout>
                }
              />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );

      expect(screen.queryByText("GatedContent")).not.toBeInTheDocument();
      expect(screen.getByText("This page is not accessible")).toBeInTheDocument();
    });
  });

  describe("requiredOrgToggle (a tenant's own admins)", () => {
    const renderCharacterRoute = () =>
      render(
        <Provider store={mockStore}>
          <MemoryRouter initialEntries={["/protected"]}>
            <Routes>
              <Route
                path="/protected"
                element={
                  // The mocked user holds no character_library per-user
                  // toggle, so only the org switch can let them through.
                  <PrivateLayout
                    requiredFeature="character_library"
                    requiredOrgToggle={OrgToggle.CHARACTER_LIBRARY}
                  >
                    <div>OrgGrantedContent</div>
                  </PrivateLayout>
                }
              />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );

    it("grants access when the org has the feature on", async () => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
      const { useGetCharacterLibraryEnabledQuery } = await import("@api");
      (useGetCharacterLibraryEnabledQuery as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
        data: true,
        isLoading: false,
      });

      renderCharacterRoute();

      expect(screen.getByText("OrgGrantedContent")).toBeInTheDocument();
    });

    it("denies access when the org has the feature off", async () => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
      const { useGetCharacterLibraryEnabledQuery } = await import("@api");
      (useGetCharacterLibraryEnabledQuery as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
        data: false,
        isLoading: false,
      });

      renderCharacterRoute();

      expect(screen.queryByText("OrgGrantedContent")).not.toBeInTheDocument();
      expect(screen.getByText("This page is not accessible")).toBeInTheDocument();
    });

    it("fails closed while the org read is still in flight", async () => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
      const { useGetCharacterLibraryEnabledQuery } = await import("@api");
      (useGetCharacterLibraryEnabledQuery as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: true,
      });

      renderCharacterRoute();

      expect(screen.queryByText("OrgGrantedContent")).not.toBeInTheDocument();
    });
  });

  /**
   * The barrier is deliberately inside the shell. A page that throws during
   * render used to unmount the whole console — blank white screen, no nav, no
   * way back but a manual reload.
   */
  describe("crash barrier around the routed page", () => {
    const Exploding = () => {
      throw new Error("Cannot read properties of undefined (reading 'some')");
    };

    // React and the boundary both log the caught error; keep the run readable.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    afterAll(() => consoleError.mockRestore());

    const renderExplodingRoute = () =>
      render(
        <Provider store={mockStore}>
          <MemoryRouter initialEntries={["/protected"]}>
            <Routes>
              <Route
                path="/protected"
                element={
                  <PrivateLayout requiredPermissions={[Permissions.EDIT_USER]}>
                    <Exploding />
                  </PrivateLayout>
                }
              />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );

    it("keeps the shell and explains itself when the page throws", async () => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
      const { hasPermissions } = await import("@utils");
      (hasPermissions as unknown as ReturnType<typeof vi.fn>).mockReturnValue(true);

      renderExplodingRoute();

      // The admin still has somewhere to go — that's the whole point.
      expect(screen.getByText("Sidebar")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.getByText(/this page stopped working/i)).toBeInTheDocument();
      // And the failure is named, not swallowed.
      expect(screen.getByText(/reading 'some'/)).toBeInTheDocument();
    });
  });

  describe("when entitlements cannot be read", () => {
    /**
     * Withholding the page while access is unknown is correct and is not what these tests
     * question. What they hold is that the reader is told the truth about WHY.
     *
     * A platform admin with 215 permissions was shown "this page isn't turned on for your role
     * yet" because the API was down for ninety seconds — copy that sends someone to an admin
     * to fix an account that is fine. It happened twice in one session, once on a slow direct
     * navigation and once on a backend restart.
     */
    const renderGated = () =>
      render(
        <Provider store={mockStore}>
          <MemoryRouter initialEntries={["/protected"]}>
            <Routes>
              <Route
                path="/protected"
                element={
                  <PrivateLayout requiredPermissions={[Permissions.EDIT_USER]}>
                    <div>GatedContent</div>
                  </PrivateLayout>
                }
              />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );

    beforeEach(() => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
      // clearAllMocks wipes recorded CALLS but keeps implementations, so a
      // mockReturnValue set in one test leaks into the next. Restore the healthy
      // default for all three before each case.
      (api.useGetUserQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: { id: 1 },
        isLoading: false,
        isError: false,
        refetch: refetchSpy,
      });
      (api.useGetPermissionsQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: [Permissions.EDIT_USER],
        isLoading: false,
        isError: false,
        refetch: refetchSpy,
      });
      (api.useGetFeatureTogglesQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: [],
        isLoading: false,
        isError: false,
        refetch: refetchSpy,
      });
    });

    it("says it is checking, rather than flashing a denial, while loading", () => {
      (api.useGetPermissionsQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: true,
        isError: false,
        refetch: refetchSpy,
      });
      renderGated();

      expect(screen.getByTestId("entitlements-loading")).toBeInTheDocument();
      expect(screen.queryByText("This page is not accessible")).not.toBeInTheDocument();
      // Still fails CLOSED: the page itself is withheld until the answer is known.
      expect(screen.queryByText("GatedContent")).not.toBeInTheDocument();
    });

    it("keeps checking, not denying, while a failed read is being retried (Hub audit #3)", () => {
      // RTK Query mid-retry after a failure: not loading, not an error, and no data.
      (api.useGetPermissionsQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: false,
        refetch: refetchSpy,
      });
      renderGated();

      expect(screen.getByTestId("entitlements-loading")).toBeInTheDocument();
      expect(screen.queryByText("This page is not accessible")).not.toBeInTheDocument();
      expect(screen.queryByText("GatedContent")).not.toBeInTheDocument();
    });

    // A failure keeps reading as "checking" while the automatic retries run (an API restart on
    // deploy is over in seconds). Spend the whole budget to reach the failure screen.
    const spendRetryBudget = () => {
      for (let i = 0; i < ENTITLEMENT_RETRY_DELAYS_MS.length; i += 1) {
        act(() => {
          vi.advanceTimersByTime(ENTITLEMENT_RETRY_DELAYS_MS[i]);
        });
      }
    };
    const failPermissions = () =>
      (api.useGetPermissionsQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: true,
        refetch: refetchSpy,
      });

    describe("while the API is briefly unreachable", () => {
      beforeEach(() => vi.useFakeTimers());
      afterEach(() => vi.useRealTimers());

      it("keeps saying it is checking and retries by itself", () => {
        failPermissions();
        renderGated();

        expect(screen.getByTestId("entitlements-loading")).toBeInTheDocument();
        expect(screen.queryByTestId("entitlements-failed")).not.toBeInTheDocument();
        expect(refetchSpy).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(ENTITLEMENT_RETRY_DELAYS_MS[0]);
        });
        expect(refetchSpy).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId("entitlements-loading")).toBeInTheDocument();
      });

      it("keeps retrying behind the failure screen once the budget is spent", () => {
        failPermissions();
        renderGated();
        spendRetryBudget();

        expect(screen.getByTestId("entitlements-failed")).toBeInTheDocument();
        const callsSoFar = refetchSpy.mock.calls.length;
        act(() => {
          vi.advanceTimersByTime(ENTITLEMENT_RETRY_STEADY_MS);
        });
        expect(refetchSpy.mock.calls.length).toBeGreaterThan(callsSoFar);
      });

      it("retries straight away when the tab regains focus", () => {
        failPermissions();
        renderGated();

        act(() => {
          window.dispatchEvent(new Event("focus"));
        });
        expect(refetchSpy).toHaveBeenCalledTimes(1);
      });
    });

    it("keeps the page when a refetch fails but the last answer is still held", () => {
      // RTK Query keeps the last good data on a rejected refetch; that is still the user's
      // real access and must not be replaced by a failure screen.
      (api.useGetPermissionsQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: [Permissions.EDIT_USER],
        isLoading: false,
        isError: true,
        refetch: refetchSpy,
      });
      renderGated();

      expect(screen.getByText("GatedContent")).toBeInTheDocument();
      expect(screen.queryByTestId("entitlements-failed")).not.toBeInTheDocument();
    });

    it("blames the load, not the account, when the fetch keeps failing", () => {
      vi.useFakeTimers();
      (api.useGetFeatureTogglesQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: true,
        refetch: refetchSpy,
      });
      renderGated();
      spendRetryBudget();
      vi.useRealTimers();

      expect(screen.getByTestId("entitlements-failed")).toBeInTheDocument();
      expect(screen.getByText("Couldn't check your access")).toBeInTheDocument();
      expect(screen.queryByText("This page is not accessible")).not.toBeInTheDocument();
      expect(screen.queryByText("GatedContent")).not.toBeInTheDocument();
    });

    it("offers a retry that refetches instead of making the reader reload", () => {
      vi.useFakeTimers();
      (api.useGetUserQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: true,
        refetch: refetchSpy,
      });
      renderGated();
      spendRetryBudget();
      vi.useRealTimers();
      refetchSpy.mockClear();

      fireEvent.click(screen.getByTestId("entitlements-retry"));
      expect(refetchSpy).toHaveBeenCalled();
    });

    it("keeps the real denial for a real denial", async () => {
      // The failure screen must not swallow the case it was carved out of.
      const utils = await import("@utils");
      (utils.hasPermissions as ReturnType<typeof vi.fn>).mockReturnValue(false);
      renderGated();

      expect(screen.getByText("This page is not accessible")).toBeInTheDocument();
      expect(screen.queryByTestId("entitlements-failed")).not.toBeInTheDocument();
      (utils.hasPermissions as ReturnType<typeof vi.fn>).mockReturnValue(true);
    });

    it("does not block an ungated route when an entitlement endpoint blips", () => {
      // A route that gates on nothing is reachable regardless, so a failure on an endpoint it
      // never consults must not hold it back.
      (api.useGetFeatureTogglesQuery as ReturnType<typeof vi.fn>).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: true,
        refetch: refetchSpy,
      });
      render(
        <Provider store={mockStore}>
          <MemoryRouter initialEntries={["/open"]}>
            <Routes>
              <Route
                path="/open"
                element={
                  <PrivateLayout>
                    <div>OpenContent</div>
                  </PrivateLayout>
                }
              />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );

      expect(screen.getByText("OpenContent")).toBeInTheDocument();
      expect(screen.queryByTestId("entitlements-failed")).not.toBeInTheDocument();
    });
  });

  describe("under the shared AdminShell", () => {
    const renderInShell = (layout: React.ReactElement) =>
      render(
        <Provider store={mockStore}>
          <MemoryRouter initialEntries={["/protected"]}>
            <ShellContext.Provider value>
              <Routes>
                <Route path="/protected" element={layout} />
              </Routes>
            </ShellContext.Provider>
          </MemoryRouter>
        </Provider>,
      );

    it("only gates: it draws no sidebar or frame of its own", () => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
      renderInShell(
        <PrivateLayout>
          <div>ShellContent</div>
        </PrivateLayout>,
      );
      expect(screen.getByText("ShellContent")).toBeInTheDocument();
      expect(screen.queryByText("Sidebar")).not.toBeInTheDocument();
    });

    it("still refuses access with the reason", async () => {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
      // Earlier tests leave their error/loading mocks behind; start from a healthy load.
      const healthy = (data: unknown) => ({
        data,
        isLoading: false,
        isError: false,
        refetch: refetchSpy,
      });
      (api.useGetUserQuery as ReturnType<typeof vi.fn>).mockReturnValue(healthy({ id: 1 }));
      (api.useGetPermissionsQuery as ReturnType<typeof vi.fn>).mockReturnValue(
        healthy([Permissions.EDIT_USER]),
      );
      (api.useGetFeatureTogglesQuery as ReturnType<typeof vi.fn>).mockReturnValue(healthy([]));
      const { hasPermissions } = await import("@utils");
      (hasPermissions as unknown as ReturnType<typeof vi.fn>).mockReturnValue(false);
      renderInShell(
        <PrivateLayout requiredPermissions={[Permissions.EDIT_EVENT]}>
          <div>BlockedInShell</div>
        </PrivateLayout>,
      );
      expect(screen.queryByText("BlockedInShell")).not.toBeInTheDocument();
      expect(screen.getByText("This page is not accessible")).toBeInTheDocument();
      expect(screen.queryByText("Sidebar")).not.toBeInTheDocument();
    });
  });
});
