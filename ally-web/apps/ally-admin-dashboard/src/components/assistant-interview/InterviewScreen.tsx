import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useDispatch } from "react-redux";

import {
  Button as DsButton,
  Card,
  FileInput,
  type FileInputHandle,
  Input as DsInput,
  Progress,
  Textarea,
  ToggleChip,
} from "@ally-ui-mono/design-system";
import {
  useAddBookChunkMutation,
  useAnswerAssistantCopilotConfirmationMutation,
  useExitAssistantInterviewMutation,
  useFinishAssistantInterviewMutation,
  useGetAssistantCopilotThreadQuery,
} from "@api";
import {
  AgentAnnouncement,
  AgentAnnouncer,
  AgentAnswerPayload,
  ChatComposer,
  QuestionCard,
  questionCardIds,
} from "@components/agent-chat";
import { ConfirmCard } from "@components/assistant-copilot/AssistantCopilotPanel";
import { CopilotNotices } from "@components/assistant-copilot/CopilotNotices";
import { en } from "@constants";
import { useAssistantCopilotStream } from "@hooks/useAssistantCopilotStream";
import { assistantCopilotActions as copilotActions } from "@reducer/assistantCopilotReducer";
import type {
  AgentQuestionEvent,
  AssistantCopilotConfirmation,
  AssistantCopilotFeedItem,
  InterviewState,
  InterviewTurnInput,
} from "@types";

import { IV } from "./copy";
import { FirstWinCard } from "./FirstWinCard";
import { openCards } from "./openCards";
import { BUILD_COPY } from "../../pages/Onboarding/create/copy";
import { SOURCE_ACCEPT, filesOk } from "../../pages/Onboarding/create/useSources";

import "./interview.css";

/** "Still thinking…" appears once a reply has taken this long (SC §2: over 8 seconds). */
export const SLOW_REPLY_MS = 8_000;

/** How often the interview looks again while documents are being read (RX1 C8d). */
export const READING_POLL_MS = 10_000;

/** Error codes that mean credits, not an outage (ally-be ASSISTANT_COPILOT_ERROR_CODES). */
const CREDIT_CODES = new Set(["credits_required", "owner_runs_used_up"]);

/** The newest question nobody has answered yet, and the reply text that came with its turn. */
export const pendingQuestion = (
  messages: AssistantCopilotFeedItem[],
): AssistantCopilotFeedItem | null => {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === "user") return null;
    if (m.question && !m.answeredWith && !m.answeredAnswer) return m;
  }
  return null;
};

/** The newest finished reply text (what the copilot said around the question). */
const lastReply = (messages: AssistantCopilotFeedItem[]): AssistantCopilotFeedItem | null => {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === "user") return null;
    if (!m.question && (m.content || m.error)) return m;
  }
  return null;
};

export interface InterviewScreenProps {
  chatbotId: string;
  draftId: string;
  state: InterviewState;
  /** The knowledge book is on for this assistant: "Paste some text" adds a typed passage. */
  bookEnabled: boolean;
  addFiles: (files: File[]) => Promise<unknown>;
  addAddress: (address: string) => Promise<unknown>;
  /** The interview state may have moved (after every turn and every source added). */
  refresh: () => void;
  /** Leave the full-screen interview for the workspace; `test` = "Try it now". */
  onLeave: (to: "test" | "copilot" | "form") => void;
}

/**
 * The first-time interview, full screen (book plan P5, stories A2, A4, B1–B6, B10, X3, X4).
 *
 * One calm column, one question at a time, run by the saved copilot. Above it, one line for where
 * the interview stands ("Step 2 of 5 · Who it serves"), a thin progress bar, and the essentials
 * as small steps in the order they are asked: each answered one is ticked and goes back to its
 * question. The question is a heading with one answer box and one row under it: Next, then the
 * quiet "Suggest a few" or "You decide" and "I don't know yet" or "Skip for now". The copilot's
 * own box opens in place only on request. At the knowledge essential, the three ways to add
 * something, then the first win (B10).
 *
 * The form and preview stay locked until the five essentials are in (the list is ally-be's
 * `config/interview.config.ts`). If the copilot fails again after one retry, or credits are out,
 * the emergency exit opens the form with the answers so far.
 *
 * Accessibility (X6): the card's prompt takes focus as each question arrives (full screen only),
 * one live region says each question once with its position, and every action is a button in
 * reading order.
 */
