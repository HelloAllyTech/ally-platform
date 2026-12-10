import type { Page, Route } from "@playwright/test";

/**
 * The Good Bots builder (phase 3) from fixtures: a signed-in builder, one draft (`d1`, chatbot
 * `b1`) and the saved copilot switched on, so `/assistants/new/d1` opens the three-pane workspace.
 * Every call is answered here, shaped as ally-be answers it (`src/types`, `src/api`); whatever a
 * test needs to prove was sent (a mode, an undo, a confirmation, a publish) is recorded on `state`.
 * Anything unlisted falls through to `mockBilling`'s sign-in routes, then answers `[]`.
 */

export const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const field = (value: unknown, version: string) => ({ value, version });

export interface WorkingCopyOptions {
  blank: boolean;
  live: boolean;
  buildMode: string | null;
}

export const workingCopy = ({ blank, live, buildMode }: WorkingCopyOptions) => ({
  draftId: "d1",
  chatbotId: "b1",
  live,
  blank,
  touched: !blank,
  buildMode,
  template: null as unknown,
  settingsHash: "h0",
  updatedAt: null,
  fields: {
    name: field(blank ? "Your good bot" : "Sunrise Helpline", "n0"),
    assistantName: field("", "a0"),
    introduction: field("", "i0"),
    tone: field("professional", "t0"),
    instructions: field("", "s0"),
    languages: field(["en"], "l0"),
    suggestedQuestions: field([], "q0"),
    declineText: field("", "x0"),
    extraNever: field([], "r0"),
    ownerNotes: field("", "o0"),
  },
});

/** The change the copilot proposes in the "change and its proof" flow. */
export const TONE_CHANGE = {
  eventId: "ev-tone",
  field: "tone",
  label: "Tone",
  before: "professional",
  after: "warm",
  version: "t1",
  staged: false,
  costNote: null,
  tryIt: true,
  summary: "Tone changed to warm",
  area: "setting" as const,
};

export const TONE_CARD = {
  id: "c-tone",
  field: "tone",
  label: "Tone",
  before: "professional",
  after: "warm",
  reason: "You asked for a friendlier voice.",
  live: false,
};

/** A History row as `GET /chatbots/:id/change-history` returns it. */
export const historyRow = (overrides: Record<string, unknown> = {}) => ({
  id: "ev-tone",
  at: "2026-12-10T09:00:00.000Z",
  area: "setting",
  origin: "copilot",
  actor: "copilot",
  who: null,
  by: "The copilot, after you approved it",
  field: "tone",
  label: "Tone",
  before: "professional",
  after: "warm",
  summary: "Tone changed to warm. Live now.",
  valuesInTitle: true,
  reason: null,
  costNote: null,
  state: "live",
  badge: "live_now",
  undone: false,
  action: "undo",
  ...overrides,
});

export interface BuilderState {
  /** POST /bot-drafts calls. */
  creates: number;
  /** Build modes stored (POST /bot-drafts/d1/mode). */
  modes: string[];
  /** Bodies of the copilot's stream requests. */
  messages: { message: string }[];
  /** Confirmation answers (POST .../copilot/confirmations/:id). */
  confirmations: { id: string; accept: boolean }[];
  /** Event ids undone. */
  undos: string[];
  /** Waiting changes applied. */
  applies: number;
  /** Publish bodies (Go live). */
  publishes: Record<string, unknown>[];
}

export const newState = (): BuilderState => ({
  creates: 0,
  modes: [],
  messages: [],
  confirmations: [],
  undos: [],
  applies: 0,
  publishes: [],
});

export interface BuilderOptions {
  /** A blank draft shows the "Create a good bot" start. */
  blank?: boolean;
  /** The good bot is already live (shows Waiting to go live). */
  live?: boolean;
  /** History rows the bot already has. */
  history?: Record<string, unknown>[];
  /** Changes waiting to go live (a live bot). */
  waiting?: Record<string, unknown>[];
  /** The copilot's reply to the next message: SSE frames in order. */
  stream?: { event: string; data: unknown }[];
}

const interviewState = {
  started: false,
  mode: null,
  stage: "essentials",
  stageLabel: "Essentials",
  essentials: [
    {
      id: "purpose",
      label: "What it is for",
      stage: "essentials",
      done: false,
      later: false,
      skipped: false,
    },
  ],
  essentialsDone: 0,
  essentialsTotal: 1,
  deeper: [],
  templateQuestions: [],
  next: null,
  limitReached: false,
  unlocked: false,
  unlockReason: null,
  emergency: false,
  todo: [],
  filled: [],
  canFinish: false,
  finished: false,
  asked: { essentials: 0, deeper: 0 },
  limits: { essentials: 8, deeper: 8 },
};

