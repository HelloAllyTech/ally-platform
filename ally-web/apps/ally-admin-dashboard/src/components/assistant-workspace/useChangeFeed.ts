import { useEffect, useRef, useState } from "react";

import { useGetAssistantChangeHistoryQuery } from "@api";
import type { AssistantChangeHistoryRow } from "@types";

/** How often the workspace looks for changes made elsewhere (a teammate, a finished upload). */
export const CHANGE_FEED_POLL_MS = 20_000;

/**
 * The changes that arrive while the workspace is open, from the one History store (P4), whoever
 * made them: the form, the copilot, a teammate or a knowledge upload. The toast, the strip's
 * change chips and the preview note all read this, so every change looks the same (story C7).
 * Rows that were there when the workspace opened are not news.
 */
export const useChangeFeed = (chatbotId: string) => {
  const history = useGetAssistantChangeHistoryQuery(chatbotId, {
    pollingInterval: CHANGE_FEED_POLL_MS,
  });
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<AssistantChangeHistoryRow[]>([]);

  useEffect(() => {
    const rows = history.data;
    if (!rows) return;
    if (!seen.current) {
      seen.current = new Set(rows.map(r => r.id));
      return;
    }
    const known = seen.current;
    const arrived = rows.filter(r => !known.has(r.id));
    if (!arrived.length) return;
    arrived.forEach(r => known.add(r.id));
    // Newest first, like the History.
    setFresh(list => [...arrived, ...list].slice(0, 20));
  }, [history.data]);

  return { fresh, refetch: history.refetch };
};
