import React from "react";

import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubIdea } from "@api/productHubIdeas";
import type { HubOpportunityRow } from "@api/productHubRoadmap";

/** Recent chats in the left panel (revamp R1): my ideas, newest first, tagged with their stage. */
const api = vi.hoisted(() => ({
  ideas: { current: [] as unknown[] },
  feed: { current: [] as unknown[] },
}));

vi.mock("@api/productHubIdeas", () => ({
  useGetHubIdeasQuery: () => ({ data: api.ideas.current }),
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubRoadmapQuery: () => ({ data: { items: api.feed.current } }),
}));
vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));

const { RecentChats, recentChats } = await import("../RecentChats");

const idea = (id: string, state: string, activityAt: string, title = `Idea ${id}`) =>
  ({ id, title, state, activityAt, updatedAt: activityAt }) as unknown as HubIdea;
const opp = (ideaId: string, stage: string) => ({ ideaId, stage }) as unknown as HubOpportunityRow;

beforeEach(() => {
  api.ideas.current = [];
  api.feed.current = [];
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
      <MemoryRouter initialEntries={["/product-hub/ideas/b"]}>
        <RecentChats />
      </MemoryRouter>,
    );
    const list = screen.getByTestId("hub-recent-chats");
    expect(within(list).getByRole("heading", { name: "Recent chats" })).toBeTruthy();
    const links = within(list).getAllByRole("link");
    expect(links.map(l => l.textContent)).toEqual([
      "Supervisors can't see the queueIn interview",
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
