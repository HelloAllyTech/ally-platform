import { readSse } from "../hooks/chatStream/sse";

import type {
  AnswerFeedback,
  BotPageErrorCode,
  PublicBotPage,
  PublicFinal,
  PublicMessage,
  PublicSession,
  PublicStep,
  StatusCode,
  VisitorEvent,
} from "./types";

/** The dashboard's sign-in (`LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN`); not imported, to keep this
 * entry free of the dashboard's constants. */
const ADMIN_ACCESS_TOKEN = "adminAccessToken";

let API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? "";

/** Stage 7: on a custom domain the API is proxied on the page's own origin. */
export function setApiBase(origin: string): void {
  API_BASE_URL = origin.replace(/\/+$/, "");
}

/** A refusal or failure the page explains in its own words. */
export class BotPageApiError extends Error {
  constructor(
    readonly code: BotPageErrorCode,
    readonly status = 0,
    readonly retryAfterSeconds?: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(code);
    this.name = "BotPageApiError";
  }
}

const url = (slug: string, path = "") =>
  `${API_BASE_URL}/api/v1/public/bots/${encodeURIComponent(slug)}${path}`;

/**
 * Inside the website widget (chunk 13): where the frame is, and how the visitor is carried. Its own
 * partitioned cookie when the browser lets that through; otherwise a token ally-be hands over on
 * request, held here in memory only (a reload starts the chat again).
 */
let embed: { host: string; page: string | null; askToken: boolean; token: string | null } | null =
  null;

const embedHeaders = (): Record<string, string> =>
  embed
    ? {
        "X-Ally-Embed": "1",
        ...(embed.askToken ? { "X-Ally-Embed-Token": "1" } : {}),
        ...(embed.token ? { "X-Ally-Visitor": embed.token } : {}),
      }
    : {};

const embedBody = () => (embed ? { embed: { host: embed.host, page: embed.page } } : {});

/** Keep the widget's token when ally-be sends one. */
const keepToken = (session: PublicSession): PublicSession => {
  if (embed && session.visitorToken) embed.token = session.visitorToken;
  return session;
};

/**
 * Every call sends the visitor cookie (httpOnly, set by ally-be) and nothing else: no admin token,
 * no stored ids. A non-2xx answer becomes a BotPageApiError carrying ally-be's `errorCode`.
 */
async function call<T>(input: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...embedHeaders(), ...(init.headers ?? {}) },
    });
  } catch {
    throw new BotPageApiError("NETWORK");
  }
  if (!response.ok) throw await toError(response);
  return (await response.json()) as T;
}

async function toError(response: Response): Promise<BotPageApiError> {
  let body: {
    errorCode?: BotPageErrorCode;
    retryAfterSeconds?: number;
    details?: Record<string, unknown>;
  } = {};
  try {
    body = await response.json();
  } catch {
    // An empty or non-JSON error body: the status alone has to do.
  }
  return new BotPageApiError(
    body.errorCode ?? (response.status === 404 ? "BOT_PAGE_NOT_FOUND" : "INTERNAL"),
    response.status,
    body.retryAfterSeconds,
    body.details,
  );
}

