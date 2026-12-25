import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useDispatch, useSelector } from "react-redux";

import {
  invalidateKnowledgeBook,
  useGetAssistantConfigQuery,
  useGetAssistantInterviewQuery,
  useGetAssistantWaitingChangesQuery,
  useGetBookSourcesQuery,
  useGetGoLiveChecklistQuery,
  useUndoAssistantChangeMutation,
} from "@api";
import { AssistantCopilotPanel } from "@components/assistant-copilot";
import { IV as INTERVIEW_COPY } from "@components/assistant-interview/copy";
import {
  KnowledgeBook,
  WORKING_POLL_MS,
  WorkingIndicator as BookWorkingIndicator,
  copilotRequestFor,
  isBusy,
  useKnowledgeBookEnabled,
} from "@components/knowledge-book";
import type { AskCopilot } from "@components/knowledge-book";
import { Button, Button as V2Button } from "@components/v2";
import type { RootState } from "@store";
import type { AssistantChangeHistoryRow, AssistantCopilotRequest, InterviewState } from "@types";

import { ChangeCentre } from "./ChangeCentre";
import { WS } from "./copy";
import { groupInfoOf, leverGroupOf, toLeverGroup } from "./formGroups";
import { Essential, WorkingIndicator } from "./FormStrip";
import { nextPanes, PANE_ORDER, wholePanes, type WorkspacePaneId } from "./panes";
import { ProgressStrip, STRIP_STEPS, type StripStepId } from "./ProgressStrip";
import { RegistryForm } from "./RegistryForm";
import { scrollToSection } from "./scrollToSection";
import {
  SECTION_SCREENS,
  WORKSPACE_SECTIONS,
  screenIdOf,
  sectionForGuideScreen,
  workspaceSection,
} from "./sections";
import { GO_LIVE_SCREEN, SetupNavigator, useWorkspaceLayout } from "./SetupNavigator";
import { useWorkspaceShell, useWorkspaceSlots } from "./shell";
import { useChangeFeed } from "./useChangeFeed";
import { useHiddenSections } from "./useHiddenSections";
import { WorkspacePanes } from "./WorkspacePanes";

import type { WorkspaceScreenId } from "./sections";

import "./workspace.css";

/** OX1 §1: the centre column shows the copilot (the default) or a section, edited by hand. */
export type CentreMode = "copilot" | "hand";

const PANES_KEY = "ally.goodBots.panes";
const DEFAULT_PANES: WorkspacePaneId[] = ["copilot", "test"];
const readPanes = (): WorkspacePaneId[] => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PANES_KEY) ?? "null") as unknown;
    const ids = Array.isArray(raw)
      ? PANE_ORDER.filter(id => (raw as unknown[]).includes(id))
      : DEFAULT_PANES;
    return ids.length ? wholePanes(ids) : DEFAULT_PANES;
  } catch {
    return DEFAULT_PANES;
  }
};
const writePanes = (ids: WorkspacePaneId[]) => {
  try {
    window.localStorage.setItem(PANES_KEY, JSON.stringify(ids));
  } catch {
    // no storage: the panes last until the page closes
  }
};
/** The phone's bottom tabs (TEXTS-OX1 N12). */
export type PhoneTab = "setup" | "copilot" | "test";
/** How long the change toast stays (story C7: "about ten seconds"). */
export const CHANGE_TOAST_MS = 10_000;

const navKey = (userId: string | number | undefined) => `ally.workspace.nav.${userId ?? "anon"}`;

/** Whether this person folded the navigator to icons last time, on this browser. */
export const readNavCollapsed = (key: string): boolean => {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};

const writeNavCollapsed = (key: string, collapsed: boolean) => {
  try {
    window.localStorage.setItem(key, collapsed ? "1" : "0");
  } catch {
    // no storage: the fold lasts until the page closes
  }
};

/**
 * The five essentials (story B3), as the server's interview state reports them. The list, its
 * order and its labels live only in ally-be `config/interview.config.ts` (book plan P5), so the
 * design sessions change them in one place; nothing here repeats them.
 */
export const essentialsFrom = (state: InterviewState | null | undefined): Essential[] =>
  (state?.essentials ?? []).map(e => ({ id: e.id, label: e.label, done: e.done }));

/** Split mode: the preview's share of the width, kept on this device. */
const PREVIEW_KEY = "ally.goodBots.previewWidth";
// FX15 F8: Preview and Copilot share the width about 40 : 60.
const PREVIEW_DEFAULT = 40;
const PREVIEW_MIN = 18;
const PREVIEW_MAX = 60;
const clampPreview = (pct: number): number =>
  Math.min(PREVIEW_MAX, Math.max(PREVIEW_MIN, Number.isFinite(pct) ? pct : PREVIEW_DEFAULT));
const FORM_KEY = "ally.goodBots.formWidth";
const FORM_DEFAULT = 36;
const FORM_MIN = 20;
const FORM_MAX = 70;
const clampForm = (pct: number): number =>
  Math.min(FORM_MAX, Math.max(FORM_MIN, Number.isFinite(pct) ? pct : FORM_DEFAULT));
const readFormPct = (): number => {
  try {
    const raw = window.localStorage.getItem(FORM_KEY);
    return raw === null ? FORM_DEFAULT : clampForm(Number(raw));
  } catch {
    return FORM_DEFAULT;
  }
};
const readPreviewPct = (): number => {
  try {
    const raw = window.localStorage.getItem(PREVIEW_KEY);
    return raw === null ? PREVIEW_DEFAULT : clampPreview(Number(raw));
  } catch {
    return PREVIEW_DEFAULT;
  }
};

/**
 * B7: whether "Resume interview" shows: the interview has started, has a next question (or is
 * finished but not closed), and this person may edit. Shared with the Create screen's header.
 */
export const canResumeInterview = (
  interview: InterviewState | null | undefined,
  canEdit: boolean,
): boolean =>
  Boolean(
    canEdit &&
    interview?.started &&
    (interview.next || interview.finished) &&
    interview.stage !== "done",
  );

