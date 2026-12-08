import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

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
import { Button } from "@components/v2";
import type { RootState } from "@store";
import type { AssistantChangeHistoryRow, AssistantCopilotRequest, InterviewState } from "@types";

import { ChangeCentre } from "./ChangeCentre";
import { WS } from "./copy";
import { Essential, FormStrip, StripChip, WorkingIndicator } from "./FormStrip";
import { RegistryForm } from "./RegistryForm";
import { useChangeFeed } from "./useChangeFeed";
import { WorkspacePanes, useWorkspaceWide } from "./WorkspacePanes";

import "./workspace.css";

export type PaneId = "form" | "copilot" | "test";
const PANES: PaneId[] = ["form", "copilot", "test"];
/** A new author starts with the copilot and the test; the form is the strip (story F1). */
export const DEFAULT_OPEN: PaneId[] = ["copilot", "test"];
/** How long the change toast stays (story C7: "about ten seconds"). */
export const CHANGE_TOAST_MS = 10_000;

const layoutKey = (userId: string | number | undefined) =>
  `ally.workspace.open.${userId ?? "anon"}`;
const widthsKey = (userId: string | number | undefined) =>
  `ally.workspace.widths.${userId ?? "anon"}`;

/** The panes this person had open last time, on this browser (story F1: "comes back, per person"). */
export const readOpen = (key: string): PaneId[] => {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (Array.isArray(parsed)) {
      const open = parsed.filter((p): p is PaneId => PANES.includes(p as PaneId));
      if (open.length) return open;
    }
  } catch {
    // fall through to the default
  }
  return DEFAULT_OPEN;
};

const writeOpen = (key: string, open: PaneId[]) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(open));
  } catch {
    // no storage: the layout lasts until the page closes
  }
};

/**
 * The five essentials (story B3), as the server's interview state reports them. The list, its
 * order and its labels live only in ally-be `config/interview.config.ts` (book plan P5), so the
 * design sessions change them in one place; nothing here repeats them.
 */
