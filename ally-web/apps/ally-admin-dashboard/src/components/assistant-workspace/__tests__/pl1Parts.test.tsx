import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { AssistantChecklist, ChecklistItemId, ChecklistState } from "@api";
import type { CopilotModelParts } from "@types";

import { OpenPart } from "../parts/OpenPart";
import { ITEM_PLACE, PART_ROWS, leftToDo, partRows, placeMark, screenOf } from "../parts/partList";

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
    items: ALL_ITEMS.map(id => ({ id, stage: "build", state: states[id] ?? "todo" })),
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
  part("settings:tone", "instructions", "instructions", false),
  part("tables:donors", "lists", "lists:donors"),
  part("tables:shifts", "lists", "lists:shifts"),
  part("memory", "memory"),
  part("safety", "safety", "safety", false),
  part("settings:translation", "languages"),
  part("channels", "channels", "channels", false),
  part("people", "people", "people", false),
];

describe("PL1 part list", () => {
  it("places every checklist item in exactly one place", () => {
    expect(Object.keys(ITEM_PLACE).sort()).toEqual([...ALL_ITEMS].sort());
  });

  it("lists every row the brief names, in its order, even with no part yet", () => {
    const rows = partRows(MAP, checklist({}));
    expect(rows.map(r => r.id)).toEqual(PART_ROWS);
    expect(rows.find(r => r.id === "sessions")?.parts.map(p => p.ref)).toEqual(["memory"]);
    expect(rows.find(r => r.id === "lists")?.parts).toHaveLength(2);
    expect(partRows([], checklist({}))).toHaveLength(8);
  });

  it("marks a row ✓ when its items are done, ! while one is left, nothing with none", () => {
    // FX21 TA-23: common questions moved to Preview (a test), so a source still to add is the "!".
    const rows = partRows(
      MAP,
      checklist({ answers: "done", sources: "todo", learned: "done", common_questions: "done" }),
    );
    const knowledge = rows.find(r => r.id === "knowledge")!;
    expect(knowledge.mark).toBe("needs");
    expect(knowledge.left).toBe(1);
    const done = partRows(
      MAP,
      checklist({ answers: "done", sources: "done", learned: "done", common_questions: "done" }),
    );
    expect(done.find(r => r.id === "knowledge")!.mark).toBe("done");
    expect(rows.find(r => r.id === "instructions")!.mark).toBeNull();
    expect(rows.find(r => r.id === "safety")!.locked).toBe(true);
  });

  it("adds up, rows plus Settings and Preview, to the same N left to do", () => {
    for (const states of [{}, { answers: "done", who: "done", try_it: "done" }] as const) {
      const list = checklist(states as Partial<Record<ChecklistItemId, ChecklistState>>);
      const rows = partRows(MAP, list).reduce((sum, r) => sum + r.left, 0);
      const botWide = placeMark(list, "settings").left + placeMark(list, "preview").left;
      expect(rows + botWide).toBe(leftToDo(list));
    }
  });

  it("opens a row on its part's screen, a list row on its first list", () => {
    const rows = partRows(MAP, checklist({}));
    expect(screenOf(rows.find(r => r.id === "instructions")!)).toBe("instructions");
    expect(screenOf(rows.find(r => r.id === "lists")!)).toBe("lists:donors");
    expect(screenOf(rows.find(r => r.id === "sessions")!)).toBe("memory");
    expect(screenOf(partRows([], checklist({}))[0])).toBe("knowledge");
  });
});

describe("PL1 OpenPart: the slot contract", () => {
  it("content: always shown, with the part's id and title", () => {
    render(<OpenPart partId="knowledge" title="Knowledge" content={<p>What it knows</p>} />);
    expect(screen.getByTestId("open-part")).toHaveAttribute("data-part", "knowledge");
    expect(screen.getByRole("heading", { name: "Knowledge" })).toBeInTheDocument();
    expect(screen.getByTestId("open-part-content")).toHaveTextContent("What it knows");
  });

  it("ai-and-cost: shown when given, left out for a part with no model", () => {
    const { rerender } = render(
      <OpenPart partId="knowledge" title="Knowledge" content="c" aiAndCost={<p>Model: mini</p>} />,
    );
    expect(screen.getByTestId("open-part-ai-and-cost")).toHaveTextContent("Model: mini");
    expect(screen.getByRole("region", { name: "AI and cost for this part" })).toBeInTheDocument();
    rerender(<OpenPart partId="channels" title="Channels" content="c" />);
    expect(screen.queryByTestId("open-part-ai-and-cost")).toBeNull();
  });

  it("copilot: docked when given, left out where the layout puts it elsewhere", () => {
    const { rerender } = render(
      <OpenPart partId="safety" title="Safety" content="c" copilot={<p>Copilot here</p>} />,
    );
    expect(screen.getByTestId("open-part-copilot")).toHaveTextContent("Copilot here");
    rerender(<OpenPart partId="safety" title="Safety" content="c" />);
    expect(screen.queryByTestId("open-part-copilot")).toBeNull();
  });
});
