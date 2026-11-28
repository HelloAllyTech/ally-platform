import "@constants";
import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { en } from "@constants";
import { store } from "@store";
import type { RoadmapCan, RoadmapItemDetail } from "@types";

const mockSetLead = vi.fn();
const mockRecord = vi.fn();
const mockLink = vi.fn();
const mockUnlink = vi.fn();
const unwrapOf = (fn: (arg: unknown) => unknown) => (arg: unknown) => ({
  unwrap: () => Promise.resolve(fn(arg)),
});
vi.mock("../../../api/roadmapV2Flow", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSetRoadmapLeadMutation: () => [unwrapOf(mockSetLead), { isLoading: false }],
  useRecordRoadmapOutcomeMutation: () => [unwrapOf(mockRecord), { isLoading: false }],
  useLinkRoadmapPrsMutation: () => [unwrapOf(mockLink), { isLoading: false }],
  useUnlinkRoadmapPrMutation: () => [unwrapOf(mockUnlink), { isLoading: false }],
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import {
  LinkPrControl,
  RecordOutcomeForm,
  RemoveBuilderButton,
  UnlinkPrButton,
} from "../components/HandoverControls";

const copy = en.roadmapHandover;
const item = (can: RoadmapCan, over: Partial<RoadmapItemDetail> = {}): RoadmapItemDetail =>
  ({
    id: "id-1",
    code: "OPP-1",
    title: "Streak",
    shownStage: "building",
    lead: { id: 7, name: "Priya", role: "builder" },
    prs: [],
    can,
    ...over,
  }) as unknown as RoadmapItemDetail;
const wrap = (ui: React.ReactElement) => render(<Provider store={store}>{ui}</Provider>);

describe("hand over and release controls", () => {
  beforeEach(() => vi.clearAllMocks());

  it("US-29: an Owner removes the builder, after confirming", async () => {
    wrap(<RemoveBuilderButton item={item({ unassignLead: true })} />);
    fireEvent.click(screen.getByRole("button", { name: copy.removeBuilder }));
    expect(mockSetLead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: copy.removeBuilderConfirm("Priya") }));
    await waitFor(() =>
      expect(mockSetLead).toHaveBeenCalledWith({ code: "OPP-1", action: "handBack" }),
    );
  });

  it("shows nothing to anyone the server does not offer it to", () => {
    const { container } = wrap(
      <>
        <RemoveBuilderButton item={item({})} />
        <LinkPrControl item={item({})} />
        <UnlinkPrButton item={item({})} pr={{ repo: "r", number: 9, url: "" }} />
        <RecordOutcomeForm
          item={item({}, { outcome: { due: { dueDate: "2026-12-15", metric: "Return" } } })}
        />
      </>,
    );
    expect(container.textContent).toBe("");
  });

  it("US-35: links a PR by hand and unlinks one that isn't the idea's work", async () => {
    wrap(
      <>
        <LinkPrControl item={item({ linkPr: true })} />
        <UnlinkPrButton
          item={item({ linkPr: true })}
          pr={{ repo: "r", number: 9, url: "https://github.com/o/r/pull/9" }}
        />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: copy.linkPr }));
    fireEvent.change(screen.getByLabelText(copy.linkPrLabel), { target: { value: "#77" } });
    fireEvent.click(screen.getByRole("button", { name: copy.linkPrSave }));
    await waitFor(() => expect(mockLink).toHaveBeenCalledWith({ code: "OPP-1", prs: ["#77"] }));
    fireEvent.click(screen.getByRole("button", { name: copy.unlinkPrLabel(9) }));
    await waitFor(() =>
      expect(mockUnlink).toHaveBeenCalledWith({
        code: "OPP-1",
        pr: "https://github.com/o/r/pull/9",
      }),
    );
  });

  it("shows the server's own sentence when GitHub isn't configured (503), not a generic toast", async () => {
    mockLink.mockImplementation(() => {
      throw { status: 503, data: { message: "GitHub is not configured on this environment." } };
    });
    wrap(<LinkPrControl item={item({ linkPr: true })} />);
    fireEvent.click(screen.getByRole("button", { name: copy.linkPr }));
    fireEvent.change(screen.getByLabelText(copy.linkPrLabel), { target: { value: "#77" } });
    fireEvent.click(screen.getByRole("button", { name: copy.linkPrSave }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("GitHub is not configured on this environment."),
    );
    expect(toast.error).not.toHaveBeenCalledWith(copy.linkPrFailed);
  });

  it("US-39: records the observed outcome for the due review", async () => {
    wrap(
      <RecordOutcomeForm
        item={item(
          { recordOutcome: true },
          {
            shownStage: "shipped",
            outcome: { due: { dueDate: "2026-12-15", metric: "Return" } },
          },
        )}
      />,
    );
    fireEvent.change(screen.getByLabelText(copy.outcomeLabel), {
      target: { value: "Return is 54%" },
    });
    fireEvent.click(screen.getByRole("button", { name: copy.outcomeSave }));
    await waitFor(() =>
      expect(mockRecord).toHaveBeenCalledWith({
        code: "OPP-1",
        dueDate: "2026-12-15",
        observed: "Return is 54%",
      }),
    );
  });
});
