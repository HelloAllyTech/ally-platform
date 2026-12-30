import React, { useCallback, useMemo, useRef, useState } from "react";

import { useNavigate } from "react-router-dom";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import {
  useGetAssistantCopilotThreadQuery,
  useGetAssistantWaitingChangesQuery,
  useGetGoLiveChecklistQuery,
} from "@api";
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
import { ROUTES } from "@constants";

import { BuildBreadcrumb } from "./BuildBreadcrumb";
import { HomeMenu } from "../../AssistantHome/ui/HomeMenu";
import { useMedia } from "../../AssistantHome/userLists/useMedia";

/** Room for the Copilot and the preview side by side (below it: the one side panel). */
const SPLIT_QUERY = "(min-width: 900px)";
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
  /** Notes above the section (credits out, a template being set up). */
  notices?: React.ReactNode;
  children: React.ReactNode;
}> = ({ chatbotId, name, onRename, canEdit, live, initialPanel, notices, children }) => {
  const docked = useMedia(SHELL_WIDE_QUERY);
  const phone = useMedia(SHELL_PHONE_QUERY);
  const [screen, setScreen] = useState<WorkspaceScreenId>("about");
  const [target, setTarget] = useState<string | null>(null);
  // Copilot first while setting up (that is how they started); on a phone the section comes first.
  const [panel, setPanel] = useState<ShellPanel | null>(() =>
    window.matchMedia?.(SHELL_PHONE_QUERY).matches ? null : initialPanel,
  );
  const [changes, setChanges] = useState<ShellChanges | null>(null);
  // Copilot-first split: with room, the Copilot and the preview are both open and the form is a
  // toggle between them, closed on arrival. Without room it is the one side panel as before.
  const split = useMedia(SPLIT_QUERY) && !phone;
  const [form, setForm] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const checklist = useGetGoLiveChecklistQuery(chatbotId).data;
  const waiting = useGetAssistantWaitingChangesQuery(chatbotId, { skip: !live }).data?.length ?? 0;
  // FX20 I (T20-8): the Create screen reads the same parts-layout switch as the bot's page. Before,
  // it never passed it, so a new bot on a phone got the old Section picker and not PL1's parts list.
  const navigate = useNavigate();
  // A part that lives on a page of the bot (Lists, in What it knows) opens that page, as it does
  // from the bot's own page; the Create screen has no pages of its own.
  const openPage = useCallback(
    (id: string, part?: string) =>
      navigate(
        `${ROUTES.CHATBOT_DETAIL.replace(":botId", chatbotId)}?${new URLSearchParams(
          part ? { section: id, part } : { section: id },
        )}`,
      ),
    [navigate, chatbotId],
  );
  const partsLayout = Boolean(
    useGetAssistantCopilotThreadQuery(chatbotId, { skip: !canEdit }).data?.partsLayout,
  );

  const openScreen = useCallback((id: string, next?: string | null) => {
    setScreen(screenIdOf(id) ?? "about");
    setTarget(next ?? null);
    setChanges(null);
    // Asking for a section (a menu item, a step, a link from the Copilot) opens the form.
    setForm(true);
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLElement>("[data-testid='workspace-section']")
        ?.scrollTo?.({ top: 0 }),
    );
  }, []);

  const menu = useMemo(
    () => (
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
        onPage={openPage}
        onTry={canEdit ? () => setPanel("try") : undefined}
        partsLayout={partsLayout}
      />
    ),
    [chatbotId, name, canEdit, live, screen, phone, openScreen, openPage, partsLayout],
  );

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
      split,
      form,
      setForm,
      copilot: !form,
      setCopilot: (shown: boolean) => setForm(!shown),
      menu: split ? menu : undefined,
    }),
    [screen, target, openScreen, panel, docked, phone, changes, split, form, menu],
  );

  const toggle = (next: ShellPanel) => setPanel(current => (current === next ? null : next));
  // A step on the progress line: its section, or the preview for testing (always on screen when
  // split; otherwise Try it).
  const jump = (id: StripStepId) => {
    const step = STRIP_STEPS[id];
    if (step.section === "test") {
      if (!split) setPanel("try");
    } else openScreen(step.section, step.target ?? null);
  };

  return (
    <div
      ref={root}
      className={`ally-build-shell${phone ? " ally-build-shell--phone" : ""}`}
      data-testid="build-shell"
      data-panel={panel ?? "none"}
      data-split={split ? (form ? "form" : "chat") : undefined}
    >
      <header className="ally-build-shell__bar" data-testid="build-shell-header">
        <BuildBreadcrumb name={name} onRename={onRename} />
        <ProgressLine chatbotId={chatbotId} live={live} checklist={checklist} onJump={jump} />
        <div className="ally-build-shell__actions">
          {live && (
            <DsButton
              variant="ghost"
              aria-pressed={changes === "waiting"}
              onClick={() => setChanges(c => (c === "waiting" ? null : "waiting"))}
              data-testid="open-waiting"
            >
              {WS.head.waiting(waiting)}
            </DsButton>
          )}
          {split ? (
            // FX15 F8 (D-16, D-7, N11): two columns, never three. Settings opens in the Copilot's
            // place; the same button brings the Copilot back.
            <DsButton
              variant="secondary"
              aria-expanded={form}
              onClick={() => setForm(open => !open)}
              data-testid="header-form"
            >
              {form ? WS.shell.toggle.backToCopilot : WS.shell.toggle.showSettings}
            </DsButton>
          ) : (
            <>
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
            </>
          )}
          <Button
            variant="icon"
            aria-pressed={changes === "history"}
            aria-label={WS.head.history}
            title={WS.head.history}
            onClick={() => setChanges(c => (c === "history" ? null : "history"))}
            data-testid="open-history"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path
                d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4.5v4h4M12 7.5V12l3 2"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Button>
        </div>
      </header>
      <div className="ally-build-shell__body">
        {!split && menu}
        <div className="ally-build-shell__main">
          {notices}
          <WorkspaceShellContext.Provider value={shell}>{children}</WorkspaceShellContext.Provider>
        </div>
      </div>
    </div>
  );
};
