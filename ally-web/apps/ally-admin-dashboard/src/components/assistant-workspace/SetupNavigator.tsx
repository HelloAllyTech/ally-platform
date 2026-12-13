import React, { useEffect, useState } from "react";

import { useGetGoLiveChecklistQuery } from "@api";
import { Button } from "@components/v2";
import type { AssistantLeverGroupInfo } from "@types";

import { WS } from "./copy";
import { groupInfoOf } from "./formGroups";
import { WORKSPACE_SECTIONS } from "./sections";

import type { WorkspaceSection, WorkspaceSectionId } from "./sections";

const N = WS.nav;

/** Wide enough for navigator, centre and test side by side (OX1 §1: at 1280 it is a menu). */
export const WORKSPACE_NAV_MIN_WIDTH = 1360;
/** Below this, bottom tabs Setup · Copilot · Test (OX1 §1: at 390). */
export const WORKSPACE_TABS_MAX_WIDTH = 720;

export type WorkspaceLayout = "full" | "menu" | "phone";

const readLayout = (): WorkspaceLayout => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "full";
  if (window.matchMedia(`(min-width: ${WORKSPACE_NAV_MIN_WIDTH}px)`).matches) return "full";
  if (window.matchMedia(`(min-width: ${WORKSPACE_TABS_MAX_WIDTH}px)`).matches) return "menu";
  return "phone";
};

/** Which shell the window has room for; follows resizes and zoom. */
export const useWorkspaceLayout = (): WorkspaceLayout => {
  const [layout, setLayout] = useState<WorkspaceLayout>(readLayout);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const lists = [WORKSPACE_NAV_MIN_WIDTH, WORKSPACE_TABS_MAX_WIDTH].map(w =>
      window.matchMedia(`(min-width: ${w}px)`),
    );
    const onChange = () => setLayout(readLayout());
    onChange();
    lists.forEach(l => l.addEventListener("change", onChange));
    return () => lists.forEach(l => l.removeEventListener("change", onChange));
  }, []);
  return layout;
};

export type SectionState = "done" | "needsYou" | null;

/** A section needs you while one of its go-live items is not done; done once all of them are. */
export const sectionState = (
  section: WorkspaceSection,
  items: { item: string; done: boolean }[] | undefined,
): SectionState => {
  const own = (items ?? []).filter(i => (section.checklist as string[]).includes(i.item));
  if (!own.length) return null;
  return own.every(i => i.done) ? "done" : "needsYou";
};

/**
 * RX1 E3: where Go live opens, always: the "Before you go live" list sits in Safety and privacy and
 * says what is left and where. Opening the first section that needs you instead (Actions, say)
 * jumped there with no word, so it looked like a wrong link.
 */
export const GO_LIVE_SCREEN: WorkspaceSectionId = "safety_privacy";

/** The section that holds a go-live item, or null for one no section holds. */
export const sectionOfItem = (item: string): WorkspaceSectionId | null =>
  WORKSPACE_SECTIONS.find(s => (s.checklist as string[]).includes(item))?.id ?? null;

/** The first section that needs you, if any. */
export const firstNeedingYou = (
  items: { item: string; done: boolean }[] | undefined,
): WorkspaceSectionId | null =>
  WORKSPACE_SECTIONS.find(s => sectionState(s, items) === "needsYou")?.id ?? null;

const ICONS: Record<WorkspaceSectionId, string> = {
  about: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  knowledge: "M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h9",
  exactAnswers: "M5 5h14v10H9l-4 4V5Zm4 4h6m-6 3h4",
  answers: "M5 7h14M5 12h14M5 17h9",
  conversations: "M3 5h11v7H7l-4 3V5Zm7 10h7l4 3V8h-4",
  actions: "M13 3 5 14h6l-1 7 8-11h-6l1-7Z",
  safety_privacy: "M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z",
  channels: "M4 6h16v10H8l-4 4V6Zm4 4h8",
  running:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7-3 2-1-2-4-2 1-2-2V4h-4v2L9 8 7 7 5 11l2 1v0l-2 1 2 4 2-1 2 2v2h4v-2l2-2 2 1 2-4-2-1Z",
};

