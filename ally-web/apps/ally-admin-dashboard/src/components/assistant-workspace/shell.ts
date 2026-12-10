import { createContext, useContext } from "react";

import type { WorkspaceScreenId } from "./sections";

/** The one side panel of a good bot's page: Try it or the Copilot, never both. */
export type ShellPanel = "try" | "copilot";

/** History or Waiting to go live, open over the section (the Create screen's header opens them). */
export type ShellChanges = "history" | "waiting";

/**
 * TE1 UI: where the shell's side panel sits beside the section; below it, the panel lies over the
 * page. Below the phone width the menu is one picker and the panel a full-screen sheet. Shared by
 * a good bot's page and the Create screen, so both change layout at the same widths.
 */
export const SHELL_WIDE_QUERY = "(min-width: 1200px)";
export const SHELL_PHONE_QUERY = "(max-width: 719px)";

/**
 * TE1 UI: a good bot's page with the copilot on is one shell (one header, one menu on the left,
 * one section, one side panel). The page owns the menu, the header's Try it and Copilot buttons
 * and which section is open; the workspace, inside it, shows only that section and the panel the
 * header chose. The Create screen draws the same shell around it (`create/BuildShell.tsx`). Without
 * this context the workspace keeps its own panes.
 */
export interface WorkspaceShell {
  /** The section the page's menu has open. */
  screen: WorkspaceScreenId;
  /** Where to scroll in it once drawn ("goLive", a group) or a field to put focus on. */
  target: string | null;
  /** Open a section (the page records it in the address). */
  openScreen: (id: string, target?: string | null) => void;
  /** The side panel the header chose, or null when it is closed. */
  panel: ShellPanel | null;
  setPanel: (panel: ShellPanel | null) => void;
  /** Wide enough for the panel to sit beside the section; below it, the panel lies over the page. */
  docked: boolean;
  /** A phone: the panel is a full-screen sheet. */
  phone: boolean;
  /** History (the page's own History section). */
  openHistory?: () => void;
  /**
   * The workspace says it is drawn (and returns how to say it has gone), so the page lets it carry
   * the panel; before then (the start choices, the interview) the page shows its own panel.
   */
  attach?: () => () => void;
  /**
   * The Create screen: History and Waiting to go live, opened from the page's header and drawn by
   * the workspace over the section (a good bot's page has a History section instead).
   */
  changes?: {
    open: ShellChanges | null;
    set: (next: ShellChanges | null) => void;
  };
  /** The page's header carries "Resume interview", so the workspace leaves it out. */
  resumeInHeader?: boolean;
}

export const WorkspaceShellContext = createContext<WorkspaceShell | null>(null);

/** The page shell around the workspace, or null where the workspace keeps its own panes. */
export const useWorkspaceShell = (): WorkspaceShell | null => useContext(WorkspaceShellContext);
