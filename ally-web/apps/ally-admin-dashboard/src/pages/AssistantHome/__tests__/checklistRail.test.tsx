import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

import type { AssistantChecklist } from "@api";

import { ChecklistRail, NextStepCard, itemLine } from "../ui/ChecklistRail";

/** UX2 (§2): the home's checklist, always visible, every count in words, the next one marked. */
const item = (
  id: AssistantChecklist["items"][number]["id"],
  stage: AssistantChecklist["items"][number]["stage"],
  state: AssistantChecklist["items"][number]["state"],
  counts: Record<string, number | string[]> = {},
) => ({ id, stage, state, counts });

const LIST: AssistantChecklist = {
  items: [
    item("name", "about", "done"),
    item("sources", "about", "done", { pages: 4, documents: 1, failed: 0, held: 0, reading: 0 }),
    item("learned", "understood", "done", { facts: 37 }),
    item("lists", "understood", "needs", { samples: 1 }),
    item("safety_test", "safe", "needs", { passed: ["en"], failed: [], untested: ["hi"] }),
    item("turn_on", "on", "todo"),
  ],
  done: 3,
  total: 6,
  next: "lists",
  ready: false,
};

describe("ChecklistRail", () => {
  it("shows the progress, the stages, each item's count, and marks the next", () => {
    render(<ChecklistRail checklist={LIST} onOpen={vi.fn()} />);
    expect(screen.getByTestId("checklist-progress").textContent).toBe("3 of 6 done");
    expect(screen.getByText("Next: its lists")).toBeTruthy();
    expect(screen.getByTestId("checklist-sources").textContent).toContain(
      "4 web pages · 1 document",
    );
    expect(screen.getByTestId("checklist-learned").textContent).toContain("37 facts");
    expect(screen.getByTestId("checklist-lists").getAttribute("aria-current")).toBe("step");
    expect(screen.getByTestId("checklist-safety_test").textContent).toContain(
      "Not tested yet: Hindi",
    );
    // The state is said in words too, never colour alone.
    expect(screen.getByTestId("checklist-lists").textContent).toContain("Needs you");
  });

  it("numbers the stages it shows without a gap when one is empty", () => {
    // LIST has nothing in Practise: the stages read 1 to 4, not 1, 2, 3, 5.
    const { container } = render(<ChecklistRail checklist={LIST} onOpen={vi.fn()} />);
    const numbers = Array.from(container.querySelectorAll(".ally-check__stage-title")).map(
      title => title.textContent?.split(" · ")[0],
    );
    expect(numbers).toEqual(["1", "2", "3", "4"]);
  });

  it("opens an item's place", () => {
    const onOpen = vi.fn();
    render(<ChecklistRail checklist={LIST} onOpen={onOpen} />);
    fireEvent.click(screen.getByTestId("checklist-lists"));
    expect(onOpen).toHaveBeenCalledWith("lists");
  });

  it("folds to a Ready strip once it's on and nothing needs you, and opens again", () => {
    render(
      <ChecklistRail checklist={{ ...LIST, ready: true, done: 6, next: null }} onOpen={vi.fn()} />,
    );
    expect(screen.getByTestId("checklist-ready").textContent).toContain("Ready · 6 of 6");
    fireEvent.click(screen.getByRole("button", { name: "Show the checklist" }));
    expect(screen.getByTestId("checklist")).toBeTruthy();
  });
});

describe("NextStepCard", () => {
  it("says what's next, why, and has its one action", () => {
    const onOpen = vi.fn();
    render(<NextStepCard checklist={LIST} onOpen={onOpen} />);
    const card = screen.getByTestId("next-step");
    expect(card.textContent).toContain("Its lists");
    expect(card.textContent).toContain("1 sample to replace");
    fireEvent.click(screen.getByRole("button", { name: "Replace the samples" }));
    expect(onOpen).toHaveBeenCalledWith("lists");
  });

  it("says a failure plainly", () => {
    expect(itemLine(item("sources", "about", "failed", { failed: 1 }))).toBe(
      "A file couldn't be read",
    );
  });

  it("names a file that couldn't be read after what was read", () => {
    expect(itemLine(item("sources", "about", "done", { pages: 0, documents: 1, failed: 1 }))).toBe(
      "1 document · 1 couldn't be read",
    );
    expect(itemLine(item("sources", "about", "done", { pages: 3, documents: 0, failed: 2 }))).toBe(
      "3 web pages · 2 couldn't be read",
    );
  });

  it("says which list still holds samples", () => {
    expect(
      itemLine(item("lists", "understood", "needs", { samples: 1, in: ["Volunteer shifts"] })),
    ).toBe("1 sample left in Volunteer shifts");
    expect(
      itemLine(item("lists", "understood", "needs", { samples: 3, in: ["Slots", "Events"] })),
    ).toBe("3 samples to replace");
  });
});
