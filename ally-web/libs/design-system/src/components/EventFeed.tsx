import { useEffect, useRef } from "react";

import { cx } from "../lib/cx";

export interface EventFeedItem {
  emoji: string;
  message: string;
  /** When it happened (an ISO timestamp); shown as minutes ago. */
  timestamp: string;
}

export interface EventFeedProps {
  events?: EventFeedItem[];
  /** Hides the title bar, e.g. under a tab that already says "Live events". */
  hideHeader?: boolean;
  /** The title bar's text. */
  title?: string;
}

const minutesAgo = (timestamp: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60000));
const ago = (timestamp: string) => {
  const m = minutesAgo(timestamp);
  return m === 0 ? "now" : `${m} min${m === 1 ? "" : "s"}`;
};

/**
 * A running list of what the AI noticed during the call ("😊 Good open question", "3 mins"), the
 * newest at the bottom and full strength, the older ones dimmed. It scrolls to the newest as they
 * arrive. Events without an emoji or a message are left out; with none it shows nothing.
 */
export function EventFeed({
  events = [],
  hideHeader = false,
  title = "AI Feedback",
}: EventFeedProps) {
  const shown = events.filter(e => e.emoji && e.message);
  const list = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    list.current?.scrollTo?.({ top: list.current.scrollHeight - 10, behavior: "smooth" });
  }, [shown.length]);

  if (shown.length === 0) return null;
  return (
    <div
      data-testid="event-feed"
      className="flex h-full flex-col overflow-hidden rounded-ds-sm bg-ds-immersive-bg"
    >
      {!hideHeader && (
        <div className="flex h-12 shrink-0 items-center bg-ds-immersive-surface px-ds-4 ds-type-label text-ds-immersive-ink">
          {title}
        </div>
      )}
      <div
        ref={list}
        data-testid="event-feed-list"
        className="flex min-h-0 flex-1 flex-col items-start gap-ds-4 overflow-y-auto bg-ds-immersive-bg p-ds-4"
      >
        {shown.map(({ emoji, message, timestamp }, index) => (
          <div
            key={`${timestamp}-${index}`}
            data-testid={`event-feed-item-${index}`}
            className={cx(
              "flex min-h-[50px] shrink-0 items-center gap-ds-2 rounded-ds-card bg-ds-immersive-surface px-ds-4 py-ds-1 transition-opacity duration-ds-slow",
              index === shown.length - 1 ? "opacity-100" : "opacity-50",
            )}
          >
            <span
              data-testid={`event-feed-message-${index}`}
              className="ds-type-body-compact text-ds-immersive-ink"
            >
              {`${emoji}  ${message}`}
            </span>
            <span
              data-testid={`event-feed-time-${index}`}
              className="flex-none ds-type-caption text-ds-immersive-muted"
            >
              {ago(timestamp)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
