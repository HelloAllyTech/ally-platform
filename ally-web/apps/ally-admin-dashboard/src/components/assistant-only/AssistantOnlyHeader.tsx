import React, { Suspense, lazy, useEffect, useId, useRef, useState } from "react";

import { Link, useLocation, useNavigate } from "react-router-dom";

import { useGetFeatureTogglesQuery, useGetMyCreditsQuery } from "@api";
import { Close } from "@assets";
import { GoodBotsWordmark } from "@components/brand";
import { LegalContent } from "@components/legal-page";
import { FeatureToggleKey, ROUTES, en } from "@constants";
import { useUser } from "@hooks";
import { hasFeature } from "@utils/permissions";

import { AboutPanel } from "./AboutPanel";
import { ASSISTANT_HEADER_SLOT_ID } from "./headerSlot";
import { manageBotsPath } from "../../pages/BuilderHome/paths";

import "./corner-drawer.css";

const linkClass =
  "inline-flex h-11 items-center rounded-md px-3 text-sm font-medium text-typography-800 hover:bg-background-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500";

const t = en.assistantsShell.cornerMenu;

const ChangeLog = lazy(() => import("./ChangeLogPanel").then(m => ({ default: m.ChangeLogPanel })));

/** About for everyone; the rest are for builders (see the note on `CornerMenu`). */
type DrawerTab = "about" | "changelog" | "terms" | "privacy";
const TABS: DrawerTab[] = ["about", "changelog", "terms", "privacy"];
const TAB_IDS: Record<DrawerTab, string> = {
  about: "corner-tab-about",
  changelog: "corner-tab-changelog",
  terms: "corner-tab-terms",
  privacy: "corner-tab-privacy",
};
const TAB_LABELS: Record<DrawerTab, string> = {
  about: t.about,
  changelog: t.changeLog,
  terms: t.terms,
  privacy: t.privacy,
};
const PANEL_ID = "corner-tab-panel";

/**
 * The one corner menu (stage 2): a menu icon that opens a settings drawer from the right. About:
 * who is signed in, and Log out. Change log, Terms and Privacy: for every chatbot builder (someone
 * with a credits account, or anyone with the Assistants switch). Terms and Privacy are the
 * Ally-level documents, the same ones the login and `/terms` and `/privacy` show. Credits is no
 * longer here: it is a tab on the Good Bots home. A team member who builds nothing sees About alone, with no tabs. Escape, the
 * close button or a click on the dimmed page closes it, and focus returns to the menu icon.
 */
