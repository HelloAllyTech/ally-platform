import React, { useCallback, useMemo, useRef, useState } from "react";

import { useGetAssistantWaitingChangesQuery, useGetGoLiveChecklistQuery } from "@api";
import { INTERVIEW_COPY } from "@components/assistant-interview";
import {
  ProgressLine,
  SHELL_PHONE_QUERY,
  SHELL_WIDE_QUERY,
  STRIP_STEPS,
  WORKSPACE_COPY as WS,
  WorkspaceShellContext,
  screenIdOf,
} from "@components/assistant-workspace";
import type {
  ShellChanges,
  ShellPanel,
  StripStepId,
  WorkspaceScreenId,
  WorkspaceShell,
} from "@components/assistant-workspace";
import { Button } from "@components/v2";

import { BuildBreadcrumb } from "./BuildBreadcrumb";
import { HomeMenu } from "../../AssistantHome/ui/HomeMenu";
import { useMedia } from "../../AssistantHome/userLists/useMedia";

const NO_COUNTS = { unanswered: 0, waiting: 0, unread: 0, live: 0 };
const NO_PAGES: never[] = [];

/**
 * TE1 UI: the Create screen after the interview unlocks, laid out as a good bot's page is: one
 * header (the way back and the name, the progress as one line, Resume interview while it is open,
 * Try it, Copilot and History), the setup menu on the left, the section in the middle and ONE side
 * panel, Try it or the Copilot, never both. The workspace inside draws the section and the panel
 * from this shell (`WorkspaceShellContext`). The page fills the window; the menu, the section and
 * the panel each scroll on their own. On a phone the menu is one Section picker and the panel a
 * full-screen sheet, opened by the same two buttons.
 */
export const BuildShell: React.FC<{
  chatbotId: string;
  name: string;
  onRename: (next: string) => Promise<boolean>;
  canEdit: boolean;
  live: boolean;
  /** The panel open on arrival on a wide screen (a phone opens with none). */
  initialPanel: ShellPanel;
  /** Set while the interview can be carried on: hands the copilot its "carry on" message. */
  onResume: (() => void) | null;
  /** Notes above the section (credits out, a template being set up). */
  notices?: React.ReactNode;
  children: React.ReactNode;
}> = ({ chatbotId, name, onRename, canEdit, live, initialPanel, onResume, notices, children }) => {
  const docked = useMedia(SHELL_WIDE_QUERY);
  const phone = useMedia(SHELL_PHONE_QUERY);
  const [screen, setScreen] = useState<WorkspaceScreenId>("about");
  const [target, setTarget] = useState<string | null>(null);
  // Copilot first while setting up (that is how they started); on a phone the section comes first.
  const [panel, setPanel] = useState<ShellPanel | null>(() =>
    window.matchMedia?.(SHELL_PHONE_QUERY).matches ? null : initialPanel,
  );
  const [changes, setChanges] = useState<ShellChanges | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const checklist = useGetGoLiveChecklistQuery(chatbotId).data;
  const waiting = useGetAssistantWaitingChangesQuery(chatbotId, { skip: !live }).data?.length ?? 0;

  const openScreen = useCallback((id: string, next?: string | null) => {
    setScreen(screenIdOf(id) ?? "about");
    setTarget(next ?? null);
    setChanges(null);
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLElement>("[data-testid='workspace-section']")
        ?.scrollTo?.({ top: 0 }),
    );
  }, []);

  const shell = useMemo<WorkspaceShell>(
    () => ({
      screen,
      target,
      openScreen,
      panel,
      setPanel,
      docked,
      phone,
      openHistory: () => setChanges("history"),
      changes: { open: changes, set: setChanges },
      resumeInHeader: true,
    }),
    [screen, target, openScreen, panel, docked, phone, changes],
  );

  const toggle = (next: ShellPanel) => setPanel(current => (current === next ? null : next));
  // A step on the progress line: its section, or Try it for testing.
  const jump = (id: StripStepId) => {
    const step = STRIP_STEPS[id];
    if (step.section === "test") setPanel("try");
    else openScreen(step.section, step.target ?? null);
  };

  return (
    <div
      ref={root}
      className={`ally-build-shell${phone ? " ally-build-shell--phone" : ""}`}
      data-testid="build-shell"
      data-panel={panel ?? "none"}
    >
      <header className="ally-build-shell__bar" data-testid="build-shell-header">
        <BuildBreadcrumb name={name} onRename={onRename} />
        <ProgressLine chatbotId={chatbotId} live={live} checklist={checklist} onJump={jump} />
        <div className="ally-build-shell__actions">
          {onResume && (
            <Button
              variant="ghost"
              onClick={() => {
                setPanel("copilot");
                onResume();
              }}
              data-testid="resume-interview"
            >
              {INTERVIEW_COPY.resume}
            </Button>
          )}
          {live && (
            <Button
              variant="ghost"
              aria-pressed={changes === "waiting"}
              onClick={() => setChanges(c => (c === "waiting" ? null : "waiting"))}
              data-testid="open-waiting"
            >
              {WS.head.waiting(waiting)}
            </Button>
          )}
          <Button
            variant={panel === "try" ? "primary" : "secondary"}
            aria-pressed={panel === "try"}
            onClick={() => toggle("try")}
            data-testid="header-try"
          >
            {WS.shell.tryIt}
          </Button>
          <Button
            variant={panel === "copilot" ? "primary" : "secondary"}
            aria-pressed={panel === "copilot"}
            onClick={() => toggle("copilot")}
            data-testid="header-copilot"
          >
            {WS.panes.copilot}
          </Button>
          <Button
            variant="ghost"
            aria-pressed={changes === "history"}
            onClick={() => setChanges(c => (c === "history" ? null : "history"))}
            data-testid="open-history"
          >
            {WS.head.history}
          </Button>
        </div>
      </header>
      <div className="ally-build-shell__body">
        <HomeMenu
          chatbotId={chatbotId}
          name={name}
          canEdit={canEdit}
          live={live}
          // The Create screen always shows Before you go live (in Safety and privacy) until live.
          goLiveShown
          section="build"
          screen={screen}
          pages={NO_PAGES}
          counts={NO_COUNTS}
          phone={phone}
          onScreen={openScreen}
          onPage={() => undefined}
        />
        <div className="ally-build-shell__main">
          {notices}
          <WorkspaceShellContext.Provider value={shell}>{children}</WorkspaceShellContext.Provider>
        </div>
      </div>
    </div>
  );
};
