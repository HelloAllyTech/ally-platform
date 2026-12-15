import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubNeedsYou } from "@api/productHubNeedsYou";

const api = vi.hoisted(() => ({
  review: vi.fn(),
  reply: vi.fn(),
  make: vi.fn(),
  act: vi.fn(),
  navigate: vi.fn(),
}));
const ok = () => ({ unwrap: () => Promise.resolve({}) });

import { ownerApi } from "./ownerDecisionsMock";

vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubRoadmap", () => ({
  useReviewHubPrdSectionMutation: () => [api.review, { isLoading: false }],
  useHubOpportunityActionMutation: () => [api.act, { isLoading: false }],
}));
vi.mock("@api/productHubInterview", () => ({
  useAcceptHubOpportunityMutation: () => [api.make, { isLoading: false }],
}));
vi.mock("react-router-dom", async importOriginal => ({
  ...(await importOriginal<object>()),
  useNavigate: () => api.navigate,
}));
vi.mock("@api/productHubDraftNotes", () => ({
  useReplyHubDraftNoteMutation: () => [api.reply, { isLoading: false }],
}));

import { NeedsWork } from "../needs-you/NeedsWork";

const data = (over: Partial<HubNeedsYou> = {}): HubNeedsYou => ({
  items: [],
  secondsPerCard: 30,
  updates: [],
  unread: 0,
  edits: [
    {
      code: "OPP-0995",
      title: "Funder reports",
      ideaId: "i1",
      section: "users",
      heading: "Users and context",
      baseVersion: 4,
      editedBy: "Kriti",
      proposedAt: "2026-12-11T10:00:00Z",
    },
  ],
  replies: [
    {
      ideaId: "i2",
      ideaTitle: "Trainers see who has not started",
      noteId: "n1",
      kind: "comment",
      quote: "no filter",
      from: "Sandeep",
      text: "Check Kriti's cohort filters before we build.",
      at: "2026-12-11T11:00:00Z",
    },
  ],
  ...over,
});

const show = (d: HubNeedsYou, which: "edits" | "replies" | "ready" | "stuck") =>
  render(
    <MemoryRouter>
      <NeedsWork data={d} show={which} />
    </MemoryRouter>,
  );

describe("Needs you: Edits to review and Replies & mentions (revamp R7)", () => {
  beforeEach(() => {
    api.review.mockReset().mockImplementation(ok);
    api.reply.mockReset().mockImplementation(ok);
    api.make.mockReset().mockImplementation(() => ({
      unwrap: () => Promise.resolve({ code: "OPP-0042", created: true }),
    }));
    api.act.mockReset().mockImplementation(ok);
    api.navigate.mockReset();
  });

  it("accepts the Hub's text, or keeps the edit, on the version it was shown", async () => {
    show(data(), "edits");
    expect(screen.getByText("The Hub has newer text for Users and context")).toBeTruthy();
    expect(screen.getByText(/OPP-0995 · Funder reports · edited by Kriti/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept edit" }));
    await waitFor(() =>
      expect(api.review).toHaveBeenCalledWith({
        code: "OPP-0995",
        key: "users",
        choice: "hub",
        baseVersion: 4,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Keep the edit" }));
    await waitFor(() =>
      expect(api.review).toHaveBeenLastCalledWith(expect.objectContaining({ choice: "mine" })),
    );
    expect(screen.getByRole("link", { name: "Review in the PRD" }).getAttribute("href")).toContain(
      "OPP-0995",
    );
  });

  it("replies to a thread in place, and lists unread mentions with it", async () => {
    show(
      data({
        updates: [
          {
            id: "u1",
            kind: "mentioned",
            ideaId: null,
            questionId: null,
            actorName: "Asha",
            opportunityId: null,
            opportunityCode: "OPP-0995",
            text: "Asha mentioned you on OPP-0995.",
            unread: true,
            createdAt: "2026-12-11T09:00:00Z",
          },
        ],
      } as Partial<HubNeedsYou>),
      "replies",
    );
    expect(screen.getByText(/Check Kriti's cohort filters/)).toBeTruthy();
    expect(screen.getByTestId("needs-mention").textContent).toContain("Asha mentioned you");
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    fireEvent.change(screen.getByLabelText("Your reply"), { target: { value: "Looking now." } });
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    await waitFor(() =>
      expect(api.reply).toHaveBeenCalledWith({ ideaId: "i2", noteId: "n1", body: "Looking now." }),
    );
  });

  it("sends a sent-back idea to the product owner again (HP11)", async () => {
    ownerApi.sendAgain.mockReturnValue({ unwrap: () => Promise.resolve({ id: "d2" }) });
    show(
      data({
        ready: [
          { ideaId: "i9", title: "Trainers see who hasn't started", since: "2026-12-01T00:00:00Z" },
        ],
      }),
      "ready",
    );
    expect(screen.queryByRole("button", { name: "Make it an Opportunity" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));
    await waitFor(() => expect(ownerApi.sendAgain).toHaveBeenCalledWith("i9"));
  });

  it("asks whether a stuck Opportunity is still the plan, and accepts it for building", async () => {
    show(
      data({
        stuck: [
          {
            code: "OPP-0994",
            ideaId: "i3",
            title: "Quiz-score digest",
            since: "2026-11-20T00:00:00Z",
            days: 21,
          },
        ],
      }),
      "stuck",
    );
    expect(screen.getByText("In Opportunity for 21 days. Still the plan?")).toBeTruthy();
    expect(screen.getByText("OPP-0994 · Quiz-score digest")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept for building" }));
    await waitFor(() =>
      expect(api.act).toHaveBeenCalledWith({
        code: "OPP-0994",
        action: "stage",
        body: { stage: "accepted" },
      }),
    );
  });

  it("says so when nothing waits", () => {
    show(data({ edits: [], replies: [] }), "edits");
    expect(screen.getByTestId("needs-work-empty").textContent).toBe("No edits wait on you.");
  });
});
