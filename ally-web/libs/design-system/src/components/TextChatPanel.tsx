import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import { Send } from "lucide-react";

import { cx } from "../lib/cx";

export interface TextChatMessage {
  id: string;
  role: "learner" | "client";
  text: string;
  status: "sending" | "sent" | "failed";
}

export interface TextChatLabels {
  panelLabel: string;
  inChat: string;
  typing: string;
  emptyState: string;
  inputLabel: string;
  placeholder: string;
  send: string;
  notSent: string;
  retry: string;
  charactersLeft: string;
  you: string;
}

export interface TextChatPanelProps {
  messages: TextChatMessage[];
  isClientTyping: boolean;
  onSend: (text: string) => void;
  onRetry: (id: string) => void;
  clientName?: string;
  clientAvatarUrl?: string | null;
  /** Session ending or reconnecting: nothing can be sent right now. */
  disabled?: boolean;
  /** The longest message that can be sent. */
  maxLength: number;
  labels?: Partial<TextChatLabels>;
}

const DEFAULT_LABELS: TextChatLabels = {
  panelLabel: "Text chat",
  inChat: "In the chat",
  typing: "typing…",
  emptyState: "You're connected. Send a message to start the conversation.",
  inputLabel: "Your message",
  placeholder: "Type a message…",
  send: "Send",
  notSent: "Not sent",
  retry: "Retry",
  charactersLeft: "characters left",
  you: "You",
};

// Show the remaining-characters hint only near the cap: a counter on every keystroke is noise in a
// conversation, but hitting a silent wall is worse.
const REMAINING_HINT_THRESHOLD = 200;
const COMPOSER_MAX_HEIGHT_PX = 140;
// How close to the bottom still counts as "following along": within this, a new message scrolls
// into view; further up, the learner is re-reading and is left where they are.
const STICK_TO_BOTTOM_PX = 120;

const initialsOf = (name?: string) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase())
    .join("") || "?";

const TypingDots = () => (
  <span aria-hidden className="flex items-center gap-ds-1">
    {[0, 1, 2].map(i => (
      <span
        key={i}
        className="h-1.5 w-1.5 animate-bounce rounded-ds-full bg-ds-immersive-muted"
        style={{ animationDelay: `${i * 150}ms` }}
      />
    ))}
  </span>
);

/**
 * The conversation surface of a text-chat roleplay on the immersive surface: the client's messages
 * on the left, the learner's on the right, and a composer pinned underneath. Fills its parent.
 */
