import { describe, expect, it } from "vitest";

import slice, {
  assistantCopilotActions as a,
  mapCopilotRowsToFeed,
} from "@reducer/assistantCopilotReducer";
import type { AiCostCard, AssistantCopilotServerMessage } from "@types";

const row = (over: Partial<AssistantCopilotServerMessage>): AssistantCopilotServerMessage => ({
  id: "r1",
  seq: 1,
  role: "assistant",
  content: "",
  author: null,
  createdBy: 1,
  at: "2026-12-17T00:00:00Z",
  deleted: false,
  streaming: false,
  questions: [],
  confirmations: [],
  tryIts: [],
  openSteps: [],
  changes: [],
  receipt: null,
  error: null,
  ...over,
});

const testCard = (status: "running" | "done"): AiCostCard => ({
  id: "card-1",
  chatbotId: "b1",
  messageId: "r1",
  part: { ref: "knowledge", screenPart: "knowledge", label: null },
  at: "2026-12-17T00:00:00Z",
  kind: "test",
  a: { model: "openai/gpt-5.4-mini", limits: {}, change: {} },
  b: { model: "openai/gpt-5.4-mini", limits: { steps: 2 }, change: { steps: 2 } },
  test: {
    status,
    reason: null,
    plan: { chats: 10, costMicros: 20_000, gate: "run" },
    rows: [],
    counts: null,
    verdict: null,
    spentMicros: null,
  },
});

describe("MESH4: model and cost cards in the copilot thread", () => {
  it("brings a row's cards back on a reload", () => {
    const feed = mapCopilotRowsToFeed([row({ aiCards: [testCard("done")] })]);
    expect(feed[0].aiCards?.map(c => c.id)).toEqual(["card-1"]);
  });

  it("adds a streamed card to the turn in flight, and replaces it in place when it comes again", () => {
    let state = slice.reducer(undefined, { type: "init" });
    state = slice.reducer(
      state,
      a.startTurn({ chatbotId: "b1", userId: "u", assistantId: "c", text: "try 2 steps" }),
    );
    state = slice.reducer(state, a.addAiCard({ chatbotId: "b1", card: testCard("running") }));
    state = slice.reducer(state, a.addAiCard({ chatbotId: "b1", card: testCard("done") }));
    const cards = state.threads.b1.messages.flatMap(m => m.aiCards ?? []);
    expect(cards).toHaveLength(1);
    expect(cards[0].kind === "test" && cards[0].test.status).toBe("done");
  });
});
