import React, { useContext, useEffect, useState } from "react";

import { Menu } from "@icons";
import { useDispatch } from "react-redux";
import { useLocation } from "react-router-dom";

import {
  useGetUserQuery,
  useGetPermissionsQuery,
  useGetFeatureTogglesQuery,
  useGetCharacterLibraryEnabledQuery,
} from "@api";
import { Sidebar, AccessDenied, ErrorBoundary } from "@components";
import { InlineLoading } from "@components/design-system-v2/adapters/Controls";
import { NotificationBell } from "@components/notification-bell/NotificationBell";
import ReportUploadProgressDialog from "@components/report-upload-progress-dialog/ReportUploadProgressDialog";
import { ScenarioReportsSocketProvider } from "@components/scenario-reports-socket-provider/ScenarioReportsSocketProvider";
import {
  LOCAL_STORAGE_KEYS,
  OrgToggle,
  Permissions,
  en,
  normalizeEmailForAllowlist,
} from "@constants";
import { UploadDockHost } from "@pages/ContextLibrary/upload/UploadDock";
import { Login } from "@pages/Login/Login";
import { setUser, setPermissions, setFeatures } from "@reducer";
import { hasPermissions, hasFeature } from "@utils";

import { ShellContext } from "./ShellContext";

/**
 * Backoff for re-reading entitlements after a failed load. ally-be restarted on every deploy
 * (~10 a day), and a page opened inside that gap landed on a dead-end "Couldn't check your
 * access" screen until someone clicked Try again. The schedule covers ~30s, during which the
 * reader keeps seeing "Checking your access…"; only after it runs out does the failure screen
 * appear, and retries continue every STEADY interval (plus on focus/online) behind it so the page
 * recovers by itself once the API is back.
 */
export const ENTITLEMENT_RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000];
export const ENTITLEMENT_RETRY_STEADY_MS = 15_000;

interface PrivateLayoutProps {
  children: React.ReactNode;
  requiredPermissions?: Permissions[];
  /**
   * Feature-toggle key(s) that also grant this route — checked via
   * `hasFeature`. A route that passes none stays backward compatible
   * (`hasRequiredFeature` defaults to pass-through).
   */
  requiredFeature?: string | string[];
  /**
   * Feature-toggle keys the route needs on top of `requiredFeature` — every
   * one of them, where `requiredFeature`'s list is any-of. For a page behind
   * two independent toggles, e.g. New Roleplay: Simulation Studio at all
   * (CONTENT_MANAGEMENT) AND Create Roleplays. Not satisfied by the org
   * toggle path.
   */
  alsoRequiredFeatures?: string[];
  /**
   * Second grant path, alongside `requiredFeature`: the caller's ORG has the
   * feature switched on. Per-user feature toggles only exist for platform
   * admins, so this is how a tenant's own admins reach a surface built for
   * Ally staff. Always pair it with `requiredPermissions` — the org switch
   * says the feature is on for the org, the permission says this user may
   * use it.
   */
  requiredOrgToggle?: OrgToggle;
  isPreview?: boolean;
  /**
   * Optional email allowlist (compared case-insensitively against the logged-in
   * user's email). When present, access ALSO requires an email match; absent
   * prop = no email gate (fully backward compatible).
   */
  allowedEmails?: string[];
  /**
   * No padding around the page: for full-screen flows that draw their own frame (Agents v2
   * onboarding, chunk 20d).
   */
  fullBleed?: boolean;
}

