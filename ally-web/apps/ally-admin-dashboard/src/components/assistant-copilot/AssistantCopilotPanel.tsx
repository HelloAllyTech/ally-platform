import React, { useCallback, useContext, useEffect, useRef, useState } from "react";

import { useDispatch } from "react-redux";

import { Button, InlineMessage, Skeleton, Spinner } from "@ally-ui-mono/design-system";
import {
  useAnswerAssistantCopilotConfirmationMutation,
  useLazyGetAssistantInterviewQuery,
  useGetAssistantCopilotBeforeAfterQuery,
  useGetAssistantCopilotThreadQuery,
  useLazyGetAssistantCopilotCatchUpQuery,
  useLeaveAssistantMistakeMutation,
  useUndoAssistantChangeMutation,
  useUndoAssistantKnowledgeOperationMutation,
} from "@api";
import {
  AgentAnnouncement,
  AgentAnnouncer,
  AgentAnswerPayload,
  AgentReceipt,
  ChatComposer,
  ChatMessage,
  announcementFor,
} from "@components/agent-chat";
import { IV as INTERVIEW_COPY } from "@components/assistant-interview/copy";
import { openCards } from "@components/assistant-interview/openCards";
import { en } from "@constants";
import { useAssistantCopilotStream } from "@hooks/useAssistantCopilotStream";
import { assistantCopilotActions as actions } from "@reducer/assistantCopilotReducer";
import {
  AssistantCopilotBatchPart,
  AssistantCopilotBeforeAfter,
  AssistantCopilotCatchUp,
  AssistantCopilotChange,
  AssistantCopilotConfirmation,
  AssistantCopilotContext,
  AssistantCopilotFeedItem,
  AssistantCopilotHeadsUp,
  AssistantCopilotOpenStep,
  AssistantCopilotRequest,
  AssistantCopilotThread,
} from "@types";

import { activityLabel, suggestedReplies } from "./activity";
import { AiCostCardView } from "./AiCostCardView";
import { AssistantCopilotCheckCard, AssistantCopilotQuotes } from "./AssistantCopilotCheckCard";
import { AssistantCopilotHeadsUpCard } from "./AssistantCopilotHeadsUpCard";
import { CopilotAnalysisCard } from "./CopilotAnalysisCard";
import { CopilotNotices } from "./CopilotNotices";
import { CreditsLine, sortedCredits } from "./CreditsLine";
import { CopilotExamplesContext } from "./examples";
import { settledWarnings } from "./settledWarnings";
import { firstLink, linkHost, useAddKnowledge } from "./useAddKnowledge";
import { waitingQuestion } from "./waitingQuestion";
import { WhyLink } from "./WhyLink";
import { MESH3_COPY } from "../../pages/AssistantHome/copy/mesh3";
import { SAFETY_PRIVACY_COPY } from "../../pages/AssistantHome/copy/safetyPrivacy";
import { KNOWLEDGE_FILE_ACCEPT } from "../knowledge-book/upload";
import { languageName } from "../organization-access-details/text-helpline/helpers";

import "./copilot.css";

/**
 * Learn is a capability every builder has, not a setting: the copilot always explains as it goes
 * (briefly), so every request says so.
 */
const learn = true;

const S = en.assistantCopilot;
/** What a purpose is called, as Go live names it. */
const PURPOSE_WORDS: Record<string, string> = SAFETY_PRIVACY_COPY.goLive.purposes;

/** The owner-text check's own words when it refused an approved change, or couldn't run. */
const checkRefusalOf = (error: unknown): string | null => {
  const data = (error as { data?: { errorCode?: string; message?: string } } | null)?.data;
  return data?.message &&
    (data.errorCode === "safety_conflict" ||
      data.errorCode === "check_unavailable" ||
      // Good Bots phase 2: a batch card refused as a whole, naming the part and why.
      data.errorCode === "batch_part_refused" ||
      // AF3: the Copilot core refused the write after Confirm (its own line, in the turn's language).
      data.errorCode === "not_applied")
    ? data.message
    : null;
};

export interface AssistantCopilotPanelProps {
  chatbotId: string;
  /** Where the person is (C2), sent with each message. */
  context?: AssistantCopilotContext;
  /** "Try it": the test pane runs this question (it uses a little credit; the note says so). */
  onTryIt?: (question: string) => void;
  /** Opens a go-live step's screen. */
  onOpenStep?: (item: string) => void;
  /**
   * RX1 C6: opens one of the copilot's guide screens ("safety", "knowledge"): the button under a
   * refusal or an opened screen's line. Called once by itself when the copilot opens a screen.
   */
  onOpenScreen?: (screen: string) => void;
  /**
   * FIX-14DEC (UI10): opens the setting a change card is about (its field, or "answers" for a
   * setup answer), in Settings. Without it the cards have no link.
   */
  onOpenSetting?: (field: string) => void;
  /** Whether this screen can open a guide screen; the button shows only then. Default: yes. */
  canOpenScreen?: (screen: string) => boolean;
  /** After a change lands or is undone: the form and preview reload their values. */
  onConfigChanged?: () => void;
  /** Shown instead of the panel when the copilot is switched off (the browser-only Copilot). */
  fallback?: React.ReactNode;
  /**
   * A message another screen hands over (the knowledge book's passage actions). Sent once per
   * `id`, after any reply in flight, with its context over the panel's own.
   */
  request?: AssistantCopilotRequest | null;
  /**
   * Good Bots phase 2: the copilot stopped at $0. The screen opens the form, which still works
   * (the reply says what else does).
   */
  onCreditsOut?: () => void;
  /** The Copilot's first words (a template's welcome): drawn at the top of the conversation. */
  welcome?: React.ReactNode;
}

