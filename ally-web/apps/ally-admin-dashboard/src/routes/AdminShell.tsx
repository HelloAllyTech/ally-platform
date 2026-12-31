import React, { Suspense, useEffect, useState } from "react";

import { Menu } from "@icons";
import { Navigate, Outlet, useLocation } from "react-router-dom";

// Direct paths, not the @components barrel: suites mock these two on their own.
import { Button, Spinner } from "@ally-ui-mono/design-system";
import { AssistantOnlyHeader } from "@components/assistant-only/AssistantOnlyHeader";
import { ColorModeToggle } from "@components/color-mode-toggle/ColorModeToggle";
import { CommandPaletteProvider } from "@components/command-palette/CommandPaletteProvider";
import { DesignSystemV2Scope } from "@components/design-system-v2/DesignSystemV2Scope";
import { ErrorBoundary } from "@components/error-boundary";
import { NotificationBell } from "@components/notification-bell/NotificationBell";
import ReportUploadProgressDialog from "@components/report-upload-progress-dialog/ReportUploadProgressDialog";
import { ScenarioReportsSocketProvider } from "@components/scenario-reports-socket-provider/ScenarioReportsSocketProvider";
import { Sidebar } from "@components/sidebar";
import { LOCAL_STORAGE_KEYS, ROUTES, en } from "@constants";
import { useAdminPageView } from "@hooks/useAdminAnalytics";
import { useAssistantOnly } from "@hooks/useAssistantOnly";
import { useStorypotOnly } from "@hooks/useStorypotOnly";
import { UploadDockHost } from "@pages/ContextLibrary/upload/UploadDock";
import { DirectoryHeader } from "@pages/Directory/DirectoryHeader";
import { Login } from "@pages/Login/Login";

import { PageBreadcrumbs } from "./PageBreadcrumbs";
import { resolveRouteMeta } from "./routeMeta";
import { ShellContext } from "./ShellContext";
import { useDocumentTitle } from "./useDocumentTitle";

/**
 * The account pages someone in the assistants-only shell may open besides the assistants area:
 * Credits (the corner menu's "Credits"; CR4 removed Plan and usage).
 */
export const ASSISTANT_ONLY_ACCOUNT_PAGES: string[] = [ROUTES.MY_CREDITS];

/** What a lazy page shows while its chunk loads, inside the shell (the sidebar never blinks). */
export const PageFallback: React.FC = () => (
  <div
    className="flex h-full min-h-[300px] items-center justify-center"
    data-testid="page-loading"
    role="status"
  >
    <Spinner showLabel label={en.nav.pageLoading} />
  </div>
);

/**
 * The one layout route every signed-in admin page renders inside. The sidebar, command palette,
 * mobile drawer and scroll area are mounted once here, so their state (a folded section, the
 * sidebar's pinned/hover state, a half-typed menu search) survives navigation instead of being
 * rebuilt per page. Each page's own `PrivateLayout` below only decides access.
 */
export const AdminShell: React.FC = () => {
  // Subscribe to the location so this re-renders when the login screen navigates after signing in
  // (it goes to the URL it is already on): that is what swaps the login for the signed-in shell.
  // Without it nothing here re-renders, and the visitor stays on the login after logging in.
  useLocation();
  const isAuthenticated =
    localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED) === "true";
  if (!isAuthenticated) {
    // The login screen itself, at the URL they asked for: logging in leaves them on this page.
    // (`/login` is its own page, so a visit there is not drawn twice.) Kept out of the signed-in
    // shell below on purpose: its hooks fetch permissions and switches, and a signed-out visitor's
    // 401 there sends the whole page to `/login?next=…` (baseApi), undoing this.
    return <Login />;
  }
  return <SignedInShell />;
};

