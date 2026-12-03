import "@constants";
import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import { store } from "@store";
import type { RoadmapCan, RoadmapItemDetail } from "@types";

const mockPatch = vi.fn();
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePatchRoadmapItemMutation: () => [
    (arg: unknown) => ({ unwrap: () => Promise.resolve(mockPatch(arg)) }),
    { isLoading: false },
  ],
  useGetRoadmapProductGoalsQuery: () => ({
    data: [
      { id: "g1", name: "Actor realism" },
      { id: "g2", name: "Retention" },
    ],
  }),
}));
vi.mock("../../../api/roadmapV2Flow", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapLeadSuggestionsQuery: () => ({ data: undefined, isLoading: false, isError: false }),
  useReviewRoadmapItemMutation: () => [vi.fn()],
  useReviewRoadmapBatchMutation: () => [vi.fn()],
  useUndoRoadmapReviewMutation: () => [vi.fn()],
  useSetRoadmapLeadMutation: () => [vi.fn()],
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { BANNER_TONE, OpportunityHeader } from "../components/OpportunityHeader";
import { IdeaBannerControls, releaseDateLabel } from "../components/IdeaBannerControls";
import { PeopleChips } from "../components/PeopleChips";

const item = (can: RoadmapCan, over: Partial<RoadmapItemDetail> = {}): RoadmapItemDetail =>
  ({
    id: "id-1",
    code: "OPP-1",
    title: "Streak",
    shownStage: "planning",
    stage: "being_built",
    goal: { id: "g1", name: "Actor realism" },
    lead: { id: 7, name: "Priya", role: "builder" },
    plannedMonth: "2026-12",
    can,
    ...over,
  }) as unknown as RoadmapItemDetail;

const wrap = (ui: React.ReactElement) =>
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>,
  );

beforeEach(() => mockPatch.mockReset());

describe("release date", () => {
  it("words a release date with its year, and drops a missing one", () => {
    expect(releaseDateLabel("2026-03-12T10:00:00.000Z")).toBe("12 Mar 2026");
    expect(releaseDateLabel(null)).toBe("");
    expect(releaseDateLabel("not a date")).toBe("");
  });
});

describe("the banner's controls follow can{}", () => {
  it("an Owner can change the goal, saved at once, and see the builder control", async () => {
    wrap(<IdeaBannerControls item={item({ editGoal: true, editLead: true })} />);
    // The goal is a Carbon dropdown (the app's own listbox), not a native select.
    fireEvent.click(screen.getByRole("combobox", { name: "Goal" }));
    fireEvent.click(await screen.findByRole("option", { name: "Retention" }));
    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith({ code: "OPP-1", patch: { goalId: "g2" } }),
    );
    expect(
      screen.getByRole("button", { name: en.roadmapV2.actions.banner.changeLead("Priya") }),
    ).toBeInTheDocument();
  });

  it("has no Target month or Size control, for anyone", () => {
    wrap(
      <IdeaBannerControls
        item={item(
          { editGoal: true, editMonth: true, editSize: true, editLead: true },
          { size: "m" },
        )}
      />,
    );
    expect(screen.queryByRole("combobox", { name: "Target month" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Size" })).toBeNull();
    expect(screen.queryByText(/Target month|Unscheduled|Not sized/)).toBeNull();
    // Nothing to put behind More either, so there is no toggle.
    expect(screen.queryByRole("button", { name: /^More/ })).toBeNull();
  });

  it("keeps Remove builder behind More, only for someone who may take the builder off", () => {
    wrap(<IdeaBannerControls item={item({ unassignLead: true })} />);
    const more = screen.getByRole("button", { name: /^More/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(
      screen.getByRole("button", { name: en.roadmapHandover.removeBuilder }),
    ).toBeInTheDocument();
  });

  it("someone who can't edit reads the same facts as plain text, with no controls", () => {
    wrap(<IdeaBannerControls item={item({}, { releasedAt: "2026-03-12T10:00:00.000Z" })} />);
    expect(screen.getByText("Goal: Actor realism")).toBeInTheDocument();
    expect(screen.getByText("Released: 12 Mar 2026")).toBeInTheDocument();
    // The builder is named once, in the people line under the banner, not here too.
    expect(screen.queryByText(/Builder: Priya/)).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

describe("the people line", () => {
  it("says who submitted it only, when the header's Builder control already names the builder", () => {
    wrap(
      <PeopleChips
        item={item({}, {
          author: { id: 3, name: "Ravi", role: "idea" },
        } as Partial<RoadmapItemDetail>)}
        hideLead
      />,
    );
    expect(screen.getByText("Submitted by")).toBeInTheDocument();
    expect(screen.queryByText("Builder:")).toBeNull();
    expect(screen.queryByText("No builder yet")).toBeNull();
  });

  it("names the submitter and the builder", () => {
    wrap(
      <PeopleChips
        item={item({}, { stage: "being_built", author: { id: 3, name: "Ravi", role: "idea" } })}
      />,
    );
    expect(screen.getByText("Submitted by")).toBeInTheDocument();
    expect(screen.getByText("Builder:")).toBeInTheDocument();
    expect(screen.getByText("Priya")).toBeInTheDocument();
  });

  it("says nothing about a builder until one is assigned", () => {
    wrap(<PeopleChips item={item({}, { ideaStage: "planned", lead: undefined })} />);
    expect(screen.queryByText("No builder yet")).toBeNull();
  });
});

describe("the banner's colour", () => {
  it("says the stage at a glance", () => {
    expect(Object.keys(BANNER_TONE).sort()).toEqual(
      [
        "rough_idea",
        "drafted",
        "planning",
        "planned",
        "building",
        "released",
        "not_pursuing",
        "archived",
      ].sort(),
    );
    wrap(
      <OpportunityHeader
        item={item({}, { stage: "shipped", ideaStage: "released" })}
        as="h2"
        controls={<span>facts</span>}
      />,
    );
    expect(screen.getByRole("banner")).toHaveClass("bg-success-50", "sticky");
    expect(screen.getByText("facts")).toBeInTheDocument();
  });
});
