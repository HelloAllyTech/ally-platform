import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RoadmapRole } from "@types";

import { lessonOf, questionCard, recCard, stateOf } from "./fixtures";
import { pmAgentAccessFor } from "../access";

const h = vi.hoisted(() => ({
  cards: { current: [] as unknown[] },
  memory: { current: undefined as unknown },
  noop: () => [vi.fn(() => ({ unwrap: () => Promise.resolve({}) })), {}],
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@api", () => ({
  useGetPmAgentCardsQuery: () => ({
    data: { cards: h.cards.current },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetPmAgentCardQuery: () => ({ data: { evidence: [] } }),
  useGetPmAgentMemoryQuery: () => ({ data: h.memory.current, isLoading: false }),
  useGetPmAgentHealthQuery: () => ({ data: {}, isLoading: false, isError: false }),
  useGetPmAgentHistoryQuery: () => ({ data: { cards: [] }, isLoading: false }),
  useGetPmAgentFeedStateQuery: () => ({ data: stateOf(), isLoading: false, isError: false }),
  useGetPmAgentRunsQuery: () => ({ data: { runs: [] }, isLoading: false, isError: false }),
  useAcceptPmAgentCardMutation: h.noop,
  useUndoPmAgentCardMutation: h.noop,
  useRejectPmAgentCardMutation: h.noop,
  useReasonPmAgentCardMutation: h.noop,
  useFeedbackPmAgentCardMutation: h.noop,
  useAnswerPmAgentCardMutation: h.noop,
  useSkipPmAgentCardMutation: h.noop,
  useRetryPmAgentCardMutation: h.noop,
  useDismissPmAgentCardMutation: h.noop,
  useFileAnywayPmAgentCardMutation: h.noop,
  useConfirmPmAgentLessonMutation: h.noop,
  useUpdatePmAgentMemoryMutation: h.noop,
  useDeletePmAgentMemoryMutation: h.noop,
  useRunPmAgentLessonsMutation: h.noop,
  useRunPmAgentNowMutation: h.noop,
  useUpdatePmAgentSettingsMutation: h.noop,
}));

import { RoadmapRoleContext } from "../../Opportunity/access/roadmapRoleContext";
import { AgentView } from "../AgentView";
import { ReviewView } from "../ReviewView";

const as = (role: RoadmapRole, node: React.ReactNode) =>
  render(
    <RoadmapRoleContext.Provider value={{ role, can: {} }}>{node}</RoadmapRoleContext.Provider>,
  );

describe("pmAgentAccessFor (the server's PmAgentAccessService, as the UI reads it)", () => {
  it.each([
    ["none", false, false],
    ["viewer", false, false],
    ["idea", true, false],
    ["builder", true, false],
    ["owner", true, true],
  ] as const)("%s: review=%s configure=%s", (role, review, configure) => {
    expect(pmAgentAccessFor(role)).toEqual({ canReview: review, canConfigure: configure });
  });

  it("hides nothing when no role is in view: the server decides", () => {
    expect(pmAgentAccessFor(null)).toEqual({ canReview: true, canConfigure: true });
  });
});

describe("Suggested drafts, Review", () => {
  beforeEach(() => {
    h.cards.current = [recCard("a"), questionCard("q")];
  });

  it("offers Accept, Reject and Feedback to an Idea role", () => {
    as("idea", <ReviewView state={stateOf()} onOpenSettings={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Accept and add to roadmap/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reject/ })).toBeInTheDocument();
  });

  it("hides the decisions from a Viewer and says why, instead of letting them 403", () => {
    as("viewer", <ReviewView state={stateOf()} onOpenSettings={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Accept and add to roadmap/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Reject/ })).toBeNull();
    expect(screen.getAllByText(/needs the Idea role or above/).length).toBeGreaterThan(0);
    // The question is read-only too: no answer buttons.
    fireEvent.keyDown(window, { key: "j" });
    expect(screen.queryByRole("button", { name: "Something else" })).toBeNull();
  });

  it("hides Turn on and Open settings from a Builder when the agent is switched off", () => {
    const off = stateOf({ agentState: "disabled" });
    as("builder", <ReviewView state={off} onOpenSettings={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Turn on/ })).toBeNull();
  });

  it("offers Turn on to an Owner when the agent is switched off", () => {
    const off = stateOf({ agentState: "disabled" });
    as("owner", <ReviewView state={off} onOpenSettings={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Turn on/ })).toBeInTheDocument();
  });
});

describe("Suggested drafts, Agent view", () => {
  beforeEach(() => {
    h.memory.current = {
      facts: [{ id: "f1", value: "Prefers small changes", active: true }],
      lessons: [lessonOf("p1", { status: "proposed", requiresConfirm: true })],
    };
  });

  it("shows an Owner the budget, mandate, kill switch and save", () => {
    as("owner", <AgentView initialSection="settings" />);
    expect(screen.getByRole("button", { name: "Save settings" })).toBeInTheDocument();
    expect(screen.getByLabelText("Mandate")).toBeInTheDocument();
    expect(screen.getByText("Agent on")).toBeInTheDocument();
  });

  it("shows a Builder the settings read-only: no budget, mandate, switch or save controls", () => {
    as("builder", <AgentView initialSection="settings" />);
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
    expect(screen.queryByLabelText("Mandate")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("Only a Roadmap Owner can change these settings.")).toBeInTheDocument();
    expect(screen.getByText("Find good changes")).toBeInTheDocument();
  });

  it("lets an Idea role keep a proposed lesson but not edit it, remove it or run the review", () => {
    as("idea", <AgentView initialSection="memory" />);
    expect(screen.getByRole("button", { name: "Keep" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Run the review|Run now/ })).toBeNull();
  });

  it("shows an Owner every memory control", () => {
    as("owner", <AgentView initialSection="memory" />);
    expect(screen.getAllByRole("button", { name: "Edit" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Remove" }).length).toBeGreaterThan(0);
  });
});
