/**
 * P0 accessibility probe for the two components the book reuses: the shared agent-chat
 * QuestionCard and the SplitBuild two-pane layout. It ASSERTS TODAY'S BEHAVIOUR, including
 * the gaps, so each `it` documents a finding; it is not a test suite for the app.
 *
 * It is not committed into the app. run_probe.sh copies it into
 * apps/ally-admin-dashboard/src/__a11y_spike__/ for one Vitest run and deletes it again.
 */
import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import type { CourseCopilotQuestionEvent } from "@types";

import { QuestionCard } from "../components/agent-chat/QuestionCard";
import { SplitBuild } from "../components/v2/SplitBuild";

const labels = { group: "Build and test", build: "Build", test: "Test", divider: "Resize" };
const media = { matches: true, listeners: new Set<() => void>() };

beforeEach(() => {
  media.matches = true;
  media.listeners.clear();
  window.localStorage.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      get matches() {
        return media.matches;
      },
      addEventListener: (_: string, fn: () => void) => media.listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => media.listeners.delete(fn),
    })),
  );
});
afterEach(() => vi.unstubAllGlobals());

const single = (overrides: Partial<CourseCopilotQuestionEvent> = {}): CourseCopilotQuestionEvent => ({
  id: "q1",
  prompt: "Who is this assistant for?",
  kind: "singleSelect",
  options: [
    { id: "o1", label: "Young people", description: "Ages 13 to 24" },
    { id: "o2", label: "Adults", description: "18 and over", recommended: true },
  ],
  allowCustom: true,
  allowNone: false,
  rationale: "It decides the safety setting.",
  ...overrides,
});

const runAxe = async (node: Element) => {
  const res = await axe.run(node, { rules: { "color-contrast": { enabled: false } } });
  return res.violations.map(v => `${v.id}: ${v.nodes.length}`);
};

describe("SplitBuild", () => {
  it("FINDING: crossing the 1280px line (window resize or browser zoom) remounts both panes", () => {
    render(
      <SplitBuild
        labels={labels}
        build={<input aria-label="Greeting" defaultValue="" />}
        test={<button type="button">test</button>}
      />,
    );
    const before = screen.getByLabelText("Greeting") as HTMLInputElement;
    fireEvent.change(before, { target: { value: "Hello, typed but not saved" } });
    before.focus();
    expect(document.activeElement).toBe(before);
    media.matches = false; // e.g. 200% zoom on a 1440px laptop: 720 CSS px wide
    act(() => media.listeners.forEach(fn => fn()));
    const after = screen.getByLabelText("Greeting") as HTMLInputElement;
    // Recorded result: a new element, the typed text and the focus are gone.
    console.log(
      `[probe] same node after switch: ${after === before}; value kept: ${after.value === "Hello, typed but not saved"}; focus kept: ${document.activeElement === after}`,
    );
  });

  it("wide mode: panes have no region names, divider has no aria-controls/valuetext", async () => {
    const { container } = render(
      <SplitBuild labels={labels} build={<p>build</p>} test={<p>test</p>} />,
    );
    console.log(`[probe] regions: ${screen.queryAllByRole("region").length}`);
    const d = screen.getByRole("separator");
    console.log(
      `[probe] separator aria-controls=${d.getAttribute("aria-controls")} aria-valuetext=${d.getAttribute("aria-valuetext")}`,
    );
    fireEvent.keyDown(d, { key: "ArrowRight" });
    console.log(`[probe] separator after ArrowRight: ${d.getAttribute("aria-valuenow")}`);
    console.log(`[probe] axe wide: ${JSON.stringify(await runAxe(container))}`);
  });

  it("narrow mode: tabs pattern, axe", async () => {
    media.matches = false;
    const { container } = render(
      <SplitBuild labels={labels} build={<p>build</p>} test={<p>test</p>} />,
    );
    const tabs = screen.getAllByRole("tab");
    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    console.log(
      `[probe] arrow moves focus to Test: ${document.activeElement === tabs[1]}; selected=${tabs[1].getAttribute("aria-selected")}`,
    );
    const panel = screen.getByRole("tabpanel");
    console.log(`[probe] tabpanel tabIndex=${panel.getAttribute("tabindex")}`);
    console.log(`[probe] axe narrow: ${JSON.stringify(await runAxe(container))}`);
  });
});

describe("QuestionCard", () => {
  it("options are not grouped under the question; free text is named by its placeholder", async () => {
    const { container } = render(<QuestionCard question={single()} onAnswer={vi.fn()} />);
    console.log(
      `[probe] group/radiogroup named by the question: ${
        screen.queryAllByRole("group", { name: /who is this assistant for/i }).length +
        screen.queryAllByRole("radiogroup", { name: /who is this assistant for/i }).length
      }`,
    );
    const recommended = screen.getAllByRole("button")[0];
    console.log(`[probe] first option accessible name: "${recommended.textContent}"`);
    console.log(`[probe] autofocus lands on recommended: ${document.activeElement === recommended}`);
    console.log(`[probe] axe single: ${JSON.stringify(await runAxe(container))}`);

    const free = render(
      <QuestionCard question={single({ id: "q2", kind: "freeText", options: [] })} onAnswer={vi.fn()} />,
    );
    const box = free.container.querySelector("textarea") as HTMLTextAreaElement;
    console.log(
      `[probe] free-text name source: aria-label/labelledby -> "${
        box.labels?.[0]?.textContent ?? box.getAttribute("aria-label")
      }" (placeholder "${en.agentChat.question.freeTextPlaceholder}")`,
    );
  });

  it("FINDING: answering drops focus to <body> and announces nothing", async () => {
    render(<QuestionCard question={single()} onAnswer={vi.fn(() => Promise.resolve())} />);
    const option = screen.getByRole("button", { name: /Adults/ });
    option.focus();
    await act(async () => {
      fireEvent.click(option);
    });
    console.log(
      `[probe] focus after answer: ${document.activeElement?.tagName}; live regions: ${
        document.querySelectorAll("[aria-live],[role=status],[role=alert]").length
      }`,
    );
  });

  it("FINDING: a refused answer unlocks silently", async () => {
    render(<QuestionCard question={single()} onAnswer={vi.fn(() => Promise.resolve(false))} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Adults/ }));
    });
    console.log(
      `[probe] after refusal: options back=${screen.queryAllByRole("button", { name: /Adults/ }).length}; alert=${
        document.querySelectorAll("[role=alert]").length
      }`,
    );
  });

  it("disabled options leave the tab order with no reason given", () => {
    render(<QuestionCard question={single()} onAnswer={vi.fn()} disabled />);
    const b = screen.getByRole("button", { name: /Adults/ }) as HTMLButtonElement;
    console.log(`[probe] disabled attr=${b.disabled}; aria-describedby=${b.getAttribute("aria-describedby")}`);
  });
});
