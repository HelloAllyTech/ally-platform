import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubIdea } from "@api/productHubIdeas";
import type { HubOpportunityRow } from "@api/productHubRoadmap";

/**
 * Recent chats (revamp R1; 12-15 the Hub's right rail): my ideas, newest first, tagged with their
 * stage; an Opportunity's chat opens its Opportunity's page, where the chat and the PRD are one.
 */
const api = vi.hoisted(() => ({
  ideas: { current: [] as unknown[] },
  feed: { current: [] as unknown[] },
  questions: { current: [] as unknown[] },
}));

vi.mock("@api/productHubIdeas", () => ({
  useGetHubIdeasQuery: () => ({ data: api.ideas.current }),
}));
vi.mock("@api/productHubFrontDoor", () => ({
  useGetHubQuestionChatsQuery: () => ({ data: api.questions.current }),
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubRoadmapQuery: () => ({ data: { items: api.feed.current } }),
}));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "", initials: "", userId: 7 }),
}));
vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));

const { RecentChats, RecentChatsRail, recentChats } = await import("../RecentChats");

const idea = (id: string, state: string, activityAt: string, title = `Idea ${id}`) =>
  ({ id, title, state, activityAt, updatedAt: activityAt }) as unknown as HubIdea;
const opp = (ideaId: string, stage: string) =>
  ({ ideaId, stage, code: `OPP-${ideaId}` }) as unknown as HubOpportunityRow;

beforeEach(() => {
  api.ideas.current = [];
  api.feed.current = [];
  api.questions.current = [];
  window.localStorage.clear();
});

describe("recentChats", () => {
  it("puts the newest activity first", () => {
    const rows = recentChats(
      [
        idea("a", "in_interview", "2026-12-01T00:00:00Z"),
        idea("b", "not_started", "2026-12-09T00:00:00Z"),
        idea("c", "in_interview", "2026-12-05T00:00:00Z"),
      ],
      [],
    );
    expect(rows.map(r => r.id)).toEqual(["b", "c", "a"]);
    expect(rows[0].href).toBe("/product-hub/ideas/b");
  });

  it("takes an Opportunity's stage from the Roadmap", () => {
    const at = "2026-12-01T00:00:00Z";
    const rows = recentChats(
      [
        idea("to", "opportunity", at),
        idea("bu", "opportunity", at),
        idea("re", "opportunity", at),
        idea("np", "opportunity", at),
        idea("ar", "opportunity", at),
        idea("none", "opportunity", at),
        idea("cl", "closed", at),
      ],
      [
        opp("to", "to_build"),
        opp("bu", "building"),
        opp("re", "released"),
        opp("np", "not_pursuing"),
        opp("ar", "archived"),
      ],
    );
    expect(rows.map(r => r.stage)).toEqual([
      "opportunity",
      "building",
      "released",
      "closed",
      "closed",
      "opportunity",
      "closed",
    ]);
    // An Opportunity's chat opens its Opportunity's page (12-15); without its row, the idea's.
    expect(rows[1].href).toBe("/product-hub/roadmap/OPP-bu");
    expect(rows[5].href).toBe("/product-hub/ideas/none");
    expect(rows[6].href).toBe("/product-hub/ideas/cl");
  });
});

// 12-15 (owner): a question asked on Home is a chat too, tagged Question, among the ideas by
// activity; each tag says what the chat is now (a new idea and one in interview are both Idea).
describe("question chats in Recent chats", () => {
  it("mixes my questions with my ideas, newest first, tagged Question and Idea", () => {
    const rows = recentChats(
      [
        idea("a", "in_interview", "2026-12-01T00:00:00Z"),
        idea("b", "not_started", "2026-12-09T00:00:00Z"),
      ],
      [],
      [{ id: "q1", title: "Who leads OPP-0142?", activityAt: "2026-12-05T00:00:00Z" }],
    );
    expect(rows.map(r => [r.id, r.stage, r.href])).toEqual([
      ["b", "not_started", "/product-hub/ideas/b"],
      ["q1", "question", "/product-hub/chats/q1"],
      ["a", "in_interview", "/product-hub/ideas/a"],
    ]);
  });

  it("shows a question's tag as Question, and a new idea's as Idea", () => {
    api.ideas.current = [idea("b", "not_started", "2026-12-09T00:00:00Z", "Offline mode")];
    api.questions.current = [
      { id: "q1", title: "Who leads OPP-0142?", activityAt: "2026-12-10T00:00:00Z" },
    ];
    render(
      <MemoryRouter initialEntries={["/product-hub/chats/q1"]}>
        <RecentChats />
      </MemoryRouter>,
    );
    const links = within(screen.getByTestId("hub-recent-chats")).getAllByRole("link");
    expect(links.map(l => l.textContent)).toEqual([
      "Who leads OPP-0142?Question",
      "Offline modeIdea",
    ]);
    expect(links[0].getAttribute("aria-current")).toBe("page");
  });
});

