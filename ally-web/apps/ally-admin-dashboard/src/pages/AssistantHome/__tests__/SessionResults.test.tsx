import React from "react";

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({ data: { current: null as unknown } }));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetSessionResultsQuery: () => ({ data: h.data.current }),
}));

// eslint-disable-next-line import/first
import { SS1_COPY } from "../copy/ss1";
// eslint-disable-next-line import/first
import { SessionResults } from "../sections/SessionResults";

const LABEL = "Change during the session, not proof that it worked.";
const STEPS = [
  { id: "before", label: "How hopeful do you feel right now?" },
  { id: "plan", label: "What is one small thing you could do?" },
];

describe("SessionResults (SS1 S9)", () => {
  beforeEach(() => {
    h.data.current = null;
  });

  it("draws nothing for an assistant without session results", () => {
    h.data.current = { available: false };
    const { container } = render(<SessionResults botId="b1" />);
    expect(container.innerHTML).toBe("");
  });

  it("shows no numbers under 10 sessions, only how many so far, with the label", () => {
    h.data.current = {
      available: true,
      title: "Small steps",
      steps: STEPS,
      results: { hidden: true, started: 4, label: LABEL },
    };
    render(<SessionResults botId="b1" />);
    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(screen.getByText(/4 of 10 sessions so far/)).toBeTruthy();
    expect(screen.queryByText(SS1_COPY.results.reachedTitle)).toBeNull();
  });

  it("shows the counts, each step reached and the change in ratings", () => {
    h.data.current = {
      available: true,
      title: "Small steps",
      steps: STEPS,
      results: {
        hidden: false,
        started: 12,
        finished: 9,
        stopped: 1,
        askedHelp: 2,
        reached: { before: 12, plan: 10 },
        ratings: { before: 2.4, after: 3.1, change: 0.7, pairs: 8 },
        label: LABEL,
      },
    };
    render(<SessionResults botId="b1" />);
    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(screen.getByText("How people do in “Small steps”")).toBeTruthy();
    expect(screen.getByText(STEPS[1].label)).toBeTruthy();
    expect(screen.getByText("+0.7")).toBeTruthy();
    expect(screen.getByText("From 8 people who answered both.")).toBeTruthy();
  });
});
