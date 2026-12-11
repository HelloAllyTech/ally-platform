import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubOpportunityChat } from "@api/productHubOpportunityChat";

const api = vi.hoisted(() => ({
  chat: { current: null as unknown },
  say: vi.fn(),
  review: vi.fn(),
}));
const ok = () => ({ unwrap: () => Promise.resolve({}) });

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@pages/Roadmap/components/DictationButton", () => ({ DictationButton: () => null }));
vi.mock("@api/productHubIdeas", () => ({
  useHubDictateMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubOpportunityChat", () => ({
  useGetHubOpportunityChatQuery: () => ({ data: api.chat.current }),
  hubChatAnswered: () => ({ type: "noop" }),
  useSayHubOpportunityChatMutation: () => [api.say, { isLoading: false }],
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubOpportunityQuery: () => ({ data: { becameAt: "2026-12-09T10:00:00Z" } }),
  useGetHubPrdDocumentQuery: () => ({
    data: {
      versions: [
        { version: 3, writtenAt: "2026-12-09T10:00:00Z", label: "Users & context edited" },
        { version: 4, writtenAt: "2026-12-10T10:00:00Z", label: "Made OPP-1012" },
      ],
    },
  }),
  useReviewHubPrdSectionMutation: () => [api.review, { isLoading: false }],
}));

import {
  OpportunityChat,
  OpportunityChatAside,
  OpportunityChatComposer,
  wordDiff,
} from "../home/OpportunityChat";

const chat = (over: Partial<HubOpportunityChat> = {}): HubOpportunityChat => ({
  code: "OPP-1012",
  canEdit: true,
  turns: [
    {
      id: "t1",
      body: "Spoke to Ankita. Supervisors chase the same people, so they need this too.",
      by: { userId: 1, name: "Asha" },
      mine: true,
      at: "2026-12-11T10:00:00Z",
      status: "answered",
      answer: "That changes who it's for, so I haven't changed the PRD. Here's the edit I'd make:",
      citations: [],
      suggestion: {
        section: "users",
        heading: "Users & context",
        markdown: "Trainers and supervisors running weekly cohorts.",
        before: "Trainers running weekly cohorts.",
        note: "Also affects Scope: supervisors see every cohort in their organisation.",
        version: 4,
        state: "waiting",
      },
    },
  ],
  ...over,
});

const renderChat = () =>
  render(
    <MemoryRouter>
      <OpportunityChat code="OPP-1012" earlier={<p>Earlier interview</p>} />
      <OpportunityChatAside code="OPP-1012" />
    </MemoryRouter>,
  );

describe("Opportunity chat, reopened (revamp R9)", () => {
  beforeEach(() => {
    api.chat.current = chat();
    api.say.mockReset().mockReturnValue(ok());
    api.review.mockReset().mockReturnValue(ok());
  });

  it("marks what a suggested edit adds and drops", () => {
    expect(wordDiff("Trainers running", "Trainers and supervisors running")).toEqual([
      { text: "Trainers ", kind: "same" },
      { text: "and supervisors ", kind: "added" },
      { text: "running", kind: "same" },
    ]);
    expect(wordDiff("a b c", "a c")).toEqual([
      { text: "a ", kind: "same" },
      { text: "b ", kind: "removed" },
      { text: "c", kind: "same" },
    ]);
  });

  it("folds how it was decided once there are messages, with the edit and its twin in the margin", () => {
    renderChat();
    expect(screen.getByTestId("opportunity-chat-summary").textContent).toMatch(
      /made OPP-1012 · Show earlier messages/,
    );
    expect(screen.queryByText("Earlier interview")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show earlier messages" }));
    expect(screen.getByText("Earlier interview")).toBeTruthy();
    expect(screen.getByText("Suggested edit · Users & context")).toBeTruthy();
    expect(screen.getByText("and supervisors").tagName).toBe("INS");
    expect(screen.getByTestId("chat-margin-note").textContent).toMatch(
      /Accepting here or there does the same thing/,
    );
    expect(screen.getByTestId("chat-prd-history").textContent).toMatch(/Made OPP-1012/);
    expect(screen.getByRole("link", { name: "Review in the PRD" }).getAttribute("href")).toBe(
      "/product-hub/roadmap/OPP-1012#prd-OPP-1012-users",
    );
  });

  it("Accept edit takes it on the version it was suggested on", async () => {
    renderChat();
    fireEvent.click(screen.getByRole("button", { name: "Accept edit" }));
    await waitFor(() =>
      expect(api.review).toHaveBeenCalledWith({
        code: "OPP-1012",
        key: "users",
        choice: "hub",
        baseVersion: 4,
      }),
    );
    expect(await screen.findByText("Accepted. The PRD has this edit now.")).toBeTruthy();
  });

  it("Reject keeps the PRD; someone who may not edit only sees who decides", async () => {
    renderChat();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    await waitFor(() =>
      expect(api.review).toHaveBeenCalledWith(expect.objectContaining({ choice: "mine" })),
    );
    expect(await screen.findByText("Rejected. The PRD stays as it was.")).toBeTruthy();
  });

  it("someone who may not edit sees no Accept, and shows the earlier messages before anyone writes", () => {
    api.chat.current = chat({ canEdit: false });
    const { unmount } = renderChat();
    expect(screen.queryByRole("button", { name: "Accept edit" })).toBeNull();
    expect(screen.getAllByText(/Waiting for the idea's owner/).length).toBeGreaterThan(0);
    unmount();
    api.chat.current = chat({ turns: [] });
    renderChat();
    expect(screen.getByText("Earlier interview")).toBeTruthy();
  });

  it("sends from the composer and clears the box", async () => {
    render(
      <MemoryRouter>
        <OpportunityChatComposer code="OPP-1012" />
      </MemoryRouter>,
    );
    const box = screen.getByPlaceholderText(
      "Ask about this Opportunity, or tell the Hub what changed",
    ) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "What did research find about Thursdays?" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(api.say).toHaveBeenCalledWith({
        code: "OPP-1012",
        body: "What did research find about Thursdays?",
      }),
    );
    await waitFor(() => expect(box.value).toBe(""));
  });
});