/**
 * A value as a card shows it when the server sent no plain words for it (an older card). RX1 C1:
 * never raw JSON. Strings and string lists as they are; anything else "Details in History".
 */
const show = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  // A delete card lists the passages it would remove, one per line (K10).
  if (Array.isArray(value) && value.every(v => typeof v === "string")) return value.join("\n");
  return S.change.details;
};

/**
 * A batch card part in words: a purpose as its name ("Take enquiries", not "enquiries"), a name
 * pair as the name, anything else as `show` has it. Never raw JSON for these.
 */
export const showPart = (field: string, value: unknown): string => {
  if (field === "purpose" && typeof value === "string") {
    return PURPOSE_WORDS[value] ?? value;
  }
  // SV3-53: the Languages card said "Was: en"; a language is named, never shown by its code.
  if (field === "languages") {
    if (typeof value === "string") return languageName(value);
    if (Array.isArray(value) && value.every(v => typeof v === "string")) {
      return value.map(v => languageName(v as string)).join(", ");
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value) && "name" in value) {
    const { name, nameInChat } = value as { name?: unknown; nameInChat?: unknown };
    if (typeof name === "string") {
      return typeof nameInChat === "string" && nameInChat && nameInChat !== name
        ? `${name} (${S.change.inChat}: ${nameInChat})`
        : name;
    }
  }
  return show(value);
};

/** RX1 C1: a card's From or To: the server's plain words, else the value in words, never JSON. */
const sideOf = (
  card: {
    field: string;
    before: unknown;
    after: unknown;
    beforeText?: string;
    afterText?: string;
  },
  side: "before" | "after",
): string =>
  (side === "before" ? card.beforeText : card.afterText) ?? showPart(card.field, card[side]);

/** Good Bots phase 2: a batch card's settings as a short list, each with what it becomes. */
const BatchParts: React.FC<{ parts: AssistantCopilotBatchPart[] }> = ({ parts }) => (
  <ul className="ally-copilot__tight" data-testid="copilot-batch-parts">
    {parts.map(part => (
      <li key={part.field} className="ally-copilot__text">
        <span className="ally-copilot__strong">{part.label}</span>
        <span className="ally-copilot__muted">
          {" "}
          · {S.change.from}: {sideOf(part, "before")}
        </span>
        <br />
        <span className="ally-copilot__muted">{S.change.to}: </span>
        {sideOf(part, "after")}
      </li>
    ))}
  </ul>
);

/**
 * FIX-14DEC (UI10): Settings is where a setting lives; a card links there. A setup answer
 * (`template:<key>`) lives in Your answers. Batch and knowledge cards have no one setting.
 */
export const settingTargetOf = (change: AssistantCopilotChange): string | null => {
  if (change.area === "answer") return "answers";
  if (change.area === "knowledge" || change.parts || change.field === "batch") return null;
  return change.field || null;
};

