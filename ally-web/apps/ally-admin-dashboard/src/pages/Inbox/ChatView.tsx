import React, { useEffect, useRef, useState } from "react";

import {
  useGetInboxThreadQuery,
  useHandBackMutation,
  useReplyInInboxMutation,
  useAttachInInboxMutation,
  useTakeOverMutation,
  useAddCheckupCaseMutation,
  useReportSafetyReplyMutation,
} from "@api";
import type { InboxThread, SafetyReportReason } from "@api";
import { Button, ChoiceRows, Textarea } from "@components/v2";

import { channelLabel, fill, INBOX } from "./copy";
import { MemoryPanel } from "./MemoryPanel";
import { DeliveryTicks, MessageFiles, ReplyExtras, showsDelivery } from "./WaParts";
import { useAgreementGate } from "../AssistantHome/agreement/context";
import { PEOPLE } from "../AssistantHome/copy/people";
import { TF1_COPY } from "../AssistantHome/copy/tf1";
import { useReadOnly } from "../AssistantHome/readOnly";
import { CheckupCaseEditor } from "../AssistantHome/sections/CheckupCaseEditor";
import { needsAgreement } from "../AssistantHome/teamErrors";
import { Sheet } from "../AssistantHome/ui/Sheet";

const errorText = (error: unknown): string =>
  (error as { data?: { message?: string } })?.data?.message ?? "Something went wrong. Try again.";

/**
 * "Add to checkup" from a reply (chunk 20d-2): the visitor's question before it, and the reply's
 * sentences as what a good answer includes. The owner edits either before saving.
 */
const prefill = (messages: InboxThread["messages"], index: number) => {
  const asked = [...messages.slice(0, index)].reverse().find(m => m.role === "user");
  const facts = (messages[index]?.text ?? "")
    .split(/(?<=[.!?])\s+/)
    .map(line => line.trim())
    .filter(line => line.length > 3)
    .slice(0, 4);
  return { question: asked?.text.slice(0, 500) ?? "", outcome: "answer" as const, facts };
};

const SAFETY_REASONS: SafetyReportReason[] = ["not_needed", "wrong_kind", "wrong_moment"];

/** RX1 A5: a safety reply (the crisis reply, or any family the risk policy chose). */
const isSafetyReply = (m: InboxThread["messages"][number]) =>
  m.role === "assistant" && (m.handledBy === "crisis" || Boolean(m.riskFamily));

/** RX1 A5: "this safety reply was wrong", filed as a case for Ally to review. */
const SafetyReport: React.FC<{ chatbotId: string; id: string; messageId: string }> = ({
  chatbotId,
  id,
  messageId,
}) => {
  const C = INBOX.safetyReport;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<SafetyReportReason | null>(null);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [report, { isLoading }] = useReportSafetyReplyMutation();
  if (sent)
    return (
      <p className="ally-small" role="status">
        {C.sent}
      </p>
    );
  if (!open)
    return (
      <Button
        variant="bare"
        className="ally-link ally-small ally-inbox__add-checkup"
        onClick={() => setOpen(true)}
      >
        {C.open}
      </Button>
    );
  return (
    <div className="ally-build__choices" data-testid="safety-report">
      <ChoiceRows
        label={C.legend}
        showLabel
        radio
        rows={SAFETY_REASONS.map(r => ({ id: r, name: C[r] }))}
        value={reason}
        onChange={r => setReason(r as SafetyReportReason)}
      />
      <label className="ally-field">
        <span className="ally-small">{C.note}</span>
        <Textarea rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      </label>
      <div>
        <Button
          variant="secondary"
          type="button"
          disabled={!reason || isLoading}
          onClick={async () => {
            if (!reason) return;
            setProblem(null);
            try {
              await report({ chatbotId, id, messageId, reason, note }).unwrap();
              setSent(true);
            } catch (failure) {
              setProblem(errorText(failure));
            }
          }}
        >
          {C.send}
        </Button>{" "}
        <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
          {C.cancel}
        </Button>
      </div>
      {problem && (
        <p className="ally-small" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
};

/** Messages from one sender this close together are one group. */
const GROUP_MS = 2 * 60 * 1000;

const dayOf = (iso: string) => new Date(iso).toDateString();

/** "Today", "Yesterday", or "9 Nov": once a day, above that day's messages. */
const dayLabel = (iso: string) => {
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (dayOf(iso) === today.toDateString()) return INBOX.today;
  if (dayOf(iso) === yesterday.toDateString()) return INBOX.yesterday;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

const clock = (iso: string) =>
  new Date(iso)
    .toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true })
    .replace(/\b(AM|PM)\b/g, m => m.toLowerCase());

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  });

