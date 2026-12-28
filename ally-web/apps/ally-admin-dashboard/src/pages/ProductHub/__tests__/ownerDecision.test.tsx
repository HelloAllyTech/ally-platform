import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ownerApi } from "./ownerDecisionsMock";
import { pickOption } from "@src/test-utils/dsPick";

/** 12-15 (plan.md HP11): the product owner decides a manual Opportunity, from Decisions. */
const api = vi.hoisted(() => ({ toBuilder: vi.fn() }));

vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
  useGetHubPeopleOptionsQuery: () => ({
    data: [
      { userId: 9, name: "Shubham" },
      { userId: 7, name: "Priya" },
    ],
  }),
}));
vi.mock("@api/productHubRoadmap", () => ({
  useSendHubToBuilderMutation: () => [api.toBuilder, { isLoading: false }],
}));
vi.mock("../home/OwnerDecision", () => ({
  IdeaDraftDocument: () => <p>draft prd</p>,
  DraftChangeTurns: () => null,
  useDraftChange: () => ({ send: vi.fn(), busy: false }),
}));
vi.mock("@api/productHubIdeas", () => ({
  useHubDictateMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@pages/Roadmap/components/DictationButton", () => ({ DictationButton: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { OwnerDecisionPage } = await import("../needs-you/OwnerDecisionPage");

const detail = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  ideaId: "i1",
  title: "Trainers see who hasn't started",
  round: 1,
  status: "waiting",
  from: { userId: 3, name: "Asha" },
  submittedAt: "2026-12-15T10:00:00Z",
  decidedAt: null,
  decidedBy: null,
  assignee: null,
  assigneeUser: null,
  feedback: null,
  code: null,
  canDecide: true,
  earlier: [],
  ...over,
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub/needs-you/decide/d1"]}>
      <Routes>
        <Route path="/product-hub/needs-you/decide/:id" element={<OwnerDecisionPage />} />
        <Route path="/product-hub/roadmap/:code" element={<p>opportunity page</p>} />
        <Route path="/product-hub/needs-you" element={<p>decisions page</p>} />
        <Route path="/builder/sessions/:id" element={<p>builder session</p>} />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  ownerApi.detail.current = detail();
});

describe("the product owner decides (HP11)", () => {
  it("shows the draft, who sent it, and Accept… / Reject…", () => {
    renderPage();
    expect(screen.getByText("draft prd")).toBeTruthy();
    expect(screen.getByTestId("owner-decision-status").textContent).toBe(
      "Waiting for your decision",
    );
    // 12-24: the heading is the PRD's.
    expect(screen.getByTestId("hub-decision-heading").textContent).toBe(
      "Trainers see who hasn't started",
    );
    // Accept and Reject are outside the part that scrolls.
    const actions = screen.getByTestId("owner-decision-actions");
    // (On a phone the page is one column, so they stick to its top instead.)
    expect(actions.closest("[class~='md:overflow-y-auto']")).toBeNull();
    expect(actions.className).toContain("sticky top-0");
    expect(within(actions).getByRole("button", { name: "Accept…" })).toBeTruthy();
    expect(within(actions).getByRole("button", { name: "Reject…" })).toBeTruthy();
  });

  it("Accept needs an assignee: a person, then opens the Opportunity", async () => {
    ownerApi.accept.mockReturnValue({ unwrap: () => Promise.resolve({ code: "OPP-1042" }) });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Accept…" }));
    const dialog = screen.getByTestId("owner-accept-dialog");
    expect(dialog).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept and assign" }));
    expect(ownerApi.accept).not.toHaveBeenCalled();
    await pickOption(screen.getByRole("combobox", { name: "Person" }), "Shubham");
    fireEvent.click(screen.getByRole("button", { name: "Accept and assign" }));
    await waitFor(() =>
      expect(ownerApi.accept).toHaveBeenCalledWith({
        id: "d1",
        assignee: "person",
        assigneeUserId: 9,
      }),
    );
    await screen.findByText("opportunity page");
  });

  it("Accept to Builder reuses Send to Builder", async () => {
    ownerApi.accept.mockReturnValue({ unwrap: () => Promise.resolve({ code: "OPP-1042" }) });
    api.toBuilder.mockReturnValue({
      unwrap: () => Promise.resolve({ sessionId: "s1", openingMessage: null }),
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Accept…" }));
    fireEvent.click(screen.getByRole("radio", { name: /Builder/ }));
    fireEvent.click(screen.getByRole("button", { name: "Accept and assign" }));
    await waitFor(() =>
      expect(ownerApi.accept).toHaveBeenCalledWith({ id: "d1", assignee: "builder" }),
    );
    await waitFor(() => expect(api.toBuilder).toHaveBeenCalledWith({ code: "OPP-1042" }));
  });

  it("Reject takes one click on a reason; Other needs words (12-28)", async () => {
    ownerApi.reject.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Reject…" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toMatch(/Asha sees your feedback/);
    const go = within(dialog).getByRole("button", { name: "Reject" });
    expect(go).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Other" }));
    expect(go).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Say why"), {
      target: { value: "Search alone fixes most of it." },
    });
    expect(go).not.toBeDisabled();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Not a priority" }));
    fireEvent.change(within(dialog).getByLabelText("Add a comment (optional)"), {
      target: { value: " " },
    });
    fireEvent.click(go);
    await waitFor(() =>
      expect(ownerApi.reject).toHaveBeenCalledWith({ id: "d1", reason: "not_priority" }),
    );
    await screen.findByText("decisions page");
  });

  it("already decided by another owner: says who, with no actions", () => {
    ownerApi.detail.current = detail({
      status: "accepted",
      canDecide: false,
      decidedBy: { userId: 2, name: "Sandeep" },
      code: "OPP-1042",
    });
    renderPage();
    expect(screen.getByTestId("owner-decision-done").textContent).toMatch(
      /Sandeep accepted it\.\s*OPP-1042/,
    );
    expect(screen.queryByTestId("owner-decision-actions")).toBeNull();
  });

  it("shows earlier feedback when it was sent again", () => {
    ownerApi.detail.current = detail({
      round: 2,
      earlier: [
        {
          id: "d0",
          status: "rejected",
          feedback: "Narrow it to trainers.",
          decidedAt: "2026-12-14T10:00:00Z",
        },
      ],
    });
    renderPage();
    expect(screen.getByText("Sent again (round 2)")).toBeTruthy();
    expect(screen.getByText("Narrow it to trainers.")).toBeTruthy();
  });
});
