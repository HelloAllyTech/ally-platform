import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Same cycle-breaking mocks as the sibling api tests (see knowledgeBook.test.ts).
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));

import baseApiSource from "../baseApi.ts?raw";
import { baseAPI } from "../baseApi";
import { strategyAgentAPI } from "../strategyAgent";
import strategySource from "../strategyAgent.ts?raw";

interface SentRequest {
  url: string;
  method: string;
  body: unknown;
}

const card = (id: string, slot: number) => ({
  id,
  slot,
  text: `Question ${id}`,
  why: "",
  topic: "",
  affects: [],
  format: "pick_one",
  formatConfig: null,
  options: [],
  evidence: [],
  originKind: "unknown",
  liveAt: null,
});

/**
 * Roadmap → Strategy's RTK Query slice against `docs/strategy-agent/api.md`: every call goes to the
 * route and method the contract names, carries only the contract's fields, and an answer swaps
 * the cached feed for the refreshed one the server returns.
 */
/**
 * The JSON body, or "multipart" for an upload. Node's Request can't read jsdom's File, so a
 * multipart body is never read here; its fields are checked through FormData.append instead.
 */
const bodyOf = async (request: Request): Promise<unknown> => {
  if ((request.headers.get("Content-Type") ?? "").startsWith("multipart/form-data")) {
    return "multipart";
  }
  const text = await request.clone().text();
  return text ? JSON.parse(text) : undefined;
};

