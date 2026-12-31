import React, { useState } from "react";

import { Button, HelpPopover, InlineMessage, Switch } from "@ally-ui-mono/design-system";
import {
  useAddAssistantCopilotReviewNoticeMutation,
  useGetAssistantCopilotCheckQuery,
  useSetAssistantCopilotReadingMutation,
} from "@api";
import { en } from "@constants";
import { AssistantCopilotQuote } from "@types";

import "./copilot.css";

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
      className="ds-type-body-compact ally-copilot__card"
      aria-label={S.title}
      data-testid="copilot-check-card"
    >
      <p className="ally-copilot__strong">{S.title}</p>
      <p>{S.counts(data.counts.conversations, data.counts.unanswered)}</p>
      <p className="ally-copilot__muted">{reading}</p>
      {data.canManage && !readOnly && (
        <div className="ally-copilot__stack">
          <div className="ally-copilot__learn">
            <Switch
              label={S.readingToggle}
              checked={data.reading !== "off"}
              disabled={changing}
              onCheckedChange={on => {
                setError(null);
                void setReading({ chatbotId, on })
                  .unwrap()
                  .catch(() => setError(S.failed));
              }}
            />
            <HelpPopover>{S.readingHelp}</HelpPopover>
          </div>
          {data.reading === "no_notice" && (
            <div>
              <Button
                variant="secondary"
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
              <p className="ds-type-caption ally-copilot__small">{S.addNoticeHelp}</p>
            </div>
          )}
        </div>
      )}
      {!data.canManage && data.reading !== "on" && (
        <p className="ds-type-caption ally-copilot__small">{S.ownerOnly}</p>
      )}
      {error && <InlineMessage tone="danger">{error}</InlineMessage>}
      {!readOnly && (
        <div className="ally-copilot__actions">
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              markSeen(chatbotId);
              setOpen(false);
              onLookInto();
            }}
          >
            {S.lookInto}
          </Button>
          <Button variant="ghost" onClick={dismiss}>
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
    <div className="ally-copilot__quotes" aria-label={S.quotesLabel} role="group">
      <p className="ds-type-caption ally-copilot__small">{S.quotesLabel}</p>
      {quotes.map(q => (
        <blockquote
          key={q.id}
          className="ds-type-caption ally-copilot__quote"
          data-testid="copilot-quote"
        >
          <span className="ally-copilot__strong">{q.ref}</span>{" "}
          {q.text ?? <span className="ally-copilot__quote-gone">{S.quoteGone}</span>}
        </blockquote>
      ))}
    </div>
  );
};
