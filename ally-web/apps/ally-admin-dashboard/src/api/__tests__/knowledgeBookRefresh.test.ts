import { describe, expect, it } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import { TAG_TYPES } from "@constants";

import { invalidateKnowledgeBook } from "../knowledgeBook";

/**
 * RX1 E2: a knowledge change made where the workspace's own mutations don't see it (the copilot's
 * knowledge tools, an Undo, an upload finishing) also refreshes the bot's documents list, which the
 * step line's Knowledge step counts, and the go-live checklist. Before, only the book read again,
 * so the step stayed on Knowledge after the copilot added a passage.
 */
describe("invalidateKnowledgeBook", () => {
  it("refreshes the book, the bot's documents and the go-live checklist", () => {
    const action = invalidateKnowledgeBook("b1") as { payload: unknown[] };
    expect(action.payload).toEqual(
      expect.arrayContaining([
        { type: TAG_TYPES.CHATBOT_DETAIL, id: "b1:book" },
        { type: TAG_TYPES.CHATBOT_DETAIL, id: "b1" },
        TAG_TYPES.CHECKLIST,
      ]),
    );
  });
});
