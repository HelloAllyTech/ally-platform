import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ features: [] as string[] }));
vi.mock("../../Opportunity/access/useRoadmapAccess", () => ({
  useRoadmapAccess: () => ({ permissions: [], features: s.features }),
}));
vi.mock("../hooks/useCanFileIdeas", () => ({ useCanFileIdeas: () => true }));
vi.mock("../drafts/DraftView", () => ({ DraftView: () => <p>the draft form</p> }));

const look = vi.hoisted(() => ({
  answer: {} as { data?: unknown; isLoading?: boolean },
  calls: [] as unknown[][],
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubOpportunityQuery: (...args: unknown[]) => {
    look.calls.push(args);
    return look.answer;
  },
}));

import { OldIdeaRoute } from "../OldIdeaRoute";
import { RoadmapHomeRoute } from "../RoadmapHomeRoute";
import { RoadmapNewIdeaPage } from "../RoadmapNewIdeaPage";

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/roadmap"
          element={
            <RoadmapHomeRoute>
              <p>the old list</p>
            </RoadmapHomeRoute>
          }
        />
        <Route
          path="/roadmap/new"
          element={
            <RoadmapHomeRoute to="/product-hub">
              <RoadmapNewIdeaPage />
            </RoadmapHomeRoute>
          }
        />
        <Route
          path="/roadmap/i/:code"
          element={
            <OldIdeaRoute>
              <p>the old idea</p>
            </OldIdeaRoute>
          }
        />
        <Route path="/product-hub/roadmap/:code" element={<p>Hub opportunity</p>} />
        <Route path="/product-hub" element={<p>Hub home</p>} />
        <Route path="/product-hub/roadmap" element={<p>Hub roadmap</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("the old Roadmap hands over to the Hub (12-28)", () => {
  beforeEach(() => {
    s.features = ["product_roadmap"];
  });

  it("tells someone without the Hub that it moved, on every closed page (12-30)", () => {
    at("/roadmap");
    at("/roadmap/new");
    expect(screen.getAllByTestId("old-roadmap-closed")).toHaveLength(2);
    expect(screen.queryByText("the old list")).toBeNull();
    expect(screen.queryByText("the draft form")).toBeNull();
  });

  it("sends a Hub holder's list and New idea to the Hub", () => {
    s.features = ["product_roadmap", "product_hub"];
    at("/roadmap");
    expect(screen.getByText("Hub roadmap")).toBeTruthy();
    at("/roadmap/new");
    expect(screen.getByText("Hub home")).toBeTruthy();
  });

  it("sends whoever runs the Hub's Settings there too (12-30)", () => {
    s.features = ["product_roadmap", "product_hub", "product_hub_settings"];
    at("/roadmap");
    expect(screen.getByText("Hub roadmap")).toBeTruthy();
    at("/roadmap/new");
    expect(screen.getByText("Hub home")).toBeTruthy();
  });

  it("opens an old idea's link in the Hub when the Hub has it, by its stored number", () => {
    s.features = ["product_roadmap", "product_hub"];
    look.answer = { data: { code: "OPP-0042" }, isLoading: false };
    at("/roadmap/i/IDEA-0042");
    expect(screen.getByText("Hub opportunity")).toBeTruthy();
    expect(look.calls.at(-1)).toEqual(["OPP-0042", { skip: false }]);
  });

  it("keeps the old page for one the Hub doesn't have, and never asks without the Hub", () => {
    s.features = ["product_roadmap", "product_hub"];
    look.answer = { isLoading: false };
    at("/roadmap/i/OPP-0043");
    expect(screen.getByText("the old idea")).toBeTruthy();
    s.features = ["product_roadmap"];
    at("/roadmap/i/OPP-0044");
    expect(screen.getAllByText("the old idea")).toHaveLength(2);
    expect(look.calls.at(-1)?.[1]).toEqual({ skip: true });
  });
});
