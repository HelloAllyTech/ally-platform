import { useEffect, useRef } from "react";

import { useDispatch } from "react-redux";

import { INBOX_LISTS, inboxApi, type InboxCounts } from "@api";
import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";
import { fetchWithReauth } from "@hooks/chatStream/fetchWithReauth";
import { readSse } from "@hooks/chatStream/sse";

import { backoff } from "./useInboxStream.backoff";

import type { AppDispatch } from "../../store";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export interface InboxStreamEvent {
  type: "hello" | "message" | "state" | "safety" | "read" | "status";
  chatbotId?: string;
  conversationId?: string;
  state?: string;
  counts?: InboxCounts;
}

/**
 * The inbox's live stream (chunk 11a): ally-be's `GET v1/inbox/events`, over `fetch` so the admin
 * token goes with it (and is refreshed once on 401). Each event refreshes the inbox's cached lists;
 * `hello` (the counts) comes first on every connect, so a reconnect redraws and nothing missed is
 * lost. Reconnects with backoff while the page is open.
 */
export function useInboxStream(
  onEvent: (event: InboxStreamEvent) => void,
  /** False: no stream at all (Ally staff's read-only view: nothing live, nothing marked read). */
  enabled = true,
): void {
  const dispatch = useDispatch<AppDispatch>();
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    if (!enabled) return undefined;
    let stopped = false;
    let attempt = 0;
    let controller: AbortController | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    // Several events in a burst refresh once. FX21 TA-11: a "read" alone refreshes the list and
    // the counts, not the open chat: opening a chat marks it read, so refetching it looped.
    let everything = false;
    const refreshSoon = (type: string) => {
      if (type !== "read") everything = true;
      clearTimeout(refresh);
      refresh = setTimeout(() => {
        dispatch(inboxApi.util.invalidateTags([everything ? TAG_TYPES.INBOX : INBOX_LISTS]));
        everything = false;
      }, 300);
    };

    const connect = async () => {
      controller = new AbortController();
      try {
        const response = await fetchWithReauth(
          `${API_BASE_URL}/api${ApiEndpoints.INBOX.EVENTS}`,
          undefined,
          controller.signal,
          HttpMethod.GET,
        );
        if (!response.ok || !response.body) throw new Error(String(response.status));
        attempt = 0;
        await readSse(response.body, ({ type, data }) => {
          const event = { ...(data as object), type } as InboxStreamEvent;
          if (type === "hello") event.counts = data as InboxCounts;
          refreshSoon(type);
          handler.current(event);
        });
      } catch {
        // Dropped or refused: try again below.
      }
      if (!stopped) retry = setTimeout(() => void connect(), backoff(attempt++));
    };
    void connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(refresh);
      controller?.abort();
    };
  }, [dispatch, enabled]);
}