/** Who wrote a message, as the team reads it. */
const authorOf = (m: InboxThread["messages"][number], thread: InboxThread): string =>
  m.role === "user"
    ? thread.visitor
    : m.role === "agent_human"
      ? (m.sentBy?.name ?? INBOX.assistant)
      : thread.assistant;

/**
 * One chat (chunk 11a): the thread with sources and ratings, the pre-chat answers, and taking over.
 * While you have it, the assistant is paused in this chat only and your replies go out on its
 * channel; Hand back lets the assistant answer the next message.
 */
export const ChatView: React.FC<{
  chatbotId: string;
  id: string;
  me: number | null;
  /** Editors can turn a real reply into a checkup question (chunk 20d-2). */
  canAddToCheckup?: boolean;
  /** Opens another chat of this person's, for a memory line that came from it (chunk 8a). */
  onOpenConversation?: (conversationId: string) => void;
  /** Read-only (Ally staff): the thread answered 403, the owner's grant has ended. */
  onForbidden?: () => void;
}> = ({ chatbotId, id, me, canAddToCheckup: canAdd = false, onOpenConversation, onForbidden }) => {
  // Ally staff's read-only view: read the chat and memory, never act on them.
  const readOnly = useReadOnly();
  const canAddToCheckup = canAdd && !readOnly;
  const { data: thread, isLoading, error: threadError } = useGetInboxThreadQuery({ chatbotId, id });
  const [takeOver, taking] = useTakeOverMutation();
  const agreement = useAgreementGate();
  const [handBack, handing] = useHandBackMutation();
  const [reply, replying] = useReplyInInboxMutation();
  const [attach, attaching] = useAttachInInboxMutation();
  const [text, setText] = useState("");
  // WA-A §3: a file, or up to 3 reply buttons, with a WhatsApp reply.
  const [file, setFile] = useState<File | null>(null);
  const [buttons, setButtons] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [add, addCase] = useAddCheckupCaseMutation();
  // What the assistant remembers (chunk 8a): beside the chat when there's room, a sheet when not.
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [thread?.messages.length]);
  useEffect(() => setError(null), [id]);
  useEffect(() => {
    const status = (threadError as { status?: unknown } | undefined)?.status;
    if (readOnly && status === 403) onForbidden?.();
  }, [readOnly, threadError, onForbidden]);

  if (isLoading || !thread) return <div className="ally-inbox__chat" aria-busy="true" />;

  const mine = thread.heldBy?.id === me;
  const windowClosed =
    thread.replyWindowClosesAt !== null && Date.parse(thread.replyWindowClosesAt) <= Date.now();

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      return true;
    } catch (failure) {
      // Stage 1b: refused until the responder agreement is accepted: show it.
      if (needsAgreement(failure)) {
        // TF1 round 2 (Saathi B-11): once they accept, the same action runs (no second click).
        agreement.require(() => void run(action));
        setError(PEOPLE.agreement.required);
      } else {
        setError(errorText(failure));
      }
      return false;
    }
  };

  // FX21 TA-10: "Reply yourself" shows the agreement first when it isn't accepted yet, and takes the
  // chat over once they accept: no refused request (403) before it. The server still decides.
  const takeOverChat = () => {
    const action = () => takeOver({ chatbotId, id }).unwrap();
    if (agreement.needed) {
      setError(null);
      agreement.require(() => void run(action));
      return;
    }
    void run(action);
  };

  // A memory line's source: this chat's message, scrolled to and marked; or the chat it came from.
  const openSource = (conversationId: string, messageId: string) => {
    setMemoryOpen(false);
    if (conversationId !== id) {
      onOpenConversation?.(conversationId);
      return;
    }
    const element = document.getElementById(`inbox-msg-${messageId}`);
    element?.scrollIntoView?.({ block: "center" });
    element?.focus();
    setHighlight(messageId);
  };
  const memory = thread.contactId ? (
    <MemoryPanel
      chatbotId={chatbotId}
      contactId={thread.contactId}
      conversationId={id}
      canEdit={canAddToCheckup}
      onOpenSource={openSource}
    />
  ) : null;
  const memoryTitle = INBOX.memory.titleNoName;

  const chat = (
    <section className="ally-inbox__chat" data-testid="inbox-chat" aria-label={thread.visitor}>
      <header className="ally-inbox__chat-head">
        <div className="ally-inbox__chat-name">
          <h2 className="ally-heading">{thread.visitor}</h2>
          {/* On the name's line, right-aligned (chunk 20d-2). Never in the read-only view. */}
          {readOnly ? null : !thread.heldBy ? (
            <Button
              variant="secondary"
              type="button"
              disabled={taking.isLoading}
              onClick={takeOverChat}
            >
              {INBOX.takeOver}
            </Button>
          ) : (
            <Button
              variant="secondary"
              type="button"
              disabled={handing.isLoading}
              onClick={() => void run(() => handBack({ chatbotId, id }).unwrap())}
            >
              {INBOX.handBack}
            </Button>
          )}
        </div>
        <p className="ally-small">
          {thread.assistant} · {channelLabel(thread)}
          {thread.safety && <span className="ally-badge ally-inbox__safety">{INBOX.safety}</span>}
        </p>
        {memory && (
          <Button
            variant="bare"
            type="button"
            className="ally-link ally-link--inline ally-small ally-inbox__memory-toggle"
            onClick={() => setMemoryOpen(true)}
          >
            {memoryTitle}
          </Button>
        )}
      </header>

      {thread.heldBy && (
        <p className="ally-inbox__banner" role="status">
          {mine
            ? INBOX.takenOver
            : fill(INBOX.someoneElse, { name: thread.heldBy.name ?? "Someone" })}
        </p>
      )}

      {thread.intake.length > 0 && (
        <dl className="ally-inbox__intake">
          {thread.intake.map(answer => (
            <div key={answer.id}>
              <dt className="ally-small">{answer.label}</dt>
              <dd>{answer.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {(thread.otherChats?.length ?? 0) > 0 && (
        <details className="ally-small" data-testid="inbox-other-chats">
          <summary>{TF1_COPY.inbox.otherChats}</summary>
          <ul>
            {thread.otherChats!.map(other => (
              <li key={other.id}>
                <Button
                  variant="bare"
                  type="button"
                  className="ally-link ally-link--inline"
                  onClick={() => onOpenConversation?.(other.id)}
                >
                  {time(other.lastMessageAt)}
                </Button>{" "}
                {other.preview}
              </li>
            ))}
          </ul>
        </details>
      )}
      <ol className="ally-inbox__thread" aria-live="polite">
        {thread.messages.map((m, index) => {
          const before = thread.messages[index - 1];
          const newDay = !before || dayOf(before.at) !== dayOf(m.at);
          // Messages from one sender within 2 minutes share their name and time.
          const grouped =
            !newDay &&
            before.role === m.role &&
            authorOf(before, thread) === authorOf(m, thread) &&
            Date.parse(m.at) - Date.parse(before.at) < GROUP_MS &&
            m.handledBy !== "crisis";
          return (
            <React.Fragment key={m.id}>
              {newDay && (
                <li className="ally-inbox__day" aria-hidden="false">
                  <span>{dayLabel(m.at)}</span>
                </li>
              )}
              <li
                id={`inbox-msg-${m.id}`}
                tabIndex={-1}
                className={`ally-inbox__msg ally-inbox__msg--${m.role}${grouped ? " ally-inbox__msg--grouped" : ""}${highlight === m.id ? " ally-inbox__msg--source" : ""}`}
              >
                {!grouped && (
                  <p className="ally-small ally-inbox__author">
                    {authorOf(m, thread)} · {clock(m.at)}
                    {m.handledBy === "crisis" && (
                      <span className="ally-badge ally-inbox__safety">{INBOX.safety}</span>
                    )}
                  </p>
                )}
                {(m.text || !m.attachments?.length) && (
                  <p className="ally-inbox__bubble">{m.text}</p>
                )}
                {m.attachments && m.attachments.length > 0 && (
                  <MessageFiles attachments={m.attachments} />
                )}
                {showsDelivery(m, thread.channel) && (
                  <DeliveryTicks status={m.status!} failedReason={m.failedReason} />
                )}
                {m.citations.length > 0 && (
                  <p className="ally-small ally-inbox__sources">
                    {m.citations
                      .map(c => c.title)
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {m.role === "assistant" && canAddToCheckup && adding !== m.id && (
                  <button
                    type="button"
                    className="ally-link ally-small ally-inbox__add-checkup"
                    onClick={() => setAdding(m.id)}
                  >
                    {INBOX.addToCheckup}
                  </button>
                )}
                {adding === m.id && (
                  <CheckupCaseEditor
                    title={INBOX.addToCheckup}
                    initial={prefill(thread.messages, index)}
                    busy={addCase.isLoading}
                    error={addError}
                    onSave={async input => {
                      setAddError(null);
                      try {
                        await add({
                          id: chatbotId,
                          input: { ...input, addedFrom: "chat" },
                        }).unwrap();
                        setAdding(null);
                        setAdded(m.id);
                      } catch (failure) {
                        setAddError(errorText(failure));
                      }
                    }}
                    onCancel={() => setAdding(null)}
                  />
                )}
                {isSafetyReply(m) && !readOnly && (
                  <SafetyReport chatbotId={chatbotId} id={id} messageId={m.id} />
                )}
                {added === m.id && (
                  <p className="ally-small" role="status">
                    {INBOX.addedToCheckup}
                  </p>
                )}
                {m.rating && (
                  <p className="ally-small ally-inbox__rating">
                    <span className={`ally-badge ally-inbox__rating--${m.rating}`}>
                      {m.rating === "up" ? INBOX.helpful : INBOX.notHelpful}
                    </span>
                    {m.ratingReason ? ` ${m.ratingReason.replace("_", " ")}` : ""}
                  </p>
                )}
              </li>
            </React.Fragment>
          );
        })}
      </ol>
      <div ref={end} />

      {error && (
        <p className="ally-error" role="alert">
          {error}
        </p>
      )}

      {thread.newerChatId && !readOnly && (
        <p className="ally-small" role="note" data-testid="inbox-newer-chat">
          {TF1_COPY.inbox.newerChat}{" "}
          <Button
            variant="bare"
            type="button"
            className="ally-link ally-link--inline"
            onClick={() => onOpenConversation?.(thread.newerChatId!)}
          >
            {TF1_COPY.inbox.openNewer}
          </Button>
        </p>
      )}
      {mine && !readOnly && !thread.newerChatId && (
        <form
          className="ally-inbox__reply"
          onSubmit={async event => {
            event.preventDefault();
            if (!text.trim() && !file) return;
            const labels = (buttons ?? []).map(b => b.trim()).filter(Boolean);
            const sent = await run(() =>
              file
                ? attach({ chatbotId, id, file, text: text.trim() }).unwrap()
                : reply({
                    chatbotId,
                    id,
                    text: text.trim(),
                    ...(labels.length ? { buttons: labels } : {}),
                  }).unwrap(),
            );
            if (sent) {
              setText("");
              setFile(null);
              setButtons(null);
            }
          }}
        >
          {thread.replyWindowClosesAt && (
            <p className="ally-small" role="note">
              {windowClosed
                ? INBOX.windowClosed
                : fill(INBOX.windowOpen, { time: time(thread.replyWindowClosesAt) })}
            </p>
          )}
          <label htmlFor="inbox-reply" className="sr-only">
            {INBOX.replyPlaceholder}
          </label>
          <Textarea
            id="inbox-reply"
            rows={3}
            maxLength={4000}
            placeholder={INBOX.replyPlaceholder}
            value={text}
            disabled={windowClosed}
            onChange={event => setText(event.target.value)}
            onKeyDown={event => {
              // Enter sends; Shift+Enter adds a line. Skip while an IME is composing.
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {thread.channel === "whatsapp" && (
            <ReplyExtras
              file={file}
              onFile={setFile}
              buttons={buttons}
              onButtons={setButtons}
              disabled={windowClosed}
            />
          )}
          <Button
            variant="primary"
            type="submit"
            disabled={
              (!text.trim() && !file) || replying.isLoading || attaching.isLoading || windowClosed
            }
          >
            {INBOX.send}
          </Button>
        </form>
      )}
    </section>
  );
  // A chat with no person to remember (an older thread) is exactly as before 8a.
  if (!memory) return chat;
  return (
    <div className="ally-inbox__with-memory">
      {chat}
      <div className="ally-inbox__memory-side">{memory}</div>
      {memoryOpen && (
        <Sheet label={memoryTitle} onClose={() => setMemoryOpen(false)} testId="memory-sheet">
          {memory}
        </Sheet>
      )}
    </div>
  );
};