export const InterviewScreen: React.FC<InterviewScreenProps> = ({
  chatbotId,
  draftId,
  state,
  bookEnabled,
  addFiles,
  addAddress,
  refresh,
  onLeave,
}) => {
  const thread = useGetAssistantCopilotThreadQuery(chatbotId);
  const stream = useAssistantCopilotStream(chatbotId, () => {
    void thread.refetch();
    refresh();
  });
  const { hydrate, messages, isStreaming } = stream;
  const dispatch = useDispatch();
  const [answerCard, answering] = useAnswerAssistantCopilotConfirmationMutation();
  const [cardProblem, setCardProblem] = useState<string | null>(null);
  const cards = useMemo(() => openCards(messages), [messages]);
  const onCard = async (card: AssistantCopilotConfirmation, accept: boolean) => {
    setCardProblem(null);
    try {
      const result = await answerCard({ chatbotId, confirmationId: card.id, accept }).unwrap();
      dispatch(
        copilotActions.settleConfirmation({
          chatbotId,
          confirmationId: card.id,
          answer: accept ? "confirmed" : "declined",
          change: result.change,
        }),
      );
      refresh();
    } catch {
      setCardProblem(IV.cardFailed);
    }
  };
  const [exit] = useExitAssistantInterviewMutation();
  const [finish, finishing] = useFinishAssistantInterviewMutation();
  const [failures, setFailures] = useState(0);
  const [slow, setSlow] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [firstWinOff, setFirstWinOff] = useState(false);
  // B4: the "ready to try" moment is shown once; "Keep going" carries on here.
  const [readySeen, setReadySeen] = useState(false);
  const [announcement, setAnnouncement] = useState<AgentAnnouncement | null>(null);
  // "Ask the copilot instead": the free-text box opens in place, one way to answer at a time.
  const [copilotOpen, setCopilotOpen] = useState(false);

  useEffect(() => {
    if (thread.data?.messages) hydrate(thread.data.messages);
  }, [thread.data, hydrate]);

  const send = useCallback(
    (
      text: string,
      opts: {
        interview?: InterviewTurnInput;
        payload?: AgentAnswerPayload;
        /** The open card this reply settles (skip, "You decide", "Suggest a few"). */
        settles?: string;
      } = {},
    ) =>
      stream.send(opts.payload?.message ?? text, {
        context: { screen: "interview" },
        ...(opts.payload
          ? { questionId: opts.payload.questionId, answer: opts.payload.answer }
          : opts.settles
            ? { questionId: opts.settles }
            : {}),
        ...(opts.interview ? { interview: opts.interview } : {}),
      }),
    [stream],
  );

  // A turn that failed: count it (X4, "after one failed retry"); a turn that worked resets it.
  const last = messages[messages.length - 1];
  const lastError = last && last.role === "assistant" && !last.isStreaming ? last.error : null;
  const lastCode = (last as { errorCode?: string } | undefined)?.errorCode ?? null;
  const settledId = last && !last.isStreaming ? last.id : null;
  const counted = useRef<string | null>(null);
  useEffect(() => {
    // Count saved rows only: a failed turn is first a local row, then the same turn's server row
    // after the thread is read again, and must count once.
    if (!settledId || !settledId.startsWith("srv_") || counted.current === settledId) return;
    counted.current = settledId;
    setFailures(f => (lastError ? f + 1 : 0));
  }, [settledId, lastError]);

  const creditsOut = Boolean(lastError && lastCode && CREDIT_CODES.has(lastCode));
  const aiDown = !creditsOut && failures >= 2;

  // SC §2: a typing indicator, then "Still thinking…" past 8 seconds.
  useEffect(() => {
    if (!isStreaming) {
      setSlow(false);
      return undefined;
    }
    const timer = setTimeout(() => setSlow(true), SLOW_REPLY_MS);
    return () => clearTimeout(timer);
  }, [isStreaming]);

  const pending = pendingQuestion(messages);
  const reply = lastReply(messages);
  const latestTurn = [...messages].reverse().find(m => m.role === "assistant") ?? null;
  // What the copilot said around the question, unless it only repeats the question itself.
  const saidWith = (() => {
    const text = (pending ? pending.content : reply?.content)?.trim();
    if (!text) return null;
    const prompt = pending?.question?.prompt?.trim();
    if (!prompt) return text;
    if (text === prompt || prompt.startsWith(text)) return null;
    // The card already shows the question: drop it from the end of what was said.
    const rest = text.endsWith(prompt) ? text.slice(0, -prompt.length).trim() : text;
    return rest && !rest.startsWith(prompt) ? rest : null;
  })();
  const pendingIsChoice = Boolean(pending?.question && pending.question.kind !== "freeText");
  const next = state.next;
  const position = next ? IV.announcePosition(state.stageLabel, next.position, next.total) : "";

  // Spike Q3: each new question is said once, with its position.
  useEffect(() => {
    if (pending?.question && !isStreaming) {
      setAnnouncement({ key: pending.id, text: `${position}${pending.question.prompt}` });
    }
  }, [pending?.id, isStreaming]); // eslint-disable-line react-hooks/exhaustive-deps

  // A turn that asked nothing while something is left to ask (a resumed interview, or a reply
  // that only said a document is still being read): ask for the next question. RX1 C8d: also
  // once the form is unlocked, and again when the documents being read are ready. At most one
  // carry-on in a row, so a copilot that again asks nothing never loops.
  const kickedRow = useRef<string | null>(null);
  const kickedInRow = useRef(0);
  const readingBefore = useRef(state.sourcesReading ?? 0);
  useEffect(() => {
    const reading = state.sourcesReading ?? 0;
    // The documents finished being read: one more carry-on is allowed.
    if (readingBefore.current > 0 && reading === 0) kickedInRow.current = 0;
    readingBefore.current = reading;
  }, [state.sourcesReading]);
  useEffect(() => {
    if (thread.isLoading || isStreaming || !thread.data) return;
    // Read from the server rows, not the feed: the feed is hydrated a render later, and a
    // kick decided on an empty feed would talk over the question just written.
    const rows = thread.data.messages ?? [];
    const lastRow = rows[rows.length - 1];
    if (!lastRow) return;
    if ((lastRow.questions ?? []).length) {
      kickedInRow.current = 0;
      return;
    }
    const askedNothing = lastRow.role === "assistant" && !lastRow.streaming && !lastRow.error;
    const rowKey = `${lastRow.id}:${state.sourcesReading ?? 0}`;
    if (!askedNothing || !next || state.finished || kickedRow.current === rowKey) return;
    if (kickedInRow.current >= 1) return;
    kickedRow.current = rowKey;
    kickedInRow.current += 1;
    void send(IV.carryOn, { interview: { resume: true } });
  }, [thread.isLoading, thread.data, isStreaming, next?.id, state.sourcesReading]); // eslint-disable-line react-hooks/exhaustive-deps

  // RX1 C8d: while documents are being read, look again now and then, so the interview hears
  // when they are ready.
  useEffect(() => {
    if (!state.sourcesReading) return undefined;
    const timer = setInterval(refresh, READING_POLL_MS);
    return () => clearInterval(timer);
  }, [state.sourcesReading, refresh]);

  const topic = pending?.question
    ? ((pending.question as { interview?: { topic?: string } }).interview?.topic ?? next?.id)
    : next?.id;
  const isEssential = state.essentials.some(e => e.id === topic);
  const atKnowledge = topic === "knowledge" || next?.id === "knowledge";
  const knowledgeDone = state.essentials.find(e => e.id === "knowledge")?.done ?? false;
  const hasSource = Boolean(state.essentials.find(e => e.id === "knowledge" && e.done && !e.later));
  const busy = isStreaming || finishing.isLoading;

  const skip = () => {
    if (!topic) return;
    const label = next?.dontKnow === "later" ? IV.addLater : isEssential ? IV.dontKnow : IV.skip;
    void send(label, { interview: { skip: topic }, settles: pending?.question?.id });
  };

  const openFormEarly = async (reason: "ai_unavailable" | "credits") => {
    try {
      await exit({ chatbotId, reason }).unwrap();
    } finally {
      refresh();
      onLeave("form");
    }
  };

  const onFinish = async () => {
    const result = await finish(chatbotId).unwrap();
    const s = result.state;
    setSummary(
      IV.finishSummary(
        s.filled.map(f => f.label),
        s.todo.map(t => t.label),
      ),
    );
  };

  const stageLine = next
    ? next.stage === "essentials"
      ? IV.step(next.position, next.total, next.label)
      : IV.deeperStep(state.stageLabel, next.label)
    : state.stageLabel;

  const skipLabel = next?.dontKnow === "later" ? IV.addLater : isEssential ? IV.dontKnow : IV.skip;
  // The quiet ways to answer, on the same row as Next.
  const quietActions = pending?.question && topic && (
    <>
      {!pendingIsChoice && next?.dontKnow !== "later" && (
        <DsButton
          variant="ghost"
          disabled={busy}
          onClick={() => void send(IV.suggest, { settles: pending?.question?.id })}
        >
          {IV.suggest}
        </DsButton>
      )}
      {pendingIsChoice && (
        <DsButton
          variant="ghost"
          disabled={busy}
          onClick={() => void send(IV.youDecide, { settles: pending?.question?.id })}
        >
          {IV.youDecide}
        </DsButton>
      )}
      <DsButton
        variant="ghost"
        disabled={busy}
        onClick={skip}
        aria-describedby={!isEssential ? "iv-skip-hint" : undefined}
        data-testid="interview-skip"
      >
        {skipLabel}
      </DsButton>
      {!isEssential && (
        <span id="iv-skip-hint" className="sr-only">
          {IV.skipHint}
        </span>
      )}
      {state.canFinish && (
        <DsButton variant="ghost" disabled={busy} onClick={() => void onFinish()}>
          {IV.finish}
        </DsButton>
      )}
    </>
  );

  const knowledgeAdder = atKnowledge && !knowledgeDone && (
    <KnowledgeAdder
      chatbotId={chatbotId}
      bookEnabled={bookEnabled}
      addFiles={addFiles}
      addAddress={addAddress}
      onAdded={() => {
        refresh();
        void send(IV.knowledge.heading, { interview: { resume: true } });
      }}
    />
  );

  // The plain answer box (typed answers and single choices); the rarer multi-pick kinds keep the
  // shared card, which knows how to gather a set.
  const plainAnswer =
    pending?.question &&
    (pending.question.kind === "freeText" || pending.question.kind === "singleSelect");

  return (
    <section
      data-look="good-bots"
      className="ally-v2 ally-gb ally-iv"
      aria-label={IV.region}
      data-testid="interview-screen"
    >
      <header className="ally-iv__head">
        <p className="ally-iv__stage" data-testid="interview-stage">
          {stageLine}
        </p>
        <Progress
          value={(state.essentialsDone / Math.max(1, state.essentialsTotal)) * 100}
          label={IV.progressLabel(state.essentialsDone, state.essentialsTotal)}
        />
        <InterviewSteps
          state={state}
          currentId={next?.stage === "essentials" ? next.id : null}
          disabled={busy}
          onChange={id => void send(IV.change(labelOf(state, id)), { interview: { revisit: id } })}
        />
        {!state.unlocked && (
          <p
            className="ds-type-body-compact text-ds-muted ally-iv__locked"
            data-testid="interview-locked"
          >
            {IV.afterEssentials}
          </p>
        )}
        {state.todo.length > 0 && (
          <p className="ds-type-body-compact text-ds-muted">{IV.todo(state.todo.length)}</p>
        )}
      </header>

      {state.unlocked && !state.emergency && !summary && !readySeen && (
        <Card>
          <div className="ally-iv__ready" data-testid="interview-ready">
            <p className="ally-iv__ready-title" role="status">
              <span className="ally-iv__ready-wide">{IV.ready}</span>
              <span className="ally-iv__ready-phone">{IV.readyPhone}</span>
            </p>
            <div className="ally-iv__row">
              <DsButton
                variant="primary"
                onClick={() => onLeave("test")}
                data-testid="interview-try"
              >
                {IV.tryNow}
              </DsButton>
              <DsButton
                variant="secondary"
                disabled={!next || busy}
                onClick={() => {
                  setReadySeen(true);
                  if (!pending) void send(IV.carryOn, { interview: { resume: true } });
                }}
              >
                {IV.keepGoing}
              </DsButton>
              {state.canFinish && (
                <DsButton variant="ghost" onClick={() => void onFinish()} disabled={busy}>
                  {IV.finish}
                </DsButton>
              )}
            </div>
          </div>
        </Card>
      )}

      {summary && (
        <Card>
          <div className="ally-iv__ready" data-testid="interview-summary">
            <p role="status">{summary}</p>
            <div>
              <DsButton variant="primary" onClick={() => onLeave("copilot")}>
                {IV.openForm}
              </DsButton>
            </div>
          </div>
        </Card>
      )}

      {(creditsOut || aiDown) && (
        <Card>
          <div className="ally-iv__exit" data-testid="interview-exit">
            <p role="alert">{creditsOut ? IV.creditsOut : IV.aiDown}</p>
            <div>
              <DsButton
                variant="primary"
                onClick={() => void openFormEarly(creditsOut ? "credits" : "ai_unavailable")}
              >
                {IV.openForm}
              </DsButton>
            </div>
          </div>
        </Card>
      )}

      <div className="ally-iv__main">
        {/* What the copilot said with this question (what it saved, why it asks), or its last
            reply when it asked nothing. */}
        {saidWith && (
          <p className="ally-iv__reply" data-testid="interview-reply">
            {saidWith}
          </p>
        )}
        {/* RX1 C6: a refusal's fixed line, or the screen it would open, from the latest turn. */}
        {latestTurn && (
          <CopilotNotices refusals={latestTurn.refusals} openScreens={latestTurn.openScreens} />
        )}
        {reply?.error && !creditsOut && !aiDown && (
          <div className="ally-iv__problem" role="alert">
            <p className="ally-error-gap ds-type-caption text-ds-danger">{reply.error}</p>
            <div>
              <DsButton variant="secondary" onClick={() => void stream.retry()}>
                {IV.tryAgain}
              </DsButton>
            </div>
          </div>
        )}

        {isStreaming && !pending && (
          <p className="ally-iv__typing" aria-live="off">
            <span className="ally-iv__dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="sr-only">{IV.thinkingSr}</span>
            {slow && <span className="ds-type-body-compact text-ds-muted">{IV.thinkingSlow}</span>}
          </p>
        )}

        {!pending && !isStreaming && thread.isLoading && (
          <p className="ds-type-body-compact text-ds-muted">{IV.loading}</p>
        )}

        {cards.map(({ card, messageId }) => (
          <div key={card.id} className="ally-iv__draft" data-testid="interview-draft-card">
            <ConfirmCard
              card={card}
              onAnswer={(c, accept) => void onCard(c, accept)}
              busy={answering.isLoading || isStreaming}
              readOnly={false}
              chatbotId={chatbotId}
              messageId={messageId}
            />
          </div>
        ))}
        {cardProblem && (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {cardProblem}
          </p>
        )}

        {pending?.question && (
          <Card>
            <div className="ally-iv__card" data-testid="interview-card">
              {plainAnswer ? (
                <AnswerBox
                  key={pending.question.id}
                  question={pending.question}
                  disabled={busy}
                  hideAnswer={copilotOpen}
                  onAnswer={payload => send(payload.message, { payload })}
                  actions={quietActions}
                  actionsLabel={stageLine}
                />
              ) : (
                <>
                  <div className="ally-iv__shared">
                    <QuestionCard
                      key={pending.question.id}
                      question={pending.question}
                      onAnswer={payload => send(payload.message, { payload })}
                      disabled={busy}
                      focusOnMount
                      strings={{ addCustom: IV.somethingElse }}
                    />
                  </div>
                  {!copilotOpen && (
                    <div className="ally-iv__row" role="group" aria-label={stageLine}>
                      {quietActions}
                    </div>
                  )}
                </>
              )}
              {knowledgeAdder}
            </div>
          </Card>
        )}

        {!pending?.question && knowledgeAdder && (
          <Card>
            <div className="ally-iv__card">{knowledgeAdder}</div>
          </Card>
        )}

        {!pending && !isStreaming && next && messages.length > 0 && !lastError && (
          <div>
            <DsButton
              variant="primary"
              onClick={() => void send(IV.carryOn, { interview: { resume: true } })}
            >
              {IV.continueButton}
            </DsButton>
          </div>
        )}

        {/* One way to answer at a time: the copilot box opens in place, on request. */}
        <div className="ally-iv__copilot">
          <DsButton
            variant="link"
            aria-expanded={copilotOpen}
            onClick={() => setCopilotOpen(open => !open)}
            data-testid="interview-ask-copilot"
          >
            {copilotOpen && plainAnswer ? IV.answerHere : IV.askCopilot}
          </DsButton>
          {copilotOpen && (
            <ChatComposer
              onSend={text => {
                setCopilotOpen(false);
                void send(text);
              }}
              onStop={stream.stop}
              isStreaming={isStreaming}
              placeholder={IV.composerLabel}
              borderless
            />
          )}
        </div>

        {hasSource && !firstWinOff && (
          <FirstWinCard
            chatbotId={chatbotId}
            draftId={draftId}
            onWrong={message => void send(message)}
            onSkip={() => setFirstWinOff(true)}
          />
        )}
      </div>

      <AgentAnnouncer announcement={announcement} skipInitial={false} />
    </section>
  );
};

