import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

import type { AssistantChecklist } from "@api";

import {
  ChecklistPill,
  ChecklistRail,
  NextStepCard,
  itemLine,
  targetBlock,
} from "../ui/ChecklistRail";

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

/** UX3: the checklist tells the truth. */
describe("ChecklistRail (UX3)", () => {
  const one = (i: ReturnType<typeof item>): AssistantChecklist => ({
    items: [i],
    done: 0,
    total: 1,
    next: null,
    ready: false,
  });

  it("a partial problem is done with a note, in amber, said in words; a website is a website", () => {
    const sources = item("sources", "about", "noted", {
      pages: 0,
      documents: 1,
      failed: 0,
      websiteFailed: 1,
      held: 0,
      reading: 0,
    });
    expect(itemLine(sources)).toBe("1 document · website couldn't be reached");
    expect(
      itemLine(item("sources", "about", "noted", { documents: 9, failed: 1, websiteFailed: 0 })),
    ).toBe("9 documents · 1 couldn't be read");
    expect(itemLine(item("sources", "about", "failed", { failed: 0, websiteFailed: 1 }))).toBe(
      "The website couldn't be reached",
    );
    render(<ChecklistRail checklist={one(sources)} onOpen={vi.fn()} />);
    const row = screen.getByTestId("checklist-sources");
    expect(row.getAttribute("data-state")).toBe("noted");
    expect(row.textContent).toContain("Done, with a note");
  });

  it("skipped answers, safety 3 of 4, and facts still to check", () => {
    expect(itemLine(item("answers", "about", "noted", { answered: 1, total: 4, skipped: 3 }))).toBe(
      "1 of 4 answered · 3 skipped",
    );
    expect(
      itemLine(item("safety", "safe", "needs", { done: 3, total: 4, missing: ["safety_terms"] })),
    ).toBe("3 of 4 · Accept the safety terms");
    expect(itemLine(item("learned", "understood", "todo", { facts: 31 }))).toBe(
      "31 facts to check",
    );
    expect(itemLine(item("learned", "understood", "done", { facts: 31 }))).toBe("31 facts");
  });

  it("a helpline waiting for confirmation says so, and opens on its Confirm (FX1 S4)", () => {
    const waiting = item("safety", "safe", "needs", {
      done: 3,
      total: 5,
      missing: ["helpline", "safety_terms"],
    });
    expect(itemLine(waiting)).toBe(
      "3 of 5 · Confirm your helpline number so crisis replies include it",
    );
    expect(targetBlock(waiting, "safety")).toBe("helpline");
  });

  it("draws its ticks: no √ character anywhere", () => {
    const { container } = render(<ChecklistRail checklist={LIST} onOpen={vi.fn()} />);
    expect(container.textContent).not.toMatch(/[√✓]/);
    expect(container.querySelector(".ally-check__icon svg")).toBeTruthy();
  });

  it("paused: NEXT says it's away and turns it on", () => {
    render(
      <NextStepCard
        checklist={{ ...one(item("turn_on", "on", "needs")), next: "turn_on" }}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByTestId("next-step").textContent).toContain(
      "It's paused. People see that it's away.",
    );
  });
});

describe("ChecklistPill (OX1, 8 Dec)", () => {
  it("shows only what's left, with a dot when something needs you, and opens the list on click", () => {
    const onOpen = vi.fn();
    render(<ChecklistPill checklist={LIST} onOpen={onOpen} />);
    const pill = screen.getByTestId("checklist-pill");
    expect(pill.textContent).toContain("3 left to do");
    // RX1 K28: one name for the button; no hidden ", something needs you" read as a stray comma.
    expect(pill.textContent).not.toContain(",");
    expect(pill.getAttribute("aria-label")).toBe("3 left to do, something needs you");
    expect(pill.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("checklist")).toBeNull();

    fireEvent.click(pill);
    const panel = screen.getByTestId("checklist");
    // What's left first; what's done folded under "Done (3)".
    expect(panel.textContent).toContain("To do");
    expect(panel.textContent).toContain("Done (3)");
    fireEvent.click(screen.getByTestId("checklist-lists"));
    expect(onOpen).toHaveBeenCalledWith("lists");
    expect(screen.queryByTestId("checklist")).toBeNull();
  });

  it("FX15 D-18: says which step is next and marks it, done or not", () => {
    render(<ChecklistPill checklist={LIST} onOpen={() => undefined} />);
    fireEvent.click(screen.getByTestId("checklist-pill"));
    expect(screen.getByTestId("checklist-next").textContent).toBe("Next: Its lists");
    expect(screen.getByTestId("checklist-lists").hasAttribute("data-next")).toBe(true);
    expect(screen.getByTestId("checklist-sources").hasAttribute("data-next")).toBe(false);
  });

  it("closes on Escape, and says All done when nothing is left", () => {
    render(
      <ChecklistPill
        checklist={{ ...LIST, items: LIST.items.map(i => ({ ...i, state: "done" })), done: 6 }}
        onOpen={() => undefined}
      />,
    );
    const pill = screen.getByTestId("checklist-pill");
    expect(pill.textContent).toContain("All done");
    fireEvent.click(pill);
    expect(screen.getByTestId("checklist")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("checklist")).toBeNull();
  });
});

describe("FX20 D4: Turn on shows whenever the server says it can go live", () => {
  const base = {
    items: [
      { id: "common_questions", stage: "practise", state: "todo", counts: {} },
      { id: "turn_on", stage: "on", state: "todo", counts: {} },
    ],
    done: 0,
    total: 2,
    next: "common_questions",
    ready: false,
  } as unknown as AssistantChecklist;

  it("shows beside an optional next step when canTurnOn", () => {
    render(
      <NextStepCard
        checklist={{ ...base, canTurnOn: true }}
        onOpen={() => undefined}
        turnOn={<button>Turn it on</button>}
      />,
    );
    expect(screen.getByTestId("next-step-turn-on")).toBeTruthy();
  });

  it("stays hidden while the server says it can't", () => {
    render(
      <NextStepCard
        checklist={{ ...base, canTurnOn: false }}
        onOpen={() => undefined}
        turnOn={<button>Turn it on</button>}
      />,
    );
    expect(screen.queryByTestId("next-step-turn-on")).toBeNull();
  });
});
