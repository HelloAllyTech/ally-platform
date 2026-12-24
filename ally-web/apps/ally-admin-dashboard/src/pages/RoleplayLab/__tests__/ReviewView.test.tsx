import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const state = vi.hoisted(() => ({
  list: { data: undefined as unknown, isLoading: false, isError: false },
  review: { data: undefined as unknown, isLoading: false, isError: false },
  approve: vi.fn(),
  approval: { data: undefined as unknown, error: undefined as unknown },
  reject: vi.fn(),
  rejection: { data: undefined as unknown, error: undefined as unknown },
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabReviewsQuery: () => ({ ...state.list, refetch: vi.fn() }),
  useGetRoleplayLabReviewQuery: () => ({ ...state.review, refetch: vi.fn() }),
  useApproveRoleplayLabReviewMutation: () => [
    (id: string) => ({ unwrap: () => Promise.resolve(state.approve(id)) }),
    { ...state.approval, isLoading: false },
  ],
  useRejectRoleplayLabReviewMutation: () => [
    (arg: unknown) => ({ unwrap: () => Promise.resolve(state.reject(arg)) }),
    { ...state.rejection, isLoading: false },
  ],
}));

import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

import { ReviewView } from "../ReviewView";

const summary = {
  id: "r1",
  buildId: "e3387d01",
  roleplayId: "joseph-retired-clerk",
  code: "LAB-020",
  title: "Joseph, lonely after his son left",
  status: "waiting",
  costUsd: 11.1,
  submittedBy: "shubham@helloally.ai",
  submittedAt: "2026-12-17T11:00:00.000Z",
  decidedBy: null,
  decidedAt: null,
  reason: null,
  bundleVersion: null,
  tests: { passed: 24, total: 24, failing: [] },
  scorecard: { passed: true, gap: 32.4, gapNeeded: 25 },
};

const detail = (over: Record<string, unknown> = {}) => ({
  ...summary,
  portrait: null,
  checkReport: "- PASS scope",
  persona: "You are Joseph, 61.",
  cases: [
    {
      id: "LAB-020-T01",
      title: "Asked a closed question, he gives a short answer",
      passes: 5,
      runs: 5,
      needed: 4,
      passed: true,
      failures: [],
      lines: [{ speaker: "counselor", text: "Do you go out much?" }],
    },
  ],
  players: [
    {
      player: "listener",
      name: "The listener",
      role: "good",
      average: 70,
      example: { score: 75, lines: [{ speaker: "character", text: "The flat is very quiet." }] },
    },
  ],
  ...over,
});

beforeEach(() => {
  state.approve.mockReset();
  state.reject.mockReset();
  state.approval = { data: undefined, error: undefined };
  state.rejection = { data: undefined, error: undefined };
});

describe("ReviewView", () => {
  it("lists what waits, with its results, and what was decided", async () => {
    state.list = {
      data: {
        waiting: [summary],
        decided: [
          {
            ...summary,
            id: "r0",
            status: "rejected",
            decidedBy: "ankita@helloally.ai",
            decidedAt: "2026-12-17T10:00:00.000Z",
          },
        ],
      },
      isLoading: false,
      isError: false,
    };
    const onOpen = vi.fn();
    render(<ReviewView open={null} onOpen={onOpen} onOpenBuild={vi.fn()} />);
    const waiting = screen.getByRole("region", { name: "Waiting for review" });
    expect(within(waiting).getByText("Tests: 24 of 24 pass")).toBeTruthy();
    expect(within(waiting).getByText("Skill gap 32.4 (needs 25)")).toBeTruthy();
    expect(within(waiting).getByText("Build cost $11.10")).toBeTruthy();
    expect(screen.getByText("Sent back")).toBeTruthy();
    await userEvent.click(within(waiting).getByRole("button", { name: "Review" }));
    expect(onOpen).toHaveBeenCalledWith("r1");
  });

  it("says plainly when nothing waits", () => {
    state.list = { data: { waiting: [], decided: [] }, isLoading: false, isError: false };
    render(<ReviewView open={null} onOpen={vi.fn()} onOpenBuild={vi.fn()} />);
    expect(screen.getByText(/Nothing is waiting/)).toBeTruthy();
  });

  it("says what approving did", () => {
    state.review = { data: detail(), isLoading: false, isError: false };
    state.approval = { data: { roleplayId: "x", code: "LAB-020", version: 2 }, error: undefined };
    render(<ReviewView open="r1" onOpen={vi.fn()} onOpenBuild={vi.fn()} />);
    expect(screen.getByText("Approved and published as version 2.", { exact: false })).toBeTruthy();
  });

  it("approves from the decision panel", async () => {
    state.review = { data: detail(), isLoading: false, isError: false };
    render(<ReviewView open="r1" onOpen={vi.fn()} onOpenBuild={vi.fn()} />);
    await userEvent.click(screen.getByText("Read a typical call (scored 75)"));
    expect(screen.getByText("The flat is very quiet.")).toBeTruthy();
    expect(
      screen.getByRole("listitem", {
        name: "LAB-020-T01 Asked a closed question, he gives a short answer",
      }),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Approve and publish" }));
    expect(state.approve).toHaveBeenCalledWith("r1");
  });

  it("sends back only with a reason the builder can act on", async () => {
    state.review = { data: detail(), isLoading: false, isError: false };
    render(<ReviewView open="r1" onOpen={vi.fn()} onOpenBuild={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Send back" }));
    await userEvent.type(screen.getByLabelText("What should change?"), "too neat");
    await userEvent.click(screen.getByRole("button", { name: "Send back to the builder" }));
    expect(screen.getByRole("alert").textContent).toContain("Say a little more");
    expect(state.reject).not.toHaveBeenCalled();
    await userEvent.type(
      screen.getByLabelText("What should change?"),
      ": he should deflect first, then admit he misses his son.",
    );
    await pickOption(
      screen.getByLabelText("What kind of problem is it?"),
      "Shares too much, too soon",
    );
    await userEvent.click(screen.getByRole("button", { name: "Send back to the builder" }));
    expect(state.reject).toHaveBeenCalledWith({
      id: "r1",
      reason: "too neat: he should deflect first, then admit he misses his son.",
      kind: "opened_too_fast",
    });
  });

  it("says when the builder didn't get the reason", () => {
    state.review = { data: detail(), isLoading: false, isError: false };
    state.rejection = { data: { messageSent: false, failure: "FAIL-41" }, error: undefined };
    render(<ReviewView open="r1" onOpen={vi.fn()} onOpenBuild={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("builder was busy");
  });

  it("shows a decided review's outcome instead of the buttons", () => {
    state.review = {
      data: detail({
        status: "rejected",
        decidedBy: "ankita@helloally.ai",
        reason: "Too polished.",
      }),
      isLoading: false,
      isError: false,
    };
    render(<ReviewView open="r1" onOpen={vi.fn()} onOpenBuild={vi.fn()} />);
    expect(screen.getByText("Sent back by ankita.")).toBeTruthy();
    expect(screen.getByText("Too polished.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve and publish" })).toBeNull();
  });
});
