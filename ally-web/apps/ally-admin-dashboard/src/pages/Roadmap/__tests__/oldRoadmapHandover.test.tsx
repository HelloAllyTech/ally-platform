import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ features: [] as string[] }));
vi.mock("../hooks/useRoadmapAccess", () => ({
  useRoadmapAccess: () => ({ permissions: [], features: s.features }),
}));
vi.mock("../hooks/useCanFileIdeas", () => ({ useCanFileIdeas: () => true }));
vi.mock("../drafts/DraftView", () => ({ DraftView: () => <p>the draft form</p> }));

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
        <Route path="/roadmap/new" element={<RoadmapNewIdeaPage />} />
        <Route path="/product-hub" element={<p>Hub home</p>} />
        <Route path="/product-hub/roadmap" element={<p>Hub roadmap</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("the old Roadmap hands over to the Hub (12-28)", () => {
  beforeEach(() => {
    s.features = ["product_roadmap"];
  });

  it("changes nothing for someone without the Hub", () => {
    at("/roadmap");
    expect(screen.getByText("the old list")).toBeTruthy();
    at("/roadmap/new");
    expect(screen.getByText("the draft form")).toBeTruthy();
  });

  it("sends a Hub holder's list and New idea to the Hub", () => {
    s.features = ["product_roadmap", "product_hub"];
    at("/roadmap");
    expect(screen.getByText("Hub roadmap")).toBeTruthy();
    at("/roadmap/new");
    expect(screen.getByText("Hub home")).toBeTruthy();
  });

  it("keeps the list, not New idea, for whoever runs the Hub's Settings", () => {
    s.features = ["product_roadmap", "product_hub", "product_hub_settings"];
    at("/roadmap");
    expect(screen.getByText("the old list")).toBeTruthy();
    at("/roadmap/new");
    expect(screen.getByText("Hub home")).toBeTruthy();
  });
});
