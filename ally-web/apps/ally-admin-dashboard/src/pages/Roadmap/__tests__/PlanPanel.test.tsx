import "@constants";
import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

import type { RoadmapPlanState } from "../../../api/roadmapPlanning";

const resolve = vi.fn((_: unknown) => ({ unwrap: async () => ({ checks: [] }) }));
const saveMeasure = vi.fn((_: unknown) => ({ unwrap: async () => ({}) }));
const raise = vi.fn((_: unknown) => ({ unwrap: async () => ({}) }));
const run = vi.fn((_: unknown) => ({ unwrap: async () => ({ started: ["safety"], checks: [] }) }));
let state: RoadmapPlanState | undefined;

vi.mock("../../../api/roadmapPlanning", () => ({
  useGetRoadmapPlanStateQuery: () => ({ data: state }),
  useResolveRoadmapFindingMutation: () => [resolve, { isLoading: false }],
  useSetRoadmapSuccessMeasureMutation: () => [saveMeasure, { isLoading: false }],
  useRaiseRoadmapCeilingMutation: () => [raise, { isLoading: false }],
  useRunRoadmapItemChecksMutation: () => [run, { isLoading: false }],
}));
const toastSpy = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), message: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastSpy }));

import {
  formToMeasure,
  measureToForm,
  PlanAgentStatus,
  PlanChecksPanel,
  PlanPanel,
  reviewOutcome,
} from "../session/PlanPanel";

const copy = en.roadmapV2.planPanel;
const measure = {
  metric: "Weekly planners",
  baseline: null,
  target: "+20%",
  guardrails: ["Error rate"],
  method: { kind: "manual" as const, spec: "Count by hand" },
  reviewAfterDays: [14, 30],
};
const base = (over: Partial<RoadmapPlanState> = {}): RoadmapPlanState => ({
  checks: [
    {
      kind: "safety",
      label: "Safety",
      status: "findings",
      mode: "live",
      blocking: true,
      error: null,
      ranAt: "2026-11-28T10:00:00Z",
      openFindings: 1,
      findings: [
        {
          id: "f1",
          severity: "medium",
          title: "Crisis path not covered",
          detail: "",
          mitigation: null,
          resolution: null,
        },
      ],
    },
  ],
  checksRunning: false,
  successMeasure: measure,
  measureFrozen: false,
  agentWorking: false,
  spend: { spentUsd: 12, ceilingUsd: 100, reviewersUsd: 0.5, exceeded: false },
  readiness: {
    ready: false,
    summary: "4 of 5 in place",
    items: [
      {
        id: "checks",
        label: "Resolve the safety check's findings.",
        met: false,
        who: "planner",
        where: "checks",
      },
    ],
  },
  can: { resolveFindings: true, runChecks: true, editMeasure: true, raiseCeiling: true },
  ...over,
});
const item = { code: "OPP-9", sessionId: "s-9" };

describe("the plan panel (US-22, US-23)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state = base();
  });

  it("lists each review with its findings, and dismisses one only with a reason", async () => {
    render(<PlanPanel item={item} />);
    expect(screen.getByText("Crisis path not covered")).toBeInTheDocument();
    expect(screen.getByText(copy.blocking)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: copy.dismiss }));
    const save = screen.getByRole("button", { name: copy.save });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText(copy.reasonDismiss), {
      target: { value: "We never route crisis calls here." },
    });
    fireEvent.click(save);
    await waitFor(() =>
      expect(resolve).toHaveBeenCalledWith({
        code: "OPP-9",
        kind: "safety",
        findingId: "f1",
        resolution: "dismissed",
        reason: "We never route crisis calls here.",
      }),
    );
  });

  it("hides Fix and Dismiss from someone not planning it", () => {
    state = base({
      can: { resolveFindings: false, runChecks: false, editMeasure: false, raiseCeiling: false },
    });
    render(<PlanPanel item={item} />);
    expect(screen.queryByRole("button", { name: copy.dismiss })).toBeNull();
    expect(screen.queryByRole("button", { name: copy.runChecks })).toBeNull();
    expect(screen.queryByRole("button", { name: copy.edit })).toBeNull();
  });

  it("shows the success measure's six parts and asks for a reason once it is frozen", async () => {
    state = base({ measureFrozen: true });
    render(<PlanPanel item={item} />);
    expect(screen.getByText("Weekly planners")).toBeInTheDocument();
    expect(screen.getByText("14, 30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: copy.edit }));
    const save = screen.getByRole("button", { name: copy.save });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText(copy.changeReason), {
      target: { value: "The baseline came in lower." },
    });
    fireEvent.click(save);
    await waitFor(() =>
      expect(saveMeasure).toHaveBeenCalledWith({
        code: "OPP-9",
        measure,
        reason: "The baseline came in lower.",
      }),
    );
  });

  it('gives each How-it\'s-measured radio its own name, never just "on"', () => {
    state = base();
    render(<PlanPanel item={item} />);
    fireEvent.click(screen.getByRole("button", { name: copy.edit }));
    const manual = screen.getByRole("radio", { name: copy.methodKinds.manual });
    const analytics = screen.getByRole("radio", { name: copy.methodKinds.analytics_question });
    expect(manual).toBeChecked();
    expect(analytics).not.toBeChecked();
    expect(manual).toHaveAttribute("value", "manual");
  });

  it("round-trips a measure through the editor's text form", () => {
    expect(formToMeasure(measureToForm(measure))).toEqual(measure);
  });
});