export const essentialsFrom = (state: InterviewState | null | undefined): Essential[] =>
  (state?.essentials ?? []).map(e => ({ id: e.id, label: e.label, done: e.done }));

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
      <span>{row.summary}.</span>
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
 * The assistant workspace (book plan P6): the form, the saved copilot and the test side by side
 * (stories F1, F2, C2, C7, C9, C12). It renders only where the server reports the copilot on; the
 * caller keeps the old build screen otherwise.
 *
 * - Up to three panes from 1280px, resizable and remembered per person; tabs below, copilot first.
 *   A new author gets copilot and test, with the form folded into a strip.
 * - The form is driven by the config registry; a copilot change updates it live and never
 *   overwrites what you are typing (held as Use / Dismiss).
 * - One toast after every change, one History, and "Waiting to go live" with Apply all.
 * - The "Working" indicator sits in the header; "Catch me up" is in the copilot pane.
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
  /** "Before you go live", shown in the form until the assistant is live. */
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
}> = ({
  chatbotId,
  canEdit,
  live,
  testPane,
  knowledge,
  goLive,
  todoCount,
  askTest,
  onConfigChanged,
  initialRequest = null,
}) => {
  const userId = useSelector((state: RootState) => state.user?.user?.id) as
    | string
    | number
    | undefined;
  const key = layoutKey(userId);
  const [open, setOpen] = useState<PaneId[]>(() => readOpen(key));
  const [tab, setTab] = useState<PaneId>("copilot");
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
  const wide = useWorkspaceWide();
  const book = useKnowledgeBookEnabled(chatbotId);
  const dispatch = useDispatch();
  const root = useRef<HTMLDivElement>(null);
  const height = useFillViewport(root);
  /** The knowledge book reads again: a change made elsewhere (the copilot, Undo, a teammate). */
  const refreshBook = useCallback(() => {
    dispatch(invalidateKnowledgeBook(chatbotId));
  }, [dispatch, chatbotId]);

  const config = useGetAssistantConfigQuery(chatbotId);
  const waiting = useGetAssistantWaitingChangesQuery(chatbotId, { skip: !live });
  const checklist = useGetGoLiveChecklistQuery(chatbotId, { skip: live });
  const feed = useChangeFeed(chatbotId);
  const [undo] = useUndoAssistantChangeMutation();

  const refresh = useCallback(() => {
    void config.refetch();
    void feed.refetch();
    void interviewQuery.refetch();
    if (live) void waiting.refetch();
    // The copilot's knowledge tools (K10) and a knowledge Undo change the book too.
    refreshBook();
    onConfigChanged();
  }, [config, feed, interviewQuery, live, waiting, onConfigChanged, refreshBook]);

  const setPanes = (next: PaneId[]) => {
    setOpen(next);
    writeOpen(key, next);
  };
  const toggle = (id: PaneId) => {
    const isOpen = open.includes(id);
    if (isOpen && open.length === 1) return;
    setPanes(isOpen ? open.filter(p => p !== id) : PANES.filter(p => p === id || open.includes(p)));
  };
  const openForm = useCallback(
    (field?: string | null) => {
      if (!open.includes("form")) setPanes(PANES.filter(p => p === "form" || open.includes(p)));
      setTab("form");
      if (field === "goLive" || field === "knowledge") {
        requestAnimationFrame(() =>
          document.getElementById(`ws-section-${field}`)?.scrollIntoView?.({ block: "start" }),
        );
      } else if (field) {
        setFocus({ field, n: Date.now() });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, key],
  );

  // The knowledge book's passage actions open the copilot with the passage attached (K4, P4 C2).
  const askCopilot: AskCopilot = useCallback(
    (chunk, ask) => {
      if (!open.includes("copilot")) {
        setPanes(PANES.filter(p => p === "copilot" || open.includes(p)));
      }
      setTab("copilot");
      setCopilotRequest(copilotRequestFor(chunk, ask));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, key],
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

  const formOpen = wide ? open.includes("form") : tab === "form";
  const newest = feed.fresh[0];
  // A knowledge change that arrives from elsewhere (an upload finishing, a teammate, the copilot)
  // makes the book and the header's Working indicator read again at once, instead of at the next
  // slow poll: a job that starts and finishes between two polls was otherwise never seen (P8).
  const newestKnowledge = feed.fresh.find(r => r.area === "knowledge")?.id;
  useEffect(() => {
    if (newestKnowledge) refreshBook();
  }, [newestKnowledge, refreshBook]);
  const settingRows = feed.fresh.filter(r => r.area === "setting" && r.field);
  // Chips: changes since the workspace opened, one per field, while the form is folded.
  const chips: StripChip[] = useMemo(() => {
    const byField = new Map<string, StripChip>();
    for (const row of settingRows) {
      if (!byField.has(row.field!)) {
        byField.set(row.field!, {
          id: row.id,
          label: WS.strip.chip(row.label ?? row.field!),
          field: row.field,
        });
      }
    }
    return [...byField.values()].slice(0, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed.fresh]);

  const essentials = essentialsFrom(interview);
  // B7: the interview continues in the copilot pane, at the next unanswered or skipped question.
  const canResume = Boolean(
    canEdit &&
    interview?.started &&
    (interview.next || interview.finished) &&
    interview.stage !== "done",
  );
  const resumeInterview = () => {
    if (!open.includes("copilot")) setPanes(PANES.filter(p => p === "copilot" || open.includes(p)));
    setTab("copilot");
    setCopilotRequest({
      id: `resume-${Date.now()}`,
      message: INTERVIEW_COPY.carryOn,
      context: { screen: "workspace" },
      interview: { resume: true },
    });
  };
  const steps = (checklist.data?.items ?? [])
    .filter(i => !i.done)
    .map(i => ({ item: i.item, label: WS.goLiveItems[i.item] ?? i.message }));
  const waitingCount = waiting.data?.length ?? 0;
  const previewNote = settingRows[0] && settingRows[0].id !== noteDismissed ? settingRows[0] : null;

  const panes = [
    {
      id: "form",
      label: WS.panes.form,
      content: (
        <RegistryForm
          chatbotId={chatbotId}
          canEdit={canEdit}
          knowledge={knowledgeSlot}
          goLive={goLive}
          focus={focus}
        />
      ),
    },
    {
      id: "copilot",
      label: WS.panes.copilot,
      content: (
        <AssistantCopilotPanel
          chatbotId={chatbotId}
          context={{ screen: "workspace" }}
          request={copilotRequest}
          onTryIt={question => {
            if (askTest(question) && !wide) setTab("test");
          }}
          onOpenStep={() => openForm("goLive")}
          onConfigChanged={refresh}
        />
      ),
    },
    {
      id: "test",
      label: WS.panes.test,
      content: (
        <div className="ally-ws__test">
          {previewNote && (
            <p className="ally-ws__note" role="status" data-testid="preview-note">
              <span className="ally-badge ally-badge--accent">
                {WS.preview.changed(previewNote.summary)}
              </span>
              <button
                type="button"
                className="ally-ws__note-close"
                aria-label={WS.preview.dismiss}
                onClick={() => setNoteDismissed(previewNote.id)}
              >
                ×
              </button>
            </p>
          )}
          {testPane}
        </div>
      ),
    },
  ];

  return (
    <div
      ref={root}
      className="ally-v2 ally-gb ally-ws"
      data-testid="assistant-workspace"
      aria-label={WS.region}
      role="region"
      style={height ? { height } : undefined}
    >
      <header className="ally-ws__head">
        {wide && (
          <div className="ally-ws__toggles" role="group" aria-label={WS.panes.toggles}>
            {PANES.map(id => (
              <button
                key={id}
                type="button"
                className="ally-ws__toggle"
                aria-pressed={open.includes(id)}
                title={WS.panes.toggleHint(WS.panes[id], open.includes(id))}
                disabled={open.includes(id) && open.length === 1}
                onClick={() => toggle(id)}
                data-testid={`toggle-${id}`}
              >
                {WS.panes[id]}
              </button>
            ))}
          </div>
        )}
        {book.enabled ? (
          <BookWorking chatbotId={chatbotId} onOpenSources={() => openForm("knowledge")} />
        ) : (
          <WorkingIndicator chatbotId={chatbotId} />
        )}
        {canResume && (
          <Button variant="secondary" onClick={resumeInterview} data-testid="resume-interview">
            {INTERVIEW_COPY.resume}
          </Button>
        )}
        <div className="ally-ws__head-actions">
          {live && (
            <Button
              variant="secondary"
              aria-pressed={drawer === "waiting"}
              onClick={() => setDrawer(d => (d === "waiting" ? null : "waiting"))}
              data-testid="open-waiting"
            >
              {WS.head.waiting(waitingCount)}
            </Button>
          )}
          <Button
            variant="ghost"
            aria-pressed={drawer === "history"}
            onClick={() => setDrawer(d => (d === "history" ? null : "history"))}
            data-testid="open-history"
          >
            {WS.head.history}
          </Button>
        </div>
      </header>

      {interview?.emergency && (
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
      )}

      <div className="ally-ws__body">
        <WorkspacePanes
          panes={panes}
          open={open}
          tabOrder={["copilot", "test", "form"]}
          tab={tab}
          onTab={id => setTab(id as PaneId)}
          storageKey={widthsKey(userId)}
          label={WS.region}
          strip={
            !formOpen ? (
              <FormStrip
                essentials={essentials}
                todoCount={todoCount}
                goLiveSteps={steps}
                live={live}
                chips={chips}
                onOpenForm={openForm}
              />
            ) : undefined
          }
        />
        {drawer && (
          <aside
            className="ally-ws__drawer"
            aria-label={drawer === "waiting" ? WS.waiting.title : WS.history.title}
            data-testid="workspace-drawer"
          >
            <div className="ally-ws__drawer-head">
              <h2 className="ally-heading ally-ws__drawer-title">
                {drawer === "waiting" ? WS.waiting.title : WS.history.title}
              </h2>
              <Button variant="ghost" onClick={() => setDrawer(null)}>
                {WS.head.close}
              </Button>
            </div>
            <ChangeCentre
              chatbotId={chatbotId}
              canEdit={canEdit}
              live={live}
              initial={drawer}
              tab={drawer}
              onTab={setDrawer}
              onChanged={refresh}
            />
          </aside>
        )}
      </div>

      {newest && newest.id !== toasted && (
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
      )}
    </div>
  );
};
