import { FC, useEffect, useMemo, useState } from "react";

import { MenuIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { matchPath, useLocation, useNavigate } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import { NavSideBar } from "@components";
import { excludeNavBar, navBarOptions, TabId, LOCAL_STORAGE_KEYS, ROUTES } from "@constants";
import { useUser, useAchievementBadgeModal } from "@hooks";
import { isPathExcluded } from "@utils";

import { MainRegion, SkipToContent } from "./MainLandmark";
import UploadProgressDialog from "./UploadProgressDialog";

// TODO: Rename to LayoutWrapper
const NavbarWrapper: FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();
  const { user, checkAuth, isAuthenticated } = useUser();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [isSidebarOpen, setSidebarOpen] = useState<boolean>(false);

  const { BadgeModal } = useAchievementBadgeModal();

  // Ally's journey celebrates by its own rules (capped by the room's mood, and
  // never during CARE or a crisis), so badges wait until the learner leaves it.
  const shouldShowBadgeModal =
    isAuthenticated && !isPathExcluded(pathname, [ROUTES.SIMULATION_SUMMARY_FULL, ROUTES.JOURNEY]);

  useEffect(() => {
    // checkAuth only for logged in users
    // TODO: try to optimize this
    const token = localStorage.getItem(LOCAL_STORAGE_KEYS.ACCESS_TOKEN);
    if (token) {
      checkAuth();
    }
  }, []);

  const showNavbar = user && !isPathExcluded(pathname, excludeNavBar);

  const activeOption = useMemo(
    () =>
      navBarOptions.find(
        option =>
          option.path === pathname || option.activePages.some(page => matchPath(page, pathname)),
      ),
    [pathname],
  );
  const activeTab = activeOption?.id ?? TabId.SCRIBE_LOGS;
  // The mobile top bar names where you are, since the sidebar that otherwise
  // shows it is folded away. Only a real match is named — the SCRIBE_LOGS
  // fallback above is a highlight default, not a page title.
  const activeTitle = activeOption
    ? activeOption.key
      ? t(activeOption.key)
      : activeOption.title
    : "";

  // A phone's drawer covers the page, so it must close on navigation from any
  // link inside it (not only the tabs) and on Escape.
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isSidebarOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSidebarOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isSidebarOpen]);
  const handleTabChange = (path: string) => {
    navigate(path);
  };
  const toggleSidebar = () => {
    setSidebarOpen(prev => !prev);
  };

  return (
    <div className="flex h-dvh w-full overflow-y-hidden">
      <SkipToContent />
      {showNavbar && (
        <NavSideBar
          activeTab={activeTab}
          onTabChange={handleTabChange}
          isOpen={isSidebarOpen}
          onClose={toggleSidebar}
        />
      )}
      <div className="flex min-h-0 flex-1 flex-col overflow-auto bg-ds-paper custom-scrollbar">
        {showNavbar && (
          <div className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1 border-b border-border-light bg-white px-2 md:hidden">
            {/* 44px target: the only way into navigation on a phone. */}
            <span className="flex shrink-0">
              <Button
                variant="ghost"
                iconOnly
                onClick={toggleSidebar}
                aria-label={t("nav.sidebar.expand")}
                aria-expanded={isSidebarOpen}
                aria-controls="app-nav-sidebar"
                data-testid="nav-sidebar-hamburger"
                icon={<MenuIcon aria-hidden="true" />}
              />
            </span>
            {activeTitle && (
              <span
                className="min-w-0 truncate font-primary text-lg text-typography-900"
                data-testid="nav-mobile-title"
              >
                {activeTitle}
              </span>
            )}
          </div>
        )}
        {/* flex-1 min-h-0 (not a calc(100dvh-Npx) guess) gives this region a
            real, always-correct height in both branches — whatever's left
            after the optional toolbar row above — which pages below can then
            rely on via h-full instead of each re-deriving the viewport. */}
        <MainRegion className="min-h-0 flex-1" data-testid="navbar-content-region">
          {children}
          <UploadProgressDialog />
          {shouldShowBadgeModal && BadgeModal}
        </MainRegion>
      </div>
    </div>
  );
};

export default NavbarWrapper;