describe("strategyAgentAPI", () => {
  let store: ReturnType<typeof configureStore>;
  let sent: SentRequest[];
  let answers: Record<string, [number, unknown]>;

  beforeEach(() => {
    sent = [];
    answers = {};
    store = configureStore({
      reducer: { [baseAPI.reducerPath]: baseAPI.reducer },
      middleware: getDefault => getDefault().concat(baseAPI.middleware),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (request: Request) => {
        const url = new URL(request.url);
        sent.push({
          url: `${url.pathname}${url.search}`,
          method: request.method,
          body: await bodyOf(request),
        });
        const [status, body] = answers[`${request.method} ${url.pathname.replace("/api", "")}`] ?? [
          200,
          {},
        ];
        return new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dispatch = (action: unknown) => (store.dispatch as (a: unknown) => Promise<any>)(action);
  const base = "/api/v1/strategy-agent";
  const e = strategyAgentAPI.endpoints;

  it("registers every tag it uses in baseApi", () => {
    const used = [...new Set(strategySource.match(/TAG_TYPES\.[A-Z0-9_]+/g) ?? [])];
    expect(used.length).toBeGreaterThan(0);
    for (const tag of used) expect(baseApiSource.includes(tag)).toBe(true);
  });

  it("reads at the reader routes", async () => {
    await dispatch(e.getStrategyAgentMe.initiate());
    await dispatch(e.getStrategyAgentDocument.initiate());
    await dispatch(e.getStrategyAgentVersions.initiate());
    await dispatch(e.getStrategyAgentVersion.initiate(4));
    await dispatch(e.getStrategyAgentEvidence.initiate("ev/1"));
    expect(sent.map(s => `${s.method} ${s.url}`)).toEqual([
      `GET ${base}/me`,
      `GET ${base}/document`,
      `GET ${base}/document/versions`,
      `GET ${base}/document/versions/4`,
      `GET ${base}/evidence/ev%2F1`,
    ]);
  });

  it("reads at the owner routes", async () => {
    await dispatch(e.getStrategyAgentState.initiate());
    await dispatch(e.getStrategyAgentSettings.initiate());
    await dispatch(e.getStrategyAgentBudget.initiate());
    await dispatch(e.getStrategyAgentRuns.initiate());
    expect(sent.map(s => `${s.method} ${s.url}`)).toEqual([
      `GET ${base}/state`,
      `GET ${base}/settings`,
      `GET ${base}/budget`,
      `GET ${base}/runs?limit=20`,
    ]);
  });

  it("fills a document before the first version with empty lists", async () => {
    answers["GET /v1/strategy-agent/document"] = [200, { document: null }];
    const result = await dispatch(e.getStrategyAgentDocument.initiate());
    expect(result.data).toEqual({
      document: null,
      scoreTrend: [],
      openIssues: [],
      ownerSeenVersion: null,
    });
  });

  it("reads a version whether it comes bare or as { document }", async () => {
    const doc = { version: 2, markdown: "# v2" };
    answers["GET /v1/strategy-agent/document/versions/2"] = [200, doc];
    answers["GET /v1/strategy-agent/document/versions/3"] = [200, { document: { version: 3 } }];
    expect((await dispatch(e.getStrategyAgentVersion.initiate(2))).data).toEqual(doc);
    expect((await dispatch(e.getStrategyAgentVersion.initiate(3))).data).toEqual({ version: 3 });
  });

  it("answers with only the contract's fields", async () => {
    await dispatch(
      e.answerStrategyQuestion.initiate({
        id: "q1",
        kind: "answer",
        choice: { optionId: "a" },
        confidence: 0.7,
        extra: "never sent",
      } as never),
    );
    await dispatch(e.answerStrategyQuestion.initiate({ id: "q2", kind: "skip" }));
    expect(sent).toEqual([
      {
        method: "POST",
        url: `${base}/questions/q1/answer`,
        body: { kind: "answer", choice: { optionId: "a" }, confidence: 0.7 },
      },
      { method: "POST", url: `${base}/questions/q2/answer`, body: { kind: "skip" } },
    ]);
  });

  it("replaces the cached feed with the one the answer returns, without a refetch", async () => {
    answers["GET /v1/strategy-agent/state"] = [
      200,
      { feed: [card("q1", 1), card("q2", 2)], benchSize: 3, badge: { count: 0, items: [] } },
    ];
    answers["POST /v1/strategy-agent/questions/q1/answer"] = [
      200,
      { feed: [card("q9", 1), card("q2", 2)] },
    ];
    const sub = store.dispatch(e.getStrategyAgentState.initiate() as never) as unknown as {
      unsubscribe: () => void;
    };
    await new Promise(r => setTimeout(r, 0));
    await dispatch(e.answerStrategyQuestion.initiate({ id: "q1", kind: "answer", freeText: "x" }));
    const cached = e.getStrategyAgentState.select()(store.getState() as never);
    expect(cached.data?.feed.map(q => q.id)).toEqual(["q9", "q2"]);
    expect(cached.data?.benchSize).toBe(3);
    expect(sent.filter(s => s.url.endsWith("/state"))).toHaveLength(1);
    sub.unsubscribe();
  });

  it("refreshes, edits, adds a statement, comments and records the version seen", async () => {
    await dispatch(e.refreshStrategyAgent.initiate());
    await dispatch(
      e.editStrategySection.initiate({ sectionKey: "how_we_win", elementId: "el1", text: "New" }),
    );
    await dispatch(e.editStrategySection.initiate({ sectionKey: "how_we_win", text: "Added" }));
    await dispatch(e.commentStrategySection.initiate({ sectionKey: "how_we_win", text: "Why?" }));
    await dispatch(e.markStrategyDocumentSeen.initiate({ version: 7 }));
    expect(sent).toEqual([
      { method: "POST", url: `${base}/refresh`, body: undefined },
      {
        method: "POST",
        url: `${base}/sections/how_we_win/edit`,
        body: { elementId: "el1", text: "New" },
      },
      { method: "POST", url: `${base}/sections/how_we_win/edit`, body: { text: "Added" } },
      { method: "POST", url: `${base}/sections/how_we_win/comment`, body: { text: "Why?" } },
      { method: "POST", url: `${base}/document/seen`, body: { version: 7 } },
    ]);
  });

  it("reads the target list at the targets routes, sending only the filters set", async () => {
    await dispatch(e.getStrategyTargetsSummary.initiate());
    await dispatch(
      e.getStrategyTargets.initiate({
        orgType: "crisis_line",
        region: undefined,
        q: "",
        inFocus: false,
        sort: "fit",
        page: 2,
        pageSize: 50,
      }),
    );
    await dispatch(e.getStrategyTargets.initiate({ inFocus: true, researched: "yes" }));
    expect(sent.map(s => `${s.method} ${s.url}`)).toEqual([
      `GET ${base}/targets/summary`,
      `GET ${base}/targets?orgType=crisis_line&sort=fit&page=2&pageSize=50`,
      `GET ${base}/targets?inFocus=true&researched=yes`,
    ]);
  });

  it("fills an empty page of organisations", async () => {
    answers["GET /v1/strategy-agent/targets"] = [200, {}];
    const result = await dispatch(e.getStrategyTargets.initiate({}));
    expect(result.data).toEqual({ items: [], total: 0, page: 1, pageSize: 50 });
  });

  it("uploads the file as multipart, then sets the focus, researches and removes", async () => {
    const appended = vi.spyOn(FormData.prototype, "append");
    const file = new File(["Name\nCalm Line"], "orgs.csv", { type: "text/csv" });
    await dispatch(e.importStrategyTargets.initiate({ file, dryRun: true }));
    await dispatch(e.importStrategyTargets.initiate({ file, dryRun: false }));
    expect(appended.mock.calls).toEqual([
      ["file", file, "orgs.csv"],
      ["dryRun", "true"],
      ["file", file, "orgs.csv"],
      ["dryRun", "false"],
    ]);
    appended.mockRestore();
    await dispatch(e.setStrategyTargetsFocus.initiate({ focus: { orgType: "crisis_line" } }));
    await dispatch(e.setStrategyTargetsFocus.initiate({ focus: null }));
    await dispatch(e.researchStrategyTargets.initiate());
    await dispatch(e.removeStrategyTargets.initiate());
    expect(sent).toEqual([
      {
        method: "POST",
        url: `${base}/targets/import`,
        body: "multipart",
      },
      {
        method: "POST",
        url: `${base}/targets/import`,
        body: "multipart",
      },
      { method: "PUT", url: `${base}/targets/focus`, body: { focus: { orgType: "crisis_line" } } },
      { method: "PUT", url: `${base}/targets/focus`, body: { focus: null } },
      { method: "POST", url: `${base}/targets/research`, body: undefined },
      { method: "DELETE", url: `${base}/targets`, body: undefined },
    ]);
  });

  it("refetches the target summary after an import, but not after a preview", async () => {
    const file = new File(["Name"], "orgs.csv", { type: "text/csv" });
    const sub = store.dispatch(e.getStrategyTargetsSummary.initiate() as never) as unknown as {
      unsubscribe: () => void;
    };
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await dispatch(e.importStrategyTargets.initiate({ file, dryRun: true }));
    await new Promise(r => setTimeout(r, 20));
    expect(sent.filter(s => s.url === `${base}/targets/summary`)).toHaveLength(1);
    await dispatch(e.importStrategyTargets.initiate({ file, dryRun: false }));
    await vi.waitFor(() =>
      expect(sent.filter(s => s.url === `${base}/targets/summary`)).toHaveLength(2),
    );
    sub.unsubscribe();
  });

  it("patches the settings with the subset given", async () => {
    await dispatch(e.updateStrategyAgentSettings.initiate({ monthlyBudgetUsd: 300, paused: true }));
    await dispatch(e.getStrategyAgentRuns.initiate({ limit: 5 }));
    expect(sent).toEqual([
      {
        method: "PATCH",
        url: `${base}/settings`,
        body: { monthlyBudgetUsd: 300, paused: true },
      },
      { method: "GET", url: `${base}/runs?limit=5`, body: undefined },
    ]);
  });
});
