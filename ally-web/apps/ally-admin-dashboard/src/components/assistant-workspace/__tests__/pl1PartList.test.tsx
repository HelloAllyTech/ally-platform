import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AssistantChecklist, ChecklistItemId, ChecklistState } from "@api";
import type { CopilotModelParts } from "@types";

import { PartList, leftLabel } from "../parts/PartListView";
import { leftToDo, partRows, placeMark } from "../parts/partList";

const ALL_ITEMS: ChecklistItemId[] = [
  "name",
  "answers",
  "sources",
  "learned",
  "lists",
  "safety",
  "safety_test",
  "try_it",
  "common_questions",
  "turn_on",
  "who",
  "share",
  "first_chat",
];

const checklist = (states: Partial<Record<ChecklistItemId, ChecklistState>>) =>
  ({
    items: ALL_ITEMS.map(id => ({ id, stage: "about", state: states[id] ?? "todo" })),
  }) as unknown as AssistantChecklist;

const part = (ref: string, screenPart: string, screen = screenPart, hasModel = true) => ({
  ref,
  screenPart,
  screen,
  label: null,
  hasModel,
});

const MAP: CopilotModelParts["parts"] = [
  part("knowledge", "knowledge"),
  part("bot", "instructions"),
  part("tables:donors", "lists", "lists:donors"),
  part("tables:shifts", "lists", "lists:shifts"),
  part("safety", "safety", "safety", false),
];

const renderList = (
  states: Partial<Record<ChecklistItemId, ChecklistState>>,
  extra: Partial<React.ComponentProps<typeof PartList>> = {},
) => {
  const c = checklist(states);
  const onSelect = vi.fn();
  render(
    <PartList
      rows={partRows(MAP, c)}
      places={{ settings: placeMark(c, "settings"), preview: placeMark(c, "preview") }}
      left={leftToDo(c)}
      selected={null}
      onSelect={onSelect}
      {...extra}
    />,
  );
  return { onSelect, c };
};

/** A row's state: its mark carries it (the row itself is the library's list item). */
const markIn = (row: Element) => row.querySelector("[data-mark]")?.getAttribute("data-mark");

describe("PL1 PartList", () => {
  it("shows the checklist's own count, and every row's ! adds up to it", () => {
    const { c } = renderList({ answers: "done", safety: "done" });
    expect(screen.getByTestId("part-list-count").textContent).toBe(leftLabel(leftToDo(c)));
    expect(leftToDo(c)).toBe(11);
    const needs = screen.getAllByRole("button").filter(b => markIn(b) === "needs").length;
    expect(needs).toBeGreaterThan(0);
  });

  it("marks done rows ✓, needing rows !, and rows with nothing placed get no mark", () => {
    renderList({
      answers: "done",
      sources: "done",
      learned: "noted",
      common_questions: "done",
      lists: "todo",
    });
    expect(markIn(screen.getByTestId("part-row-knowledge"))).toBe("done");
    expect(markIn(screen.getByTestId("part-row-lists"))).toBe("needs");
    expect(markIn(screen.getByTestId("part-row-instructions"))).toBe("none");
  });

  it("counts lists and sessions, and locks Safety whatever its mark", () => {
    renderList({ safety: "done", safety_test: "done" });
    expect(screen.getByTestId("part-row-lists").textContent).toContain("Lists (2)");
    expect(screen.getByTestId("part-row-sessions").textContent).toContain("Sessions (0)");
    const safety = screen.getByTestId("part-row-safety");
    expect(markIn(safety)).toBe("done");
    expect(within(safety).getByText("Set by its safety pack")).toBeTruthy();
  });

  it("puts the name and Turn it on on Settings, and Try it on Preview", () => {
    // FX21 TA-23: the common questions are a test on Preview too, so they're run here.
    renderList({ name: "done", turn_on: "todo", try_it: "done", common_questions: "done" });
    expect(markIn(screen.getByTestId("part-row-settings"))).toBe("needs");
    expect(markIn(screen.getByTestId("part-row-preview"))).toBe("done");
  });

  it("says all done when nothing is left", () => {
    const all = Object.fromEntries(ALL_ITEMS.map(i => [i, "done"])) as Record<
      ChecklistItemId,
      ChecklistState
    >;
    renderList(all);
    expect(screen.getByTestId("part-list-count").textContent).toBe(
      "All done. Try it with Preview.",
    );
  });

  it("marks the open part and tells the page which row was picked", () => {
    const { onSelect } = renderList({}, { selected: "knowledge" });
    expect(screen.getByTestId("part-row-knowledge").getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByTestId("part-row-safety"));
    expect(onSelect).toHaveBeenCalledWith("safety");
  });

  // FX20 I (T20-8): on a phone it starts open (folded, the parts looked unreachable); the count
  // still folds it, and a pick folds it so the part shows.
  it("on a phone starts open, every row reachable; the count folds it, and a pick folds it", () => {
    const { onSelect } = renderList({}, { foldable: true });
    const count = screen.getByTestId("part-list-count");
    expect(count.getAttribute("aria-expanded")).toBe("true");
    for (const row of [
      "knowledge",
      "instructions",
      "lists",
      "sessions",
      "safety",
      "languages",
      "channels",
      "people",
    ])
      expect(screen.getByTestId(`part-row-${row}`)).toBeTruthy();
    fireEvent.click(screen.getByTestId("part-row-channels"));
    expect(onSelect).toHaveBeenCalledWith("channels");
    expect(screen.queryByTestId("part-row-knowledge")).toBeNull();
    fireEvent.click(screen.getByTestId("part-list-count"));
    expect(screen.getByTestId("part-row-knowledge")).toBeTruthy();
  });
});