const labelOf = (state: InterviewState, id: string) =>
  [...state.essentials, ...state.templateQuestions, ...state.deeper].find(t => t.id === id)
    ?.label ?? id;

/**
 * The five essentials as small steps, in the order they are asked (B1, B2): each answered one is
 * ticked (a mark and a word, never colour alone) and goes back to that question when pressed; the
 * one being asked now is marked as the current step.
 */
const InterviewSteps: React.FC<{
  state: InterviewState;
  currentId: string | null;
  disabled: boolean;
  onChange: (id: string) => void;
}> = ({ state, currentId, disabled, onChange }) => {
  const filled = useMemo(() => new Set(state.filled.map(f => f.id)), [state.filled]);
  return (
    <nav className="ally-iv__steps" aria-label={IV.filledRegion} data-testid="interview-strip">
      <ol className="ally-iv__steps-list">
        {state.essentials.map(e => {
          const current = e.id === currentId;
          const cls = `ally-iv__step${e.done ? " ally-iv__step--done" : ""}${
            current ? " ally-iv__step--current" : ""
          }`;
          return (
            <li key={e.id}>
              {e.done && filled.has(e.id) && !current ? (
                <ToggleChip
                  outline
                  disabled={disabled}
                  aria-label={IV.change(e.label)}
                  onClick={() => onChange(e.id)}
                >
                  <span aria-hidden="true">✓</span> {e.label}
                </ToggleChip>
              ) : (
                <span className={cls} aria-current={current ? "step" : undefined}>
                  {e.done && <span aria-hidden="true">✓</span>}
                  {e.label}
                  {e.done && <span className="sr-only"> ✓</span>}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

/**
 * One question, answered in one box: the question as a heading (it takes focus when it arrives),
 * a box that grows with the answer, and one row under it, Next and the quiet ways to answer. A
 * choice's options (and the copilot's "Suggest a few") are chips that fill the box; Next sends
 * the pick as the option it is, or the edited words as the author's own.
 */
const AnswerBox: React.FC<{
  question: AgentQuestionEvent;
  disabled: boolean;
  /** The copilot box is open instead: the heading stays, the answer box steps aside. */
  hideAnswer: boolean;
  onAnswer: (payload: AgentAnswerPayload) => Promise<boolean>;
  actions: React.ReactNode;
  actionsLabel: string;
}> = ({ question, disabled, hideAnswer, onAnswer, actions, actionsLabel }) => {
  const Q = en.agentChat.question;
  const ids = questionCardIds(question.id);
  const boxId = `iv-answer-${ids.prompt}`;
  const hintId = `${boxId}-hint`;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState(false);
  const options = useMemo(() => {
    const list = Array.isArray(question.options) ? question.options : [];
    return [...list].sort(
      (a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)),
    );
  }, [question.options]);

  // Q5: the question takes focus as it arrives, so it is read first.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // The box grows with what is typed (up to the CSS max-height).
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
  }, [text, hideAnswer]);

  const picked = options.find(o => o.label.trim() === text.trim()) ?? null;

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || disabled || sending) return;
    const payload: AgentAnswerPayload = picked
      ? {
          message: picked.label,
          questionId: question.id,
          answer: { selectedOptionIds: [picked.id] },
        }
      : question.kind === "singleSelect" && question.allowCustom
        ? { message: trimmed, questionId: question.id, answer: { customValues: [trimmed] } }
        : { message: trimmed, questionId: question.id };
    setSending(true);
    setRefused(false);
    void onAnswer(payload).then(delivered => {
      setSending(false);
      if (delivered === false) {
        setRefused(true);
        boxRef.current?.focus();
      }
    });
  };

  return (
    <div className="ally-iv__answer-box">
      <h2 id={ids.prompt} ref={headingRef} tabIndex={-1} className="ds-type-h3 ally-iv__question">
        {question.prompt}
      </h2>
      {question.rationale && (
        <p className="ds-type-body-compact text-ds-muted">{question.rationale}</p>
      )}
      {!hideAnswer && (
        <>
          {options.length > 0 && (
            <div className="ally-iv__chips" role="group" aria-labelledby={ids.prompt}>
              {options.map(option => (
                <ToggleChip
                  key={option.id}
                  selected={picked?.id === option.id}
                  disabled={disabled || sending}
                  onClick={() => {
                    setText(picked?.id === option.id ? "" : option.label);
                    boxRef.current?.focus();
                  }}
                >
                  {option.label}
                  {option.recommended ? ` · ${Q.recommended}` : ""}
                </ToggleChip>
              ))}
            </div>
          )}
          {picked?.description && (
            <p className="ds-type-body-compact text-ds-muted">{picked.description}</p>
          )}
          <Textarea
            ref={boxRef}
            id={boxId}
            aria-labelledby={ids.prompt}
            aria-describedby={hintId}
            rows={2}
            value={text}
            placeholder={Q.freeTextPlaceholder}
            disabled={sending}
            onChange={event => setText(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
          />
          <p id={hintId} className="ds-type-caption ally-iv__hint">
            {Q.enterHint}
          </p>
          {refused && (
            <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
              {Q.notSent}
            </p>
          )}
          <div className="ally-iv__row" role="group" aria-label={actionsLabel}>
            <DsButton
              variant="primary"
              disabled={disabled || sending || !text.trim()}
              onClick={submit}
              data-testid="interview-next"
            >
              {IV.next}
            </DsButton>
            {actions}
          </div>
        </>
      )}
    </div>
  );
};

/** The knowledge essential's three ways in (story K2): a file, a website, or pasted text. */
const KnowledgeAdder: React.FC<{
  chatbotId: string;
  bookEnabled: boolean;
  addFiles: (files: File[]) => Promise<unknown>;
  addAddress: (address: string) => Promise<unknown>;
  onAdded: () => void;
}> = ({ chatbotId, bookEnabled, addFiles, addAddress, onAdded }) => {
  const K = IV.knowledge;
  const [site, setSite] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [addChunk] = useAddBookChunkMutation();
  const fileRef = useRef<FileInputHandle>(null);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      const result = (await work()) as { failure?: { message?: string } | null } | undefined;
      if (result && result.failure) {
        setProblem(result.failure.message ?? K.failed);
        return;
      }
      onAdded();
    } catch (error) {
      const message = (error as { data?: { message?: string } })?.data?.message;
      setProblem(typeof message === "string" ? message : K.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ally-iv__knowledge" data-testid="interview-knowledge">
      <h3 className="ally-iv__knowledge-title">{K.heading}</h3>
      <div className="ally-iv__row">
        <DsButton variant="secondary" disabled={busy} onClick={() => fileRef.current?.open()}>
          {K.file}
        </DsButton>
        <FileInput
          ref={fileRef}
          multiple
          accept={SOURCE_ACCEPT}
          data-testid="interview-upload"
          onFiles={files => {
            if (!filesOk(files)) {
              setProblem(BUILD_COPY.start.fileLimits);
              return;
            }
            void run(() => addFiles(files));
          }}
        />
      </div>
      <form
        className="ally-iv__row"
        onSubmit={event => {
          event.preventDefault();
          if (site.trim()) void run(() => addAddress(site.trim()));
        }}
      >
        <div className="ally-field">
          <label className="ally-field__label ds-type-label" htmlFor="iv-site">
            {K.siteLabel}
          </label>
          <DsInput
            id="iv-site"
            placeholder={K.sitePlaceholder}
            value={site}
            disabled={busy}
            onChange={event => setSite(event.target.value)}
          />
        </div>
        <DsButton variant="secondary" type="submit" disabled={busy || !site.trim()}>
          {K.siteAdd}
        </DsButton>
      </form>
      {bookEnabled && (
        <form
          className="ally-iv__col"
          onSubmit={event => {
            event.preventDefault();
            if (text.trim()) {
              void run(() => addChunk({ id: chatbotId, text: text.trim() }).unwrap());
            }
          }}
        >
          <div className="ally-field">
            <label className="ally-field__label ds-type-label" htmlFor="iv-text">
              {K.textLabel}
            </label>
            <Textarea
              id="iv-text"
              rows={4}
              value={text}
              disabled={busy}
              onChange={event => setText(event.target.value)}
            />
          </div>
          <div>
            <DsButton variant="secondary" type="submit" disabled={busy || !text.trim()}>
              {K.textAdd}
            </DsButton>
          </div>
        </form>
      )}
      {busy && (
        <p className="ds-type-body-compact text-ds-muted" role="status">
          {K.adding}
        </p>
      )}
      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
};
