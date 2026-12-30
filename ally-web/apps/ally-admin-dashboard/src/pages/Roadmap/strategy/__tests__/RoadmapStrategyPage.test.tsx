import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  documentOf,
  questionOf,
  settingsOf,
  stateOf,
} from "../../../ProductStrategy/__tests__/fixtures";

const h = vi.hoisted(() => ({
  me: { current: { canRead: true, isOwner: false } as unknown },
  state: { current: undefined as unknown },
  doc: { current: undefined as unknown },
  stateArgs: [] as unknown[],
  // RTK Query hands back the same object until the data changes; so must the mocks.
  settings: { current: undefined as unknown },
  versions: [] as unknown[],
  markSeen: vi.fn(),
  targets: {
    total: 0,
    sorted: 0,
    researched: 0,
    focusCount: 0,
    focusResearched: 0,
    segments: { orgType: [], region: [], sizeBand: [], trainsCounsellors: [] },
    focus: null,
    recommendation: null,
    research: {
      available: true,
      share: 0.25,
      capUsd: 50,
      spentUsd: 0,
      leftUsd: 50,
      blockedReason: null,
    },
    activeRun: null,
    lastRun: null,
    lastImport: null,
    canSeeContacts: false,
  },
  removed: { current: [] as unknown[] },
  remove: vi.fn((_: unknown) => ({ unwrap: () => Promise.resolve({ editId: "e1" }) })),
  restore: vi.fn((_: unknown) => ({ unwrap: () => Promise.resolve({ editId: "e2" }) })),
  mutation: () => [vi.fn(() => ({ unwrap: () => Promise.resolve({}) })), { isLoading: false }],
}));

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@api", () => ({
  baseAPI: { util: { invalidateTags: vi.fn(() => ({ type: "noop" })) } },
  useGetStrategyAgentMeQuery: () => ({ data: h.me.current, isLoading: false }),
  useGetStrategyAgentStateQuery: (_arg: unknown, options: unknown) => {
    h.stateArgs.push(options);
    const skip = (options as { skip?: boolean } | undefined)?.skip;
    return { data: skip ? undefined : h.state.current, isLoading: false, isError: false };
  },
  useGetStrategyAgentDocumentQuery: () => ({
    data: h.doc.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetStrategyAgentVersionsQuery: () => ({ data: h.versions }),
  useGetStrategyAgentVersionQuery: () => ({ data: null, isLoading: false, isError: false }),
  useGetStrategyAgentEvidenceQuery: () => ({ data: undefined, isLoading: true }),
  useMarkStrategyDocumentSeenMutation: () => [h.markSeen, {}],
  useAnswerStrategyQuestionMutation: h.mutation,
  useRefreshStrategyAgentMutation: h.mutation,
  useEditStrategySectionMutation: h.mutation,
  useCommentStrategySectionMutation: h.mutation,
  useGetRemovedStrategyStatementsQuery: () => ({ data: h.removed.current }),
  useRemoveStrategyStatementMutation: () => [h.remove, { isLoading: false }],
  useRestoreStrategyStatementMutation: () => [h.restore, { isLoading: false }],
  useUpdateStrategyAgentSettingsMutation: h.mutation,
  useGetStrategyAgentSettingsQuery: () => ({
    data: h.settings.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetStrategyAgentBudgetQuery: () => ({ data: undefined }),
  useGetStrategyAgentRunsQuery: () => ({ data: [], isLoading: false, isError: false }),
  useGetLlmModelsQuery: () => ({ data: [] }),
  useGetStrategyTargetsSummaryQuery: () => ({
    data: h.targets,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetStrategyTargetsQuery: () => ({ data: undefined, isLoading: false, isError: false }),
  useImportStrategyTargetsMutation: h.mutation,
  useSetStrategyTargetsFocusMutation: h.mutation,
  useResearchStrategyTargetsMutation: h.mutation,
  useRemoveStrategyTargetsMutation: h.mutation,
}));
vi.mock("../../../../hooks/useStrategyAgentSocket", () => ({ useStrategyAgentSocket: vi.fn() }));
vi.mock("../../../Builder/roadmap/components/RoadmapAreaHeader", () => ({
  RoadmapAreaHeader: () => null,
}));
vi.mock("../../../Builder/roadmap/components/RoadmapBottomBar", () => ({
  RoadmapBottomBar: () => null,
}));

import { copy } from "../../../ProductStrategy/copy";
import { RoadmapStrategyPage, viewsFor } from "../RoadmapStrategyPage";

const renderPage = (path = "/roadmap/strategy") => {
  const store = configureStore({ reducer: { user: () => ({}) } });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <RoadmapStrategyPage />
      </MemoryRouter>
    </Provider>,
  );
};

describe("Roadmap → Strategy views by who is looking (GET /me)", () => {
  beforeEach(() => {
    h.state.current = stateOf();
    h.doc.current = documentOf();
    h.settings.current = settingsOf();
    h.stateArgs.length = 0;
    h.markSeen.mockClear();
  });

  it("gives the owner all four views and everyone else the strategy alone", () => {
    expect(viewsFor(true)).toEqual(["questions", "strategy", "targets", "settings"]);
    expect(viewsFor(false)).toEqual(["strategy"]);
  });

  it("shows a reader the document read-only: no views, no questions, no editing", () => {
    h.me.current = { canRead: true, isOwner: false };
    renderPage();
    expect(screen.queryByRole("tab", { name: copy.views.questions })).toBeNull();
    expect(screen.getByText(copy.document.readOnly)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The core challenge" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.document.addStatement })).toBeNull();
    expect(screen.queryByRole("button", { name: copy.document.comment })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Edit/ })).toBeNull();
    // The owner's state is never read, and the version is not recorded as seen.
    expect(h.stateArgs.every(o => (o as { skip?: boolean }).skip === true)).toBe(true);
    expect(h.markSeen).not.toHaveBeenCalled();
    // No "changed since you last looked" for a reader.
    expect(screen.queryByText(copy.document.changedBanner(1))).toBeNull();
  });

  it("keeps a reader on the strategy even when the URL asks for an owner's view", () => {
    h.me.current = { canRead: true, isOwner: false };
    renderPage("/roadmap/strategy?view=targets");
    expect(screen.queryByText(copy.targets.emptyTitle)).toBeNull();
    cleanup();
    renderPage("/roadmap/strategy?view=settings");
    expect(screen.queryByText(copy.settings.spendingLimit)).toBeNull();
    expect(screen.getByText(copy.document.readOnly)).toBeInTheDocument();
  });

  it("opens the owner on Questions, polling the state, and switches views", async () => {
    h.me.current = { canRead: true, isOwner: true };
    renderPage();
    expect(screen.getByRole("tab", { name: copy.views.questions })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("heading", { name: questionOf().text })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.status.refresh })).toBeInTheDocument();
    expect(h.stateArgs).toContainEqual(
      expect.objectContaining({ skip: false, pollingInterval: 30_000 }),
    );

    // A tab switches on press, as a person's click does.
    await userEvent.click(screen.getByRole("tab", { name: copy.views.targets }));
    expect(
      await screen.findByRole("heading", { name: copy.targets.emptyTitle }),
    ).toBeInTheDocument();

    // A tab switches on press, as a person's click does.
    await userEvent.click(screen.getByRole("tab", { name: copy.views.settings }));
    expect(await screen.findByText(copy.settings.models)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.settings.save })).toBeInTheDocument();
    // 25% of the $200 monthly limit goes to researching target organisations.
    expect(screen.getByLabelText(copy.settings.researchShare)).toHaveValue("25");
    expect(
      screen.getByText(copy.settings.researchShareHelper("$50.00", "$200.00")),
    ).toBeInTheDocument();

    // A tab switches on press, as a person's click does.
    await userEvent.click(screen.getByRole("tab", { name: copy.views.strategy }));
    expect(await screen.findByRole("heading", { name: "Aspiration" })).toBeInTheDocument();
    expect(screen.queryByText(copy.document.readOnly)).toBeNull();
  });

  it("gives the owner editing, comments and what changed since they last looked", () => {
    h.me.current = { canRead: true, isOwner: true };
    renderPage("/roadmap/strategy?view=strategy");
    expect(screen.getAllByRole("button", { name: copy.document.addStatement })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: copy.document.comment })).toHaveLength(2);
    // Seen version 2, now on 3: the section version 3 changed is marked, and 3 is recorded.
    expect(screen.getByText(copy.document.changedBanner(1))).toBeInTheDocument();
    const aspiration = screen.getByRole("region", { name: /Aspiration/ });
    expect(within(aspiration).getByText(copy.document.changedTag)).toBeInTheDocument();
    expect(within(aspiration).getByText("Made the aspiration measurable.")).toBeInTheDocument();
    expect(h.markSeen).toHaveBeenCalledWith({ version: 3 });
  });

  it("lets the owner take a statement out, after asking, and put one back", async () => {
    h.me.current = { canRead: true, isOwner: true };
    h.removed.current = [
      {
        id: "gone",
        sectionKey: "aspiration",
        statement: "An older aim.",
        status: "decided",
        removedAt: "2026-12-29T00:00:00.000Z",
      },
    ];
    renderPage("/roadmap/strategy?view=strategy");
    await userEvent.click(screen.getAllByRole("button", { name: /^Remove:/ })[0]);
    // Nothing goes before the person says so.
    expect(h.remove).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", { name: copy.document.removeTitle });
    await userEvent.click(within(dialog).getByRole("button", { name: copy.document.remove }));
    expect(h.remove).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText(copy.removed.heading(1)));
    await userEvent.click(screen.getByRole("button", { name: /^Put back: An older aim/ }));
    expect(h.restore).toHaveBeenCalledWith({ elementId: "gone" });
  });

  it("shows a reader what was removed, with nothing to press", () => {
    h.me.current = { canRead: true, isOwner: false };
    renderPage();
    expect(screen.getByText("An older aim.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Remove|Put back)/ })).toBeNull();
    h.removed.current = [];
  });

  it("explains an empty feed while the agent is still reading the product", () => {
    h.me.current = { canRead: true, isOwner: true };
    h.state.current = stateOf({
      feed: [],
      discovery: { status: "running", startedAt: "2026-12-04T00:00:00.000Z", finishedAt: null },
    });
    renderPage();
    expect(screen.getByText(copy.discovery.running.title)).toBeInTheDocument();
  });

  it("says so honestly when the spending limit has stopped new questions", () => {
    h.me.current = { canRead: true, isOwner: true };
    h.state.current = stateOf({
      feed: [],
      budget: { ...stateOf().budget, level: "exhausted" },
      queuedAnswers: 3,
    });
    renderPage();
    expect(screen.getByText(copy.emptyFeedExhausted)).toBeInTheDocument();
    expect(screen.getByText(copy.status.queued(3))).toBeInTheDocument();
    expect(screen.getByText(copy.status.budget.exhausted)).toBeInTheDocument();
  });
});