/** The copilot's message that carries the interview on, at the next unanswered question. */
export const resumeInterviewRequest = (): AssistantCopilotRequest => ({
  id: `resume-${Date.now()}`,
  message: INTERVIEW_COPY.carryOn,
  context: { screen: "workspace" },
  interview: { resume: true },
});

/** The workspace never gets shorter than this, however small the window (it scrolls instead). */
export const WORKSPACE_MIN_HEIGHT = 480;
/** Room left under the workspace, so its bottom edge is not flush with the window's. */
export const WORKSPACE_BOTTOM_GAP = 16;

/**
 * The height that makes the workspace end at the bottom of what the page shows (P8: the panes
 * stopped two thirds down and the page scrolled). The panes are flex children of a `height: 100%`
 * chain that the surrounding pages do not complete, so the workspace measures itself inside the
 * area that scrolls (the app's main column, else the window): what is left below where it starts,
 * minus whatever the page puts under it (the home's bottom padding). Again on resize and when the
 * content above moves. Null until measured (and in jsdom, where there is no layout).
 */
export const useFillViewport = (ref: React.RefObject<HTMLElement>): number | null => {
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined" || !window.innerHeight) return undefined;
    const scroller = scrollingAncestor(el);
    const measure = () => {
      const box = el.getBoundingClientRect();
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const visible = scroller ? scroller.clientHeight : window.innerHeight;
      const scrolled = scroller ? scroller.scrollTop : window.scrollY;
      // Where the workspace starts within the scrolled content, and what the page puts under it.
      const start = box.top - top + scrolled;
      const next = Math.max(
        WORKSPACE_MIN_HEIGHT,
        Math.floor(visible - start - Math.max(spaceBelow(el, scroller), WORKSPACE_BOTTOM_GAP)),
      );
      setHeight(current => (current !== null && Math.abs(current - next) < 2 ? current : next));
    };
    measure();
    window.addEventListener("resize", measure);
    // A banner above (credits out) or the breadcrumb arriving moves the top.
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => measure());
    if (observer && scroller) observer.observe(scroller);
    // The page around it settling (a banner, the header loading) can move the top with no resize.
    if (observer && el.parentElement) observer.observe(el.parentElement);
    if (observer) observer.observe(document.documentElement);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [ref]);
  return height;
};

/**
 * What the page lays out under the workspace inside its scrolling area: each enclosing box's
 * bottom padding, border and margin, and anything after it in the flow. Not the enclosing boxes'
 * own heights, which stretch with the window and would make the measure chase itself.
 */
const spaceBelow = (el: HTMLElement, scroller: HTMLElement | null): number => {
  let total = 0;
  for (let node: HTMLElement | null = el; node && node !== scroller; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (node !== el) {
      total += parseFloat(style.paddingBottom) || 0;
      total += parseFloat(style.borderBottomWidth) || 0;
    }
    total += parseFloat(style.marginBottom) || 0;
    // Only what stacks under it: a row (a side nav beside the page) adds no height below.
    const parent = node.parentElement ? getComputedStyle(node.parentElement) : null;
    const stacked =
      !parent ||
      parent.display === "block" ||
      (parent.display.includes("flex") && parent.flexDirection.startsWith("column"));
    for (
      let next = stacked ? node.nextElementSibling : null;
      next;
      next = next.nextElementSibling
    ) {
      const position = getComputedStyle(next).position;
      if (position === "absolute" || position === "fixed") continue;
      total += (next as HTMLElement).offsetHeight || 0;
    }
    if (node.parentElement === document.body) break;
  }
  return total;
};

/** The nearest ancestor that scrolls vertically, or null for the window. */
const scrollingAncestor = (el: HTMLElement): HTMLElement | null => {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === "auto" || overflow === "scroll") return node;
  }
  return null;
};

/** How often the header asks about the knowledge book's sources while nothing is being read. */
export const BOOK_IDLE_POLL_MS = 15_000;

/**
 * The header's "Working" indicator with the knowledge book on: the book's own indicator (P3) with
 * its plain step names (reading, organising into chapters, getting it ready to answer) and the
 * "Ready" notice. It asks quickly while something is being read and slowly otherwise; the book on
 * the form shares the same cached read.
 */
const BookWorking: React.FC<{ chatbotId: string; onOpenSources: () => void }> = ({
  chatbotId,
  onOpenSources,
}) => {
  const [poll, setPoll] = useState(BOOK_IDLE_POLL_MS);
  const sources = useGetBookSourcesQuery(chatbotId, { pollingInterval: poll });
  const list = sources.data?.sources;
  const busy = isBusy(list);
  useEffect(() => setPoll(busy ? WORKING_POLL_MS : BOOK_IDLE_POLL_MS), [busy]);
  return (
    <div className="ally-ws__working" data-testid="workspace-book-working">
      <BookWorkingIndicator sources={list ?? []} onOpenSources={onOpenSources} />
    </div>
  );
};

/** The change toast: the same one after every change, whoever made it (story C7). */
const ChangeToast: React.FC<{
  row: AssistantChangeHistoryRow;
  canUndo: boolean;
  onUndo: () => void;
  onDone: () => void;
}> = ({ row, canUndo, onUndo, onDone }) => {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), CHANGE_TOAST_MS);
    return () => clearTimeout(timer);
  }, [row.id]);
  return (
    <div
      className="ally-toast ally-ws__toast"
      role="status"
      aria-live="polite"
      data-testid="change-toast"
    >
      {/* A summary in words already ends its sentence ("… Live now."). */}
      <span>{/[.!?]”?$/.test(row.summary) ? row.summary : `${row.summary}.`}</span>
      {canUndo && (
        <button
          type="button"
          onClick={() => {
            onUndo();
            onDone();
          }}
        >
          {WS.toast.undo}
        </button>
      )}
    </div>
  );
};