const SignedInShell: React.FC = () => {
  const { pathname, search } = useLocation();
  const meta = resolveRouteMeta(pathname, search);
  // Usage tracking: one `admin_page_viewed` per route change (route pattern only, never ids).
  useAdminPageView(pathname);
  const { assistantOnly } = useAssistantOnly();
  // Someone whose only way in is an Ally Storypot team belongs on `/storypot` and nowhere else.
  const { ready: storypotReady, storypotOnly } = useStorypotOnly();
  // The shell takes the paper-and-serif look and the design-system tokens.
  const Look = DesignSystemV2Scope;
  // The assistants area (the list and every page under it: New assistant, one assistant's home,
  // onboarding) shows no side navigation, for anyone. `/assistants-x` is not under it.
  const inDirectory = pathname === ROUTES.DIRECTORY || pathname.startsWith(`${ROUTES.DIRECTORY}/`);
  // The directory is the same kind of area: no side navigation, its own slim header.
  const hideSidebar =
    pathname === ROUTES.WHATSAPP_BOT ||
    pathname.startsWith(`${ROUTES.WHATSAPP_BOT}/`) ||
    inDirectory;
  // A URL the table does not know is either a redirect (no title to set) or the 404, which sets its own.
  useDocumentTitle(meta.known ? meta.title : undefined, meta.known);

  // Phone-only nav drawer (the Sidebar is an in-flow rail from md up). It covers the page, so any
  // navigation and Escape close it.
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  useEffect(() => {
    setIsMobileNavOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!isMobileNavOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMobileNavOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isMobileNavOpen]);

  // Checked before the assistants-only case: a Storypot-only account has nothing in the
  // navigation either, and must not be taken for one. Any admin address sends them to Storypot.
  if (storypotOnly) return <Navigate to={ROUTES.STORYPOT} replace />;
  // Until their roles are known, a Storypot-only person could be mistaken for assistants-only
  // and sent to the wrong place; wait for the answer instead.
  if (!storypotReady && assistantOnly) return <PageFallback />;

  // Someone whose only way in is an assistant's team (chunk 6b): their assistant and nothing else.
  if (assistantOnly) {
    // Every assistants page stays open, New assistant included: that page checks the Assistants
    // switch itself, so someone with it can create one and someone without it is told so.
    // Credits is theirs too: with no Sidebar, the slim header's corner menu
    // is their only way in.
    if (
      !pathname.startsWith(ROUTES.WHATSAPP_BOT) &&
      !ASSISTANT_ONLY_ACCOUNT_PAGES.includes(pathname) &&
      !inDirectory
    ) {
      return <Navigate to={ROUTES.WHATSAPP_BOT} replace />;
    }
    return (
      <ShellContext.Provider value>
        <div className="flex h-dvh flex-col bg-white" data-testid="assistant-only-shell">
          {inDirectory ? <DirectoryHeader /> : <AssistantOnlyHeader />}
          <main
            id="admin-main-content"
            tabIndex={-1}
            className="relative min-h-0 flex-1 overflow-y-auto outline-none"
          >
            <ErrorBoundary resetKey={pathname}>
              <Suspense fallback={<PageFallback />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </ShellContext.Provider>
    );
  }

  return (
    <ShellContext.Provider value>
      <ScenarioReportsSocketProvider>
        <CommandPaletteProvider>
          <Look>
            <div className="flex h-dvh bg-ds-paper font-ds-serif text-ds-ink">
              <a
                href="#admin-main-content"
                className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[1001] focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow"
              >
                {en.nav.skipToContent}
              </a>
              {!hideSidebar && (
                <Sidebar
                  isMobileOpen={isMobileNavOpen}
                  onMobileClose={() => setIsMobileNavOpen(false)}
                />
              )}
              {/* Single scroll container for the whole app shell: main never scrolls, the padded
                wrapper is the one scroll area. A page that sets its own overflow fills the wrapper
                exactly; a tall page with no own overflow scrolls the wrapper — one scrollbar either
                way. `relative` makes it the containing block for absolutely-positioned
                descendants (visually-hidden labels would otherwise stretch the page's scroll
                height). */}
              <main
                id="admin-main-content"
                tabIndex={-1}
                className="flex min-w-0 flex-1 flex-col overflow-hidden outline-none"
              >
                {/* Phone only: the menu button is the one way into navigation there. */}
                {!hideSidebar && (
                  <div
                    data-focus-hide
                    className="flex h-14 shrink-0 items-center gap-2 border-b border-border-light bg-white px-2 md:hidden"
                  >
                    <Button
                      variant="ghost"
                      iconOnly
                      onClick={() => setIsMobileNavOpen(true)}
                      aria-label={en.common.openMenu}
                      aria-expanded={isMobileNavOpen}
                      aria-controls="admin-nav-sidebar"
                      data-testid="admin-mobile-menu-button"
                      icon={<Menu size={24} aria-hidden="true" />}
                    />
                    {/* Always visible on a phone, where the sidebar (and its own switch) is a drawer. */}
                    <div className="ml-auto flex items-center gap-1">
                      <ColorModeToggle />
                      <NotificationBell placement="below" />
                    </div>
                  </div>
                )}
                {/* The assistants area has no Sidebar, so no account menu: the slim header carries
                  Credits and Log out, and no link out to the rest of Ally admin. */}
                {hideSidebar && (inDirectory ? <DirectoryHeader /> : <AssistantOnlyHeader />)}
                {/* Full-bleed pages draw their own frame to the edges, so no trail above them. */}
                {meta.known && !meta.fullBleed && <PageBreadcrumbs crumbs={meta.crumbs} />}
                <div
                  className={`relative min-h-0 flex-1 overflow-y-auto ${meta.fullBleed ? "" : "p-4 lg:p-6"}`}
                >
                  {/* The barrier sits inside the shell, not around it: a page that throws should
                    cost the admin that page, not the sidebar and their way out of it. */}
                  <ErrorBoundary resetKey={pathname}>
                    <Suspense fallback={<PageFallback />}>
                      <Outlet />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              </main>
              <ReportUploadProgressDialog />
              {/* Context Library's upload dock: draws nothing until documents are added, then keeps
                following them on every admin page. */}
              <UploadDockHost />
            </div>
          </Look>
        </CommandPaletteProvider>
      </ScenarioReportsSocketProvider>
    </ShellContext.Provider>
  );
};
