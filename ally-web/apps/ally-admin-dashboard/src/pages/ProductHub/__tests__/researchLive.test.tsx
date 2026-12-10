import React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { HubInterview, HubResearchLine } from "@api/productHubInterview";

import { ResearchStrip } from "../home/AnswerFirst";
import { ResearchLive } from "../home/ResearchLive";

const mutation = vi.hoisted(() => () => () => [vi.fn(), { isLoading: false }]);
vi.mock("@api/productHubInterview", () => ({
  useAnswerHubQuestionMutation: mutation(),
  useAnswerHubRoundMutation: mutation(),
  useNotQuiteHubCheckMutation: mutation(),
  useNotSureHubQuestionMutation: mutation(),
  useSkipHubQuestionMutation: mutation(),
}));
vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, f: string) => f }));
vi.mock("../needs-you/PassPanels", () => ({ PassPanel: () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const line = (over: Partial<HubResearchLine>): HubResearchLine => ({
  id: Math.random().toString(36),
  status: "done",
  label: "Searched the Roadmap",
  detail: "1 similar idea (OPP-0038)",
  source: true,
  ...over,
});

const STEPS = [
  line({ id: "a", label: "Read the Strategy page", detail: "2 bets" }),
  line({ id: "b" }),
  line({
    id: "c",
    status: "failed",
    label: "Couldn't reach usage analytics",
    detail: "carried on without it",
  }),
  line({ id: "d", status: "running", label: "Reading user interviews", detail: null }),
];

const data = (over: Partial<HubInterview> = {}): HubInterview =>
  ({
    ideaId: "i1",
    working: true,
    research: [],
    researchSteps: { runId: "r1", running: true, elapsedSec: 42, lines: STEPS },
    ...over,
  }) as unknown as HubInterview;

afterEach(() => vi.useRealTimers());

describe("research you can watch (board I)", () => {
  it("shows each step as it happens, with the timer, the current step and what comes next", () => {
    render(<ResearchLive data={data()} />);
    const box = screen.getByTestId("research-live");
    expect(box.textContent).toMatch(/Researching your idea/);
    expect(screen.getByTestId("research-timer").textContent).toBe("0:42");
    expect(screen.getAllByTestId("research-line-done").map(l => l.textContent)).toEqual([
      "✓Read the Strategy page — 2 bets",
      "✓Searched the Roadmap — 1 similar idea (OPP-0038)",
    ]);
    // A failed source: one amber line, and the run carries on.
    expect(screen.getByTestId("research-line-failed").textContent).toMatch(
      /Couldn't reach usage analytics — carried on without it/,
    );
    expect(screen.getByTestId("research-line-running").textContent).toMatch(
      /Reading user interviews\.\.\./,
    );
    expect(screen.getByTestId("research-then").textContent).toMatch(
      /Then: drafting the questions only you can answer/,
    );
    expect(screen.queryByTestId("research-long")).toBeNull();
  });

  it("counts on between polls, and after a minute says you can leave", () => {
    vi.useFakeTimers();
    render(
      <ResearchLive data={data({ researchSteps: { ...data().researchSteps!, elapsedSec: 55 } })} />,
    );
    expect(screen.queryByTestId("research-long")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.getByTestId("research-timer").textContent).toBe("1:01");
    expect(screen.getByTestId("research-long").textContent).toBe(
      "Still working — you can leave; it carries on and Home will show the questions when you're back.",
    );
  });

  it("screen readers hear each new line once, never the timer", () => {
    const { rerender } = render(<ResearchLive data={data()} />);
    const live = screen.getByTestId("research-announce");
    expect(live.getAttribute("aria-live")).toBe("polite");
    // What was there already isn't read out as a burst.
    expect(live.textContent).toBe("");
    expect(screen.getByTestId("research-timer").getAttribute("aria-hidden")).toBe("true");
    const next = [
      ...STEPS.slice(0, 3),
      { ...STEPS[3], status: "done" as const, label: "Read user interviews", detail: "3 notes" },
      line({ id: "e", status: "running", label: "Searching the wiki", detail: null }),
    ];
    rerender(
      <ResearchLive
        data={data({ researchSteps: { runId: "r1", running: true, elapsedSec: 50, lines: next } })}
      />,
    );
    expect(live.textContent).toBe("Read user interviews: 3 notes");
    // The same lines again (a poll with nothing new): nothing more is said.
    rerender(
      <ResearchLive
        data={data({
          researchSteps: { runId: "r1", running: true, elapsedSec: 54, lines: [...next] },
        })}
      />,
    );
    expect(live.textContent).toBe("Read user interviews: 3 notes");
  });

  it("with no steps yet, or a run from before steps were kept, never a blank box", () => {
    const { rerender } = render(
      <ResearchLive
        data={data({ researchSteps: { runId: "r1", running: true, elapsedSec: 2, lines: [] } })}
      />,
    );
    expect(screen.getByTestId("research-starting").textContent).toMatch(/Getting started/);
    rerender(<ResearchLive data={data({ researchSteps: undefined })} />);
    expect(screen.getByTestId("research-live").textContent).toMatch(/Researching your idea/);
    expect(screen.getByTestId("research-starting")).toBeTruthy();
    // No run start known: no timer rather than a wrong one.
    expect(screen.queryByTestId("research-timer")).toBeNull();
  });

  it("once done, the lines fold into “Looked at N sources · See”, which opens the same lines", () => {
    const done = STEPS.slice(0, 3);
    const finished = data({
      working: false,
      researchSteps: {
        runId: "r1",
        running: false,
        elapsedSec: 90,
        lines: [
          ...done,
          line({ id: "n", label: "Noted what it found", detail: "2 findings", source: false }),
        ],
      },
    });
    render(<ResearchStrip data={finished} stepsOnly />);
    const strip = screen.getByTestId("research-strip");
    // The failed source and the notes line aren't sources looked at.
    expect(within(strip).getByTestId("research-count").textContent).toBe("Looked at 2 sources");
    expect(within(strip).queryByTestId("research-lines")).toBeNull();
    fireEvent.click(within(strip).getByRole("button", { name: "See" }));
    expect(
      within(strip)
        .getAllByTestId(/research-line-/)
        .map(l => l.textContent),
    ).toEqual([
      "✓Read the Strategy page — 2 bets",
      "✓Searched the Roadmap — 1 similar idea (OPP-0038)",
      "!Couldn't reach usage analytics — carried on without it",
      "✓Noted what it found — 2 findings",
    ]);
  });

  it("while a run works the fold stays away (the live box shows instead); the idea page shows only steps", () => {
    const { container, rerender } = render(<ResearchStrip data={data()} />);
    expect(container.textContent).toBe("");
    // A run from before steps were kept: the idea page shows nothing extra.
    rerender(
      <ResearchStrip
        data={data({
          working: false,
          researchSteps: null,
          research: [{ sourceLabel: "Wiki", text: "x" }] as never,
        })}
        stepsOnly
      />,
    );
    expect(container.textContent).toBe("");
  });
});
