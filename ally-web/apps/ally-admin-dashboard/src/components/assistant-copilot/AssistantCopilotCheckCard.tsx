import React, { useState } from "react";

import { Button, CarbonToggle, InlineNotification } from "@ally-ui-mono/ui-shared";
import {
  useAddAssistantCopilotReviewNoticeMutation,
  useGetAssistantCopilotCheckQuery,
  useSetAssistantCopilotReadingMutation,
} from "@api";
import { en } from "@constants";
import { AssistantCopilotQuote } from "@types";

const S = en.assistantCopilot.check;

/** The weekly summary waits for the builder's next visit: shown at most once a week per bot. */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const seenKey = (chatbotId: string) => `ally.goodBots.weekSeen.${chatbotId}`;
export const weeklyDue = (chatbotId: string, now = Date.now()): boolean => {
  try {
    const at = Number(window.localStorage.getItem(seenKey(chatbotId)) ?? 0);
    return !at || now - at >= WEEK_MS;
  } catch {
    return true;
  }
};
const markSeen = (chatbotId: string) => {
  try {
    window.localStorage.setItem(seenKey(chatbotId), String(Date.now()));
  } catch {
    // Private mode: it shows again next visit.
  }
};

export interface AssistantCopilotCheckCardProps {
  chatbotId: string;
  /** Sends the week's check to the copilot in Check mode. */
  onLookInto: () => void;
  busy?: boolean;
  readOnly?: boolean;
}

/**
 * Good Bots phase 3, Check mode: the weekly summary on a live bot, waiting for the builder's next
 * visit. Counts for the week, what the copilot may read, and the owner's two controls: switch
 * reading off or on, and add the review line to the start notice. Hidden on a draft (Check my bot
 * still runs the checklist there) and once dismissed, until next week.
 */
export const AssistantCopilotCheckCard: React.FC<AssistantCopilotCheckCardProps> = ({
  chatbotId,
  onLookInto,
  busy = false,
  readOnly = false,
}) => {
  const { data } = useGetAssistantCopilotCheckQuery(chatbotId);
  const [setReading, readingState] = useSetAssistantCopilotReadingMutation();
  const [addNotice, noticeState] = useAddAssistantCopilotReviewNoticeMutation();
  const [open, setOpen] = useState(() => weeklyDue(chatbotId));
  const [error, setError] = useState<string | null>(null);
  if (!data?.live || !open) return null;

  const dismiss = () => {
    markSeen(chatbotId);
    setOpen(false);
  };
  const reading =
    data.reading === "on" ? S.readingOn : data.reading === "off" ? S.readingOff : S.noNotice;
  const changing = readingState.isLoading || noticeState.isLoading;

  return (
    <section
      className="rounded border border-border-subtle-01 p-3 text-sm"
      aria-label={S.title}
      data-testid="copilot-check-card"
    >
      <p className="font-medium">{S.title}</p>
      <p className="mt-1">{S.counts(data.counts.conversations, data.counts.unanswered)}</p>
      <p className="mt-1 text-typography-600">{reading}</p>
      {data.canManage && !readOnly && (
        <div className="mt-2 flex flex-col gap-2">
          <CarbonToggle
            id={`copilot-reading-${chatbotId}`}
            size="sm"
            labelText={S.readingToggle}
            toggled={data.reading !== "off"}
            disabled={changing}
            title={S.readingHelp}
            onToggle={(on: boolean) => {
              setError(null);
              void setReading({ chatbotId, on })
                .unwrap()
                .catch(() => setError(S.failed));
            }}
          />
          {data.reading === "no_notice" && (
            <div>
              <Button
                kind="tertiary"
                size="sm"
                disabled={changing}
                title={S.addNoticeHelp}
                onClick={() => {
                  setError(null);
                  void addNotice(chatbotId)
                    .unwrap()
                    .catch(() => setError(S.failed));
                }}
              >
                {S.addNotice}
              </Button>
              <p className="mt-1 text-xs text-typography-500">{S.addNoticeHelp}</p>
            </div>
          )}
        </div>
      )}
      {!data.canManage && data.reading !== "on" && (
        <p className="mt-1 text-xs text-typography-500">{S.ownerOnly}</p>
      )}
      {error && <InlineNotification kind="error" lowContrast hideCloseButton title={error} />}
      {!readOnly && (
        <div className="mt-2 flex gap-2">
          <Button
            kind="primary"
            size="sm"
            disabled={busy}
            onClick={() => {
              markSeen(chatbotId);
              setOpen(false);
              onLookInto();
            }}
          >
            {S.lookInto}
          </Button>
          <Button kind="ghost" size="sm" onClick={dismiss}>
            {S.dismiss}
          </Button>
        </div>
      )}
    </section>
  );
};

/**
 * Check mode: the excerpts the copilot read, by label. Their words come from the server only while
 * the chat they came from still has them; a deleted chat leaves just the label and a line saying so.
 */
export const AssistantCopilotQuotes: React.FC<{ quotes: AssistantCopilotQuote[] }> = ({
  quotes,
}) => {
  if (!quotes.length) return null;
  return (
    <div className="mt-2 flex flex-col gap-1" aria-label={S.quotesLabel} role="group">
      <p className="text-xs text-typography-500">{S.quotesLabel}</p>
      {quotes.map(q => (
        <blockquote
          key={q.id}
          className="border-l-2 border-border-strong-01 pl-2 text-xs whitespace-pre-line"
          data-testid="copilot-quote"
        >
          <span className="font-medium">{q.ref}</span>{" "}
          {q.text ?? <span className="italic text-typography-500">{S.quoteGone}</span>}
        </blockquote>
      ))}
    </div>
  );
};
