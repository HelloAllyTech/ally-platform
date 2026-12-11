import { describe, expect, it } from "vitest";

import { openCards } from "../openCards";

const card = (id: string, answer?: "confirmed" | "declined") =>
  ({ id, field: "purpose", label: "First draft", before: null, after: null, answer }) as never;

describe("openCards", () => {
  it("shows the unanswered cards of the copilot's latest turn, in order", () => {
    const cards = openCards([
      { id: "a", role: "assistant", content: "", confirmations: [card("old")] },
      { id: "u", role: "user", content: "parents" },
      {
        id: "b",
        role: "assistant",
        serverId: "srv_b",
        content: "",
        confirmations: [card("draft"), card("done", "confirmed")],
      },
    ] as never);
    expect(cards.map(c => c.card.id)).toEqual(["draft"]);
    expect(cards[0].messageId).toBe("srv_b");
  });

  it("shows nothing once the person has answered after the card", () => {
    expect(
      openCards([
        { id: "b", role: "assistant", content: "", confirmations: [card("draft")] },
        { id: "u", role: "user", content: "skip" },
      ] as never),
    ).toEqual([]);
  });
});
