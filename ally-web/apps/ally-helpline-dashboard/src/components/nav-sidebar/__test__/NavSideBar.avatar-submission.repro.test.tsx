import { render, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { BrowserRouter } from "react-router-dom";

const {
  mockUser,
  mockLogout,
  mockUseUser,
  mockUseCanViewAnalytics,
  mockUploadProfile,
  mockDeleteProfile,
  mockRefetchUser,
  mockGetProfileUrl,
} = vi.hoisted(() => {
  const user = {
    id: 123,
    name: "Test User",
    email: "[email]",
    role: "standard" as any,
    userId: 123,
    profileImageUrl: "https://example.test/existing-avatar.png",
  };

  const logout = vi.fn();
  const uploadProfile = vi.fn().mockResolvedValue(undefined);
  const deleteProfile = vi.fn().mockResolvedValue(undefined);
  const refetchUser = vi.fn().mockResolvedValue(undefined);
  const getProfileUrl = vi.fn();
  const useCanViewAnalyticsMock = vi.fn(() => ({ canView: true, isGateLoading: false }));

  const useUserMock = vi.fn(() => ({
    user,
    permissions: ["VIEW_CALL_LOGS", "VIEW_ANALYTICS_DASHBOARD"],
    logout,
    getProfileUrl,
    deleteProfile,
    uploadProfile,
    refetchUser,
  }));

  return {
    mockUser: user,
    mockLogout: logout,
    mockUseUser: useUserMock,
    mockUseCanViewAnalytics: useCanViewAnalyticsMock,
    mockUploadProfile: uploadProfile,
    mockDeleteProfile: deleteProfile,
    mockRefetchUser: refetchUser,
    mockGetProfileUrl: getProfileUrl,
  };
});

vi.mock("@hooks", () => ({
  useProgressSummary: () => ({ summary: undefined, canViewProgress: false }),
  useUser: mockUseUser,
  usePracticeStreakSummary: () => ({ summary: undefined }),
  useCanViewCharacterLibrary: () => ({ canView: false, isLoading: false }),
  useCanUseTextHelpline: () => ({ canView: false, isLoading: false }),
  useCanEditOrgBranding: () => ({ canEdit: false, isLoading: false }),
  useAnalytics: () => ({ track: vi.fn() }),
  useCanViewAnalytics: mockUseCanViewAnalytics,
}));

const mockNavigate = vi.fn();

vi.mock("react-router-dom", async importOriginal => {
  const original = (await importOriginal()) as Record<string, unknown>;
  return {
    ...original,
    useNavigate: () => mockNavigate,
    BrowserRouter: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});

vi.mock("@api", () => ({
  useGetLogoUrlQuery: vi.fn(() => ({ data: null })),
  useUploadProfileImageMutation: vi.fn(() => [vi.fn()]),
  useGetUnreadReviewCountQuery: vi.fn(() => ({ data: { count: 0 } })),
  useGetUnreadNotificationCountQuery: vi.fn(() => ({ data: { count: 0 } })),
}));

vi.mock("@assets", () => ({
  ProgressLadderIcon: () => <svg data-testid="progress-ladder-icon" />,
  Ally: ({ className, ...props }: any) => (
    <svg className={className} {...props} data-testid="ally-logo" />
  ),
  DockToRight: (props: any) => <svg {...props} data-testid="dock-to-right" />,
  RedirectIcon: (props: any) => <svg {...props} data-testid="redirect-icon" />,
  LogoutIllustration: (props: any) => <svg data-testid="logout-illustration" {...props} />,
  ReportProblemNavIcon: (props: any) => <svg {...props} data-testid="report-problem-icon" />,
}));

vi.mock("@components", () => ({
  AppTooltip: ({ children }: any) => children,
  ConfirmationDialog: vi.fn(() => null),
  UserInfo: vi.fn(({ onProfileSettings }: any) => (
    <button data-testid="open-profile-settings" onClick={onProfileSettings}>
      Open profile settings
    </button>
  )),
  ProfileSettings: vi.fn(({ isOpen, onButtonClick }: any) =>
    isOpen ? (
      <button data-testid="save-profile-settings" onClick={onButtonClick}>
        Done
      </button>
    ) : null,
  ),
  ReportProblemModal: vi.fn(() => null),
  CarouselVariant: { LIGHT: "LIGHT", DARK: "DARK" },
  CarouselSize: { SMALL: "SMALL", LARGE: "LARGE" },
  StreakPill: () => null,
  LevelIndicator: () => null,
}));

const mockHasAllyAdminAccess = vi.hoisted(() => vi.fn(() => false));

vi.mock("@constants", () => {
  const TabId = {
    LEARN: "LEARN",
    LEADERBOARD: "LEADERBOARD",
    CALLS: "CALLS",
    ANALYTICS: "ANALYTICS",
    SEARCH: "SEARCH",
    ALLY_ADMIN: "ALLY_ADMIN",
    REPORT_PROBLEM: "REPORT_PROBLEM",
  };
  return {
    TabId,
    ANALYTICS_EVENTS: {
      ACCOUNT_LOGGED_OUT: "user.logged_out",
      PROFILE_UPDATED: "profile.updated",
    },
    ANALYTICS_PROPS: { NAME_CHANGED: "name_changed", IMAGE_CHANGED: "image_changed" },
    hasAllyAdminAccess: mockHasAllyAdminAccess,
    adminAppUrl: "https://admin.example.test",
    LOCAL_STORAGE_KEYS: { NAV_SIDEBAR_PINNED: "navSidebarPinned" },
    TooltipLocation: {
      LEARN_TAB: "learn_tab",
      REVIEW_TAB: "review_tab",
      BADGES_TAB: "badges_tab",
      COMMUNITY_TAB: "community_tab",
      SESSIONS_TAB: "sessions_tab",
      STATISTICS_TAB: "statistics_tab",
      SEARCH_TAB: "search_tab",
      LANGUAGE_SELECTOR: "language_selector",
    },
    navBarOptions: [
      {
        id: TabId.CALLS,
        title: "Sessions",
        key: "nav.tabs.sessions",
        Icon: () => <svg data-testid="calls-icon" />,
        path: "/calls",
        activePages: [],
        permissions: ["VIEW_CALL_LOGS"],
      },
    ],
    Permissions: {
      VIEW_ANALYTICS_DASHBOARD: "view:analytics:dashboard",
      VIEW_SIMULATION_REVIEWS: "view:simulation-reviews",
      VIEW_CALL_LOGS: "view:call:logs",
    },
    TOOLTIP_LIGHT_PROPS: { test: "light-props" },
    CAROUSEL_SLIDES: [],
  };
});

vi.mock("@utils", () => ({
  openLinkInNewTab: vi.fn(),
  loginPathAfterLogout: () => "/login",
}));

vi.mock("../button", () => ({
  ButtonVariant: {
    DESTRUCTIVE: "destructive",
  },
}));

vi.mock("../language-selector/LanguageSelector", () => ({
  default: () => null,
}));

vi.mock("../notification-badge/NotificationBadge", () => ({
  default: () => null,
}));

vi.mock("../notification-feed", () => ({
  NotificationBell: () => null,
}));

vi.mock("../../../branding", () => ({
  useBranding: () => ({ enabled: false }),
}));

import NavSideBar from "../NavSideBar";

describe("NavSideBar profile image submission", () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockLogout.mockClear();
    mockUploadProfile.mockClear();
    mockDeleteProfile.mockClear();
    mockRefetchUser.mockClear();
    mockGetProfileUrl.mockClear();
    mockUseCanViewAnalytics.mockReturnValue({ canView: true, isGateLoading: false });
    localStorage.clear();
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      configurable: true,
      value: 1920,
    });
  });

  it("preserves the existing avatar when Done is pressed without selecting a new image", async () => {
    localStorage.setItem("navSidebarPinned", "true");

    const { getByTestId } = render(
      <BrowserRouter>
        <NavSideBar activeTab={"CALLS" as any} onTabChange={vi.fn()} isOpen={false} onClose={vi.fn()} />
      </BrowserRouter>,
    );

    fireEvent.click(getByTestId("open-profile-settings"));
    fireEvent.click(getByTestId("save-profile-settings"));

    await waitFor(() => {
      expect(mockUploadProfile).toHaveBeenCalled();
    });

    expect(mockUploadProfile).toHaveBeenCalledWith({
      profileImageUrl: mockUser.profileImageUrl,
    });
    expect(mockDeleteProfile).not.toHaveBeenCalled();
  });
});
