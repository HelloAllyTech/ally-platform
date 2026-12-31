import React, { useEffect, useRef, useState } from "react";

import type { AgentChatMessage } from "@types";

import "../good-bots/legacy/styles.css";

/** One thing to say, once. A new `key` is a new announcement; the same key is never re-read. */
export interface AgentAnnouncement {
  key: string;
  text: string;
}

const SPOKEN_REPLY_CHARS = 240;

/**
 * What a conversation should announce now (accessibility spike Q3): the newest agent row once it
 * has finished streaming. A question is read as its prompt, with `questionPrefix` before it (the
 * interview passes "Question 3 of 5: "); a reply is read as its text, cut short. Rows still
 * streaming announce nothing, so a screen reader never reads a reply token by token.
 */
export const announcementFor = (
  messages: AgentChatMessage[],
  questionPrefix: (message: AgentChatMessage) => string = () => "",
): AgentAnnouncement | null => {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role !== "assistant") continue;
    if (message.isStreaming) return null;
    if (message.question) {
      return {
        key: `${message.id}:q`,
        text: `${questionPrefix(message)}${message.question.prompt}`,
      };
    }
    const text = (typeof message.content === "string" ? message.content : "")
      .replace(/[*_`#>]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    return {
      key: `${message.id}:r`,
      text: text.length > SPOKEN_REPLY_CHARS ? `${text.slice(0, SPOKEN_REPLY_CHARS - 1)}…` : text,
    };
  }
  return null;
};

/**
 * One polite live region per conversation (accessibility spike Q3, story X6: "announce new
 * replies once"). It speaks each announcement once, when its key changes; a re-render with the
 * same key says nothing. The feed itself should not also be a live region, or every streamed
 * token is read.
 */
export const AgentAnnouncer: React.FC<{
  announcement: AgentAnnouncement | null;
  /** The first render's announcement is history (a resumed thread), not news: skip it. */
  skipInitial?: boolean;
}> = ({ announcement, skipInitial = true }) => {
  const [spoken, setSpoken] = useState("");
  const seen = useRef<string | null>(skipInitial ? (announcement?.key ?? null) : null);
  useEffect(() => {
    if (!announcement || announcement.key === seen.current) return;
    seen.current = announcement.key;
    setSpoken(announcement.text);
  }, [announcement]);
  return (
    <p className="ally-sr-only" role="status" aria-live="polite" data-testid="agent-announcer">
      {spoken}
    </p>
  );
};