describe("RecentChats", () => {
  it("lists each chat with its stage tag, the open one lit, the full title on hover", () => {
    api.ideas.current = [
      idea("a", "in_interview", "2026-12-09T00:00:00Z", "Supervisors can't see the queue"),
      idea("b", "opportunity", "2026-12-01T00:00:00Z", "Offline mode"),
    ];
    api.feed.current = [opp("b", "building")];
    render(
      <MemoryRouter initialEntries={["/product-hub/roadmap/OPP-b"]}>
        <RecentChats />
      </MemoryRouter>,
    );
    const list = screen.getByTestId("hub-recent-chats");
    expect(within(list).getByRole("heading", { name: "Recent chats" })).toBeTruthy();
    const links = within(list).getAllByRole("link");
    expect(links.map(l => l.textContent)).toEqual([
      "Supervisors can't see the queueIdea",
      "Offline modeBuilding",
    ]);
    expect(links[0].getAttribute("title")).toBe("Supervisors can't see the queue");
    expect(links[1].getAttribute("aria-current")).toBe("page");
    expect(links[0].getAttribute("aria-current")).toBeNull();
  });

  it("shows nothing, not an empty heading, when I have no ideas", () => {
    render(
      <MemoryRouter initialEntries={["/product-hub"]}>
        <RecentChats />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("hub-recent-chats")).toBeNull();
    expect(screen.queryByText("Recent chats")).toBeNull();
  });
});

describe("RecentChatsRail (12-15)", () => {
  const railAt = () =>
    render(
      <MemoryRouter initialEntries={["/product-hub"]}>
        <RecentChatsRail />
      </MemoryRouter>,
    );

  it("starts open beside the page, wide screens only, and folds to a strip with »", () => {
    api.ideas.current = [idea("a", "in_interview", "2026-12-09T00:00:00Z")];
    const { unmount } = railAt();
    const rail = screen.getByTestId("hub-recent-rail");
    expect(rail.dataset.open).toBe("true");
    expect(rail.className).toMatch(/(^| )hidden( |$)/);
    expect(rail.className).toMatch(/(^| )lg:flex( |$)/);
    expect(within(rail).getByRole("link", { name: /Idea a/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide recent chats" }));
    expect(screen.getByTestId("hub-recent-rail").dataset.open).toBe("false");
    expect(screen.queryByRole("link", { name: /Idea a/ })).toBeNull();
    // Kept for this person: the next visit starts folded, and « opens it again.
    expect(window.localStorage.getItem("product-hub-panel-open:7")).toBe("false");
    unmount();
    railAt();
    expect(screen.getByTestId("hub-recent-rail").dataset.open).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Show recent chats" }));
    expect(screen.getByTestId("hub-recent-rail").dataset.open).toBe("true");
  });

  it("starts folded on an Opportunity's page, and « there leaves my saved choice alone (12-15)", () => {
    render(
      <MemoryRouter initialEntries={["/product-hub/roadmap/OPP-0142"]}>
        <RecentChatsRail />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("hub-recent-rail").dataset.open).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Show recent chats" }));
    expect(screen.getByTestId("hub-recent-rail").dataset.open).toBe("true");
    expect(window.localStorage.getItem("product-hub-panel-open:7")).toBeNull();
  });

  it("keeps its heading and » with a line when I have no ideas yet", () => {
    railAt();
    const rail = screen.getByTestId("hub-recent-rail");
    expect(within(rail).getByRole("heading", { name: "Recent chats" })).toBeTruthy();
    expect(within(rail).getByText("Your ideas show here once you share one.")).toBeTruthy();
    expect(within(rail).getByRole("button", { name: "Hide recent chats" })).toBeTruthy();
  });
});