const ChangeCard: React.FC<{
  change: AssistantCopilotChange;
  onUndo: (change: AssistantCopilotChange) => void;
  busy: boolean;
  onOpenSetting?: (field: string) => void;
}> = ({ change, onUndo, busy, onOpenSetting }) => {
  const answer = change.area === "answer";
  const target = onOpenSetting ? settingTargetOf(change) : null;
  return (
    <div
      className="ds-type-body-compact ally-copilot__card"
      data-testid="copilot-change"
      role="group"
      aria-label={change.summary}
    >
      <p className="ally-copilot__strong">
        {change.summary}{" "}
        <span className="ally-copilot__muted">
          ·{" "}
          {change.undone
            ? S.change.undone
            : change.staged
              ? S.change.waiting
              : answer
                ? S.change.saved
                : change.area === "knowledge"
                  ? S.change.knowledgeLive
                  : S.change.liveNow}
        </span>
      </p>
      {change.parts && <BatchParts parts={change.parts} />}
      {answer ? (
        <>
          {/* SV3-25 (E-3): a replaced answer shows what it was, not only in the reply. */}
          {change.before !== null && change.before !== undefined && change.before !== "" && (
            <p className="ally-copilot__text">
              <span className="ally-copilot__muted">{S.change.from}: </span>
              {sideOf(change, "before")}
            </p>
          )}
          <p className="ally-copilot__text">
            <span className="ally-copilot__muted">{S.change.answer}: </span>
            {sideOf(change, "after")}
          </p>
        </>
      ) : (
        <>
          {!change.parts && (change.before !== null || change.area !== "knowledge") && (
            <p className="ally-copilot__text">
              <span className="ally-copilot__muted">{S.change.from}: </span>
              {sideOf(change, "before")}
            </p>
          )}
          {!change.parts && (change.after !== null || change.area !== "knowledge") && (
            <p className="ally-copilot__text">
              <span className="ally-copilot__muted">{S.change.to}: </span>
              {sideOf(change, "after")}
            </p>
          )}
        </>
      )}
      {change.note && <p className="ally-copilot__text">{change.note}</p>}
      {change.costNote && <p>{change.costNote}</p>}
      {change.waitsFor === "routing" && (
        <p className="ally-copilot__text" data-testid="copilot-change-waits">
          {MESH3_COPY.part.waitsForRouting}
        </p>
      )}
      {(target || (!change.undone && change.undoable !== false)) && (
        <div className="ally-copilot__card-actions">
          {target && (
            <Button
              variant="ghost"
              data-testid="copilot-change-open"
              onClick={() => onOpenSetting?.(target)}
              aria-label={`${answer ? S.change.openAnswers : S.change.openSetting}: ${change.label}`}
            >
              {answer ? S.change.openAnswers : S.change.openSetting}
            </Button>
          )}
          {!change.undone && change.undoable !== false && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => onUndo(change)}
              aria-label={`${S.change.undo}: ${change.summary}`}
            >
              {S.change.undo}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

const BA = S.beforeAfter;

const verdictText = (row: AssistantCopilotBeforeAfter["rows"][number]): string | null => {
  if (!row.verdict) return null;
  return row.verdict === "worse" ? BA.verdicts.worse(row.reason) : BA.verdicts[row.verdict];
};

/** The before and after table, once the self-test has a result (K8–K11). */
export const BeforeAfterView: React.FC<{ view: AssistantCopilotBeforeAfter }> = ({ view }) => {
  if (view.status === "failed") {
    return (
      <p className="ally-copilot__muted" data-testid="copilot-before-after-failed">
        {BA.failed}
      </p>
    );
  }
  if (view.status === "running") {
    return (
      <p className="ally-copilot__muted" role="status" data-testid="copilot-before-after-testing">
        {BA.testing(view.rows.length)}
      </p>
    );
  }
  return (
    <div className="ally-copilot__before-after" data-testid="copilot-before-after">
      <p className="ally-copilot__strong">
        {BA.heading}
        {view.worse > 0 && <span className="ally-copilot__worse">· {BA.worse(view.worse)}</span>}
      </p>
      <ul className="ally-copilot__roomy">
        {view.rows.map((row, i) => {
          const verdict = verdictText(row);
          return (
            <li key={`${i}-${row.question}`} className="ally-copilot__ba-row">
              <p className="ally-copilot__strong ally-copilot__text">{row.question}</p>
              {row.written && <p className="ally-copilot__muted">{BA.written}</p>}
              <p className="ally-copilot__text">
                <span className="ally-copilot__muted">{BA.before}: </span>
                {row.before || BA.noAnswer}
              </p>
              <p className="ally-copilot__text">
                <span className="ally-copilot__muted">{BA.after}: </span>
                {row.after ?? BA.noAnswer}
              </p>
              {verdict && (
                <p
                  className={`ally-copilot__verdict${row.verdict === "worse" ? " ally-copilot__verdict--worse" : ""}`}
                  data-testid="copilot-before-after-verdict"
                >
                  {verdict}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/** OX1 §2: after Approve, it tests the change on the working copy; polled until done. */
const BeforeAfter: React.FC<{
  chatbotId: string;
  messageId: string;
  card: AssistantCopilotConfirmation;
}> = ({ chatbotId, messageId, card }) => {
  const [settled, setSettled] = useState(
    card.beforeAfter ? card.beforeAfter.status !== "running" : false,
  );
  const { data } = useGetAssistantCopilotBeforeAfterQuery(
    { chatbotId, messageId, confirmationId: card.id },
    { pollingInterval: settled ? 0 : 3000 },
  );
  const view = data ? data.beforeAfter : (card.beforeAfter ?? null);
  useEffect(() => {
    // Stop polling once it's done or failed, or when this change has no self-test.
    if (data && (!data.beforeAfter || data.beforeAfter.status !== "running")) setSettled(true);
  }, [data]);
  return view ? <BeforeAfterView view={view} /> : null;
};

/** A change or confirm card with its Approve and No (also shown in the create interview). */
export const ConfirmCard: React.FC<{
  card: AssistantCopilotConfirmation;
  onAnswer: (card: AssistantCopilotConfirmation, accept: boolean) => void;
  busy: boolean;
  readOnly: boolean;
  chatbotId: string;
  messageId?: string;
}> = ({ card, onAnswer, busy, readOnly, chatbotId, messageId }) => {
  const headingId = `copilot-confirm-${card.id}`;
  return (
    <div
      className="ds-type-body-compact ally-copilot__card ally-copilot__card--confirm"
      role="group"
      aria-labelledby={headingId}
      data-testid="copilot-confirm"
    >
      <p id={headingId} className="ally-copilot__strong">
        {card.parts
          ? S.confirm.batchHeading(card.label, card.parts.length)
          : card.field === "knowledge"
            ? S.confirm.knowledgeHeading(card.label)
            : S.confirm.heading(card.label)}
      </p>
      {card.parts && <BatchParts parts={card.parts} />}
      {!card.parts && (
        <p className="ally-copilot__text">
          <span className="ally-copilot__muted">
            {card.field === "knowledge" && card.after === null ? S.change.removes : S.change.from}
            :{" "}
          </span>
          {sideOf(card, "before")}
        </p>
      )}
      {!card.parts && !(card.field === "knowledge" && card.after === null) && (
        <p className="ally-copilot__text">
          <span className="ally-copilot__muted">{S.change.to}: </span>
          {sideOf(card, "after")}
        </p>
      )}
      {card.reason && <p className="ally-copilot__muted">{card.reason}</p>}
      {!card.parts && card.field !== "knowledge" && (
        <WhyLink chatbotId={chatbotId} field={card.field} />
      )}
      {card.answer ? (
        <>
          <p className="ally-copilot__strong">
            {card.answer === "confirmed"
              ? S.confirm.confirmed
              : card.answer === "not_made"
                ? S.confirm.failed
                : S.confirm.declined}
          </p>
          {card.answer === "confirmed" && (messageId ?? card.messageId) && (
            <BeforeAfter
              chatbotId={chatbotId}
              messageId={(messageId ?? card.messageId)!}
              card={card}
            />
          )}
        </>
      ) : (
        !readOnly && (
          <div className="ally-copilot__actions">
            <Button variant="primary" disabled={busy} onClick={() => onAnswer(card, true)}>
              {S.confirm.confirm}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => onAnswer(card, false)}>
              {S.confirm.decline}
            </Button>
          </div>
        )
      )}
    </div>
  );
};

/**
 * The assistant copilot panel (book plan P4): the one saved thread of this assistant, shared by
 * its Authors and Editors, on the shared agent-chat components (message, question card, receipt,
 * composer). Changes show their before and after with Undo; safety and access changes come as
 * confirm cards that only a click applies; "Try it" hands a question to the test pane.
 *
 * Accessibility (X6): the feed is a `log` region, so a screen reader hears each new reply once;
 * every action is a native button in reading order; nothing is said by colour alone (each state is
 * also a word).
 */
export const AssistantCopilotPanel: React.FC<AssistantCopilotPanelProps> = props => {
  const threadQuery = useGetAssistantCopilotThreadQuery(props.chatbotId);
  const { fallback } = props;
  const thread = threadQuery.data;
  // Until the server says the copilot is on, the screen keeps what it had (the browser-only
  // Copilot): the saved copilot ships dark, and a failed read must not take the panel away.
  if (threadQuery.isLoading) {
    return fallback ? (
      <>{fallback}</>
    ) : (
      <div
        className="ally-copilot__busy"
        data-look="good-bots"
        aria-busy="true"
        aria-label={S.loading}
      >
        <Skeleton lines={3} />
      </div>
    );
  }
  if (threadQuery.isError || !thread) {
    return fallback ? (
      <>{fallback}</>
    ) : (
      <div data-look="good-bots">
        <InlineMessage tone="danger">{S.loadFailed}</InlineMessage>
      </div>
    );
  }
  if (!thread.enabled) return <>{fallback ?? null}</>;
  return <AssistantCopilotThreadView {...props} thread={thread} refetch={threadQuery.refetch} />;
};

const AssistantCopilotThreadView: React.FC<
  AssistantCopilotPanelProps & { thread: AssistantCopilotThread; refetch: () => unknown }
> = ({
  chatbotId,
  context,
  onTryIt,
  onOpenStep,
  onOpenScreen,
  onOpenSetting,
  canOpenScreen,
  onConfigChanged,
  request,
  thread,
  refetch,
  onCreditsOut,
  welcome,
}) => {
  const dispatch = useDispatch();
  const [answerConfirmation, confirmState] = useAnswerAssistantCopilotConfirmationMutation();
  const [readInterview] = useLazyGetAssistantInterviewQuery();
  const [undoChange, undoState] = useUndoAssistantChangeMutation();
  const [undoOperation, undoOperationState] = useUndoAssistantKnowledgeOperationMutation();
  const [loadCatchUp, catchUpState] = useLazyGetAssistantCopilotCatchUpQuery();
  const [leaveMistake] = useLeaveAssistantMistakeMutation();
  const [catchUp, setCatchUp] = useState<AssistantCopilotCatchUp | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // FIX-14DEC (UI16): the screen's own example asks, from what this bot still needs.
  const examples = useContext(CopilotExamplesContext);
  // Accessibility spike Q3: one live region for the conversation, each reply or question once.
  const [announcement, setAnnouncement] = useState<AgentAnnouncement | null>(null);

  const stream = useAssistantCopilotStream(chatbotId, () => {
    refetch();
    onConfigChanged?.();
  });
  const { hydrate, messages, isStreaming } = stream;
  const settled = settledWarnings(messages);
  const creditsSorted = sortedCredits(messages);

  useEffect(() => {
    if (thread.messages) hydrate(thread.messages);
  }, [thread, hydrate]);

  // Good Bots phase 2: a turn refused at $0 opens the form, once per refused message.
  const creditsSeen = useRef<string | null>(null);
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.errorCode !== "credits_required" || creditsSeen.current === last.id) return;
    creditsSeen.current = last.id;
    onCreditsOut?.();
  }, [messages, onCreditsOut]);

  // RX1 C6: a screen the copilot opens in this turn opens once ("It's done in Safety.").
  const opened = useRef(new Set<string>());
  useEffect(() => {
    for (const message of messages) {
      if (!message.isStreaming) continue;
      (message.openScreens ?? []).forEach((screen, index) => {
        const key = `${message.id}:${index}`;
        if (opened.current.has(key)) return;
        opened.current.add(key);
        if (screen.screen) onOpenScreen?.(screen.screen);
      });
    }
  }, [messages, onOpenScreen]);

  // A first visit offers the catch-up card at once (C1, C12).
  const offered = useRef(false);
  useEffect(() => {
    if (thread.firstVisit && thread.enabled && !offered.current && thread.messages.length) {
      offered.current = true;
      void loadCatchUp(chatbotId)
        .unwrap()
        .then(setCatchUp)
        .catch(() => undefined);
    }
  }, [thread, chatbotId, loadCatchUp]);

  // An interview question is read with its place ("Essentials, question 3 of 5: …").
  const latest = announcementFor(messages, m => {
    const place = m.question?.interview;
    return place
      ? INTERVIEW_COPY.announcePosition(
          place.stage === "essentials" ? "Essentials" : "Going deeper",
          place.position,
          place.total,
        )
      : "";
  });
  const heard = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    // The first read is the saved thread, not news.
    if (heard.current === undefined) {
      heard.current = latest?.key ?? null;
      return;
    }
    if (latest && latest.key !== heard.current) {
      heard.current = latest.key;
      setAnnouncement(latest);
    }
  }, [latest?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useCallback(
    (text: string) => void stream.send(text, { context, learn }),
    [stream, context],
  );
  const knowledge = useAddKnowledge(chatbotId);

  // A handed-over request goes out once, when nothing else is streaming. A read-only member never
  // gets one (the knowledge book offers the actions only to those who can build).
  // Sent from a timer the cleanup cancels: under React's StrictMode (dev) an effect runs, is
  // cleaned up and runs again, and the stream hook's unmount cleanup aborts a fetch started in the
  // first run. Found in the browser: the turn ran on the server but the panel never showed it.
  const sentRequest = useRef<string | null>(null);
  const { send: sendTurn } = stream;
  useEffect(() => {
    if (!request || sentRequest.current === request.id || thread.readOnly || isStreaming) {
      return undefined;
    }
    const timer = setTimeout(() => {
      sentRequest.current = request.id;
      void sendTurn(request.message, {
        context: { ...context, ...request.context },
        ...(request.interview ? { interview: request.interview } : {}),
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [request, thread.readOnly, isStreaming, sendTurn, context]);

  const answer = useCallback(
    async (payload: AgentAnswerPayload) =>
      stream.send(payload.message, {
        questionId: payload.questionId,
        answer: payload.answer,
        context,
        learn,
      }),
    [stream, context],
  );

  const onUndo = useCallback(
    async (change: AssistantCopilotChange) => {
      setNotice(null);
      try {
        if (change.operationId) {
          await undoOperation({ chatbotId, operationId: change.operationId }).unwrap();
        } else {
          await undoChange({ chatbotId, eventId: change.eventId }).unwrap();
        }
        dispatch(actions.markUndone({ chatbotId, eventId: change.eventId }));
        onConfigChanged?.();
      } catch {
        setNotice(S.change.undoFailed);
      }
    },
    [chatbotId, dispatch, onConfigChanged, undoChange, undoOperation],
  );

  const onConfirm = useCallback(
    async (card: AssistantCopilotConfirmation, accept: boolean) => {
      setNotice(null);
      try {
        const result = await answerConfirmation({
          chatbotId,
          confirmationId: card.id,
          accept,
        }).unwrap();
        dispatch(
          actions.settleConfirmation({
            chatbotId,
            confirmationId: card.id,
            answer: accept ? "confirmed" : "declined",
            change: result.change,
          }),
        );
        if (result.change) {
          setAnnouncement({ key: card.id, text: S.announce.changed(result.change.summary) });
          onConfigChanged?.();
        }
        // FX15 B-C4: an interview waiting on its cards stalled here: the last one answered, it
        // carries on with its next question, as the full-screen interview does.
        const othersOpen = openCards(messages).some(open => open.card.id !== card.id);
        // FX15 F8: a question asked beside the card is already the next step; carrying on as well
        // made the Copilot ask it again (donors at 1024: the same question re-asked after each card).
        const asked = [...messages].reverse().find(m => m.role === "assistant" && m.question);
        const questionWaiting = Boolean(asked && !asked.answeredWith && !asked.answeredAnswer);
        if (!othersOpen && !questionWaiting && !thread.readOnly) {
          const interview = await readInterview(chatbotId)
            .unwrap()
            .catch(() => null);
          const state = interview?.state;
          if (state?.started && !state.finished && state.next) {
            void stream.send(INTERVIEW_COPY.carryOn, { interview: { resume: true }, context });
          }
        }
        // Good Bots phase 3: what the approved change got wrong, under its card.
        if (result.headsUps?.length) {
          dispatch(
            actions.addHeadsUpsTo({
              chatbotId,
              confirmationId: card.id,
              headsUps: result.headsUps,
            }),
          );
        }
      } catch (error) {
        // AF3: the core refused the write after Confirm and has dropped the card: it can't be
        // confirmed again, so it says it wasn't made instead of keeping a Confirm that would fail.
        const code = (error as { data?: { errorCode?: string } } | null)?.data?.errorCode;
        if (code === "not_applied") {
          dispatch(
            actions.settleConfirmation({ chatbotId, confirmationId: card.id, answer: "not_made" }),
          );
        }
        // Good Bots phase 2: the owner-text check refused it, or couldn't run; the card stays open.
        setNotice(checkRefusalOf(error) ?? S.confirm.failed);
      }
    },
    [
      answerConfirmation,
      chatbotId,
      dispatch,
      onConfigChanged,
      messages,
      thread.readOnly,
      readInterview,
      stream,
      context,
    ],
  );

  const readOnly = thread.readOnly;

  // Good Bots phase 3: Leave it, with the reason History keeps.
  const leaveHeadsUp = useCallback(
    async (headsUp: AssistantCopilotHeadsUp, reason: string) => {
      await leaveMistake({ chatbotId, key: headsUp.key, reason }).unwrap();
      dispatch(actions.leaveHeadsUp({ chatbotId, key: headsUp.key, reason }));
    },
    [chatbotId, dispatch, leaveMistake],
  );
  // FX15 F8 (D-14, item 5): newest at the bottom, and in view. The log never followed the thread,
  // so after a reload or a long reply the next question sat below the fold. It goes to the newest
  // on load and when the owner sends; while a reply grows, it follows if the owner was at the end
  // before it grew (read from their own scrolling, since a card can add hundreds of px at once), so
  // reading further up isn't interrupted.
  const logRef = useRef<HTMLDivElement | null>(null);
  const [logEl, setLogEl] = useState<HTMLDivElement | null>(null);
  const attachLog = useCallback((el: HTMLDivElement | null) => {
    logRef.current = el;
    setLogEl(el);
  }, []);
  const followed = useRef(0);
  const atEnd = useRef(true);
  const lastSeen = messages[messages.length - 1];
  const lastSize = lastSeen
    ? `${lastSeen.content?.length ?? 0}:${lastSeen.isStreaming ? 1 : 0}:${lastSeen.question ? 1 : 0}`
    : "";
  const onLogScroll = useCallback(() => {
    const log = logRef.current;
    if (log) atEnd.current = log.scrollHeight - log.clientHeight - log.scrollTop < 160;
  }, []);
  useEffect(() => {
    const log = logRef.current;
    if (!log || !messages.length) return;
    const firstLoad = followed.current === 0;
    const sent = messages.length > followed.current && lastSeen?.role === "user";
    followed.current = messages.length;
    if (firstLoad || sent || atEnd.current) {
      log.scrollTop = log.scrollHeight;
      atEnd.current = true;
    }
  }, [messages.length, lastSize]); // eslint-disable-line react-hooks/exhaustive-deps
  // Anything else that grows the log at the end (a confirmed card's result, a Heads-up, a receipt
  // opening) is followed too, while the owner is at the end: the donors run left the newest
  // 400-1300px below after each Confirm.
  useEffect(() => {
    const log = logEl;
    if (!log || typeof MutationObserver === "undefined") return undefined;
    const observer = new MutationObserver(() => {
      if (atEnd.current) log.scrollTop = log.scrollHeight;
    });
    observer.observe(log, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [logEl]);

  const busy =
    isStreaming || confirmState.isLoading || undoState.isLoading || undoOperationState.isLoading;

  // B7: the interview resumed in this pane. Under its newest open question, the same
  // "I don't know yet" / "Skip for now" as the full-screen card (book plan P5).
  const openInterviewCard = [...messages].reverse().find(m => m.role === "assistant" && m.question);
  // The newest question is still waiting for an answer: the box's hint says it can wait.
  // AF3 (browser run): a question the person wrote past is no longer waiting (waitingQuestion).
  const openQuestion = Boolean(
    openInterviewCard && waitingQuestion(messages) === openInterviewCard,
  );
  // The Copilot asked in plain words (no answer box): the message box below is where to answer.
  const lastMessage = messages[messages.length - 1];
  const askedInWords = Boolean(
    lastMessage &&
    lastMessage.role === "assistant" &&
    !lastMessage.question &&
    !lastMessage.isStreaming &&
    typeof lastMessage.content === "string" &&
    lastMessage.content.trim().endsWith("?"),
  );
  const interviewTopic =
    openInterviewCard?.question?.interview &&
    // A go-live step or a "fix this answer" step is not a setup topic: it has no put-off link.
    !["golive", "fix"].includes(openInterviewCard.question.interview.topic) &&
    !openInterviewCard.answeredWith &&
    !openInterviewCard.answeredAnswer
      ? openInterviewCard.question.interview
      : null;

  // The open interview question's "put it off" action and its label.
  const skipLabel = !interviewTopic
    ? ""
    : interviewTopic.topic === "knowledge"
      ? INTERVIEW_COPY.addLater
      : interviewTopic.stage === "essentials"
        ? INTERVIEW_COPY.dontKnow
        : INTERVIEW_COPY.skip;
  const skipTopic = () => {
    if (!interviewTopic) return;
    void stream.send(skipLabel, {
      context,
      questionId: openInterviewCard?.question?.id,
      interview: { skip: interviewTopic.topic },
    });
  };

  // FX15 F8 (D-15): one box. While a question card waits for an answer, what is typed in the box
  // answers it (the card has no box of its own); its options stay as shortcuts.
  const waitingCard = openQuestion && !readOnly ? openInterviewCard : undefined;
  const sendFromBox = (text: string) => {
    const question = waitingCard?.question;
    if (!question) {
      send(text);
      return;
    }
    // The card's own "Skip for now" (or "I don't know yet") typed in the box is that action, not
    // an answer: sent as an answer, the Copilot re-asked the question (FX15 F8, donors at 1024).
    if (interviewTopic && text.trim().toLowerCase() === skipLabel.toLowerCase()) {
      skipTopic();
      return;
    }
    // SV3-12 (E-18): a question typed while a card waits is a question, not its answer: it was
    // stamped "Answered" on the languages card. The card stays open.
    if (isTypedQuestion(text)) {
      send(text);
      return;
    }
    const custom =
      question.allowCustom &&
      (question.kind === "singleSelect" ||
        question.kind === "multiSelect" ||
        question.kind === "dropdown");
    void answer({
      message: text,
      questionId: question.id,
      ...(custom ? { answer: { customValues: [text] } } : {}),
    });
  };

  const renderChanges = (message: AssistantCopilotFeedItem) =>
    (message.changes ?? []).map(change => (
      <ChangeCard
        key={change.eventId}
        change={change}
        onUndo={onUndo}
        busy={busy || readOnly}
        onOpenSetting={onOpenSetting}
      />
    ));

  const renderExtras = (message: AssistantCopilotFeedItem) => (
    <div className="ally-copilot__extras">
      {interviewTopic &&
        message.id === openInterviewCard?.id &&
        !readOnly &&
        // Build lane: a required step that already shows answers to tap needs no "I don't know
        // yet" (it only offered the same answers again, and read like a stray line).
        // Build in minutes: nor a step whose own answers already end in "Skip for now".
        !(interviewTopic.topic !== "knowledge" && (message.question?.options?.length ?? 0) > 0) && (
          <div>
            <Button
              variant="ghost"
              disabled={busy}
              data-testid="copilot-interview-skip"
              onClick={skipTopic}
            >
              {skipLabel}
            </Button>
          </div>
        )}
      <AssistantCopilotQuotes quotes={message.quotes ?? []} />
      {!message.question && renderChanges(message)}
      {(message.confirmations ?? []).map(card => (
        <ConfirmCard
          key={card.id}
          card={card}
          onAnswer={onConfirm}
          busy={busy}
          readOnly={readOnly}
          chatbotId={chatbotId}
          messageId={message.serverId}
        />
      ))}
      {(message.tryIts ?? []).map(tryIt => (
        <div key={tryIt.id} data-testid="copilot-try-it">
          <Button
            variant="secondary"
            disabled={!onTryIt || readOnly}
            onClick={() => onTryIt?.(tryIt.question)}
            aria-describedby={`try-note-${tryIt.id}`}
          >
            {S.tryIt.button}: {tryIt.question}
          </Button>
          <p id={`try-note-${tryIt.id}`} className="ally-copilot__muted">
            {S.tryIt.note}
          </p>
        </div>
      ))}
      {(message.headsUps ?? []).map((headsUp: AssistantCopilotHeadsUp) => (
        <AssistantCopilotHeadsUpCard
          key={`${headsUp.key}-${headsUp.source}`}
          headsUp={headsUp}
          readOnly={readOnly}
          onFix={h => send(S.headsUp.fixMessage(h.what, h.fix))}
          onLeave={leaveHeadsUp}
          why={<WhyLink chatbotId={chatbotId} lever={headsUp.lever} />}
        />
      ))}
      {(message.aiCards ?? []).map(card => (
        <AiCostCardView
          key={card.id}
          card={card}
          chatbotId={chatbotId}
          readOnly={readOnly}
          onAsk={send}
        />
      ))}
      {(message.openSteps ?? []).map((step: AssistantCopilotOpenStep) => (
        <Button
          key={step.item}
          variant="ghost"
          disabled={!onOpenStep}
          onClick={() => onOpenStep?.(step.item)}
        >
          {S.openStep}: {step.message}
        </Button>
      ))}
      {message.scheduled && (
        <span className="ally-badge" data-testid="copilot-scheduled">
          {S.analysis.scheduled}
        </span>
      )}
      {(message.analyses ?? []).map((analysis, index) => (
        <CopilotAnalysisCard key={`${analysis.name}-${index}`} analysis={analysis} />
      ))}
      <CopilotNotices
        refusals={message.refusals}
        openScreens={message.openScreens}
        onOpenScreen={onOpenScreen}
        canOpenScreen={canOpenScreen}
      />
      {message.role === "assistant" && !message.isStreaming && Boolean(message.receipt) && (
        <AgentReceipt
          receipt={
            // FX17 F2 (CL-11): warnings a later clean turn settled are gone.
            settled.has(message.id)
              ? { ...(message.receipt as object), warnings: [] }
              : message.receipt
          }
        />
      )}
    </div>
  );

  return (
    <section
      className="ds-type-body-compact ally-copilot"
      data-look="good-bots"
      aria-label={S.title}
      data-testid="assistant-copilot"
    >
      {/* TE1 UI (11 Dec): no "Copilot" heading here; the panel's own title (and the section's
          name for screen readers) already say it. */}
      <div className="ally-copilot__head">
        {/* TE1 UI audit (W6): one toolbar row, these two on the right. */}
        <div className="ally-copilot__tools">
          <Button
            variant="ghost"
            size="sm"
            disabled={catchUpState.isFetching}
            onClick={() =>
              void loadCatchUp(chatbotId)
                .unwrap()
                .then(setCatchUp)
                .catch(() => setNotice(S.catchUp.failed))
            }
          >
            {S.catchUp.button}
          </Button>
          {!readOnly && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              data-testid="copilot-check"
              onClick={() => void stream.send(S.check.message, { context, learn, mode: "check" })}
            >
              {S.check.button}
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <InlineMessage tone="warning" onClose={() => setNotice(null)} closeLabel={en.common.close}>
          {notice}
        </InlineMessage>
      )}

      <div
        ref={attachLog}
        onScroll={onLogScroll}
        className="ally-copilot__log"
        data-testid="copilot-log"
        role="log"
        aria-label={S.region}
        // The announcer below speaks each finished reply once; the log itself stays quiet, so a
        // streamed reply is never read token by token.
        aria-live="off"
      >
        {welcome}
        {messages.length === 0 && !welcome && (
          <>
            <p className="ally-copilot__muted">{S.empty}</p>
            {/* TE1 UI (11 Dec): four example asks, each sent as the person's own message. */}
            {!readOnly && (
              <div
                role="group"
                className="ally-chat__actions ally-copilot__examples"
                aria-label={S.examples.label}
                data-testid="copilot-examples"
              >
                {(examples ?? S.examples.items).map(text => (
                  <Button
                    key={text}
                    variant="secondary"
                    size="sm"
                    wrap
                    disabled={busy}
                    onClick={() => send(text)}
                  >
                    {text}
                  </Button>
                ))}
              </div>
            )}
          </>
        )}
        {messages.map((message, index) => (
          <div key={message.id} className="ally-copilot__turn">
            {message.role === "user" && (
              <p className="ds-type-caption ally-copilot__who">{message.author ?? S.you}</p>
            )}
            {message.deleted ? (
              <p className="ally-copilot__deleted">{S.deleted}</p>
            ) : message.errorCode === "credits_required" ? (
              // TE1 UI: one short line and the way on, never a clipped error. FX17 F4: a limit
              // says so; CL-12: once a later turn worked it is marked sorted, with no action.
              <CreditsLine message={message} sorted={creditsSorted.has(message.id)} />
            ) : (
              <>
                {/* FX15 D-11: a turn that saved something and asks the next question shows what was
                  saved first, so the question is last and the owner reads down to it. */}
                {/* Build lane (25 Dec): what the Copilot said with its question (the test
                  result, "it's ready") is shown above the card, not dropped. */}
                {message.question &&
                  typeof message.content === "string" &&
                  message.content.trim() &&
                  !/^(Saved\.|Kept as it is\.)$/.test(message.content.trim()) && (
                    <div className="ally-chat__tile" data-testid="copilot-turn-said">
                      {message.content}
                    </div>
                  )}
                {message.question && (message.changes?.length ?? 0) > 0 && (
                  <div className="ally-copilot__extras" data-testid="copilot-turn-changes">
                    {renderChanges(message)}
                  </div>
                )}
                <ChatMessage
                  message={
                    // Suggested replies under the latest message only, and never for a read-only member.
                    index === messages.length - 1 && !readOnly
                      ? { ...message, suggestedActions: suggestedReplies(message) }
                      : message
                  }
                  onSendSuggestion={send}
                  onAnswerQuestion={answer}
                  onRetry={() => void stream.retry()}
                  disabled={busy || readOnly}
                  compactQuestions
                  answerOutside
                  onHelpDecide={q => send(S.helpDecideMessage(q.prompt))}
                  offerRecommendation
                />
              </>
            )}
            {renderExtras(message)}
          </div>
        ))}
        {/* S-159: the weekly check and the catch-up sit at the end of the conversation and scroll
            with it; pinned above the log they took most of the panel and left the talk a sliver. */}
        <AssistantCopilotCheckCard
          chatbotId={chatbotId}
          busy={busy}
          readOnly={readOnly}
          onLookInto={() =>
            void stream.send(S.check.weekMessage, { context, learn, mode: "check" })
          }
        />

        {catchUp && (
          <div
            className="ds-type-body-compact ally-copilot__card"
            role="region"
            aria-label={S.catchUp.heading}
          >
            <p className="ally-copilot__strong">{S.catchUp.heading}</p>
            <ul className="ally-copilot__bullets">
              {catchUp.lines.map((line, index) => (
                <li key={`${line.text}-${index}`}>{line.text}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <AgentAnnouncer announcement={announcement} skipInitial={false} />

      {readOnly ? (
        <p className="ally-copilot__muted">{S.readOnly}</p>
      ) : (
        <>
          {isStreaming && (
            <div className="ally-copilot__status" data-testid="copilot-status">
              <Spinner label={activityLabel(stream.activity)} showLabel />
            </div>
          )}
          {knowledge.progress && (
            <div className="ally-copilot__status" data-testid="copilot-adding">
              <Spinner
                label={S.attach[knowledge.progress.step](knowledge.progress.title)}
                showLabel
              />
            </div>
          )}
          {knowledge.error && (
            <InlineMessage
              tone="danger"
              onClose={knowledge.clearError}
              closeLabel={en.common.close}
            >
              {knowledge.error}
            </InlineMessage>
          )}
          <ChatComposer
            onSend={sendFromBox}
            onStop={stream.stop}
            isStreaming={isStreaming}
            placeholder={
              askedInWords
                ? S.placeholderAnswer
                : waitingCard?.question
                  ? S.placeholderAnswerTo(waitingCard.question.prompt)
                  : S.placeholder
            }
            attach={{
              linkIn: draft => {
                const url = firstLink(draft);
                return url ? { url, label: S.attach.link(linkHost(url)) } : null;
              },
              onLink: url =>
                void knowledge.addLink(url).then(title => {
                  if (title) send(S.attach.added(title));
                }),
              onFile: file =>
                void knowledge.addFile(file).then(title => {
                  if (title) send(S.attach.added(title));
                }),
              accept: KNOWLEDGE_FILE_ACCEPT,
              busy: knowledge.busy,
              strings: S.attach,
            }}
          />
        </>
      )}
    </section>
  );
};

/**
 * SV3-12: what reads as a question rather than an answer to a card: it ends in a question mark,
 * or opens with a question word (English, Hinglish, Hindi, Marathi).
 */
export function isTypedQuestion(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t) return false;
  if (/[?？]$/.test(t)) return true;
  if (/^(how|what|why|where|when|which|who)(\s|$)/.test(t)) return true;
  // Hinglish, Hindi and Marathi put the question word mid-sentence ("ye kaise karun").
  return /(^|\s)(kaise|kyun|kyon|kahan|कैसे|क्यों|कहाँ|कसे|कुठे|केव्हा)(\s|$)/.test(t);
}