export function TextChatPanel({
  messages,
  isClientTyping,
  onSend,
  onRetry,
  clientName,
  clientAvatarUrl,
  disabled = false,
  maxLength,
  labels,
}: TextChatPanelProps) {
  const [draft, setDraft] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const followingRef = useRef(true);

  const t: TextChatLabels = { ...DEFAULT_LABELS };
  for (const [key, value] of Object.entries(labels ?? {})) {
    if (value !== undefined) t[key as keyof TextChatLabels] = value;
  }

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  // Follow the conversation unless the learner has scrolled up to re-read. Their own message
  // always brings them back down.
  useLayoutEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const last = messages[messages.length - 1];
    if (followingRef.current || last?.role === "learner") {
      log.scrollTop = log.scrollHeight;
    }
  }, [messages, isClientTyping]);

  const onScroll = () => {
    const log = logRef.current;
    if (!log) return;
    followingRef.current = log.scrollHeight - log.scrollTop - log.clientHeight < STICK_TO_BOTTOM_PX;
  };

  const resize = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_HEIGHT_PX)}px`;
  };

  const submit = () => {
    const text = draft.trim();
    if (!text || disabled) return;
    onSend(text);
    setDraft("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.focus();
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // isComposing: an IME (Hindi, Tamil, Kannada… keyboards) uses Enter to confirm a word. Sending
    // on that Enter would post half a word.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const remaining = maxLength - draft.length;

  return (
    <section
      data-testid="text-chat-panel"
      aria-label={t.panelLabel}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-ds-card border border-ds-immersive-line bg-ds-immersive-bg"
    >
      <header className="flex items-center gap-ds-3 border-b border-ds-immersive-line px-ds-4 py-ds-3">
        {clientAvatarUrl ? (
          <img
            src={clientAvatarUrl}
            alt=""
            className="h-10 w-10 shrink-0 rounded-ds-full object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="ds-type-label flex h-10 w-10 shrink-0 items-center justify-center rounded-ds-full bg-ds-immersive-surface text-ds-immersive-ink"
          >
            {initialsOf(clientName)}
          </span>
        )}
        <div className="min-w-0">
          <p className="ds-type-label truncate text-ds-immersive-ink">{clientName}</p>
          <p
            data-testid="text-chat-status"
            className="ds-type-caption text-ds-immersive-muted"
            aria-live="polite"
          >
            {isClientTyping ? t.typing : t.inChat}
          </p>
        </div>
      </header>

      <div
        ref={logRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        data-testid="text-chat-log"
        className="flex min-h-0 flex-1 flex-col gap-ds-3 overflow-y-auto px-ds-3 py-ds-4 sm:px-ds-4"
      >
        {messages.length === 0 && !isClientTyping && (
          <p
            data-testid="text-chat-empty"
            className="ds-type-caption m-auto max-w-xs text-center text-ds-immersive-muted"
          >
            {t.emptyState}
          </p>
        )}

        {messages.map(message => {
          const isLearner = message.role === "learner";
          return (
            <div
              key={message.id}
              data-testid={`text-chat-message-${message.role}`}
              className={cx("flex flex-col gap-ds-1", isLearner ? "items-end" : "items-start")}
            >
              <span className="sr-only">{isLearner ? t.you : clientName}:</span>
              <p
                className={cx(
                  "ds-type-body max-w-[85%] whitespace-pre-wrap break-words rounded-ds-card px-ds-4 py-ds-2 sm:max-w-[75%]",
                  isLearner
                    ? "bg-ds-immersive-accent text-ds-immersive-on-accent"
                    : "bg-ds-immersive-surface text-ds-immersive-ink",
                  message.status === "sending" && "opacity-70",
                )}
              >
                {message.text}
              </p>
              {message.status === "failed" && (
                <p
                  data-testid="text-chat-message-failed"
                  role="alert"
                  className="ds-type-caption flex items-center gap-ds-2 text-ds-immersive-warning"
                >
                  {t.notSent}
                  <button
                    type="button"
                    onClick={() => onRetry(message.id)}
                    disabled={disabled}
                    className="cursor-pointer text-ds-immersive-ink underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t.retry}
                  </button>
                </p>
              )}
            </div>
          );
        })}

        {isClientTyping && (
          <div data-testid="text-chat-typing" className="flex items-start">
            <span className="sr-only">
              {clientName} {t.typing}
            </span>
            <span className="rounded-ds-card bg-ds-immersive-surface px-ds-4 py-ds-3">
              <TypingDots />
            </span>
          </div>
        )}
      </div>

      <form onSubmit={onSubmit} className="border-t border-ds-immersive-line p-ds-2 sm:p-ds-3">
        <div className="flex items-end gap-ds-2">
          <label htmlFor="text-chat-composer" className="sr-only">
            {t.inputLabel}
          </label>
          <textarea
            id="text-chat-composer"
            ref={textareaRef}
            data-testid="text-chat-input"
            value={draft}
            onChange={event => {
              setDraft(event.target.value);
              resize(event.target);
            }}
            onKeyDown={onKeyDown}
            placeholder={t.placeholder}
            maxLength={maxLength}
            disabled={disabled}
            rows={1}
            className="ds-type-body max-h-36 min-h-11 flex-1 resize-none rounded-ds-control border border-ds-immersive-line bg-ds-immersive-surface px-ds-3 py-ds-2 text-ds-immersive-ink placeholder:text-ds-immersive-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-immersive-accent disabled:opacity-50"
          />
          <button
            type="submit"
            data-testid="text-chat-send"
            aria-label={t.send}
            disabled={disabled || draft.trim().length === 0}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-ds-full bg-ds-immersive-accent text-ds-immersive-on-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-immersive-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send aria-hidden size={20} />
          </button>
        </div>
        {remaining <= REMAINING_HINT_THRESHOLD && (
          <p
            data-testid="text-chat-remaining"
            className="ds-type-caption mt-ds-1 px-ds-1 text-ds-immersive-muted"
          >
            {remaining} {t.charactersLeft}
          </p>
        )}
      </form>
    </section>
  );
}