const CornerMenu: React.FC = () => {
  const { user, logout } = useUser();
  const { data: credits } = useGetMyCreditsQuery();
  const { data: features } = useGetFeatureTogglesQuery();
  // A creator has a credits account (granted when they first build) or a budget on an assistant.
  const creator = Boolean(credits && (credits.accountId || credits.budgets?.length));
  const builder = creator || hasFeature(features, FeatureToggleKey.WHATSAPP_BOT);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<DrawerTab>("about");
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const email = user?.email ?? "";

  useEffect(() => {
    if (!open) return undefined;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", key);
    closeButton.current?.focus();
    const opener = trigger.current;
    return () => {
      document.removeEventListener("keydown", key);
      opener?.focus();
    };
  }, [open]);

  // Following a link out of the drawer (a chatbot's settings, the Credits page) closes it.
  useEffect(() => setOpen(false), [pathname]);

  // Log out clears the session, then lands on /assistants, which shows the sign-in screen to
  // anyone signed out, whichever page the drawer was opened from.
  const signOut = () => {
    setOpen(false);
    logout();
    navigate(ROUTES.WHATSAPP_BOT, { replace: true });
  };

  const activeTab: DrawerTab = builder ? tab : "about";
  const onTabKeyDown = (event: React.KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
    setTab(next);
    document.getElementById(TAB_IDS[next])?.focus();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`${linkClass} w-11 justify-center px-0`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={t.label}
        data-testid="corner-menu-button"
        onClick={() => {
          setTab("about");
          setOpen(true);
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-6 w-6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end" data-testid="corner-menu-overlay">
          <div
            className="absolute inset-0 bg-black/30"
            aria-hidden="true"
            data-testid="corner-menu-backdrop"
            onClick={() => setOpen(false)}
          />
          <div
            id={id}
            role="dialog"
            aria-modal="true"
            aria-label={t.label}
            data-testid="corner-menu"
            className="ally-v2 ally-gb corner-drawer relative flex h-full w-[560px] max-w-full flex-col"
          >
            <div className="corner-drawer__bar flex h-12 shrink-0 items-center justify-between pl-4 pr-2">
              <h2 className="corner-drawer__who min-w-0 truncate" data-testid="corner-menu-profile">
                {email ? (
                  <>
                    {t.signedInAs} <span className="corner-drawer__email">{email}</span>
                  </>
                ) : (
                  t.label
                )}
              </h2>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={signOut}
                  data-testid="assistant-only-logout"
                  className={linkClass}
                >
                  {en.assistantsShell.logOut}
                </button>
                <button
                  ref={closeButton}
                  type="button"
                  className={`${linkClass} w-11 justify-center px-0`}
                  aria-label={t.close}
                  data-testid="corner-menu-close"
                  onClick={() => setOpen(false)}
                >
                  <Close className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            {builder && (
              <div
                role="tablist"
                aria-label={t.tabsLabel}
                className="corner-drawer__tabs flex shrink-0 gap-1 px-3"
                onKeyDown={onTabKeyDown}
              >
                {TABS.map(id => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={TAB_IDS[id]}
                    aria-selected={tab === id}
                    aria-controls={PANEL_ID}
                    tabIndex={tab === id ? 0 : -1}
                    data-testid={`corner-menu-tab-${id}`}
                    onClick={() => setTab(id)}
                    className="corner-drawer__tab"
                  >
                    {TAB_LABELS[id]}
                  </button>
                ))}
              </div>
            )}
            <div
              role={builder ? "tabpanel" : undefined}
              id={PANEL_ID}
              aria-labelledby={builder ? TAB_IDS[activeTab] : undefined}
              className="flex flex-1 flex-col gap-1 overflow-y-auto p-3"
            >
              {activeTab === "about" ? (
                <AboutPanel />
              ) : activeTab === "changelog" ? (
                <div className="ally-v2 ally-gb corner-drawer__plan" data-testid="corner-menu-plan">
                  <Suspense fallback={<p className="px-3 py-2 text-sm">{t.loading}</p>}>
                    <ChangeLog />
                  </Suspense>
                </div>
              ) : (
                <div className="px-3 py-2" data-testid={`corner-menu-${activeTab}`}>
                  <LegalContent kind={activeTab} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/**
 * The frame around the assistants area, which has no Sidebar for anyone. For everyone, Ally staff
 * included, it is the corner menu and nothing that leads out to the rest of Ally admin: the
 * assistant builder is its own product.
 */
export const AssistantOnlyHeader: React.FC = () => {
  const { pathname } = useLocation();
  const onPlan = pathname === ROUTES.MY_CREDITS;
  return (
    <header
      data-testid="assistant-only-header"
      className="ally-v2 ally-gb assistant-header sticky top-0 z-30 flex h-12 shrink-0 items-center gap-3 border-b border-border-light px-4"
    >
      {/* The one logo for every builder screen: the screens below draw none of their own. */}
      <Link
        to={ROUTES.WHATSAPP_BOT}
        className="inline-flex shrink-0 items-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
        data-testid="assistant-only-logo"
      >
        <GoodBotsWordmark size="sm" />
      </Link>
      {onPlan && (
        <Link to={manageBotsPath()} className={linkClass} data-testid="assistant-only-back">
          {en.assistantsShell.toYourAssistants}
        </Link>
      )}
      {/* A page's own title and main action (the chatbots list), drawn here by that page. */}
      <div id={ASSISTANT_HEADER_SLOT_ID} className="contents" />
      <div className="ml-auto flex shrink-0 items-center">
        <CornerMenu />
      </div>
    </header>
  );
};
