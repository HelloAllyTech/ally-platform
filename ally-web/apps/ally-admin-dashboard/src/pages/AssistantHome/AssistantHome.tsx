import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useParams, useSearchParams } from "react-router-dom";

import { Button, ToastProvider, useToast } from "@ally-ui-mono/design-system";
import {
  useGetAssistantChecklistQuery,
  useGetAssistantCopilotThreadQuery,
  useGetAssistantHomeQuery,
  useGetBotPageQuery,
  useGetChatbotQuery,
  useGetInboxCountsQuery,
} from "@api";
import { CopilotExamplesContext, copilotExamples } from "@components/assistant-copilot";
import {
  HomeCopilotPanel,
  SHELL_PHONE_QUERY,
  SHELL_WIDE_QUERY,
  WORKSPACE_COPY,
  WorkspaceShellContext,
  WorkspaceSlotsContext,
  screenIdOf,
} from "@components/assistant-workspace";
import type { ShellPanel, WorkspaceShell } from "@components/assistant-workspace";
import { copilotRequestFor } from "@components/knowledge-book";
import type { AskCopilot } from "@components/knowledge-book";
import { en } from "@constants";
import { Chatbot, ChatbotStatus } from "@types";
import type { AssistantCopilotRequest } from "@types";

import { chatbotAccess } from "./access";
import { ChangePanel } from "./ChangePanel";
import { fill, HOME } from "./copy";
import { STRUCTURE } from "./copy/structure";
import { day } from "./dates";
import { isNoAccess, NoAccess } from "./NoAccess";
import { ReadOnlyContext } from "./readOnly";
import { PartId, SectionId, sectionFromUrl, visibleSections } from "./sections";
import { HomeSaves, HomeSavesContext, SaveState } from "./useHomeField";
import { manageBotsPath } from "../BuilderHome/paths";
import { COPY } from "../Onboarding/copy";
import { ChatbotContext } from "../WhatsAppBot/chatbotContext";
import { LoadError } from "../WhatsAppBot/shared";
import { UnsavedChangesContext } from "../WhatsAppBot/unsavedChanges";
import { CHECKLIST_COPY } from "./copy/checklist";
import { BuildSection } from "./sections/Build";
import { ChannelsSection } from "./sections/Channels";
import { ConversationsSection } from "./sections/Conversations";
import { HistorySection } from "./sections/History";
import { KnowledgeSection } from "./sections/Knowledge";
import { OverviewSection } from "./sections/Overview";
import { SettingsSection } from "./sections/Settings";
import { TestItSection } from "./sections/TestIt";
import { TryIt } from "./TryIt";
import { BotHeader } from "./ui/BotHeader";
import { CHECKLIST_TARGET, ChecklistPill, NextStepCard, targetOf } from "./ui/ChecklistRail";
import { HomeMenu } from "./ui/HomeMenu";
import { LiveState } from "./ui/LiveState";
import { MoreMenu } from "./ui/Menu";
import { PartsMenu } from "./ui/PartsMenu";
import { Sheet } from "./ui/Sheet";
import { ResumeNow, TurnOnNow } from "./ui/TurnOnNow";
import { useRestoreAssistant } from "./ui/useRestoreAssistant";

import "./home.css";
import "./ui/scale.css";

const STATUS_LABEL: Record<ChatbotStatus, string> = {
  [ChatbotStatus.LIVE]: HOME.status.live,
  [ChatbotStatus.PAUSED]: HOME.status.paused,
  [ChatbotStatus.DRAFT]: HOME.status.draft,
};

type Panel = "try" | "change" | null;

/**
 * Wide enough for the panel to sit beside the section (chunk 20d-2). Below it, Change and Try it
 * open over the page with a scrim, so three columns are never squeezed together; on a wide screen
 * an editor sees "Change your assistant" open on the right (screenshot 03).
 */
const WIDE = "(min-width: 1600px)";
const PHONE = "(max-width: 959px)";
/**
 * TE1 UI: with the copilot on, the page is one shell (menu | section | panel). From SHELL_WIDE the
 * side panel sits beside the section; below it, it lies over the page. Below SHELL_PHONE the menu
 * is one picker and the panel a full-screen sheet. The Create screen shares the widths.
 */