describe("Run reviews reports real results (US-25)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is done only when nothing runs, and counts failures", () => {
    expect(reviewOutcome([{ status: "running" }, { status: "failed" }])).toEqual({
      done: false,
      failed: 1,
    });
    expect(reviewOutcome([{ status: "resolved" }, { status: "failed" }])).toEqual({
      done: true,
      failed: 1,
    });
  });

  it("says plainly when no review applies yet, in the panel and as a toast", async () => {
    run.mockReturnValueOnce({ unwrap: async () => ({ started: [], checks: [] }) });
    render(<PlanChecksPanel code="OPP-9" state={base({ checks: [] })} />);
    fireEvent.click(screen.getByRole("button", { name: copy.runChecks }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(en.roadmapV2.planGate.reviewsNoneApply),
    );
    expect(toastSpy.message).toHaveBeenCalledWith(en.roadmapV2.planGate.reviewsNoneApply);
  });

  it("never says finished when a reviewer failed", async () => {
    const { rerender } = render(<PlanChecksPanel code="OPP-9" state={base()} />);
    fireEvent.click(screen.getByRole("button", { name: copy.runChecks }));
    await waitFor(() => expect(run).toHaveBeenCalledWith({ code: "OPP-9" }));
    rerender(
      <PlanChecksPanel
        code="OPP-9"
        state={base({
          checksRunning: false,
          checks: [{ ...base().checks[0], status: "failed", error: "Model timed out" }],
        })}
      />,
    );
    await waitFor(() =>
      expect(toastSpy.error).toHaveBeenCalledWith(en.roadmapV2.planGate.reviewsFailed(1)),
    );
    expect(toastSpy.success).not.toHaveBeenCalledWith(en.roadmapV2.planGate.reviewsDone);
    expect(screen.getByRole("alert")).toHaveTextContent("Model timed out");
  });
});

describe("the agent's status under the planner's box (US-24)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("says the agent is working while it holds its turn", () => {
    state = base({ agentWorking: true });
    render(<PlanAgentStatus item={item} />);
    expect(screen.getByText(copy.agentWorking)).toBeInTheDocument();
  });

  it("offers an Owner Raise ceiling at the ceiling, above what it has spent", async () => {
    state = base({ spend: { spentUsd: 100, ceilingUsd: 100, reviewersUsd: 1, exceeded: true } });
    render(<PlanAgentStatus item={item} />);
    fireEvent.click(screen.getByRole("button", { name: copy.raiseCeiling }));
    const save = screen.getByRole("button", { name: copy.save });
    fireEvent.change(screen.getByLabelText(copy.raiseCeilingLabel), { target: { value: "90" } });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText(copy.raiseCeilingLabel), { target: { value: "150" } });
    fireEvent.click(save);
    await waitFor(() => expect(raise).toHaveBeenCalledWith({ code: "OPP-9", ceilingUsd: 150 }));
  });
});