const Icon: React.FC<{ id: WorkspaceSectionId }> = ({ id }) => (
  <svg
    className="ally-ws-nav__icon"
    viewBox="0 0 24 24"
    width="18"
    height="18"
    aria-hidden="true"
    focusable="false"
  >
    <path
      d={ICONS[id]}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const Mark: React.FC<{ state: SectionState; locked?: boolean }> = ({ state, locked }) => (
  <span className="ally-ws-nav__marks">
    {state === "needsYou" && (
      <span className="ally-ws-nav__dot" data-testid="nav-needs-you">
        <span className="ally-sr-only">{N.state.needsYou}</span>
      </span>
    )}
    {state === "done" && (
      <span className="ally-ws-nav__done">
        <span aria-hidden="true">✓</span>
        <span className="ally-sr-only">{N.state.done}</span>
      </span>
    )}
    {locked && (
      <span className="ally-ws-nav__lock" data-testid="nav-locked">
        <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" focusable="false">
          <path
            d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
        <span className="ally-sr-only">{N.state.locked}</span>
      </span>
    )}
  </span>
);

/**
 * OX1 §1, reshaped by Good Bots phase 2: the setup navigator. The form's eight groups in order, with
 * Exact answers under Knowledge, each with its state mark (a dot while a go-live item there needs
 * you, a lock on Safety and privacy). A group with nothing to show in this good bot is left out.
 * Selecting one opens it in "Edit by hand". It folds to icons (Hide setup) where there is room, and
 * is a menu or a tab where there is not.
 */
export const SetupNavigator: React.FC<{
  chatbotId: string;
  /** The section open in Edit by hand, or null while the copilot is showing. */
  current: string | null;
  onSelect: (id: WorkspaceSectionId) => void;
  collapsed?: boolean;
  /** Absent in the menu and the phone tab, where it does not fold. */
  onCollapse?: (collapsed: boolean) => void;
  /** The groups' names, as the settings carry them (this copy until they load). */
  groups?: AssistantLeverGroupInfo[];
  /** Sections with nothing to show in this good bot. */
  hidden?: readonly string[];
}> = ({ chatbotId, current, onSelect, collapsed = false, onCollapse, groups, hidden = [] }) => {
  const checklist = useGetGoLiveChecklistQuery(chatbotId);
  const items = checklist.data?.items;
  const labelOf = (id: WorkspaceSectionId) =>
    (groups ?? []).find(g => g.id === id)?.label ??
    groupInfoOf(null).find(g => g.id === id)?.label ??
    N.sections[id] ??
    id;
  return (
    <nav
      className={`ally-ws-nav${collapsed ? " ally-ws-nav--collapsed" : ""}`}
      aria-label={N.label}
      data-testid="setup-navigator"
    >
      <ul className="ally-ws-nav__list">
        {WORKSPACE_SECTIONS.filter(section => !hidden.includes(section.id)).map(section => {
          const label = labelOf(section.id);
          return (
            <li key={section.id}>
              <Button
                variant="bare"
                type="button"
                className={`ally-ws-nav__item${section.within ? " ally-ws-nav__item--within" : ""}`}
                aria-current={current === section.id ? "page" : undefined}
                title={collapsed ? label : undefined}
                onClick={() => onSelect(section.id)}
                data-testid={`nav-${section.id}`}
              >
                <Icon id={section.id} />
                <span className={collapsed ? "ally-sr-only" : "ally-ws-nav__label"}>{label}</span>
                <Mark state={sectionState(section, items)} locked={section.locked} />
              </Button>
            </li>
          );
        })}
      </ul>
      {onCollapse && (
        <Button
          variant="bare"
          type="button"
          className="ally-ws-nav__fold"
          aria-expanded={!collapsed}
          title={collapsed ? N.show : undefined}
          onClick={() => onCollapse(!collapsed)}
          data-testid="nav-fold"
        >
          <span aria-hidden="true">{collapsed ? "»" : "«"}</span>
          <span className={collapsed ? "ally-sr-only" : undefined}>
            {collapsed ? N.show : N.hide}
          </span>
        </Button>
      )}
    </nav>
  );
};