const sse = (frames: { event: string; data: unknown }[]) =>
  frames.map(f => `event: ${f.event}\ndata: ${JSON.stringify(f.data)}\n\n`).join("");

export async function mockGoodBot(page: Page, state: BuilderState, options: BuilderOptions = {}) {
  let live = options.live ?? false;
  let buildMode: string | null = options.blank ? null : "copilot";
  let history = [...(options.history ?? [])];
  let waiting = [...(options.waiting ?? [])];
  // What the saved thread holds: the person's message and the copilot's reply, once sent.
  let threadMessages: unknown[] = [];
  let toneValue = "professional";

  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v1/, "");
    const method = request.method();

    if (path === "/authorization/permissions") {
      return json(route, ["system:access", "edit:whatsapp-bot", "view:whatsapp-bot"]);
    }
    // The create routes need the Chatbots feature as well as the edit grant.
    if (path === "/users/me/feature-toggles") return json(route, ["whatsapp_bot"]);

    if (path === "/bot-drafts" && method === "POST") {
      state.creates += 1;
      return json(route, {
        id: "d1",
        chatbotId: "b1",
        status: "active",
        blank: Boolean(options.blank),
        reused: state.creates > 1,
      });
    }
    if (path === "/bot-drafts/d1/working-copy") {
      const copy = workingCopy({ blank: Boolean(options.blank) && !buildMode, live, buildMode });
      copy.fields.tone = field(toneValue, "t0");
      return json(route, copy);
    }
    if (path === "/bot-drafts/d1/mode") {
      const body = request.postDataJSON() as { mode: string };
      state.modes.push(body.mode);
      buildMode = body.mode;
      return json(route, { mode: body.mode, touched: true });
    }
    if (path === "/bot-drafts/d1/pending") {
      return json(route, { live, changes: [], settingsHash: "h0", liveVersion: live ? 1 : null });
    }
    if (path === "/bot-drafts/d1/events") {
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: ": ping\n\n" });
    }
    if (path === "/bot-drafts/d1/sources") {
      return json(route, {
        crawl: { status: "idle", domain: null, pagesRead: 0, failure: null },
        queue: [],
        pendingDocumentIds: [],
        live,
      });
    }
    if (path === "/bot-drafts/d1/publish" && method === "POST") {
      state.publishes.push(request.postDataJSON() as Record<string, unknown>);
      live = true;
      return json(route, {
        chatbotId: "b1",
        slug: "sunrise-helpline",
        link: "https://chat.example.test/sunrise-helpline",
        access: "invite",
        budget: null,
      });
    }
    if (path === "/bot-drafts/d1") {
      return json(route, {
        id: "d1",
        status: "active",
        version: 1,
        chatbotId: "b1",
        crawl: {
          status: "idle",
          domain: null,
          pagesRead: 0,
          pages: [],
          findings: [],
          problem: null,
        },
        learned: { facts: [], dropped: 0 },
        draft: { suggestedQuestions: [] },
      });
    }
    if (path === "/chatbots/b1/documents") return json(route, []);
    if (path === "/chatbots/b1/settings") {
      const defaults = { enabled: true, crisisClassifierEnabled: true, consentRequired: true };
      return json(route, { chatbotId: "b1", defaults, overrides: {}, effective: defaults });
    }
    if (path === "/chatbots/b1/access") return json(route, []);
    if (path === "/chatbots/b1/go-live") {
      return json(route, {
        ok: true,
        enforced: true,
        missing: [],
        items: [
          { item: "audience_age", done: true, message: "Who it is for is set" },
          { item: "safety_terms", done: true, message: "Safety terms agreed" },
        ],
        languages: [],
        liveLanguages: ["en"],
        terms: { version: "v1", acceptedVersion: "v1", acceptedAt: "2026-12-09T09:00:00.000Z" },
        pausedByGate: null,
      });
    }

    // The saved copilot: its being on is what opens the workspace.
    if (path === "/chatbots/b1/copilot") {
      return json(route, {
        sessionId: "s1",
        chatbotId: "b1",
        enabled: true,
        readOnly: false,
        isAuthor: true,
        costLocked: false,
        firstVisit: false,
        lastVisitAt: null,
        messages: threadMessages,
      });
    }
    if (path === "/chatbots/b1/copilot/interview") {
      return json(route, { enabled: true, state: interviewState });
    }
    if (path === "/chatbots/b1/copilot/config") {
      return json(route, {
        chatbotId: "b1",
        live,
        costLocked: false,
        isAuthor: true,
        fields: [
          {
            name: "tone",
            label: "Tone",
            group: "personality",
            leverGroup: "about",
            value: toneValue,
            version: "t0",
            staged: false,
            confirm: false,
            role: "build",
            readOnly: null,
            costRaising: false,
            affectsAnswers: true,
            hint: null,
          },
        ],
      });
    }
    if (path === "/chatbots/b1/copilot/check") {
      return json(route, {
        live,
        reading: "off",
        noticeSince: null,
        canManage: true,
        counts: { days: 7, conversations: 0, readable: 0, safety: 0, handovers: 0, unanswered: 0 },
      });
    }
    if (path === "/chatbots/b1/mistakes") return json(route, { mistakes: [], blocking: [] });

    if (path === "/chatbots/b1/copilot/messages/stream" && method === "POST") {
      const body = request.postDataJSON() as { message: string };
      state.messages.push({ message: body.message });
      const frames = options.stream ?? [];
      // The saved thread now has the exchange, as the server keeps it.
      const reply = frames.reduce(
        (row, f) => {
          if (f.event === "token") row.content += (f.data as { delta: string }).delta;
          if (f.event === "confirm") row.confirmations.push(f.data as never);
          return row;
        },
        {
          id: "m2",
          seq: 2,
          role: "assistant",
          content: "",
          author: null,
          createdBy: null,
          at: "2026-12-10T09:00:01.000Z",
          deleted: false,
          streaming: false,
          questions: [],
          confirmations: [] as unknown[],
          tryIts: [],
          openSteps: [],
          changes: [],
          receipt: null,
          error: null,
        },
      );
      threadMessages = [
        {
          id: "m1",
          seq: 1,
          role: "user",
          content: body.message,
          author: "Ally Ops",
          createdBy: 7,
          at: "2026-12-10T09:00:00.000Z",
          deleted: false,
          streaming: false,
          questions: [],
          confirmations: [],
          tryIts: [],
          openSteps: [],
          changes: [],
          receipt: null,
          error: null,
        },
        reply,
      ];
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: sse([...frames, { event: "done", data: { messageSeq: 2, messageId: "m2" } }]),
      });
    }
    const answer = /^\/chatbots\/b1\/copilot\/confirmations\/([\w-]+)$/.exec(path);
    if (answer && method === "POST") {
      const body = request.postDataJSON() as { accept: boolean };
      state.confirmations.push({ id: answer[1], accept: body.accept });
      if (!body.accept) return json(route, { accepted: false, change: null });
      toneValue = "warm";
      history = [historyRow(), ...history];
      return json(route, { accepted: true, change: TONE_CHANGE });
    }
    if (/\/copilot\/messages\/m2\/confirmations\/[\w-]+\/before-after$/.test(path)) {
      return json(route, {
        beforeAfter: {
          id: "ba1",
          chatbotId: "b1",
          status: "done",
          rows: [
            {
              question: "Are you open on Sunday?",
              written: false,
              before: "Sunday hours are 9 to 5.",
              after: "Yes, we are here on Sundays from 9 to 5. Come by any time.",
              verdict: "changed_as_asked",
              reason: null,
            },
          ],
          worse: 0,
          at: "2026-12-10T09:00:05.000Z",
        },
      });
    }

    if (path === "/chatbots/b1/change-history" && method === "GET") return json(route, history);
    const undo = /^\/chatbots\/b1\/change-history\/([\w-]+)\/undo$/.exec(path);
    if (undo && method === "POST") {
      state.undos.push(undo[1]);
      toneValue = "professional";
      history = history.map(row =>
        row.id === undo[1] ? { ...row, undone: true, action: null } : row,
      );
      return json(route, { ...TONE_CHANGE, eventId: undo[1], undone: true });
    }
    if (path === "/chatbots/b1/change-history/waiting" && method === "GET") {
      return json(route, waiting);
    }
    if (path === "/chatbots/b1/change-history/waiting/apply" && method === "POST") {
      state.applies += 1;
      const applied = waiting.map(row => String(row.field));
      waiting = [];
      live = true;
      return json(route, { applied, notApplied: [], warnings: [] });
    }

    return route.fallback();
  });
}
