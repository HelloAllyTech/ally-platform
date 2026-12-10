import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  useAddBookChunkMutation,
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
} from "@components/agent-chat";
import { Button, Input, Textarea } from "@components/v2";
import { useAssistantCopilotStream } from "@hooks/useAssistantCopilotStream";
import type { AssistantCopilotFeedItem, InterviewState, InterviewTurnInput } from "@types";

import { IV } from "./copy";
import { FirstWinCard } from "./FirstWinCard";
import { BUILD_COPY } from "../../pages/Onboarding/create/copy";
import { SOURCE_ACCEPT, filesOk } from "../../pages/Onboarding/create/useSources";

import "./interview.css";

/** "Still thinking…" appears once a reply has taken this long (SC §2: over 8 seconds). */
export const SLOW_REPLY_MS = 8_000;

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
 * One question at a time on the shared question card, run by the saved copilot. Above it, where
 * the interview stands ("Essentials 3 of 5 · then: Going deeper") and the slim strip of what the
 * answers have set, each with "Change" (back to that question). Under it, "I don't know yet" or
 * "Skip for now", "Suggest a few" or "You decide", and a composer for anything else. At the
 * knowledge essential, the three ways to add something, then the first win (B10).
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
  const [exit] = useExitAssistantInterviewMutation();
  const [finish, finishing] = useFinishAssistantInterviewMutation();
  const [failures, setFailures] = useState(0);
  const [slow, setSlow] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [firstWinOff, setFirstWinOff] = useState(false);
  // B4: the "ready to try" moment is shown once; "Keep going" carries on here.
  const [readySeen, setReadySeen] = useState(false);
  const [announcement, setAnnouncement] = useState<AgentAnnouncement | null>(null);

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

  // A resumed interview whose last turn asked nothing: ask for the next question once.
  const kicked = useRef(false);
  useEffect(() => {
    if (kicked.current || thread.isLoading || isStreaming || !thread.data) return;
    // Read from the server rows, not the feed: the feed is hydrated a render later, and a
    // kick decided on an empty feed would talk over the question just written.
    const rows = thread.data.messages ?? [];
    const lastRow = rows[rows.length - 1];
    const askedNothing =
      lastRow?.role === "assistant" &&
      !lastRow.streaming &&
      !lastRow.error &&
      !(lastRow.questions ?? []).length;
    if (askedNothing && next && !state.unlocked) {
      kicked.current = true;
      void send(IV.carryOn, { interview: { resume: true } });
    }
  }, [thread.isLoading, thread.data, isStreaming]); // eslint-disable-line react-hooks/exhaustive-deps

  const topic = pending?.question
    ? ((pending.question as { interview?: { topic?: string } }).interview?.topic ?? next?.id)
    : next?.id;
  const isEssential = state.essentials.some(e => e.id === topic);
  const atKnowledge = topic === "knowledge" || next?.id === "knowledge";
  const knowledgeDone = state.essentials.find(e => e.id === "knowledge")?.done ?? false;
  const hasSource = Boolean(state.essentials.find(e => e.id === "knowledge" && e.done && !e.later));
  const left = state.essentialsTotal - state.essentialsDone;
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
    ? IV.stage(state.stageLabel, next.position, next.total, next.stage === "essentials")
    : state.stageLabel;

  return (
    <section
      className="ally-v2 ally-gb ally-iv"
      aria-label={IV.region}
      data-testid="interview-screen"
    >
      <header className="ally-iv__head">
        <p className="ally-iv__stage" data-testid="interview-stage">
          {stageLine}
        </p>
        {!state.unlocked && (
          <p className="ally-small ally-iv__locked" data-testid="interview-locked">
            {IV.locked(left)}
          </p>
        )}
      </header>

      <InterviewStrip
        state={state}
        disabled={busy}
        onChange={id => void send(IV.change(labelOf(state, id)), { interview: { revisit: id } })}
      />

      {state.unlocked && !state.emergency && !summary && !readySeen && (
        <div className="ally-card ally-iv__ready" data-testid="interview-ready">
          <p className="ally-iv__ready-title" role="status">
            <span className="ally-iv__ready-wide">{IV.ready}</span>
            <span className="ally-iv__ready-phone">{IV.readyPhone}</span>
          </p>
          <div className="ally-card ally-iv__row">
            <Button variant="primary" onClick={() => onLeave("test")} data-testid="interview-try">
              {IV.tryNow}
            </Button>
            <Button
              variant="secondary"
              disabled={!next || busy}
              onClick={() => {
                setReadySeen(true);
                if (!pending) void send(IV.carryOn, { interview: { resume: true } });
              }}
            >
              {IV.keepGoing}
            </Button>
            {state.canFinish && (
              <Button variant="ghost" onClick={() => void onFinish()} disabled={busy}>
                {IV.finish}
              </Button>
            )}
          </div>
        </div>
      )}

      {summary && (
        <div className="ally-card ally-iv__ready" data-testid="interview-summary">
          <p role="status">{summary}</p>
          <Button variant="primary" onClick={() => onLeave("copilot")}>
            {IV.openForm}
          </Button>
        </div>
      )}

      {(creditsOut || aiDown) && (
        <div className="ally-card ally-iv__exit" data-testid="interview-exit">
          <p role="alert">{creditsOut ? IV.creditsOut : IV.aiDown}</p>
          <Button
            variant="primary"
            onClick={() => void openFormEarly(creditsOut ? "credits" : "ai_unavailable")}
          >
            {IV.openForm}
          </Button>
        </div>
      )}

      <div className="ally-card ally-iv__body">
        <div className="ally-card ally-iv__main">
          {/* What the copilot said with this question (what it saved, why it asks), or its
              last reply when it asked nothing. */}
          {saidWith && (
            <p className="ally-iv__reply" data-testid="interview-reply">
              {saidWith}
            </p>
          )}
          {reply?.error && !creditsOut && !aiDown && (
            <div className="ally-card ally-iv__row" role="alert">
              <span className="ally-small">{reply.error}</span>
              <Button variant="ghost" onClick={() => void stream.retry()}>
                {IV.tryAgain}
              </Button>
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
              {slow && <span className="ally-small">{IV.thinkingSlow}</span>}
            </p>
          )}

          {!pending && !isStreaming && thread.isLoading && (
            <p className="ally-small">{IV.loading}</p>
          )}

          {pending?.question && (
            <div className="ally-card ally-iv__card">
              <QuestionCard
                key={pending.question.id}
                question={pending.question}
                onAnswer={payload => send(payload.message, { payload })}
                disabled={busy}
                focusOnMount
                strings={{ addCustom: IV.somethingElse }}
              />
            </div>
          )}

          {pending?.question && topic && (
            <div className="ally-card ally-iv__row" role="group" aria-label={stageLine}>
              {!pendingIsChoice && next?.dontKnow !== "later" && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void send(IV.suggest, { settles: pending?.question?.id })}
                >
                  {IV.suggest}
                </Button>
              )}
              {pendingIsChoice && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void send(IV.youDecide, { settles: pending?.question?.id })}
                >
                  {IV.youDecide}
                </Button>
              )}
              <Button
                variant="ghost"
                disabled={busy}
                onClick={skip}
                aria-describedby={!isEssential ? "iv-skip-hint" : undefined}
                data-testid="interview-skip"
              >
                {next?.dontKnow === "later" ? IV.addLater : isEssential ? IV.dontKnow : IV.skip}
              </Button>
              {!isEssential && (
                <span id="iv-skip-hint" className="sr-only">
                  {IV.skipHint}
                </span>
              )}
              {state.canFinish && (
                <Button variant="ghost" disabled={busy} onClick={() => void onFinish()}>
                  {IV.finish}
                </Button>
              )}
            </div>
          )}

          {!pending && !isStreaming && next && messages.length > 0 && !lastError && (
            <Button
              variant="secondary"
              onClick={() => void send(IV.carryOn, { interview: { resume: true } })}
            >
              {IV.continueButton}
            </Button>
          )}

          {atKnowledge && !knowledgeDone && (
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
          )}

          <div className="ally-card ally-iv__composer">
            <ChatComposer
              onSend={text => void send(text)}
              onStop={stream.stop}
              isStreaming={isStreaming}
              placeholder={IV.composerLabel}
            />
          </div>
        </div>

        {hasSource && !firstWinOff && (
          <aside className="ally-iv__side">
            <FirstWinCard
              chatbotId={chatbotId}
              draftId={draftId}
              onWrong={message => void send(message)}
              onSkip={() => setFirstWinOff(true)}
            />
          </aside>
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
 * The slim strip while the form is locked (P6's strip, in the interview): each essential, done or
 * not, as a word and a mark (never colour alone), and "Change" on each answer (B1, B2).
 */
const InterviewStrip: React.FC<{
  state: InterviewState;
  disabled: boolean;
  onChange: (id: string) => void;
}> = ({ state, disabled, onChange }) => {
  const filled = useMemo(() => new Set(state.filled.map(f => f.id)), [state.filled]);
  return (
    <nav className="ally-iv__strip" aria-label={IV.filledRegion} data-testid="interview-strip">
      {state.filled.length === 0 ? (
        <p className="ally-small">{IV.filledEmpty}</p>
      ) : (
        <p className="ally-small ally-iv__strip-label">{IV.filledLabel}</p>
      )}
      <ul className="ally-iv__strip-list">
        {state.essentials.map(e => (
          <li key={e.id} className="ally-small">
            <span aria-hidden="true">{e.done ? "✓ " : "○ "}</span>
            {e.label}
            <span className="sr-only">{e.done ? " ✓" : ""}</span>
            {filled.has(e.id) && (
              <button
                type="button"
                className="ally-link ally-iv__change"
                disabled={disabled}
                aria-label={IV.change(e.label)}
                onClick={() => onChange(e.id)}
              >
                {IV.changeShort}
              </button>
            )}
          </li>
        ))}
      </ul>
      {state.todo.length > 0 && <p className="ally-small">{IV.todo(state.todo.length)}</p>}
    </nav>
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
  const fileRef = useRef<HTMLInputElement>(null);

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
    <div className="ally-card ally-iv__knowledge" data-testid="interview-knowledge">
      <h3 className="ally-iv__knowledge-title">{K.heading}</h3>
      <div className="ally-card ally-iv__row">
        <Button variant="secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
          {K.file}
        </Button>
        <Input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept={SOURCE_ACCEPT}
          data-testid="interview-upload"
          onChange={event => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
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
          <label className="ally-field__label" htmlFor="iv-site">
            {K.siteLabel}
          </label>
          <Input
            id="iv-site"
            placeholder={K.sitePlaceholder}
            value={site}
            disabled={busy}
            onChange={event => setSite(event.target.value)}
          />
        </div>
        <Button variant="secondary" type="submit" disabled={busy || !site.trim()}>
          {K.siteAdd}
        </Button>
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
            <label className="ally-field__label" htmlFor="iv-text">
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
            <Button variant="secondary" type="submit" disabled={busy || !text.trim()}>
              {K.textAdd}
            </Button>
          </div>
        </form>
      )}
      {busy && (
        <p className="ally-small" role="status">
          {K.adding}
        </p>
      )}
      {problem && (
        <p className="ally-small text-support-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
};