const SHELL_WIDE = SHELL_WIDE_QUERY;
const SHELL_PHONE = SHELL_PHONE_QUERY;
/** Room for the Copilot and the preview side by side: one screen, the same as Create's. */
const SPLIT_QUERY = "(min-width: 900px)";
/** FIX-14DEC 2 (UI2): the header's tabs in the shell, in their order. */
const HEADER_TABS: readonly SectionId[] = ["overview", "conversations", "build", "settings"];

const useMedia = (query: string): boolean => {
  const [matches, setMatches] = useState(() => Boolean(window.matchMedia?.(query).matches));
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const on = () => setMatches(list.matches);
    on();
    list.addEventListener?.("change", on);
    return () => list.removeEventListener?.("change", on);
  }, [query]);
  return matches;
};

type UndoChange = { run: () => void; key: number; message?: string };

const FireUndo: React.FC<{ undo: UndoChange | null }> = ({ undo }) => {
  const toast = useToast();
  useEffect(() => {
    if (undo) {
      toast(undo.message ?? COPY.look.changed, "success", {
        label: COPY.look.undo,
        onAction: undo.run,
      });
    }
    // One toast per change: the key says which change this is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo?.key]);
  return null;
};

/** "Changed · Undo": a library toast with an Undo action, shown for each change a field makes. */
const UndoToaster: React.FC<{ undo: UndoChange | null }> = ({ undo }) => (
  <ToastProvider>
    <FireUndo undo={undo} />
  </ToastProvider>
);

/**
 * The assistant home (chunk 20d, screenshot 03-assistant-home): everything about one assistant,
 * in the v2 design. A section list on the left (a row of chips on phones), the section in the
 * middle, and a panel on the right for Try it (20a-2 docks "Change your assistant" there). Every
 * field saves on its own with the version it started from; there are no Save buttons and no
 * unsaved-changes prompt.
 */
export const AssistantHome: React.FC<{ readOnly?: boolean }> = ({ readOnly = false }) => {
  const { botId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const {
    data: bot,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetChatbotQuery(botId, { skip: !botId });
  const home = useGetAssistantHomeQuery(botId, { skip: !botId });
  const { data: page } = useGetBotPageQuery(botId, { skip: !botId });
  // UX2 (§2): the checklist, the home's spine; refreshed while something is being read.
  const [checkPoll, setCheckPoll] = useState(0);
  const { data: checklist } = useGetAssistantChecklistQuery(botId, {
    skip: !botId || readOnly,
    pollingInterval: checkPoll,
  });
  useEffect(() => {
    setCheckPoll(checklist?.items.some(i => i.state === "busy") ? 6000 : 0);
  }, [checklist]);
  // FIX-14DEC (UI16): the copilot's example asks follow what this bot still needs.
  const copilotAsks = useMemo(
    () =>
      checklist
        ? copilotExamples(
            checklist.next,
            CHECKLIST_COPY.nextCard.action,
            en.assistantCopilot.examples.items,
          )
        : null,
    [checklist],
  );
  // Book plan P6: with the saved copilot on, "Change your assistant" becomes the copilot and the
  // one History. The thread read needs the build capability, so anyone else keeps the old panel.
  const copilotThread = useGetAssistantCopilotThreadQuery(botId, { skip: !botId || readOnly });
  const copilotOn = Boolean(copilotThread.data?.enabled);
  const { restore, restoring } = useRestoreAssistant();
  // UX2 (§6): the Inbox tab shows unread chats and a live dot while someone is chatting.
  const { data: inboxCounts } = useGetInboxCountsQuery(
    { chatbotId: botId },
    { skip: !botId || readOnly, pollingInterval: 30000 },
  );

  const fromUrl = sectionFromUrl(params);
  const splitRoom = useMedia(SPLIT_QUERY);
  const phoneRoom = useMedia(SHELL_PHONE_QUERY);
  // A Responder-only member sees Conversations and nothing else: any other link lands there.
  const access = chatbotAccess(bot);
  // Staff looking in (readOnly) see Conversations too, but only as a read-only inbox, and only
  // while an owner's grant is live (`ConversationsSection` → `StaffConversations`).
  const shown = visibleSections(access.responderOnly);
  // One screen for every bot, draft or live: with the copilot on and room for it, the Copilot and
  // the preview are always there and the page opens on them. The form, and every other page, sits
  // between them on request.
  const wantSplit = copilotOn && !readOnly && !access.responderOnly && splitRoom && !phoneRoom;
  // FIX-14DEC 11: a live bot opens on Home, where people waiting are; a draft on the Copilot.
  const landing: SectionId =
    wantSplit &&
    bot?.status !== ChatbotStatus.LIVE &&
    !params.get("section") &&
    !params.get("tab") &&
    shown.includes("build")
      ? "build"
      : fromUrl.section;
  const section: SectionId = shown.includes(landing) ? landing : shown[0];
  const part: PartId | null =
    section === "knowledge"
      ? ((fromUrl.part === "lists" || fromUrl.part === "media" ? fromUrl.part : "knows") as PartId)
      : section === "channels"
        ? ((fromUrl.part === "templates" ||
          fromUrl.part === "contacts" ||
          fromUrl.part === "campaigns"
            ? fromUrl.part
            : "reach") as PartId)
        : null;
  const [panel, setPanel] = useState<Panel>(fromUrl.tryIt && !readOnly ? "try" : null);
  // Split: whether the form (the menu and the page it has open) is shown between the two.
  const [form, setForm] = useState(false);
  const [tryQuestion, setTryQuestion] = useState<string | undefined>();
  const [copilotRequest, setCopilotRequest] = useState<AssistantCopilotRequest | null>(null);

  // The page's one save status and "Changed · Undo" toast, fed by every field.
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [undo, setUndo] = useState<UndoChange | null>(null);
  const saves = useMemo<HomeSaves>(
    () => ({
      changed: (run, message) => setUndo({ run, key: Date.now(), message }),
      status: setSaveState,
    }),
    [],
  );

  const mainRef = useRef<HTMLDivElement>(null);
  // UX3 (U8): the block a checklist item or NEXT button opens, scrolled to once it's drawn.
  const [pendingBlock, setPendingBlock] = useState<string | null>(null);
  const go = useCallback(
    (id: SectionId, next?: PartId, block?: string) => {
      setParams(
        id === "overview" && !wantSplit ? {} : next ? { section: id, part: next } : { section: id },
      );
      setForm(true);
      setPendingBlock(block ?? null);
      // Focus moves to the new section's heading, for keyboard and screen reader users.
      if (!block) {
        requestAnimationFrame(() =>
          mainRef.current?.querySelector<HTMLElement>("[data-section-heading]")?.focus(),
        );
      }
    },
    [setParams, wantSplit],
  );
  useEffect(() => {
    if (!pendingBlock) return undefined;
    // The block may wait for its data: look for it for a few seconds, then give up quietly.
    let tries = 0;
    let fade: number | undefined;
    const timer = window.setInterval(() => {
      const el = mainRef.current?.querySelector<HTMLElement>(`[data-block="${pendingBlock}"]`);
      if (!el && ++tries < 25) return;
      window.clearInterval(timer);
      setPendingBlock(null);
      if (!el) return;
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView?.({ behavior: still ? "auto" : "smooth", block: "start" });
      el.classList.add("ally-block--found");
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
      fade = window.setTimeout(() => el.classList.remove("ally-block--found"), 2400);
    }, 120);
    return () => {
      window.clearInterval(timer);
      if (fade) window.clearTimeout(fade);
    };
  }, [pendingBlock, section, part]);
  useEffect(() => {
    if (fromUrl.tryIt) setParams({});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // On a phone the section chips scroll sideways: keep the open one in view.
  useEffect(() => {
    document
      .querySelector<HTMLElement>('.ally-bot-header__tabs button[aria-current="page"]')
      ?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [section]);

  const wide = useMedia(WIDE);
  const phone = useMedia(PHONE);
  const shellWide = useMedia(SHELL_WIDE);
  const shellPhone = useMedia(SHELL_PHONE);
  // TE1 UI: the workspace screen the menu has open (`?section=build&screen=`), and where in it.
  const screen = screenIdOf(params.get("screen") ?? "") ?? "about";
  const [shellTarget, setShellTarget] = useState<string | null>(null);
  // While the workspace is drawn it carries the side panel; before that (its start choices, the
  // interview) the page shows its own.
  const [workspaceDrawn, setWorkspaceDrawn] = useState(0);
  const attach = useCallback(() => {
    setWorkspaceDrawn(n => n + 1);
    return () => setWorkspaceDrawn(n => n - 1);
  }, []);
  const openScreen = useCallback(
    (id: string, target?: string | null) => {
      setParams({ section: "build", screen: screenIdOf(id) ?? "about" });
      setForm(true);
      setShellTarget(target ?? null);
      requestAnimationFrame(() => mainRef.current?.scrollTo?.({ top: 0 }));
    },
    [setParams],
  );
  const shellPanel: ShellPanel | null =
    panel === "try" ? "try" : panel === "change" ? "copilot" : null;
  const shell = useMemo<WorkspaceShell>(
    () => ({
      screen,
      target: shellTarget,
      openScreen,
      panel: shellPanel,
      setPanel: next => setPanel(next === "copilot" ? "change" : next),
      docked: shellWide,
      phone: shellPhone,
      openHistory: () => go("history"),
      attach,
      split: wantSplit,
      form,
      setForm,
      copilot: !form,
      setCopilot: (shown: boolean) => setForm(!shown),
    }),
    [
      screen,
      shellTarget,
      openScreen,
      shellPanel,
      shellWide,
      shellPhone,
      go,
      attach,
      wantSplit,
      form,
    ],
  );

  if (isLoading || home.isLoading) {
    // The header and section at their final size, so nothing moves when they arrive.
    return (
      <div
        className="ally-v2 ally-gb ally-home ally-home--loading"
        data-look="good-bots"
        aria-busy="true"
      >
        <div className="ally-bot-header ally-bot-header--skeleton">
          <span className="ally-skeleton ally-skeleton--title" />
        </div>
        <div className="ally-home__body">
          <span className="ally-skeleton ally-skeleton--nav" />
          <span className="ally-skeleton ally-skeleton--card" />
        </div>
      </div>
    );
  }
  // Not on this assistant's team (404, which is also how a missing one answers) or not allowed
  // (403): say so, with the way back to their own assistants (A1). Anything else can be retried.
  if (isNoAccess(error) || isNoAccess(home.error)) {
    return <NoAccess />;
  }
  if (isError || !bot || home.isError || !home.data) {
    return (
      <LoadError
        title={HOME.loadFailed}
        onRetry={() => {
          void refetch();
          void home.refetch();
        }}
      />
    );
  }

  // A removed assistant, opened from the Archived list, is read-only.
  const archived = Boolean(bot.archivedAt);
  // The side column holds only the checklist; without one, the page uses the full width.
  const showChecklist = Boolean(checklist && !archived && !access.responderOnly);
  const canEdit = !readOnly && !archived && access.build && home.data.canEdit;
  // TE1 UI: with the copilot on, an editor's page is one shell: one header with Try it, Copilot and
  // ···, one menu on the left, one section and one side panel. Everyone else keeps the tabs.
  const shellOn = copilotOn && canEdit && !access.responderOnly;
  // FIX-14DEC 1: the inbox is three columns of its own (chats, the chat, the person). In the split
  // it went into the form's slot between the Copilot and the preview, a third of the width, and
  // read one word a line; with the form hidden it didn't show at all. It gets the page instead.
  // FIX-14DEC 2: the same held for every page but Edit once the header had tabs: Home in the form's
  // slot showed nothing with the form hidden. The split (Copilot, preview, form) is Edit's own.
  const split = shellOn && wantSplit && section === "build";
  // The workspace carries the panel on Edit; elsewhere (and before it is drawn) the page does.
  const panelInWorkspace = shellOn && section === "build" && workspaceDrawn > 0;
  // The inbox is two columns of its own: the panel never docks beside it. Without the shell, Build
  // is full width: the split carries its own test chatbot, so nothing docks beside it either.
  const docked = shellOn
    ? shellWide && section !== "conversations"
    : wide && section !== "conversations" && section !== "build";
  const canManage = !readOnly && !archived && access.manage;
  const brand = (
    page?.settings as { brand?: { accent?: string; accentContrast?: string } } | undefined
  )?.brand;
  const orgColour = brand?.accentContrast ?? brand?.accent ?? null;
  const greeting = (home.data.fields as Record<string, { value?: unknown }>).introduction?.value as
    | string
    | undefined;
  const tryIt = (question?: string) => {
    setTryQuestion(question);
    setPanel("try");
  };
  const openItem = (id: keyof typeof CHECKLIST_TARGET) => {
    // 2 Dec: "Turn it on", when it's next, is done on the Home card, not deep in Fine-tune.
    if (
      id === "turn_on" &&
      checklist?.next === "turn_on" &&
      checklist.items.find(i => i.id === "turn_on")?.state === "todo" &&
      canEdit
    ) {
      go("overview", undefined, "next-step");
      return;
    }
    const target = targetOf(
      id,
      checklist?.items.find(i => i.id === id),
    );
    if (target === "try") {
      // FX2 R1: Try it spends the creator's free balance: editors and owners only.
      if (canEdit) tryIt();
      return;
    }
    go(target.section, target.part, target.block);
  };
  // The knowledge book's passage actions open the saved copilot with the passage attached.
  const askCopilot: AskCopilot | undefined =
    copilotOn && canEdit
      ? (chunk, ask) => {
          setCopilotRequest(copilotRequestFor(chunk, ask));
          setPanel("change");
        }
      : undefined;
  const props = {
    bot,
    home: home.data,
    canEdit,
    canManage,
    go,
    tryIt: canEdit ? tryIt : undefined,
    askCopilot,
  };

  // With the copilot on, the change panel is the Copilot: the same name as the header's button.
  const changeTitle = copilotOn ? WORKSPACE_COPY.panes.copilot : COPY.change.title;
  const panelLabel = panel === "try" ? HOME.tryPanel.title : changeTitle;
  // The page's own panel; on Edit the workspace carries it instead.
  const pagePanel = panel && !panelInWorkspace && !split ? panel : null;
  const toggle = (next: "try" | "change") => {
    if (next === "try") setTryQuestion(undefined);
    setPanel(current => (current === next ? null : next));
  };

  // TE1 UI: the header's one row of actions: Try it, Copilot (the change panel while the copilot
  // switch is off) and ··· with History. "Ask for a change" is the Copilot now.
  // TE1 UI (11 Dec): Edit, before Try it, opens the first setup section (About the bot). The tabs
  // already hold Edit when the shell is off.
  // FIX-14DEC 2 (UI2): in the shell the header has the four places an owner goes every day, Home,
  // Inbox (with its count), Edit and Settings, instead of Home and Inbox at the foot of the menu.
  const tabs = shellOn ? HEADER_TABS.filter(id => shown.includes(id)) : shown;
  const tabbed = shellOn && tabs.length > 1;
  const actions = canEdit ? (
    split ? (
      <>
        {/* FX15 F8 (D-16, D-7, N11): two columns, never three. Settings opens in the Copilot's
            place; the same button brings the Copilot back. */}
        <Button
          variant="secondary"
          type="button"
          aria-expanded={form}
          onClick={() => setForm(!form)}
          data-testid="header-form"
        >
          {form
            ? WORKSPACE_COPY.shell.toggle.backToCopilot
            : WORKSPACE_COPY.shell.toggle.showSettings}
        </Button>
        <MoreMenu
          label={fill(HOME.overview.moreFor, { name: bot.name })}
          items={[{ label: STRUCTURE.sections.history, onSelect: () => go("history") }]}
        />
      </>
    ) : (
      <>
        {shellOn && !tabbed && (
          <Button
            variant="secondary"
            type="button"
            onClick={() => openScreen("about")}
            data-testid="header-edit"
          >
            {WORKSPACE_COPY.shell.edit}
          </Button>
        )}
        <Button
          variant={panel === "try" ? "primary" : "secondary"}
          type="button"
          aria-pressed={panel === "try"}
          onClick={() => toggle("try")}
          data-testid="header-try"
        >
          {WORKSPACE_COPY.shell.tryIt}
        </Button>
        <Button
          variant={panel === "change" ? "primary" : "secondary"}
          type="button"
          aria-pressed={panel === "change"}
          onClick={() => toggle("change")}
          data-testid="header-copilot"
        >
          {WORKSPACE_COPY.panes.copilot}
        </Button>
        <MoreMenu
          label={fill(HOME.overview.moreFor, { name: bot.name })}
          items={[{ label: STRUCTURE.sections.history, onSelect: () => go("history") }]}
        />
      </>
    )
  ) : undefined;
  // The page's other sections, under More in the menu (Edit is the setup group above them).
  const pages = shown.filter(id => id !== "build");
  // On a wide screen the header's tabs hold Home, Inbox and Settings, so More doesn't repeat them;
  // the phone's one picker still lists every page.
  const menuPages = tabbed && !shellPhone ? pages.filter(id => !tabs.includes(id)) : pages;

  const panelContent = readOnly ? null : panel === "change" && copilotOn ? (
    <HomeCopilotPanel
      chatbotId={bot.id}
      canEdit={canEdit}
      live={bot.status === ChatbotStatus.LIVE}
      screen={section}
      request={copilotRequest}
      onTryIt={canEdit ? question => tryIt(question) : undefined}
      onChanged={() => {
        void refetch();
        void home.refetch();
      }}
      header={
        <header className="ally-home__panel-head">
          <h2 className="ally-home__panel-title">{changeTitle}</h2>
          <Button variant="secondary" type="button" onClick={() => setPanel(null)}>
            {HOME.tryPanel.close}
          </Button>
        </header>
      }
    />
  ) : panel === "change" ? (
    <ChangePanel
      botId={bot.id}
      canEdit={canEdit}
      onClose={() => setPanel(null)}
      onApplied={run => {
        void refetch();
        void home.refetch();
        saves.changed(run);
      }}
      onUndone={() => {
        void refetch();
        void home.refetch();
      }}
    />
  ) : panel === "try" && canEdit ? (
    <TryIt
      bot={bot}
      page={page ?? null}
      question={tryQuestion}
      onClose={() => {
        setPanel(null);
        setTryQuestion(undefined);
      }}
      // OX1 U8: "Improve this answer" opens the copilot with the reply; it proposes, Approve applies.
      onImprove={
        copilotOn
          ? request => {
              setCopilotRequest(request);
              setPanel("change");
            }
          : undefined
      }
    />
  ) : null;

  const render = (id: SectionId) => {
    switch (id) {
      case "build":
        return <BuildSection {...props} />;
      case "checkup":
        return <TestItSection {...props} />;
      case "knowledge":
        return (
          <KnowledgeSection
            {...props}
            part={part === "lists" || part === "media" ? part : "knows"}
            onPart={next => go("knowledge", next)}
            openKey={fromUrl.tool}
          />
        );
      case "channels":
        return (
          <ChannelsSection
            {...props}
            part={
              part === "templates" || part === "contacts" || part === "campaigns" ? part : "reach"
            }
            onPart={next => go("channels", next)}
          />
        );
      case "history":
        return <HistorySection {...props} />;
      case "settings":
        return <SettingsSection {...props} />;
      case "conversations":
        return <ConversationsSection {...props} />;
      case "overview":
      default:
        return (
          <OverviewSection
            {...props}
            // FIX-14DEC 11: a live bot's Home leads with who needs you; what's left to set up comes
            // after it, not above it.
            nextCard={liveHome ? overviewCard : undefined}
            openAllNumbers={params.get("tab") === "usage"}
            openChange={canEdit ? () => setPanel("change") : undefined}
          />
        );
    }
  };

  const menuNode = shellOn ? (
    <HomeMenu
      chatbotId={bot.id}
      name={bot.name}
      canEdit={canEdit}
      live={bot.status === ChatbotStatus.LIVE}
      goLiveShown={bot.status !== ChatbotStatus.LIVE}
      section={section}
      part={part}
      screen={screen}
      pages={menuPages}
      counts={{
        unanswered: bot.stats.openUnanswered,
        waiting: bot.waitingForPerson ?? 0,
        unread: inboxCounts?.unread ?? 0,
        live: inboxCounts?.people?.live ?? 0,
      }}
      phone={shellPhone}
      onScreen={openScreen}
      onPage={(id, next) => go(id, next)}
      // PL1: the part list's Preview opens Try it (FX2 R1: editors only, it spends credits).
      onTry={canEdit ? () => tryIt() : undefined}
      partsLayout={Boolean(copilotThread.data?.partsLayout)}
    />
  ) : null;

  // PL1: with the parts layout on, the part list is the split's left column on Edit.
  const partsNode =
    shellOn && copilotThread.data?.partsLayout ? (
      <PartsMenu
        chatbotId={bot.id}
        screen={section === "build" ? screen : null}
        section={section}
        part={part}
        phone={shellPhone}
        onScreen={id => openScreen(id)}
        onPage={(id, next) => go(id, next)}
        onTry={canEdit ? () => tryIt() : undefined}
      />
    ) : null;

  const liveHome = bot.status === ChatbotStatus.LIVE;
  const overviewCard =
    section === "overview" && checklist && canEdit ? (
      <NextStepCard
        checklist={checklist}
        onOpen={openItem}
        turnOn={
          <TurnOnNow
            botId={bot.id}
            onFix={() => {
              const t = CHECKLIST_TARGET.turn_on;
              if (t !== "try") go(t.section, t.part, t.block);
            }}
            onAddPeople={() => openItem("who")}
          />
        }
        resume={<ResumeNow botId={bot.id} label={CHECKLIST_COPY.nextCard.action.turn_on} />}
      />
    ) : null;

  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <CopilotExamplesContext.Provider value={copilotAsks}>
        <HomeSavesContext.Provider value={saves}>
          <ChatbotContext.Provider value={bot.id} key={bot.id}>
            {/* The embedded classic pieces report unsaved edits; the home saves as it goes. */}
            <UnsavedChangesContext.Provider value={noop}>
              <div
                // TE1 UI audit (W1): in the shell the page is the window's height under the header;
                // the menu, the section and the side panel each scroll on their own.
                className={`ally-v2 ally-gb ally-home${shellOn && !shellPhone ? " ally-home--fill" : ""}`}
                data-look="good-bots"
                data-testid="assistant-home"
                data-section={section}
                data-part={part ?? undefined}
              >
                <BotHeader
                  name={bot.name}
                  backTo={manageBotsPath(archived ? "archived" : undefined)}
                  backLabel={archived ? HOME.archived.back : STRUCTURE.back}
                  colour={orgColour}
                  greeting={greeting}
                  status={
                    <>
                      {/* TE1 UI audit (W2): in the shell, "Still learning" and the ring's "8 left
                        to do" say the same thing; the ring stays. Live and Paused still show. */}
                      {!(
                        shellOn &&
                        showChecklist &&
                        checklist &&
                        bot.status === ChatbotStatus.DRAFT
                      ) && <StatusPill bot={bot} />}
                      {/* FIX-14DEC 4 (P21, UI7): once it's live the header just says Live; what's
                        left is a suggestion on Home, not a "4 left to do" ring beside LIVE. */}
                      {showChecklist && checklist && bot.status !== ChatbotStatus.LIVE && (
                        <ChecklistPill checklist={checklist} onOpen={openItem} />
                      )}
                    </>
                  }
                  saving={
                    <>
                      <span
                        className="ally-small ally-home__saving ds-type-caption"
                        aria-live="polite"
                      >
                        {saveState === "saving"
                          ? HOME.saving.saving
                          : saveState === "failed"
                            ? HOME.saving.failed
                            : saveState === "saved"
                              ? HOME.saving.saved
                              : canEdit && bot.status !== "live"
                                ? HOME.saving.asYouGo
                                : ""}
                      </span>
                      {/* UX3 (U10): once it's on, changes are drafts until Publish changes: say so. */}
                      {!readOnly &&
                        !archived &&
                        bot.status === "live" &&
                        saveState !== "saving" && (
                          <LiveState
                            botId={bot.id}
                            canEdit={canEdit}
                            onEdit={field =>
                              // SV3-4 (E-29): the owner's safety rules live in Settings; the
                              // other judged texts in Edit.
                              field === "packRules" || field === "extraNever"
                                ? go("settings", undefined, "safety-rules")
                                : go("build")
                            }
                          />
                        )}
                    </>
                  }
                  banner={
                    archived ? (
                      <div className="ally-home__archived" role="status">
                        <p className="ds-type-body-compact text-ds-muted">
                          {fill(HOME.archived.banner, { date: day(bot.archivedAt!) })}
                        </p>
                        {access.manage && (
                          <Button
                            variant="secondary"
                            type="button"
                            disabled={restoring}
                            onClick={async () => {
                              if (await restore(bot)) {
                                void refetch();
                                void home.refetch();
                              }
                            }}
                          >
                            {HOME.archived.restore}
                          </Button>
                        )}
                      </div>
                    ) : null
                  }
                  sections={tabs}
                  tabLabels={shellOn ? STRUCTURE.shell.tabs : undefined}
                  current={section}
                  onGo={id => go(id)}
                  counts={{
                    unanswered: bot.stats.openUnanswered,
                    waiting: bot.waitingForPerson ?? 0,
                    unread: inboxCounts?.unread ?? 0,
                    live: inboxCounts?.people?.live ?? 0,
                  }}
                  actions={actions}
                />

                <div
                  className={`ally-home__body${shellOn ? " ally-home__body--shell" : " ally-home__body--no-left"}${
                    split ? " ally-home__body--split" : ""
                  }${pagePanel && docked ? " ally-home__body--panel" : ""}`}
                >
                  {shellOn && !split && menuNode}
                  <main
                    className="ally-home__main"
                    ref={mainRef}
                    data-testid={`section-${section}`}
                  >
                    {!split && !liveHome && overviewCard}
                    {split ? (
                      // One screen: the workspace (Copilot, preview, form) stays up for every page;
                      // another page opens in the form's place.
                      <WorkspaceSlotsContext.Provider
                        value={{
                          menu: menuNode,
                          parts: partsNode,
                          formOverride:
                            section === "build" ? undefined : (
                              <>
                                {!liveHome && overviewCard}
                                {render(section)}
                              </>
                            ),
                        }}
                      >
                        <WorkspaceShellContext.Provider value={shell}>
                          {render("build")}
                        </WorkspaceShellContext.Provider>
                      </WorkspaceSlotsContext.Provider>
                    ) : shellOn && section === "build" ? (
                      <WorkspaceShellContext.Provider value={shell}>
                        {render(section)}
                      </WorkspaceShellContext.Provider>
                    ) : (
                      render(section)
                    )}
                  </main>

                  {pagePanel && docked && (
                    <aside className="ally-home__panel" aria-label={panelLabel}>
                      {panelContent}
                    </aside>
                  )}
                </div>

                {pagePanel && !docked && (
                  <Sheet
                    label={panelLabel}
                    onClose={() => setPanel(null)}
                    side={phone && !shellOn ? "bottom" : "right"}
                    testId="home-sheet"
                  >
                    {panelContent}
                  </Sheet>
                )}

                <UndoToaster undo={undo} />
              </div>
            </UnsavedChangesContext.Provider>
          </ChatbotContext.Provider>
        </HomeSavesContext.Provider>
      </CopilotExamplesContext.Provider>
    </ReadOnlyContext.Provider>
  );
};

const noop = () => undefined;

const StatusPill: React.FC<{ bot: Chatbot }> = ({ bot }) =>
  bot.archivedAt ? (
    <span className="ally-badge ally-badge--muted ally-home__status">{HOME.archived.badge}</span>
  ) : (
    <span className={`ally-badge ally-home__status ally-home__status--${bot.status}`}>
      {STATUS_LABEL[bot.status]}
    </span>
  );