export const botPageApi = {
  /**
   * Run inside the website widget, on this host: check whether the widget's cookie gets through
   * (a throwaway one, set and read back); if not, ask ally-be for the in-memory token from now on.
   */
  async startEmbed(slug: string, host: string, page: string | null): Promise<void> {
    embed = { host, page, askToken: false, token: null };
    try {
      await fetch(url(slug, "/embed/probe"), {
        method: "POST",
        credentials: "include",
        headers: embedHeaders(),
      });
      const probe = await call<{ cookies: boolean }>(url(slug, "/embed/probe"));
      embed.askToken = !probe.cookies;
    } catch {
      embed.askToken = true;
    }
  },

  page: (slug: string) => call<PublicBotPage>(url(slug)),
  /**
   * FX20 T20-12: why a link answered "not available", asked only by the bot's own team. The one
   * call that sends the dashboard's token, and only when the dashboard is signed in on this
   * origin (never in the widget or on a custom domain); a visitor has none, so it asks nothing.
   * Any failure is null: the visitor's text stays as it is.
   */
  async staffOffReason(slug: string): Promise<string | null> {
    let token: string | null = null;
    try {
      token = window.localStorage.getItem(ADMIN_ACCESS_TOKEN);
    } catch {
      return null;
    }
    if (!token || embed) return null;
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/v1/chatbots/page-off-reason/${encodeURIComponent(slug)}`,
        { headers: { Authorization: `Bearer ${token}` }, credentials: "omit" },
      );
      if (!response.ok) return null;
      const body = (await response.json()) as { reason?: unknown };
      return typeof body.reason === "string" ? body.reason : null;
    } catch {
      return null;
    }
  },

  session: (slug: string, body: { email?: string; turnstileToken?: string } = {}) =>
    call<PublicSession>(url(slug, "/session"), {
      method: "POST",
      body: JSON.stringify({ ...body, ...embedBody() }),
    }).then(keepToken),

  /** WA-C §4: a sign-in code for this browser, and the wa.me link that sends it. */
  waStart: (slug: string) =>
    call<{ link: string; code: string; expiresInSeconds: number }>(url(slug, "/wa/start"), {
      method: "POST",
      body: JSON.stringify({}),
    }),

  /** WA-C §4: whether WhatsApp has signed this browser in yet. */
  waStatus: (slug: string) =>
    call<PublicSession | { state: "waiting" }>(url(slug, "/wa/status")).then(session =>
      session.state === "waiting" ? session : keepToken(session),
    ),

  verify: (slug: string, email: string, code: string) =>
    call<PublicSession>(url(slug, "/otp/verify"), {
      method: "POST",
      body: JSON.stringify({ email, code, ...embedBody() }),
    }).then(keepToken),

  intake: (slug: string, answers: { id: string; value: string }[]) =>
    call<{ intakeDone: true }>(url(slug, "/intake"), {
      method: "POST",
      body: JSON.stringify({ answers }),
    }),

  conversation: (slug: string) =>
    call<{ conversationId: string | null; messages: PublicMessage[]; name?: string | null }>(
      url(slug, "/conversation"),
    ),
  /** TF1 round 2 (Saathi B-2): remove the name the assistant keeps for this visitor. */
  forgetName: (slug: string) =>
    call<{ ok: true }>(url(slug, "/me/forget-name"), { method: "POST", body: "{}" }),

  /** "Was this helpful?" on one answer; rating again changes it (chunk Q2a). */
  feedback: (slug: string, messageId: string, body: AnswerFeedback) =>
    call<{ rating: "up" | "down" }>(url(slug, `/messages/${messageId}/feedback`), {
      method: "POST",
      body: JSON.stringify(body),
    }),

  /** "Talk to a person" (chunk 11a): asks the team to join; returns what the visitor is told. */
  askForPerson: (slug: string) =>
    call<{ reply: string; messageId: string; conversationId: string }>(url(slug, "/handover"), {
      method: "POST",
      body: "{}",
    }),

  /**
   * The visitor's live stream (chunk 11a): a team member's replies and changes of hands, as they
   * happen. Resolves when the stream ends (no chat yet, or the connection dropped).
   */
  async listen(
    slug: string,
    onEvent: (event: VisitorEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const response = await fetch(url(slug, "/conversation/events"), {
      credentials: "include",
      headers: { Accept: "text/event-stream", ...embedHeaders() },
      signal,
    });
    if (!response.ok || !response.body) throw await toError(response);
    await readSse(response.body, event => {
      onEvent({ ...(event.data as object), type: event.type } as VisitorEvent);
      return false;
    });
  },

  /**
   * RX1 G2: sign out of this page. The server clears the httpOnly cookie and revokes its token;
   * the conversation stays with the team.
   */
  signOut: (slug: string) =>
    call<{ ok: true }>(url(slug, "/sign-out"), { method: "POST", body: "{}" }),

  newConversation: (slug: string) =>
    call<{ ok: true }>(url(slug, "/conversation/new"), { method: "POST", body: "{}" }),

  /**
   * One message, streamed: status codes and checked text as they come, then the stored reply.
   * Refusals before the reply (limits, busy, pre-chat questions) are plain HTTP errors.
   */
  async send(
    slug: string,
    message: string,
    handlers: {
      onStatus(code: StatusCode): void;
      onToken(text: string): void;
      /** A live step (chunk 6b); optional, so older callers are unchanged. */
      onActivity?(step: PublicStep): void;
    },
    signal?: AbortSignal,
    /** BT1: a tap's token; `message` is then the label tapped. */
    action?: string,
  ): Promise<PublicFinal> {
    let response: Response;
    try {
      response = await fetch(url(slug, "/messages/stream"), {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...embedHeaders(),
        },
        body: JSON.stringify(action ? { message, action } : { message }),
        signal,
      });
    } catch {
      throw new BotPageApiError("NETWORK");
    }
    if (!response.ok || !response.body) throw await toError(response);

    let final: PublicFinal | undefined;
    try {
      await readSse(response.body, event => {
        if (event.type === "final") {
          final = event.data as PublicFinal;
          return true;
        }
        if (event.type === "error") throw new BotPageApiError("INTERNAL");
        if (event.type === "status") handlers.onStatus((event.data as { code: StatusCode }).code);
        else if (event.type === "token") handlers.onToken((event.data as { text: string }).text);
        else if (event.type === "activity") handlers.onActivity?.(event.data as PublicStep);
        return false;
      });
    } catch (error) {
      if (error instanceof BotPageApiError) throw error;
      throw new BotPageApiError("NETWORK");
    }
    if (!final) throw new BotPageApiError("NETWORK");
    return final;
  },
};
