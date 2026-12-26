import { useCallback, useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import { ApiEndpoints, en, HttpMethod, LOCAL_STORAGE_KEYS } from "@constants";
import {
  assistantCopilotActions as actions,
  AssistantCopilotThreadState,
} from "@reducer/assistantCopilotReducer";
import {
  AssistantCopilotSendOptions,
  AssistantCopilotServerMessage,
  AssistantCopilotStreamEvent,
  RefreshResponse,
} from "@types";
import { logger } from "@utils";

import { highlightChangedField } from "../components/assistant-copilot/changedFieldHighlight";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

/** Errors a Retry can fix (the model or the network), as opposed to credits or the switch. */
const RETRYABLE = new Set([
  "provider_failed",
  "stream_failed",
  "response_truncated",
  "invalid_tool_call",
  "turn_in_progress",
]);

let counter = 0;
const nextId = (prefix: string) =>
  `${prefix}_${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}_${++counter}`}`;

/** SSE frames out of `buffer`, and the unfinished remainder. Exported for tests. */
export const parseCopilotSse = (
  buffer: string,
): { events: AssistantCopilotStreamEvent[]; rest: string } => {
  const events: AssistantCopilotStreamEvent[] = [];
  const frames = buffer.split(/\r?\n\r?\n/);
  const rest = frames.pop() ?? "";
  for (const frame of frames) {
    let name = "";
    const data: string[] = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith("event:")) name = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!name || !data.length) continue;
    try {
      events.push({ type: name, data: JSON.parse(data.join("\n")) } as AssistantCopilotStreamEvent);
    } catch {
      logger.warn(`[Assistant copilot] Dropping malformed SSE frame "${name}"`);
    }
  }
  return { events, rest };
};

const EMPTY: AssistantCopilotThreadState = { messages: [], isStreaming: false, currentId: null };

/**
 * One assistant's copilot stream (book plan P4). Forked from `useCourseCopilotStream`: the same
 * fetch + reader SSE loop and one-shot 401 refresh, writing into the `assistantCopilot` slice
 * keyed by chatbot id instead of local state, so the thread survives the panel closing and the
 * server rows hydrate the same feed after a refresh or on another device.
 */
export const useAssistantCopilotStream = (chatbotId: string, onTurnDone?: () => void) => {
  const dispatch = useDispatch();
  const thread = useSelector(
    (state: { assistantCopilot?: { threads: Record<string, AssistantCopilotThreadState> } }) =>
      state.assistantCopilot?.threads[chatbotId] ?? EMPTY,
  );
  const abortRef = useRef<AbortController | null>(null);
  const lastRef = useRef<{ text: string; opts?: AssistantCopilotSendOptions } | null>(null);
  const doneRef = useRef(onTurnDone);
  doneRef.current = onTurnDone;

  useEffect(() => () => abortRef.current?.abort(), []);

  const hydrate = useCallback(
    (rows: AssistantCopilotServerMessage[]) => dispatch(actions.hydrate({ chatbotId, rows })),
    [chatbotId, dispatch],
  );

  const fetchWithReauth = useCallback(
    async (url: string, body: unknown, signal: AbortSignal): Promise<Response> => {
      const request = (token: string | null) =>
        fetch(url, {
          method: HttpMethod.POST,
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(body),
          signal,
        });
      const response = await request(localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN));
      if (response.status !== 401) return response;
      const refreshToken = localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN);
      if (!refreshToken) return response;
      const refreshed = await fetch(`${API_BASE_URL}/api${ApiEndpoints.AUTH.REFRESH}`, {
        method: HttpMethod.POST,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
        signal,
      });
      if (!refreshed.ok) return response;
      const tokens = (await refreshed.json()) as RefreshResponse;
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN, tokens.accessToken);
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN, tokens.refreshToken);
      return request(tokens.accessToken);
    },
    [],
  );

  const handle = useCallback(
    (event: AssistantCopilotStreamEvent) => {
      switch (event.type) {
        case "token":
          dispatch(actions.appendText({ chatbotId, delta: event.data.delta ?? "" }));
          return;
        case "tool_call":
          if (event.data?.name) {
            dispatch(actions.setActivity({ chatbotId, tool: String(event.data.name) }));
          }
          return;
        case "tool_result":
          if (event.data.summary) {
            dispatch(actions.addToolNote({ chatbotId, note: String(event.data.summary) }));
          }
          return;
        case "question":
          dispatch(actions.addQuestion({ chatbotId, question: event.data }));
          return;
        case "change":
          dispatch(actions.addChange({ chatbotId, change: event.data }));
          // Never a silent change: the matching field on the screen is marked too.
          highlightChangedField((event.data as { field?: unknown }).field);
          return;
        case "confirm":
          dispatch(actions.addConfirmation({ chatbotId, confirmation: event.data }));
          return;
        case "try_it":
          dispatch(actions.addTryIt({ chatbotId, tryIt: event.data }));
          return;
        case "open_step":
          dispatch(actions.addOpenStep({ chatbotId, step: event.data }));
          return;
        case "refusal":
        case "open_screen":
          dispatch(actions.addNotice({ chatbotId, kind: event.type, notice: event.data }));
          return;
        case "heads_up":
          dispatch(actions.addHeadsUp({ chatbotId, headsUp: event.data }));
          return;
        case "analysis":
          dispatch(actions.addAnalysis({ chatbotId, analysis: event.data }));
          return;
        case "ai_cost":
          dispatch(actions.addAiCard({ chatbotId, card: event.data }));
          return;
        case "quotes":
          dispatch(actions.addQuotes({ chatbotId, quotes: event.data?.quotes ?? [] }));
          return;
        case "receipt":
          dispatch(actions.setReceipt({ chatbotId, receipt: event.data }));
          return;
        case "error":
          dispatch(
            actions.failTurn({
              chatbotId,
              message: event.data.message,
              retryable: RETRYABLE.has(event.data.code),
              code: event.data.code,
              why: event.data.why,
            }),
          );
          return;
        default:
          return;
      }
    },
    [chatbotId, dispatch],
  );

  const send = useCallback(
    async (text: string, opts?: AssistantCopilotSendOptions): Promise<boolean> => {
      const trimmed = text.trim();
      if (!trimmed && !opts?.answer) return false;
      lastRef.current = { text: trimmed, opts };
      dispatch(
        actions.startTurn({
          chatbotId,
          userId: nextId("you"),
          assistantId: nextId("copilot"),
          text: trimmed,
          questionId: opts?.questionId,
        }),
      );
      const controller = new AbortController();
      abortRef.current = controller;
      let delivered = false;
      try {
        const response = await fetchWithReauth(
          `${API_BASE_URL}/api${ApiEndpoints.ASSISTANT_COPILOT.STREAM(chatbotId)}`,
          { message: trimmed, ...opts },
          controller.signal,
        );
        if (!response.ok || !response.body) {
          dispatch(
            actions.failTurn({ chatbotId, message: en.assistantCopilot.failed, retryable: true }),
          );
          return false;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseCopilotSse(buffer);
          buffer = parsed.rest;
          for (const event of parsed.events) {
            if (event.type === "done") delivered = true;
            handle(event);
          }
        }
        return delivered;
      } catch (error) {
        if ((error as { name?: string })?.name !== "AbortError") {
          dispatch(
            actions.failTurn({ chatbotId, message: en.assistantCopilot.failed, retryable: true }),
          );
        }
        return false;
      } finally {
        dispatch(actions.endTurn({ chatbotId, interrupted: controller.signal.aborted }));
        abortRef.current = null;
        doneRef.current?.();
      }
    },
    [chatbotId, dispatch, fetchWithReauth, handle],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);
  const retry = useCallback(async () => {
    const last = lastRef.current;
    return last ? send(last.text, last.opts) : false;
  }, [send]);

  return { ...thread, send, stop, retry, hydrate };
};
