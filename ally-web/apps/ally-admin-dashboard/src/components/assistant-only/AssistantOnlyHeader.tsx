import React, { Suspense, lazy, useEffect, useId, useRef, useState } from "react";

import { Link, useLocation, useNavigate } from "react-router-dom";

import { useGetDemosAccessQuery, useGetFeatureTogglesQuery, useGetMyCreditsQuery } from "@api";
import { Close } from "@assets";
import { GoodBotsWordmark } from "@components/brand";
import { ColorModeToggle } from "@components/color-mode-toggle/ColorModeToggle";
import { LegalContent } from "@components/legal-page";
import { FeatureToggleKey, ROUTES, en } from "@constants";
import { useUser } from "@hooks";
import { hasFeature } from "@utils/permissions";

import { AboutPanel } from "./AboutPanel";
import { ASSISTANT_HEADER_SLOT_ID } from "./headerSlot";
import { manageBotsPath } from "../../pages/BuilderHome/paths";

import "./corner-drawer.css";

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
        className="ally-topbar__link ally-topbar__icon"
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
          className="ally-topbar__glyph"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      {open && (
        <div className="ally-v2 ally-gb ally-scrim" data-testid="corner-menu-overlay">
          <div
            className="ally-scrim__backdrop"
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
            className="ally-v2 ally-gb corner-drawer"
          >
            <div className="corner-drawer__bar">
              <h2 className="corner-drawer__who" data-testid="corner-menu-profile">
                {email ? (
                  <>
                    {t.signedInAs} <span className="corner-drawer__email">{email}</span>
                  </>
                ) : (
                  t.label
                )}
              </h2>
              <div className="corner-drawer__actions">
                <button
                  type="button"
                  onClick={signOut}
                  data-testid="assistant-only-logout"
                  className="ally-topbar__link"
                >
                  {en.assistantsShell.logOut}
                </button>
                <button
                  ref={closeButton}
                  type="button"
                  className="ally-topbar__link ally-topbar__icon"
                  aria-label={t.close}
                  data-testid="corner-menu-close"
                  onClick={() => setOpen(false)}
                >
                  <Close className="ally-topbar__glyph ally-topbar__glyph--sm" aria-hidden="true" />
                </button>
              </div>
            </div>
            {builder && (
              <div
                role="tablist"
                aria-label={t.tabsLabel}
                className="corner-drawer__tabs"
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
              className="corner-drawer__body"
            >
              {activeTab === "about" ? (
                <AboutPanel />
              ) : activeTab === "changelog" ? (
                <div className="ally-v2 ally-gb corner-drawer__plan" data-testid="corner-menu-plan">
                  <Suspense
                    fallback={<p className="ally-small corner-drawer__loading">{t.loading}</p>}
                  >
                    <ChangeLog />
                  </Suspense>
                </div>
              ) : (
                <div className="ally-corner__pane" data-testid={`corner-menu-${activeTab}`}>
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
  // Demos is for one account: the server says who, and the button is simply absent for everyone else.
  const { data: demosAccess } = useGetDemosAccessQuery();
  const onPlan = pathname === ROUTES.MY_CREDITS;
  return (
    <header data-testid="assistant-only-header" className="ally-v2 ally-gb ally-topbar">
      {/* The one logo for every builder screen: the screens below draw none of their own. */}
      <Link
        to={ROUTES.WHATSAPP_BOT}
        className="ally-topbar__logo"
        data-testid="assistant-only-logo"
      >
        <GoodBotsWordmark size="sm" />
      </Link>
      {onPlan && (
        <Link to={manageBotsPath()} className="ally-topbar__link" data-testid="assistant-only-back">
          {en.assistantsShell.toYourAssistants}
        </Link>
      )}
      {/* A page's own title and main action (the chatbots list), drawn here by that page. */}
      <div id={ASSISTANT_HEADER_SLOT_ID} className="ally-topbar__slot" />
      <div className="ally-topbar__end">
        {/* Always in the bar, on a phone too: this area has no sidebar to carry the switch. */}
        <ColorModeToggle />
        {demosAccess?.allowed && (
          <Link
            to={ROUTES.GOOD_BOTS_DEMOS}
            className="ally-topbar__link ally-topbar__icon"
            aria-label="Demos"
            title="Demos"
            aria-current={pathname === ROUTES.GOOD_BOTS_DEMOS ? "page" : undefined}
            data-testid="assistant-only-demos"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="ally-topbar__glyph"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M10 8.5v7l5.5-3.5z" />
            </svg>
          </Link>
        )}
        <CornerMenu />
      </div>
    </header>
  );
};
