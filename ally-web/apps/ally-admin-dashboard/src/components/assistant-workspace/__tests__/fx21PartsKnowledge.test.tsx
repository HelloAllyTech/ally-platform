import { describe, expect, it } from "vitest";

import type { AssistantChecklist, ChecklistItemId, ChecklistState } from "@api";

import { ITEM_PLACE, leftToDo, partRows, placeMark } from "../parts/partList";

/**
 * FX21 TA-23: "Knowledge: Needs something" stayed on with an indexed brochure and 31 learned
 * facts: the facts were waiting for "Looks right" (a review, which the book's Knowledge screen
 * doesn't offer) and the common questions hadn't been run (a test). Knowledge's mark is now its
 * sources' own state; both steps still count in "N left to do".
 */
const ITEMS: ChecklistItemId[] = Object.keys(ITEM_PLACE) as ChecklistItemId[];

const checklist = (states: Partial<Record<ChecklistItemId, ChecklistState>>) =>
  ({
    items: ITEMS.map(id => ({
      id,
      stage: "build",
      state: states[id] ?? "done",
      counts: id === "learned" ? { facts: 31 } : {},
    })),
  }) as unknown as AssistantChecklist;

describe("Knowledge's mark counts what it knows (FX21 TA-23)", () => {
  it("is ✓ with an indexed document and learned facts still to check", () => {
    const list = checklist({ sources: "done", learned: "todo", common_questions: "todo" });
    const knowledge = partRows([], list).find(r => r.id === "knowledge")!;
    expect(knowledge.mark).toBe("done");
    // Still counted: the check is one of the "N left to do".
    expect(knowledge.left).toBe(1);
    expect(leftToDo(list)).toBe(2);
  });

  it("the common questions are a test, marked on Preview", () => {
    expect(ITEM_PLACE.common_questions).toBe("preview");
    const list = checklist({ common_questions: "todo" });
    expect(placeMark(list, "preview")).toEqual({ mark: "needs", left: 1 });
  });

  it("still needs something with nothing to read", () => {
    const list = checklist({ sources: "todo", learned: "todo" });
    expect(partRows([], list).find(r => r.id === "knowledge")!.mark).toBe("needs");
  });
});
