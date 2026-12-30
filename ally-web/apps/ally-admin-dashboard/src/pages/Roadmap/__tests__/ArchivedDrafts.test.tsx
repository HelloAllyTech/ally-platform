import "@constants";
import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

const restore = vi.fn();
const archive = vi.fn();
const requested = vi.hoisted(() => ({ args: [] as unknown[] }));

const row = (over: Record<string, unknown>) => ({
  code: "OPP-0001",
  title: "A draft",
  checksMet: 3,
  checksTotal: 8,
  updatedAt: "2026-11-01T00:00:00.000Z",
  archivedAt: "2026-11-05T00:00:00.000Z",
  author: { id: 7, name: "Me" },
  mine: true,
  ...over,
});

let drafts: ReturnType<typeof row>[] = [];

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@hooks", () => ({ useUser: () => ({ user: { id: 7 } }) }));
vi.mock("../../../api/roadmapV2Flow", () => ({
  useGetRoadmapDraftsQuery: (arg: unknown) => {
    requested.args.push(arg);
    return { data: { drafts } };
  },
  useArchiveRoadmapDraftMutation: () => [archive],
  useRestoreRoadmapDraftMutation: () => [restore],
}));
vi.mock("../../Opportunity/components/TransferControls", () => ({
  TransferMenu: () => null,
  TransferPending: () => null,
}));

import { ArchivedDrafts } from "../drafts/ArchivedDrafts";

const renderIt = (onOpen = vi.fn()) => {
  render(
    <MemoryRouter>
      <ArchivedDrafts touch={false} onOpen={onOpen} />
    </MemoryRouter>,
  );
  return onOpen;
};

describe("ArchivedDrafts: what was put away is under the Archived tab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requested.args = [];
    restore.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  });

  it("asks for the archived drafts, and lists only those that were archived", () => {
    drafts = [
      row({ code: "OPP-0001", title: "Put away" }),
      row({ code: "OPP-0002", title: "Still being written", archivedAt: null }),
    ];
    renderIt();
    expect(requested.args[0]).toEqual({ archived: true });
    expect(screen.getByRole("region", { name: en.roadmapV2.drafts.archivedSection })).toBeVisible();
    expect(screen.getByText("Put away")).toBeInTheDocument();
    expect(screen.queryByText("Still being written")).not.toBeInTheDocument();
    // Archived is a place to find things, not to archive again.
    expect(screen.queryByRole("button", { name: /^Archive /i })).not.toBeInTheDocument();
  });

  it("draws nothing when nothing was archived", () => {
    drafts = [row({ archivedAt: null })];
    renderIt();
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("opens a draft when its row is picked", () => {
    drafts = [row({ code: "OPP-0001", title: "Put away" })];
    const onOpen = renderIt();
    fireEvent.click(
      screen.getByRole("button", { name: en.roadmapV2.drafts.continueLabel("Put away") }),
    );
    expect(onOpen).toHaveBeenCalledWith("OPP-0001");
  });

  it("brings your own archived draft back with Restore, then opens it", async () => {
    drafts = [row({ code: "OPP-0001", title: "Put away" })];
    const onOpen = renderIt();
    fireEvent.click(screen.getByRole("button", { name: en.roadmapV2.draft.restore }));
    expect(restore).toHaveBeenCalledWith("OPP-0001");
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith("OPP-0001"));
  });

  it("offers no Restore on someone else's archived draft", () => {
    drafts = [row({ title: "Theirs", mine: false, author: { id: 9, name: "Ravi" } })];
    renderIt();
    expect(
      screen.queryByRole("button", { name: en.roadmapV2.draft.restore }),
    ).not.toBeInTheDocument();
  });
});
