import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

/**
 * Old Roadmap addresses after its pages were deleted (2026-12-30): a Hub holder lands on the page
 * that replaced it, anyone else reads that it moved, and an idea that stayed behind can be read.
 */
const w = vi.hoisted(() => ({
  features: [] as string[],
  hub: { data: undefined as unknown, isLoading: false },
  item: {
    data: undefined as unknown,
    isLoading: false,
    isError: false,
    error: undefined as unknown,
  },
  session: { data: undefined as unknown, isLoading: false, isError: false },
  posts: { data: undefined as unknown },
}));

vi.mock("@hooks", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUser: () => ({ features: w.features }),
}));
vi.mock("@api/productHubRoadmap", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetHubOpportunityQuery: (_code: string, o?: { skip?: boolean }) =>
    o?.skip ? { data: undefined, isLoading: false } : w.hub,
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapItemQuery: () => ({ ...w.item, refetch: vi.fn() }),
  useGetBuilderSessionQuery: () => w.session,
}));
vi.mock("../../../../api/roadmapV2Flow", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapSessionAnswersQuery: () => w.posts,
}));
vi.mock("../../../ProductUpdates/ProductUpdates", () => ({
  ProductUpdates: () => <p>updates page</p>,
}));

const { OldManualRedirect, OldRoadmapRedirect, ProductUpdatesRoute } =
  await import("../OldRoadmapRoutes");
const { OldIdeaRoute } = await import("../OldIdeaRoute");

const Where: React.FC = () => {
  const l = useLocation();
  return <p data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</p>;
};
const at = (address: string, path: string, element: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path={path} element={element} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
const where = () => screen.getByTestId("where").textContent;

beforeEach(() => {
  w.features = ["product_hub"];
  w.hub = { data: undefined, isLoading: false };
  w.item = { data: undefined, isLoading: false, isError: false, error: undefined };
  w.session = { data: undefined, isLoading: false, isError: false };
  w.posts = { data: undefined };
});

describe("an old Roadmap address", () => {
  it("opens the Hub page that replaced it, keeping the query only where it picks a view", () => {
    const { unmount } = at(
      "/roadmap?view=all",
      "/roadmap",
      <OldRoadmapRedirect to="/product-hub/roadmap" />,
    );
    expect(where()).toBe("/product-hub/roadmap");
    unmount();
    at(
      "/roadmap/suggested?view=tracking#card-1",
      "/roadmap/suggested",
      <OldRoadmapRedirect to="/product-hub/pm-agent" keepQuery />,
    );
    expect(where()).toBe("/product-hub/pm-agent?view=tracking#card-1");
  });

  it("opens the same manual page", () => {
    at("/roadmap/manual/scores", "/roadmap/manual/:slug", <OldManualRedirect />);
    expect(where()).toBe("/product-hub/manual/scores");
  });

  it("says it moved to someone without the Hub", () => {
    w.features = ["product_roadmap"];
    at("/roadmap", "/roadmap", <OldRoadmapRedirect to="/product-hub/roadmap" />);
    expect(screen.getByText(en.roadmapV2Closed.title)).toBeInTheDocument();
  });

  it("keeps Product updates for someone without the Hub", () => {
    w.features = ["product_updates"];
    const { unmount } = at("/product-updates", "/product-updates", <ProductUpdatesRoute />);
    expect(screen.getByText("updates page")).toBeInTheDocument();
    unmount();
    w.features = ["product_updates", "product_hub"];
    at("/product-updates", "/product-updates", <ProductUpdatesRoute />);
    expect(where()).toBe("/product-hub/updates");
  });
});

describe("a link to one old idea", () => {
  const open = (code = "IDEA-0388") =>
    at(`/roadmap/i/${code}`, "/roadmap/i/:code", <OldIdeaRoute />);
  const item = {
    code: "OPP-0388",
    title: "Shorter call notes",
    createdAt: "2026-11-20T10:00:00.000Z",
    author: { id: 7, name: "Asha", role: "owner" },
    people: [],
    summary: { problem: "Notes take too long to write." },
  };

  it("opens its Opportunity in the Hub under the same number", () => {
    w.hub = { data: { code: "OPP-0388" }, isLoading: false };
    open();
    expect(where()).toBe("/product-hub/roadmap/OPP-0388");
  });

  it("shows what it said when it stayed behind, with nothing to change", () => {
    w.item = { ...w.item, data: item };
    open();
    expect(screen.getByRole("heading", { name: "Shorter call notes" })).toBeInTheDocument();
    expect(screen.getByText("Notes take too long to write.")).toBeInTheDocument();
    expect(screen.getByText(en.roadmapV2Closed.oldIdea.readOnly)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("lists its conversation and comments when it had a plan", () => {
    w.item = { ...w.item, data: { ...item, sessionId: "s1" } };
    w.session = {
      ...w.session,
      data: {
        messages: [
          { id: "m1", seq: 1, role: "user", content: "Make it short", createdAt: item.createdAt },
        ],
        repos: [],
      },
    };
    w.posts = {
      data: { comments: [{ id: "c1", text: "Agreed", by: item.author, at: item.createdAt }] },
    };
    open();
    expect(
      screen.getByRole("button", { name: en.roadmapV2Closed.oldIdea.conversation }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: en.roadmapV2Closed.oldIdea.comments(1) }),
    ).toBeInTheDocument();
  });

  it("says so when the number leads nowhere, and offers a retry only for a failed load", () => {
    w.item = { ...w.item, isError: true, error: { status: 404 } };
    const { unmount } = open();
    expect(screen.getByRole("alert")).toHaveTextContent("IDEA-0388");
    expect(screen.queryByRole("button")).toBeNull();
    unmount();
    w.item = { ...w.item, error: { status: 500 } };
    open();
    expect(
      screen.getByRole("button", { name: en.roadmapV2Closed.oldIdea.retry }),
    ).toBeInTheDocument();
  });
});