export const PrivateLayout: React.FC<PrivateLayoutProps> = ({
  children,
  isPreview,
  requiredPermissions = [],
  requiredFeature,
  alsoRequiredFeatures,
  requiredOrgToggle,
  allowedEmails,
  fullBleed = false,
}) => {
  const isAuthenticated =
    localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED) === "true";

  const {
    data: userData,
    isLoading: isUserFirstLoading,
    isError: isUserError,
    refetch: refetchUser,
  } = useGetUserQuery();
  const {
    data: permissions,
    isLoading: isPermissionsFirstLoading,
    isError: isPermissionsError,
    refetch: refetchPermissions,
  } = useGetPermissionsQuery();
  const {
    data: features,
    isLoading: isFeaturesFirstLoading,
    isError: isFeaturesError,
    refetch: refetchFeatures,
  } = useGetFeatureTogglesQuery();
  // No answer and no error is still loading. RTK's `isLoading` is only the FIRST load: while it
  // retries a failed one it reports neither loading nor error with no data, and that read as
  // "no permissions" — the reader was told they had no access in the middle of an outage.
  const isUserLoading = isUserFirstLoading || (!userData && !isUserError);
  const isPermissionsLoading = isPermissionsFirstLoading || (!permissions && !isPermissionsError);
  const isFeaturesLoading = isFeaturesFirstLoading || (!features && !isFeaturesError);
  // One request per org toggle, skipped entirely on routes that don't ask for
  // one — which is every route but the Character Library today.
  const { data: isCharacterLibraryOrgEnabled, isLoading: isOrgToggleLoading } =
    useGetCharacterLibraryEnabledQuery(undefined, {
      skip: requiredOrgToggle !== OrgToggle.CHARACTER_LIBRARY,
    });

  // Under AdminShell this layout only gates: the sidebar, scroll area and error barrier are the
  // shell's, and stay mounted across navigation.
  const inShell = useContext(ShellContext);

  const dispatch = useDispatch();
  // Only used to reset the crash barrier below: React Router reuses this
  // element position across routes, so without a per-route key a page that
  // crashed would keep showing its error panel on the next page you opened.
  const { pathname } = useLocation();

  // Phone-only nav drawer (the Sidebar is an in-flow rail from md up). It
  // covers the page, so any navigation and Escape close it.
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

  useEffect(() => {
    if (userData) dispatch(setUser(userData));
    if (permissions) dispatch(setPermissions(permissions));
    if (features) dispatch(setFeatures(features));
  }, [userData, permissions, features]);

  // Check if user has permission to access current route
  let hasPermission = true;
  let hasRequiredFeature = true;
  let hasOrgToggle = false;
  let hasAllowedEmail = true;

  if (!isUserLoading && !isPermissionsLoading) {
    hasPermission = hasPermissions(permissions, requiredPermissions);
  }

  // Feature-toggle gating. `features` defaults to `[]` while still loading or
  // on a genuine fetch error, so `hasFeature` fails CLOSED in both cases — this
  // must never read as "endpoint doesn't exist, treat as pass".
  if (!requiredFeature) {
    hasRequiredFeature = true;
  } else if (isFeaturesLoading) {
    hasRequiredFeature = false;
  } else {
    const requiredFeatureKeys = Array.isArray(requiredFeature)
      ? requiredFeature
      : [requiredFeature];
    hasRequiredFeature = requiredFeatureKeys.some(key => hasFeature(features, key));
  }
  const hasAlsoRequiredFeatures =
    !alsoRequiredFeatures?.length ||
    (!isFeaturesLoading && alsoRequiredFeatures.every(key => hasFeature(features, key)));

  // Org-toggle gating. Fails CLOSED while loading and on a fetch error, same as
  // the per-user toggles above — the feature check is the escape hatch for a
  // platform admin, so a slow or failed org read can never be the thing that
  // grants access.
  if (requiredOrgToggle === OrgToggle.CHARACTER_LIBRARY) {
    hasOrgToggle = !isOrgToggleLoading && isCharacterLibraryOrgEnabled === true;
  }

  // Email allowlist gating for staged rollouts. Case-insensitive and
  // +tag-tolerant (a +tag sub-address matches its base email, via
  // normalizeEmailForAllowlist); only applies when the route passes an allowlist.
  if (!isUserLoading && allowedEmails) {
    const userEmail = normalizeEmailForAllowlist(userData?.email);
    hasAllowedEmail = Boolean(
      userEmail && allowedEmails.some(allowed => normalizeEmailForAllowlist(allowed) === userEmail),
    );
  }

  const hasAccess =
    hasPermission &&
    (hasRequiredFeature || hasOrgToggle) &&
    hasAlsoRequiredFeatures &&
    hasAllowedEmail;

  // Every gate used to read as identical generic copy on AccessDenied. Order
  // matters here roughly by how "fixable by the viewer" each cause is: an
  // allowlist miss and a missing permission are both dead ends for this
  // account specifically, while the feature/org-toggle pair failing together
  // usually means the surface just isn't turned on yet.
  const accessDeniedReason = !hasAccess
    ? !hasPermission
      ? en.accessDenied.reasonMissingPermission
      : !hasAllowedEmail
        ? en.accessDenied.reasonNotAllowlisted
        : en.accessDenied.reasonMissingRoleOrToggle
    : undefined;

  /*
    "Denied" and "we could not find out" are not the same answer, and until now they rendered
    the identical screen.

    Failing CLOSED is right and stays: while entitlements are unknown, nothing gates open. What
    was wrong is what the reader was TOLD. A platform admin holding 215 permissions saw "this
    page isn't turned on for your role yet" because the API was down for ninety seconds, and
    the copy sent them to ask an admin for access they already had. It cost this session twice
    — once on a slow direct navigation, once on a backend restart.

    So: still no children until the answer is known, but a load says it is loading and a
    failure says it failed and offers a retry.

    Only routes that actually GATE on something get the failure screen. A route requiring
    neither a permission nor a feature is reachable regardless, and a blip on an endpoint it
    never consults must not block it.
  */
  const routeIsGated =
    requiredPermissions.length > 0 ||
    Boolean(requiredFeature) ||
    Boolean(alsoRequiredFeatures?.length);
  const entitlementsLoading =
    routeIsGated &&
    (isUserLoading ||
      isPermissionsLoading ||
      isFeaturesLoading ||
      (requiredOrgToggle === OrgToggle.CHARACTER_LIBRARY && isOrgToggleLoading));
  // The org toggle is deliberately absent: it is a SECOND grant path, so its failure leaves
  // the feature check to answer, and treating it as fatal would block a platform admin whose
  // own toggle is fine.
  //
  // An error only counts when there is no answer at all. RTK Query keeps the last good `data`
  // when a refetch is rejected, and that answer is still the user's real entitlements — a blip
  // on a background refetch must not take away a page they were already allowed to see.
  const entitlementsUnavailable =
    routeIsGated &&
    !entitlementsLoading &&
    ((isUserError && !userData) ||
      (isPermissionsError && !permissions) ||
      (isFeaturesError && !features));

  const retryEntitlements = () => {
    if (isUserError) void refetchUser();
    if (isPermissionsError) void refetchPermissions();
    if (isFeaturesError) void refetchFeatures();
  };

  // Retries made since entitlements last loaded cleanly. Not reset while a retry is in
  // flight (that reads as "loading"), only once everything has an answer again.
  const [retryAttempt, setRetryAttempt] = useState(0);
  const isRetryBudgetSpent = retryAttempt >= ENTITLEMENT_RETRY_DELAYS_MS.length;
  useEffect(() => {
    if (entitlementsLoading) return undefined;
    if (!entitlementsUnavailable) {
      setRetryAttempt(0);
      return undefined;
    }
    const delay = ENTITLEMENT_RETRY_DELAYS_MS[retryAttempt] ?? ENTITLEMENT_RETRY_STEADY_MS;
    const timer = window.setTimeout(() => {
      setRetryAttempt(attempt => attempt + 1);
      retryEntitlements();
    }, delay);
    return () => window.clearTimeout(timer);
    // retryEntitlements is rebuilt every render; the flags it reads are covered by
    // entitlementsUnavailable/retryAttempt changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entitlementsUnavailable, entitlementsLoading, retryAttempt]);

  // Coming back to the tab or regaining the network is the likeliest moment the API is
  // reachable again — try straight away rather than waiting out the timer.
  useEffect(() => {
    if (!entitlementsUnavailable) return undefined;
    const retryNow = () => retryEntitlements();
    window.addEventListener("online", retryNow);
    window.addEventListener("focus", retryNow);
    return () => {
      window.removeEventListener("online", retryNow);
      window.removeEventListener("focus", retryNow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entitlementsUnavailable]);

  // After every hook above — an early return before them breaks the hook order.
  if (!isAuthenticated) {
    // The login screen itself, at the URL they asked for: logging in leaves them on this page.
    return <Login />;
  }

  // Inside the retry budget a failure still reads as "checking" — a deploy restart is over in
  // seconds and should never be shown to the reader as a broken page.
  const entitlementsFailed = entitlementsUnavailable && isRetryBudgetSpent;
  const showEntitlementsChecking =
    entitlementsLoading || (entitlementsUnavailable && !isRetryBudgetSpent);

  const gateContent = showEntitlementsChecking ? (
    <div
      className="flex h-full min-h-[500px] items-center justify-center"
      data-testid="entitlements-loading"
    >
      <InlineLoading description={en.accessCheck.checking} />
    </div>
  ) : entitlementsFailed ? (
    <div data-testid="entitlements-failed">
      <AccessDenied
        title={en.accessCheck.failedTitle}
        message={en.accessCheck.failedMessage}
        nextStep={en.accessCheck.failedNextStep}
        showBackButton={false}
      />
      <div className="flex justify-center">
        <button
          type="button"
          onClick={retryEntitlements}
          data-testid="entitlements-retry"
          className="inline-flex items-center rounded-lg bg-primary-500 px-6 py-3 text-base font-medium text-white shadow-sm transition-colors hover:bg-primary-600"
        >
          {en.accessCheck.retry}
        </button>
      </div>
    </div>
  ) : hasAccess ? (
    children
  ) : (
    <AccessDenied reason={accessDeniedReason} nextStep={en.accessDenied.nextStepContactAdmin} />
  );

  if (inShell) return <>{gateContent}</>;
  // The preview routes render bare, with no shell to preserve — but a crash
  // there used to blank the page just the same, so they get the barrier too.
  if (hasAccess && isPreview) return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;

  return (
    <ScenarioReportsSocketProvider>
      <div className="flex h-dvh bg-white">
        <Sidebar isMobileOpen={isMobileNavOpen} onMobileClose={() => setIsMobileNavOpen(false)} />
        {/* Single scroll container for the whole app shell: main never scrolls,
            the padded wrapper is the one scroll area. A page that sets its own
            overflow fills the wrapper exactly (its scroll is the one); a tall
            page with no own overflow scrolls the wrapper — one scrollbar either way.
            `relative` makes this wrapper the containing block for absolutely-
            positioned descendants — notably Carbon's `cds--visually-hidden`
            <label>s from hideLabel Dropdowns. Without it those labels resolve
            against the initial containing block (<html>) and stretch the page
            scroll height far past the content, producing a phantom second
            scrollbar and empty white space you can scroll into below the page. */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Phone only: the menu button is the one way into navigation there. From md up the
              Sidebar is always on screen and carries the idea mic and light/dark switch itself,
              so no second bar is drawn. */}
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border-light bg-white px-2 md:hidden">
            {/* 44px target. */}
            <button
              type="button"
              onClick={() => setIsMobileNavOpen(true)}
              aria-label={en.common.openMenu}
              aria-expanded={isMobileNavOpen}
              aria-controls="admin-nav-sidebar"
              data-testid="admin-mobile-menu-button"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-background-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
            >
              <Menu size={24} aria-hidden="true" />
            </button>
            <div className="ml-auto">
              <NotificationBell placement="below" />
            </div>
          </div>
          {/* The barrier sits inside the shell, not around it: a page that
              throws during render should cost the admin that page, not the
              sidebar, the nav and their way out of it. */}
          <div
            className={`relative min-h-0 flex-1 overflow-y-auto ${fullBleed ? "" : "p-4 lg:p-6"}`}
          >
            <ErrorBoundary resetKey={pathname}>{gateContent}</ErrorBoundary>
          </div>
        </main>
        <ReportUploadProgressDialog />
        {/* Context Library's upload dock: draws nothing until documents are added, then keeps
            following them on every admin page. */}
        <UploadDockHost />
      </div>
    </ScenarioReportsSocketProvider>
  );
};
