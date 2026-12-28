import { describe, expect, it } from "vitest";

import slice, {
  assistantCopilotActions as a,
  mapCopilotRowsToFeed,
} from "@reducer/assistantCopilotReducer";
import { parseCopilotSse } from "@hooks/useAssistantCopilotStream";
import type { AssistantCopilotServerMessage } from "@types";

const row = (over: Partial<AssistantCopilotServerMessage>): AssistantCopilotServerMessage => ({
  id: "r1",
  seq: 1,
  role: "assistant",
  content: "",
  author: null,
  createdBy: 1,
  at: "2026-11-28T00:00:00Z",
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

describe("assistant copilot thread slice", () => {
  it("maps server rows, locking an answered card and keeping the writer's name", () => {
    const feed = mapCopilotRowsToFeed([
      row({
        id: "a",
        content: "Which tone?",
        questions: [{ id: "q1", prompt: "Tone?", kind: "singleSelect" }],
      }),
      row({ id: "b", seq: 2, role: "user", content: "[answers question q1] Warm", author: "Asha" }),
      row({ id: "c", seq: 3, role: "user", deleted: true, content: null }),
    ]);
    expect(feed[0].answeredWith).toBe("Warm");
    expect(feed[1]).toMatchObject({ content: "Warm", author: "Asha" });
    expect(feed[2].deleted).toBe(true);
  });

  it("RX1 C1: the owner's bubble never shows the model's transcript of an answer", () => {
    const feed = mapCopilotRowsToFeed([
      row({
        id: "a",
        content: "Which languages?",
        questions: [
          {
            id: "q1",
            prompt: "Languages?",
            kind: "multiSelect",
            options: [
              { id: "en_hinglish", label: "English and Hinglish" },
              { id: "en", label: "English only" },
            ],
          },
        ],
      }),
      row({
        id: "b",
        seq: 2,
        role: "user",
        content: "[answers question q1] English and Hinglish [selected ids: en_hinglish]",
      }),
      row({ id: "c", seq: 3, role: "user", content: "[selected ids: text]" }),
      row({
        id: "d",
        seq: 4,
        content: "Which?",
        questions: [
          {
            id: "q2",
            prompt: "Which?",
            kind: "singleSelect",
            options: [{ id: "warm", label: "Warm and friendly" }],
          },
        ],
      }),
      row({ id: "e", seq: 5, role: "user", content: "[answers question q2] [selected ids: warm]" }),
    ]);
    expect(feed[0].answeredWith).toBe("English and Hinglish");
    expect(feed[1].content).toBe("English and Hinglish");
    expect(feed[2].content).toBe("");
    // Only ids were stored: the bubble and the card say the option's words.
    expect(feed[3].answeredWith).toBe("Warm and friendly");
    expect(feed[4].content).toBe("Warm and friendly");
  });

  it("RX1 C6: keeps a refusal and an opened screen on the turn in flight, and from the server", () => {
    let state = slice.reducer(undefined, { type: "init" });
    state = slice.reducer(
      state,
      a.startTurn({ chatbotId: "b1", userId: "u", assistantId: "c", text: "publish it" }),
    );
    const line = "I don't publish. When you're happy, press Publish changes at the top.";
    state = slice.reducer(
      state,
      a.addNotice({ chatbotId: "b1", kind: "refusal", notice: { reason: "publish", line } }),
    );
    state = slice.reducer(
      state,
      a.addNotice({
        chatbotId: "b1",
        kind: "open_screen",
        notice: { screen: "safety", line: "Opened", button: "Open Safety" },
      }),
    );
    const turn = state.threads.b1.messages.find(m => m.id === "c")!;
    expect(turn.refusals).toEqual([{ reason: "publish", line }]);
    expect(turn.openScreens?.[0].button).toBe("Open Safety");
    const feed = mapCopilotRowsToFeed([row({ refusals: [{ reason: "publish", line }] })]);
    expect(feed[0].refusals).toEqual([{ reason: "publish", line }]);
  });

  it("streams a turn into one bubble and settles cards", () => {
    let state = slice.reducer(undefined, { type: "init" });
    state = slice.reducer(
      state,
      a.startTurn({ chatbotId: "b1", userId: "u", assistantId: "c", text: "make it formal" }),
    );
    state = slice.reducer(state, a.appendText({ chatbotId: "b1", delta: "Done." }));
    state = slice.reducer(
      state,
      a.addChange({
        chatbotId: "b1",
        change: {
          eventId: "e1",
          field: "tone",
          label: "Tone",
          before: "warm",
          after: "formal",
          staged: false,
          costNote: null,
          tryIt: true,
          summary: "Tone updated",
        },
      }),
    );
    state = slice.reducer(
      state,
      a.addConfirmation({
        chatbotId: "b1",
        confirmation: {
          id: "k1",
          field: "accessMode",
          label: "Who can chat",
          before: "anyone",
          after: "listed",
          reason: null,
          live: false,
        },
      }),
    );
    state = slice.reducer(state, a.endTurn({ chatbotId: "b1" }));
    state = slice.reducer(
      state,
      a.settleConfirmation({ chatbotId: "b1", confirmationId: "k1", answer: "confirmed" }),
    );
    state = slice.reducer(state, a.markUndone({ chatbotId: "b1", eventId: "e1" }));
    const thread = state.threads.b1;
    expect(thread.isStreaming).toBe(false);
    const bubble = thread.messages[1];
    expect(bubble.content).toBe("Done.");
    expect(bubble.changes?.[0].undone).toBe(true);
    expect(bubble.confirmations?.[0].answer).toBe("confirmed");
  });

  it("marks a confirmed card the Copilot then refused as not made, with no change", () => {
    let state = slice.reducer(undefined, { type: "init" });
    state = slice.reducer(state, a.hydrate({ chatbotId: "b1", rows: [] }));
    state = slice.reducer(state, a.startTurn({ chatbotId: "b1", text: "Add it" }));
    state = slice.reducer(
      state,
      a.addConfirmation({
        chatbotId: "b1",
        confirmation: {
          id: "k2",
          field: "exactAnswers",
          label: "Exact answers",
          before: null,
          after: "x",
          reason: null,
          live: false,
        },
      }),
    );
    state = slice.reducer(
      state,
      a.settleConfirmation({ chatbotId: "b1", confirmationId: "k2", answer: "not_made" }),
    );
    const bubble = state.threads.b1.messages.find(m => m.confirmations?.length);
    expect(bubble?.confirmations?.[0].answer).toBe("not_made");
    expect(bubble?.changes ?? []).toHaveLength(0);
  });

  it("keeps each assistant's thread apart", () => {
    let state = slice.reducer(undefined, { type: "init" });
    state = slice.reducer(state, a.hydrate({ chatbotId: "b1", rows: [row({ content: "one" })] }));
    state = slice.reducer(state, a.hydrate({ chatbotId: "b2", rows: [] }));
    expect(state.threads.b1.messages).toHaveLength(1);
    expect(state.threads.b2.messages).toHaveLength(0);
  });

  it("parses SSE frames and keeps a partial one for later", () => {
    const { events, rest } = parseCopilotSse(
      'event: token\ndata: {"delta":"Hi"}\n\nevent: done\ndata: {"messageSeq":2}\n\nevent: tok',
    );
    expect(events.map(e => e.type)).toEqual(["token", "done"]);
    expect(rest).toBe("event: tok");
  });
});