/**
 * The assistant workspace (book plan P6, reshaped by OX1 §1): the setup navigator on the left,
 * the centre (the saved copilot, or a section edited by hand) and the test on the right.
 *
 * - The navigator lists the form's eight groups (and Exact answers, in Knowledge) with their state
 *   marks, and folds to icons, per person.
 *   At 1280 it is a menu button; on a phone the shell is bottom tabs Setup · Copilot · Test.
 * - "Copilot | Edit by hand" in the centre's head; the copilot is the default. Edit by hand shows
 *   the section's own screen (`SECTION_SCREENS`) or its registry fields.
 * - One toast after every change, one History, and "Waiting to go live" with Apply all, from the
 *   header (`changeCentre`). A good bot's home has them as its History tab instead, so it turns
 *   them off.
 * - The Setup navigator belongs to editing by hand: the copilot's own screen has none.
 * - The "Working" indicator sits in the header; "Catch me up" is in the copilot.
 */
export const AssistantWorkspace: React.FC<{
  chatbotId: string;
  canEdit: boolean;
  live: boolean;
  /** The test pane (DraftTestPane), built by the caller. */
  testPane: React.ReactNode;
  /**
   * The knowledge section's slot without the knowledge book (today's sources list). With the book
   * on for this assistant the workspace shows the book there instead (P3).
   */
  knowledge?: React.ReactNode;
  /** "Before you go live", shown in Safety and privacy until the assistant is live. */
  goLive?: React.ReactNode;
  /** How many things are left to add (story B5). */
  todoCount: number;
  /** Kept for callers; the essentials now come from the server's interview state (P5). */
  hasSources: boolean;
  /** "Try it": hand a question to the test pane. */
  askTest: (question: string) => boolean;
  /** The working copy and preview read their values again. */
  onConfigChanged: () => void;
  /** Book plan P5: a first message for the copilot pane (a template's "make it yours"). */
  initialRequest?: AssistantCopilotRequest | null;
  /** The Copilot's first words, drawn at the top of its conversation (a template's welcome). */
  copilotWelcome?: React.ReactNode;
  /** Set up with forms: open with the form pane shown (the setup tab on a phone). */
  startOnForm?: boolean;
  /**
   * The header's History and "Waiting to go live" buttons. On the Create screen they are the only
   * way to either; on a good bot's home they are the History tab, so it passes false.
   */
  changeCentre?: boolean;
}> = ({
  chatbotId,
  canEdit,
  live,
  testPane,
  knowledge,
  goLive,
  askTest,
  onConfigChanged,
  initialRequest = null,
  copilotWelcome,
  startOnForm = false,
  changeCentre = true,
}) => {
  const userId = useSelector((state: RootState) => state.user?.user?.id) as
    | string
    | number
    | undefined;
  const foldKey = navKey(userId);
  const layout = useWorkspaceLayout();
  const [mode, setMode] = useState<CentreMode>(startOnForm ? "hand" : "copilot");
  const [panesOpen, setPanesOpen] = useState<WorkspacePaneId[]>(readPanes);
  /** Show a pane (in its place, left to right); hide one unless it is the last open. */
  const setPane = useCallback((id: WorkspacePaneId, show: boolean) => {
    setPanesOpen(open => {
      const next = nextPanes(open, id, show);
      if (next === open || !next.length) return open;
      writePanes(next);
      return next;
    });
  }, []);
  // Asking for the form (a section, Before you go live) or the copilot opens its pane.
  useEffect(() => {
    setPane(mode === "hand" ? "form" : "copilot", true);
  }, [mode, setPane]);
  // TE1 UI: on a good bot's page the page's menu chooses the section and the header the panel.
  const shell = useWorkspaceShell();
  const slots = useWorkspaceSlots();
  // Split mode: how much of the width the preview takes, set by dragging the line beside it.
  const [previewPct, setPreviewPct] = useState<number>(readPreviewPct);
  const [formPct, setFormPct] = useState<number>(readFormPct);
  const saveForm = (pct: number) => {
    try {
      window.localStorage.setItem(FORM_KEY, String(pct));
    } catch {
      // Private mode: it holds for this visit only.
    }
  };
  const splitBody = useRef<HTMLDivElement>(null);
  // Split mode: the form's sections list is an overlay that comes and goes, not a fixed column.
  const [tocOpen, setTocOpen] = useState(false);
  // Leaving closes it after a beat, so a cursor crossing the edge does not lose the list.
  const tocTimer = useRef<ReturnType<typeof setTimeout>>();
  const tocHold = (open: boolean) => {
    clearTimeout(tocTimer.current);
    if (open) setTocOpen(true);
    else tocTimer.current = setTimeout(() => setTocOpen(false), 350);
  };
  const savePreview = (pct: number) => {
    try {
      window.localStorage.setItem(PREVIEW_KEY, String(pct));
    } catch {
      // Private mode: it holds for this visit only.
    }
  };
  const [ownSection, setSection] = useState<WorkspaceScreenId>("about");
  const section: WorkspaceScreenId = shell ? shell.screen : ownSection;
  const [collapsed, setCollapsed] = useState(() => readNavCollapsed(foldKey));
  const [menuOpen, setMenuOpen] = useState(false);
  const [phoneTab, setPhoneTab] = useState<PhoneTab>(startOnForm ? "setup" : "copilot");
  const [focus, setFocus] = useState<{ field: string; n: number } | null>(null);
  const [drawer, setDrawer] = useState<"history" | "waiting" | null>(null);
  const [toasted, setToasted] = useState<string | null>(null);
  const [noteDismissed, setNoteDismissed] = useState<string | null>(null);
  const [copilotRequest, setCopilotRequest] = useState<AssistantCopilotRequest | null>(
    initialRequest,
  );
  useEffect(() => {
    if (initialRequest) setCopilotRequest(initialRequest);
  }, [initialRequest]);
  const interviewQuery = useGetAssistantInterviewQuery(chatbotId);
  const interview = interviewQuery.data?.state ?? null;
  const checklist = useGetGoLiveChecklistQuery(chatbotId);
  const book = useKnowledgeBookEnabled(chatbotId);
  const dispatch = useDispatch();
  const root = useRef<HTMLDivElement>(null);
  const height = useFillViewport(root);
  /** The knowledge book reads again: a change made elsewhere (the copilot, Undo, a teammate). */
  const refreshBook = useCallback(() => {
    dispatch(invalidateKnowledgeBook(chatbotId));
  }, [dispatch, chatbotId]);

  const config = useGetAssistantConfigQuery(chatbotId);
  const waiting = useGetAssistantWaitingChangesQuery(chatbotId, { skip: !live || !changeCentre });
  const feed = useChangeFeed(chatbotId);
  const [undo] = useUndoAssistantChangeMutation();

  const refresh = useCallback(() => {
    void config.refetch();
    void feed.refetch();
    void interviewQuery.refetch();
    if (live && changeCentre) void waiting.refetch();
    // The copilot's knowledge tools (K10) and a knowledge Undo change the book too.
    refreshBook();
    onConfigChanged();
  }, [config, feed, interviewQuery, live, changeCentre, waiting, onConfigChanged, refreshBook]);

  const fold = (next: boolean) => {
    setCollapsed(next);
    writeNavCollapsed(foldKey, next);
  };

  const showCopilot = useCallback(() => {
    setMode("copilot");
    setPane("copilot", true);
    setPhoneTab("copilot");
    shell?.setPanel("copilot");
  }, [shell, setPane]);

  /**
   * Open a section by hand; with a field, put focus on it; "goLive" or a group scrolls to it. An
   * older section or group name (Profile, Skills, Safety, Settings, personality …) opens the group
   * that now holds it (`screenIdOf`), so a caller written before the eight groups still lands.
   */
  const openSection = useCallback(
    (id: string, target?: string | null) => {
      if (shell) {
        // The page records the section in the address; the effect below scrolls once it is drawn.
        shell.openScreen(screenIdOf(id) ?? "about", target ?? null);
        return;
      }
      setSection(screenIdOf(id) ?? "about");
      setMode("hand");
      setPane("form", true);
      setPhoneTab("setup");
      setMenuOpen(false);
      // A group (by today's name or an older one) or the go-live items; anything else is a field.
      const anchor = target === "goLive" ? target : toLeverGroup(target);
      if (anchor) {
        requestAnimationFrame(() =>
          scrollToSection(document.getElementById(`ws-section-${anchor}`)),
        );
      } else if (target) {
        setFocus({ field: target, n: Date.now() });
      }
    },
    [setPane, shell],
  );

  // In the page shell, the workspace carries the panel while it is drawn.
  const attach = shell?.attach;
  useEffect(() => attach?.(), [attach]);

  // In the page shell, a text box grows with its words, so instructions are never cut off. CSS
  // does it where the browser can (`field-sizing`); elsewhere this sizes each box as it is typed
  // in and when the section is drawn.
  const shellMain = useRef<HTMLDivElement>(null);
  const shellScreen = shell?.screen ?? null;
  useEffect(() => {
    const main = shellMain.current;
    if (!main || (typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content"))) {
      return undefined;
    }
    const grow = (box: HTMLTextAreaElement) => {
      box.style.height = "auto";
      box.style.height = `${box.scrollHeight + 2}px`;
    };
    const onInput = (event: Event) => {
      if (event.target instanceof HTMLTextAreaElement) grow(event.target);
    };
    const frame = requestAnimationFrame(() => main.querySelectorAll("textarea").forEach(grow));
    main.addEventListener("input", onInput);
    return () => {
      cancelAnimationFrame(frame);
      main.removeEventListener("input", onInput);
    };
  }, [shellScreen]);

  // Split screen: every section is on the page, so choosing one scrolls to it.
  const splitShell = Boolean(shell?.split);
  const splitJump = shell?.target ?? null;
  useEffect(() => {
    if (!splitShell || !shellScreen || splitJump) return undefined;
    const frame = requestAnimationFrame(() =>
      scrollToSection(document.getElementById(`ws-sec-${shellScreen}`)),
    );
    return () => cancelAnimationFrame(frame);
  }, [splitShell, shellScreen, splitJump]);

  // In the page shell: a target that came with the section (the menu's Go live, a field the
  // copilot named) is scrolled to, or focused, once the section is drawn.
  const shellTarget = shell?.target ?? null;
  useEffect(() => {
    if (!shellTarget) return undefined;
    const anchor = shellTarget === "goLive" ? shellTarget : toLeverGroup(shellTarget);
    if (!anchor) {
      setFocus({ field: shellTarget, n: Date.now() });
      return undefined;
    }
    const frame = requestAnimationFrame(() =>
      scrollToSection(document.getElementById(`ws-section-${anchor}`)),
    );
    return () => cancelAnimationFrame(frame);
  }, [shellTarget, shellScreen]);

  /** A step on the progress strip: its section in the form, or the test pane. */
  const jumpTo = (id: StripStepId) => {
    const step = STRIP_STEPS[id];
    if (step.section === "test") {
      setPhoneTab("test");
      document.querySelector(".ally-ws__testcol")?.scrollIntoView?.({ block: "nearest" });
      return;
    }
    openSection(step.section, step.target ?? null);
  };

  // The knowledge book's passage actions open the copilot with the passage attached (K4, P4 C2).
  // Gaps "Ask the copilot instead": a plain message; the copilot proposes, Approve applies.
  const askCopilotText = useCallback(
    (message: string) => {
      showCopilot();
      setCopilotRequest({ id: `ws:${Date.now()}`, message, context: { screen: "workspace" } });
    },
    [showCopilot],
  );

  const askCopilot: AskCopilot = useCallback(
    (chunk, ask) => {
      showCopilot();
      setCopilotRequest(copilotRequestFor(chunk, ask));
    },
    [showCopilot],
  );
  // With the book on: the book. Without: the caller's slot. Not known yet: nothing, so the old
  // list never flashes before the book.
  const knowledgeSlot = book.enabled ? (
    <KnowledgeBook
      botId={chatbotId}
      canEdit={canEdit}
      onAskCopilot={canEdit ? askCopilot : undefined}
    />
  ) : book.loading ? null : (
    knowledge
  );

  const newest = feed.fresh[0];
  // A knowledge change that arrives from elsewhere (an upload finishing, a teammate, the copilot)
  // makes the book and the header's Working indicator read again at once, instead of at the next
  // slow poll: a job that starts and finishes between two polls was otherwise never seen (P8).
  const newestKnowledge = feed.fresh.find(r => r.area === "knowledge")?.id;
  useEffect(() => {
    if (newestKnowledge) refreshBook();
  }, [newestKnowledge, refreshBook]);
  const settingRows = feed.fresh.filter(r => r.area === "setting" && r.field);

  // B7: the interview continues in the copilot pane, at the next unanswered or skipped question.
  const canResume = canResumeInterview(interview, canEdit);
  const resumeInterview = () => {
    showCopilot();
    setCopilotRequest(resumeInterviewRequest());
  };
  const waitingCount = waiting.data?.length ?? 0;
  const previewNote = settingRows[0] && settingRows[0].id !== noteDismissed ? settingRows[0] : null;

  const copilot = (
    <AssistantCopilotPanel
      chatbotId={chatbotId}
      context={{ screen: "workspace" }}
      welcome={copilotWelcome}
      request={copilotRequest}
      onTryIt={question => {
        if (askTest(question) && layout === "phone") setPhoneTab("test");
        shell?.setPanel("try");
      }}
      // "Before you go live": the list sits in Safety and privacy and links to each item left
      // (RX1 E3).
      onOpenStep={() => openSection(GO_LIVE_SCREEN, "goLive")}
      // RX1 C6: "Open Safety" under a refusal, and the screen the copilot opened for the person.
      // Build in minutes (25 Dec): "go_live" lands on the go-live items, not the top of Safety.
      canOpenScreen={screen => screen === "go_live" || Boolean(sectionForGuideScreen(screen))}
      onOpenScreen={screen => {
        if (screen === "go_live") {
          openSection(GO_LIVE_SCREEN, "goLive");
          return;
        }
        const target = sectionForGuideScreen(screen);
        if (target) openSection(target);
      }}
      // FIX-14DEC (UI10): a change card links to its setting, in the group that holds it; a
      // setup answer to Your answers.
      onOpenSetting={name => {
        if (name === "answers") return openSection("answers");
        const field = config.data?.fields.find(f => f.name === name);
        openSection(field ? leverGroupOf(field) : "about", field ? name : null);
      }}
      onConfigChanged={refresh}
      // Good Bots phase 2: at zero credits the copilot says what still works; the form opens.
      // In the page shell the section is always open beside it.
      onCreditsOut={shell ? undefined : () => openSection(section)}
    />
  );

  // Good Bots phase 2: a group's name and its question, as the settings carry them.
  const groupInfo = groupInfoOf(config.data);
  // A section with nothing to show in this good bot is left out of the navigator.
  const hiddenSections = useHiddenSections(chatbotId, { canEdit, goLiveShown: Boolean(goLive) });
  // One section's screen. The page shows one at a time; the split screen stacks them all.
  const sectionView = (sid: WorkspaceScreenId, stacked = false) => {
    const Screen = SECTION_SCREENS[sid];
    const spec = workspaceSection(sid);
    const group = groupInfo.find(g => g.id === sid);
    const title = group?.label ?? WS.nav.sections[sid];
    const lead = group?.question ?? WS.nav.leads[sid];
    return (
      <div
        className="ally-ws__hand"
        data-testid={stacked ? undefined : "edit-by-hand"}
        data-section={sid}
      >
        {/* A section's own screen carries its own heading, Add button and lead line. */}
        {!Screen && (
          <div className="ally-ws__hand-head">
            <h2 className="ally-ws__hand-title">{title}</h2>
            {lead && <p className="ally-ws__hand-lead">{lead}</p>}
          </div>
        )}
        {Screen ? (
          <Screen
            lead={lead}
            chatbotId={chatbotId}
            canEdit={canEdit}
            live={live}
            askTest={askTest}
            onAskCopilot={canEdit ? askCopilotText : undefined}
            openScreen={id => openSection(id)}
          />
        ) : spec ? (
          <RegistryForm
            chatbotId={chatbotId}
            canEdit={canEdit}
            groups={spec.groups}
            fields={spec.fields}
            omit={spec.omit}
            knowledge={sid === "knowledge" ? knowledgeSlot : undefined}
            goLive={sid === "safety_privacy" ? goLive : undefined}
            focus={focus}
            openGroup={id => openSection(id)}
          />
        ) : (
          <p className="ally-ws__hint">{WS.nav.empty}</p>
        )}
      </div>
    );
  };
  const handView = sectionView(section);
  // The split screen: every section in one long scroll, in the menu's order. The menu only jumps.
  const longIds: WorkspaceScreenId[] = [
    ...WORKSPACE_SECTIONS.map(x => x.id).filter(id => !hiddenSections.includes(id)),
    ...(section === "gaps" ? (["gaps"] as WorkspaceScreenId[]) : []),
  ];
  const longView = (
    <div className="ally-ws__long" data-testid="edit-by-hand">
      {longIds.map(sid => (
        <section key={sid} id={`ws-sec-${sid}`} className="ally-ws__long-part" data-section={sid}>
          {sectionView(sid, true)}
        </section>
      ))}
    </div>
  );

  const modeSwitch = (
    <div className="ally-ws__mode" role="radiogroup" aria-label={WS.mode.label}>
      {(["copilot", "hand"] as CentreMode[]).map(m => (
        <Button
          key={m}
          variant="bare"
          type="button"
          role="radio"
          aria-checked={mode === m}
          className="ally-ws__mode-option"
          onClick={() => setMode(m)}
          data-testid={`mode-${m}`}
        >
          {WS.mode[m]}
        </Button>
      ))}
    </div>
  );

  const testColumn = (
    <div className="ally-ws__test">
      {/* Split screen: what changed is told in the Copilot chat, not above the preview. */}
      {previewNote && !shell?.split && (
        <p className="ally-ws__note" role="status" data-testid="preview-note">
          {/* RX1 E5: a sentence in sentence case, with a small accent mark; a badge set it in capitals. */}
          <span className="ally-ws__note-mark" aria-hidden="true" />
          <span className="ally-ws__note-text">{WS.preview.changed(previewNote.summary)}</span>
          <Button
            variant="bare"
            type="button"
            className="ally-ws__note-close"
            aria-label={WS.preview.dismiss}
            onClick={() => setNoteDismissed(previewNote.id)}
          >
            ×
          </Button>
        </p>
      )}
      {testPane}
    </div>
  );

  const navigator = (inMenu: boolean) => (
    <SetupNavigator
      chatbotId={chatbotId}
      current={mode === "hand" || layout === "phone" ? section : null}
      onSelect={id => openSection(id)}
      collapsed={inMenu ? false : collapsed}
      onCollapse={inMenu ? undefined : fold}
      groups={groupInfo}
      hidden={hiddenSections}
    />
  );

  const phone = layout === "phone";
  // The Setup navigator is for editing by hand: in the menu layout its button and menu come with
  // Edit by hand, and the wide layout keeps it in the Form pane.
  const setupShown = mode === "hand";
  const body = phone ? (
    <div className="ally-ws__phone">
      <div
        className="ally-ws__phone-panel"
        role="tabpanel"
        id="ws-phone-panel"
        aria-label={WS.nav.tabs[phoneTab]}
      >
        {phoneTab === "setup" && (
          <div className="ally-ws__phone-setup">
            {navigator(true)}
            {mode === "hand" && handView}
          </div>
        )}
        {phoneTab === "copilot" && (
          <section className="ally-ws__col ally-ws__col--copilot">{copilot}</section>
        )}
        {phoneTab === "test" && testColumn}
      </div>
      <div className="ally-ws__bottom-tabs" role="tablist" aria-label={WS.nav.tabsLabel}>
        {(["setup", "copilot", "test"] as PhoneTab[]).map(t => (
          <Button
            key={t}
            variant="bare"
            type="button"
            role="tab"
            aria-selected={phoneTab === t}
            aria-controls="ws-phone-panel"
            className="ally-ws__bottom-tab"
            onClick={() => setPhoneTab(t)}
            data-testid={`tab-${t}`}
          >
            {WS.nav.tabs[t]}
          </Button>
        ))}
      </div>
    </div>
  ) : layout === "full" ? (
    <WorkspacePanes
      label={WS.panes.toggles}
      storageKey="ally.goodBots.paneWidths"
      open={panesOpen}
      defaultWeights={{ copilot: 1.2, form: 1.3, test: 1 }}
      panes={[
        {
          id: "copilot",
          label: WS.panes.copilot,
          content: <section className="ally-ws__col ally-ws__col--copilot">{copilot}</section>,
        },
        {
          id: "form",
          label: WS.panes.form,
          content: (
            <div
              className={`ally-ws__formpane${collapsed ? " ally-ws__formpane--folded" : ""}`}
              data-testid="form-pane"
            >
              <div className="ally-ws__navcol">{navigator(false)}</div>
              {handView}
            </div>
          ),
        },
        { id: "test", label: WS.panes.test, content: testColumn },
      ]}
    />
  ) : (
    <div
      className={`ally-ws__grid ally-ws__grid--menu${collapsed ? " ally-ws__grid--folded" : ""}`}
    >
      {setupShown && menuOpen && (
        <div className="ally-ws__menu" data-testid="setup-menu">
          {navigator(true)}
        </div>
      )}
      <section
        className="ally-ws__main"
        aria-label={mode === "copilot" ? WS.mode.copilot : WS.mode.hand}
      >
        <div className="ally-ws__main-head">{modeSwitch}</div>
        <div className="ally-ws__main-body">
          {/* The copilot stays mounted while editing by hand, so its conversation is kept. */}
          <div className="ally-ws__col ally-ws__col--copilot" hidden={mode !== "copilot"}>
            {copilot}
          </div>
          {mode === "hand" && handView}
        </div>
      </section>
      <section className="ally-ws__testcol" aria-label={WS.panes.test}>
        {testColumn}
      </section>
    </div>
  );

  const toast = newest && newest.id !== toasted && (
    <ChangeToast
      row={newest}
      canUndo={canEdit && newest.action === "undo"}
      onUndo={() =>
        void undo({ chatbotId, eventId: newest.id })
          .unwrap()
          .then(refresh)
          .catch(() => undefined)
      }
      onDone={() => setToasted(newest.id)}
    />
  );

  // History and Waiting to go live, over the section (the Create screen's header opens them).
  const changeDrawer = (
    open: "history" | "waiting" | null,
    setOpen: (next: "history" | "waiting" | null) => void,
  ) =>
    open && (
      <aside
        className="ally-ws__drawer"
        aria-label={open === "waiting" ? WS.waiting.title : WS.history.title}
        data-testid="workspace-drawer"
      >
        <div className="ally-ws__drawer-head">
          <h2 className="ally-heading ally-ws__drawer-title">
            {open === "waiting" ? WS.waiting.title : WS.history.title}
          </h2>
          <V2Button variant="ghost" onClick={() => setOpen(null)}>
            {WS.head.close}
          </V2Button>
        </div>
        <ChangeCentre
          chatbotId={chatbotId}
          canEdit={canEdit}
          live={live}
          initial={open}
          tab={open}
          onTab={setOpen}
          onChanged={refresh}
        />
      </aside>
    );

  const emergency = interview?.emergency && (
    <p className="ally-ws__banner" role="status" data-testid="interview-emergency">
      {interview.unlockReason === "credits"
        ? INTERVIEW_COPY.creditsOut
        : INTERVIEW_COPY.aiDownBanner}{" "}
      {interview.unlockReason !== "credits" && canResume && (
        <button type="button" className="ally-link" onClick={resumeInterview}>
          {INTERVIEW_COPY.tryAgain}
        </button>
      )}
    </p>
  );

  if (shell) {
    // TE1 UI: one section, full height, and one side panel (Try it or the Copilot) that the
    // header opens. Both stay mounted while closed, so neither conversation is lost.
    const panel = shell.panel;
    const place = shell.phone ? "sheet" : shell.docked ? "docked" : "over";
    const panelTitle = panel === "try" ? WS.shell.tryIt : WS.panes.copilot;
    // What is being read and the way back to the interview sit over the section.
    const sectionContent = (
      <>
        {/* What is being read and the way back to the interview sit over the section. */}
        <div className="ally-ws__shell-status">
          {book.enabled ? (
            <BookWorking
              chatbotId={chatbotId}
              onOpenSources={() => openSection("knowledge", "knowledge")}
            />
          ) : (
            <WorkingIndicator chatbotId={chatbotId} />
          )}
          {canResume && !shell.resumeInHeader && !shell.split && (
            <V2Button variant="secondary" onClick={resumeInterview} data-testid="resume-interview">
              {INTERVIEW_COPY.resume}
            </V2Button>
          )}
        </div>
        {emergency}
        {shell.split ? longView : handView}
      </>
    );
    if (shell.split) {
      // The preview (Try it) on the left, the Copilot on the right, and the form (the page's menu
      // and the section) between them only when asked for. The line beside the preview drags to
      // change how the width is shared. Both panels stay mounted, so neither conversation is lost.
      return (
        <div
          ref={root}
          className="ally-v2 ally-gb ally-ws ally-ws--builder ally-ws--shell ally-ws--split"
          data-testid="assistant-workspace"
          data-layout="shell"
          data-split={shell.form ? (shell.copilot === false ? "form-only" : "form") : "chat"}
          aria-label={WS.region}
          role="region"
          style={height ? { height } : undefined}
        >
          <div
            ref={splitBody}
            className="ally-ws__body ally-ws__body--shell ally-ws__body--split"
            style={
              {
                "--ws-preview": `${previewPct}%`,
                "--ws-form": `${formPct}%`,
              } as React.CSSProperties
            }
          >
            {slots?.parts && (
              <div
                className="ally-ws__col-split ally-ws__col-split--parts"
                data-testid="workspace-parts"
              >
                {slots.parts}
              </div>
            )}
            <aside
              className="ally-ws__col-split ally-ws__col-split--preview"
              aria-label={WS.shell.preview}
              data-testid="workspace-preview"
            >
              <div className="ally-ws__side-head">
                <h2 className="ally-ws__side-title">{WS.shell.preview}</h2>
                <span className="ally-ws__side-hint">{WS.shell.hints.preview}</span>
              </div>
              <div className="ally-ws__side-body">{testColumn}</div>
            </aside>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={WS.shell.resize}
              aria-valuemin={PREVIEW_MIN}
              aria-valuemax={PREVIEW_MAX}
              aria-valuenow={Math.round(previewPct)}
              tabIndex={0}
              className="ally-ws__split-handle"
              data-testid="split-handle"
              onPointerDown={event => event.currentTarget.setPointerCapture?.(event.pointerId)}
              onPointerMove={event => {
                if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
                const box = splitBody.current?.getBoundingClientRect();
                if (!box?.width) return;
                setPreviewPct(clampPreview(((event.clientX - box.left) / box.width) * 100));
              }}
              onPointerUp={event => {
                event.currentTarget.releasePointerCapture?.(event.pointerId);
                savePreview(previewPct);
              }}
              onDoubleClick={() => {
                setPreviewPct(PREVIEW_DEFAULT);
                savePreview(PREVIEW_DEFAULT);
              }}
              onKeyDown={event => {
                const step = event.shiftKey ? 5 : 2;
                const next =
                  event.key === "ArrowLeft"
                    ? previewPct - step
                    : event.key === "ArrowRight"
                      ? previewPct + step
                      : event.key === "Home"
                        ? PREVIEW_MIN
                        : event.key === "End"
                          ? PREVIEW_MAX
                          : null;
                if (next === null) return;
                event.preventDefault();
                setPreviewPct(clampPreview(next));
                savePreview(clampPreview(next));
              }}
            />
            <div className="ally-ws__split-form" hidden={!shell.form} data-testid="workspace-form">
              <div className="ally-ws__side-head">
                <h2 className="ally-ws__side-title">{WS.shell.form}</h2>
                <span className="ally-ws__side-hint">{WS.shell.hints.form}</span>
                <div
                  className="ally-ws__toc"
                  onMouseEnter={() => tocHold(true)}
                  onMouseLeave={() => tocHold(false)}
                  onKeyDown={event => {
                    if (event.key === "Escape") setTocOpen(false);
                  }}
                >
                  <V2Button
                    variant="bare"
                    className="ally-ws__toc-btn"
                    aria-label={WS.shell.sections}
                    aria-expanded={tocOpen}
                    data-testid="form-sections"
                    onClick={() => tocHold(true)}
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                      <path
                        d="M4 6h16M4 12h10M4 18h16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </V2Button>
                  {tocOpen && (
                    <div className="ally-ws__toc-pop" onClick={() => setTocOpen(false)}>
                      {shell.menu ?? slots?.menu}
                    </div>
                  )}
                </div>
              </div>
              <div ref={shellMain} className="ally-ws__shell-main" data-testid="workspace-section">
                {slots?.formOverride ?? sectionContent}
              </div>
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={WS.shell.resizeForm}
              aria-valuemin={FORM_MIN}
              aria-valuemax={FORM_MAX}
              aria-valuenow={Math.round(formPct)}
              tabIndex={0}
              hidden={!shell.form || shell.copilot === false}
              className="ally-ws__split-handle"
              data-testid="split-handle-form"
              onPointerDown={event => event.currentTarget.setPointerCapture?.(event.pointerId)}
              onPointerMove={event => {
                if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) return;
                const box = splitBody.current?.getBoundingClientRect();
                if (!box?.width) return;
                setFormPct(clampForm(((event.clientX - box.left) / box.width) * 100 - previewPct));
              }}
              onPointerUp={event => {
                event.currentTarget.releasePointerCapture?.(event.pointerId);
                saveForm(formPct);
              }}
              onDoubleClick={() => {
                setFormPct(FORM_DEFAULT);
                saveForm(FORM_DEFAULT);
              }}
              onKeyDown={event => {
                const step = event.shiftKey ? 5 : 2;
                const next =
                  event.key === "ArrowLeft"
                    ? formPct - step
                    : event.key === "ArrowRight"
                      ? formPct + step
                      : null;
                if (next === null) return;
                event.preventDefault();
                setFormPct(clampForm(next));
                saveForm(clampForm(next));
              }}
            />
            <aside
              className="ally-ws__col-split ally-ws__col-split--chat"
              hidden={shell.copilot === false}
              aria-label={WS.panes.copilot}
              data-testid="workspace-copilot"
            >
              <div className="ally-ws__side-head">
                {/* History is in the page header; one button for it, not two. */}
                <h2 className="ally-ws__side-title">{WS.panes.copilot}</h2>
                <span className="ally-ws__side-hint">{WS.shell.hints.copilot}</span>
              </div>
              <div className="ally-ws__side-body ally-ws__col--copilot">{copilot}</div>
            </aside>
            {changeCentre && shell.changes && changeDrawer(shell.changes.open, shell.changes.set)}
          </div>
          {toast}
        </div>
      );
    }
    return (
      <div
        ref={root}
        className={`ally-v2 ally-gb ally-ws ally-ws--builder ally-ws--shell${
          shell.phone ? " ally-ws--shell-phone" : ""
        }`}
        data-testid="assistant-workspace"
        data-layout="shell"
        data-panel={panel ?? "none"}
        aria-label={WS.region}
        role="region"
        style={height && !shell.phone ? { height } : undefined}
      >
        <div className="ally-ws__body ally-ws__body--shell">
          <div ref={shellMain} className="ally-ws__shell-main" data-testid="workspace-section">
            {sectionContent}
          </div>
          {panel && place === "over" && (
            <div
              className="ally-ws__side-scrim"
              aria-hidden="true"
              onClick={() => shell.setPanel(null)}
            />
          )}
          <aside
            className={`ally-ws__side ally-ws__side--${place}`}
            hidden={!panel}
            aria-label={panelTitle}
            data-testid="workspace-side"
            onKeyDown={event => {
              if (event.key === "Escape" && place !== "docked") shell.setPanel(null);
            }}
          >
            <div className="ally-ws__side-head">
              <h2 className="ally-ws__side-title">{panelTitle}</h2>
              {panel === "copilot" && shell.openHistory && (
                <V2Button variant="ghost" onClick={shell.openHistory} data-testid="side-history">
                  {WS.head.history}
                </V2Button>
              )}
              <Button
                variant="bare"
                type="button"
                className="ally-ws__side-close"
                aria-label={WS.head.close}
                title={WS.head.close}
                onClick={() => shell.setPanel(null)}
                data-testid="side-close"
              >
                <span aria-hidden="true">×</span>
              </Button>
            </div>
            <div className="ally-ws__side-body ally-ws__col--copilot" hidden={panel !== "copilot"}>
              {copilot}
            </div>
            <div className="ally-ws__side-body" hidden={panel !== "try"}>
              {testColumn}
            </div>
          </aside>
          {changeCentre && shell.changes && changeDrawer(shell.changes.open, shell.changes.set)}
        </div>
        {toast}
      </div>
    );
  }

  return (
    <div
      ref={root}
      className="ally-v2 ally-gb ally-ws ally-ws--builder"
      data-testid="assistant-workspace"
      data-layout={layout}
      aria-label={WS.region}
      role="region"
      style={height ? { height } : undefined}
    >
      <header className="ally-ws__head">
        {layout === "menu" && setupShown && (
          <Button
            variant="bare"
            type="button"
            className="ally-ws__menu-button"
            aria-label={WS.nav.menu}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(o => !o)}
            data-testid="open-setup-menu"
          >
            <span aria-hidden="true">☰</span>
            <span>{WS.nav.label}</span>
          </Button>
        )}
        {book.enabled ? (
          <BookWorking
            chatbotId={chatbotId}
            onOpenSources={() => openSection("knowledge", "knowledge")}
          />
        ) : (
          <WorkingIndicator chatbotId={chatbotId} />
        )}
        {canResume && (
          <V2Button variant="secondary" onClick={resumeInterview} data-testid="resume-interview">
            {INTERVIEW_COPY.resume}
          </V2Button>
        )}
        {layout === "full" && (
          <div className="ally-ws__pane-toggles" role="group" aria-label={WS.panes.toggles}>
            {PANE_ORDER.map(id => {
              const open = panesOpen.includes(id);
              const label = WS.panes[id];
              return (
                <V2Button
                  key={id}
                  variant="ghost"
                  aria-pressed={open}
                  // At least one pane always stays open.
                  disabled={open && panesOpen.length === 1}
                  title={WS.panes.toggleHint(label, open)}
                  onClick={() => {
                    setPane(id, !open);
                    if (!open && id === "form") setMode("hand");
                    if (!open && id === "copilot") setMode("copilot");
                  }}
                  data-testid={`pane-${id}`}
                >
                  {label}
                </V2Button>
              );
            })}
          </div>
        )}
        {changeCentre && (
          <div className="ally-ws__head-actions">
            {live && (
              <V2Button
                variant="secondary"
                aria-pressed={drawer === "waiting"}
                onClick={() => setDrawer(d => (d === "waiting" ? null : "waiting"))}
                data-testid="open-waiting"
              >
                {WS.head.waiting(waitingCount)}
              </V2Button>
            )}
            <V2Button
              variant="ghost"
              aria-pressed={drawer === "history"}
              onClick={() => setDrawer(d => (d === "history" ? null : "history"))}
              data-testid="open-history"
            >
              {WS.head.history}
            </V2Button>
          </div>
        )}
      </header>

      <ProgressStrip chatbotId={chatbotId} live={live} checklist={checklist.data} onJump={jumpTo} />

      {emergency}

      <div className="ally-ws__body">
        {body}
        {changeCentre && changeDrawer(drawer, setDrawer)}
      </div>

      {toast}
    </div>
  );
};
