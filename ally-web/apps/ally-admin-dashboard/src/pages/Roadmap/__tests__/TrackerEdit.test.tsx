import "@constants";
import React from "react";

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { en } from "@constants";
import type { RoadmapItemDetail, RoadmapMeRole, RoadmapRole } from "@types";

const mockSave = vi.fn();
vi.mock("../../../api/roadmapV2Flow", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSetRoadmapItemStageMutation: () => [
    (arg: unknown) => ({ unwrap: () => mockSave(arg) }),
    { isLoading: false },
  ],
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { useTrackerEdit } from "../components/OpportunityHeader";
import { Tracker, type TrackerEdit } from "../components/Tracker";
import { RoadmapRoleContext } from "../../Opportunity/access/roadmapRoleContext";

const copy = en.roadmapV2;
const EDIT: TrackerEdit = { code: "OPP-1", autoStage: "planned" };

const names = () => screen.getAllByRole("button").map(b => b.getAttribute("aria-label"));

describe("the phone stage strip (compact)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is not tappable when the caller may not set a stage", () => {
    render(<Tracker stage="building" compact />);
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("makes every stage but Draft and the current one a button, in the stage words", () => {
    render(<Tracker stage="building" compact edit={EDIT} />);
    expect(names()).toEqual([
      copy.stageStrip.moveTo("To build"),
      copy.stageStrip.moveTo("Released"),
      copy.stageStrip.moveTo("Not pursuing"),
      copy.stageStrip.moveTo("Archived"),
    ]);
  });

  it("gives each button a 44 px target the width of its segment", () => {
    render(<Tracker stage="building" compact edit={EDIT} />);
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveClass("w-full");
      expect(button.querySelector(".h-7")).not.toBeNull();
    }
  });

  it("keeps the screen-reader labels: each stage's place in the road, and which is current", () => {
    render(<Tracker stage="building" compact edit={EDIT} />);
    expect(screen.getByRole("list", { name: copy.trackerLabel })).toBeInTheDocument();
    expect(screen.getByText("Stage 1 of 6: Draft, done")).toBeInTheDocument();
    expect(screen.getByText("Stage 2 of 6: To build, done")).toBeInTheDocument();
    expect(screen.getByText("Stage 3 of 6: Building, current")).toBeInTheDocument();
    expect(screen.getByText("Stage 4 of 6: Released")).toBeInTheDocument();
  });

  it("fills done and current segments with the text role of the brand colour, so dark mode can lift it", () => {
    // `bg-primary-600` stays solid navy in dark mode (right for a button, 1.1:1 on #161616 for a
    // progress fill); `text-primary-600` is the role that lifts, and `bg-current` reads it.
    const { container } = render(<Tracker stage="building" compact edit={EDIT} />);
    const fills = container.querySelectorAll(".bg-current.text-primary-600");
    expect(fills).toHaveLength(3); // Draft and To build are done, Building is current
    expect(container.querySelector(".bg-primary-600")).toBeNull();
    expect(container.querySelectorAll(".bg-neutral-200")).toHaveLength(3);
  });

  it("does the same on the laptop strip: the current dot and the road behind it", () => {
    const { container } = render(<Tracker stage="building" />);
    expect(container.querySelector(".bg-primary-600")).toBeNull();
    // The current dot, plus a connector fill into each stage reached (To build, Building).
    expect(
      container.querySelectorAll(".bg-current.text-primary-600").length,
    ).toBeGreaterThanOrEqual(3);
  });

  it("sets the stage with the same call and toast as the laptop strip", async () => {
    mockSave.mockResolvedValue({});
    render(<Tracker stage="building" compact edit={EDIT} />);
    fireEvent.click(screen.getByRole("button", { name: copy.stageStrip.moveTo("Released") }));
    await waitFor(() =>
      expect(mockSave).toHaveBeenCalledWith({ code: "OPP-1", stage: "released" }),
    );
    expect(toast.success).toHaveBeenCalledWith(copy.stageMenu.saved("Released"));
  });

  it("saves the same thing as the laptop strip for the same tap", async () => {
    mockSave.mockResolvedValue({});
    const { unmount } = render(<Tracker stage="building" compact edit={EDIT} />);
    fireEvent.click(screen.getByRole("button", { name: copy.stageStrip.moveTo("Not pursuing") }));
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    const phone = mockSave.mock.calls[0][0];
    unmount();

    mockSave.mockClear();
    render(<Tracker stage="building" edit={EDIT} />);
    fireEvent.click(screen.getByRole("button", { name: copy.stageStrip.moveTo("Not pursuing") }));
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    expect(mockSave.mock.calls[0][0]).toEqual(phone);
  });

  it("sends null (back to the worked-out stage) when the tap lands where the facts put the idea", async () => {
    mockSave.mockResolvedValue({});
    render(<Tracker stage="building" compact edit={EDIT} />);
    fireEvent.click(screen.getByRole("button", { name: copy.stageStrip.moveTo("To build") }));
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ code: "OPP-1", stage: null }));
  });

  it("says why when the server refuses, and falls back to the stage menu's words", async () => {
    mockSave.mockRejectedValueOnce({ data: { message: "Only the builder can do that." } });
    render(<Tracker stage="building" compact edit={EDIT} />);
    fireEvent.click(screen.getByRole("button", { name: copy.stageStrip.moveTo("Released") }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Only the builder can do that."));

    mockSave.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("button", { name: copy.stageStrip.moveTo("Archived") }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(copy.stageMenu.failed));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not make the Draft segment a button on a card that has moved on", () => {
    render(<Tracker stage="released" compact edit={EDIT} />);
    expect(names()).not.toContain(copy.stageStrip.moveTo("Draft"));
    expect(names()).not.toContain(copy.stageStrip.moveTo("Released"));
  });
});

describe("useTrackerEdit: who may set a stage, for the laptop strip and the phone strip alike", () => {
  const item = (over: Partial<RoadmapItemDetail> = {}): RoadmapItemDetail =>
    ({
      id: "id-1",
      code: "OPP-1",
      shownStage: "building",
      statusParts: { stage: "building" },
      ...over,
    }) as unknown as RoadmapItemDetail;

  const editFor = (role: RoadmapRole, row: RoadmapItemDetail) => {
    const value: RoadmapMeRole = { role, can: {} };
    const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
      <RoadmapRoleContext.Provider value={value}>{children}</RoadmapRoleContext.Provider>
    );
    return renderHook(() => useTrackerEdit(row), { wrapper }).result.current;
  };

  it("the Idea, Builder and Owner roles may; nobody else", () => {
    for (const role of ["idea", "builder", "owner"] as const) {
      expect(editFor(role, item({ autoIdeaStage: "planned" }))).toEqual({
        code: "OPP-1",
        autoStage: "planned",
      });
    }
    expect(editFor("none", item({ autoIdeaStage: "planned" }))).toBeUndefined();
  });

  it("without a role provided, nobody may", () => {
    expect(renderHook(() => useTrackerEdit(item())).result.current).toBeUndefined();
  });

  it("an older server sends no worked-out stage: the shown stage is it, unless one was set by hand", () => {
    expect(editFor("owner", item())).toEqual({ code: "OPP-1", autoStage: "building" });
    expect(editFor("owner", item({ stageOverride: "released" }))?.autoStage).toBeUndefined();
  });
});
