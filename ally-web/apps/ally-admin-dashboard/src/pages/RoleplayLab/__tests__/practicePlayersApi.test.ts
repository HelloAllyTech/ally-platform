import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Same cycle-breaking mocks every api test needs: baseApi pulls in the real
// store for its 401/403 toasts, and the store imports baseAPI back.
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));

import { baseAPI } from "@api/baseApi";
import { roleplayLabApi } from "@api/roleplayLab";
import { practiceStartError } from "../labRuns";

/** What the Lab tab sends ally-be for practice players, through the real RTK Query slice. */

let store: ReturnType<typeof configureStore>;
let requests: Request[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: {} };

beforeEach(() => {
  requests = [];
  reply = { status: 200, body: {} };
  store = configureStore({
    reducer: { [baseAPI.reducerPath]: baseAPI.reducer },
    middleware: getDefault => getDefault({ serializableCheck: false }).concat(baseAPI.middleware),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(input instanceof Request ? input : new Request(String(input), init));
      return new Response(JSON.stringify(reply.body), {
        status: reply.status,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("startRoleplayLabPracticeRuns", () => {
  it("POSTs the roleplay, players and runs each to /practice-runs and returns the runs", async () => {
    reply = {
      status: 201,
      body: {
        runs: [{ runId: "u1", runRef: "LAB-002-R14", player: "listener" }],
        usedToday: 1,
        dailyLimit: 60,
      },
    };
    const result = await store.dispatch(
      roleplayLabApi.endpoints.startRoleplayLabPracticeRuns.initiate({
        roleplayId: "arjun-laid-off",
        players: ["listener", "fixer"],
        runsEach: 2,
      }),
    );

    expect(requests[0].method).toBe("POST");
    expect(new URL(requests[0].url).pathname).toMatch(/\/v1\/roleplay-lab\/practice-runs$/);
    expect(await requests[0].clone().json()).toEqual({
      roleplayId: "arjun-laid-off",
      players: ["listener", "fixer"],
      runsEach: 2,
    });
    expect("data" in result && result.data?.runs[0].runRef).toBe("LAB-002-R14");
  });

  it.each([
    [429, "60 practice runs a day is the Lab's limit; 0 are left today."],
    [503, "Practice players are busy; try again in a few minutes."],
  ])("hands back ally-be's %i message for the dialog to show", async (status, message) => {
    reply = { status, body: { statusCode: status, message } };
    const result = await store.dispatch(
      roleplayLabApi.endpoints.startRoleplayLabPracticeRuns.initiate({
        roleplayId: "arjun-laid-off",
        players: ["listener"],
        runsEach: 1,
      }),
    );

    expect("error" in result).toBe(true);
    expect(practiceStartError("error" in result ? result.error : null, "Fallback")).toBe(message);
  });
});

describe("getRoleplayLabRuns", () => {
  const runsUrl = async (
    filter: Parameters<typeof roleplayLabApi.endpoints.getRoleplayLabRuns.initiate>[0],
  ) => {
    reply = { status: 200, body: { runs: [], nextBefore: null } };
    await store.dispatch(roleplayLabApi.endpoints.getRoleplayLabRuns.initiate(filter));
    return new URL(requests[0].url);
  };

  it.each(["people", "practice", "all"] as const)("sends players=%s", async players => {
    const url = await runsUrl({ code: "LAB-002", players });
    expect(url.searchParams.get("players")).toBe(players);
    expect(url.searchParams.get("code")).toBe("LAB-002");
  });

  it("leaves players out when not given, so ally-be lists every run", async () => {
    const url = await runsUrl({ mine: true });
    expect(url.searchParams.has("players")).toBe(false);
  });
});
