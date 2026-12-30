import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { FeatureToggleKey, en } from "@constants";

import { oldRoadmapTakeover } from "@utils";

// These cover the cut-over, when the old Roadmap hands these pages to the Hub (hubTakeover.ts).
beforeAll(() => {
  oldRoadmapTakeover.on = true;
});
afterAll(() => {
  oldRoadmapTakeover.on = false;
});

/**
 * The phone's bottom bar (chunk 10l): Bugs moved into the Product Hub for its holders, so their
 * bar drops the link; everyone else keeps it exactly as before.
 */
const s = vi.hoisted(() => ({ features: [] as string[] }));

vi.mock("../access/useRoadmapAccess", () => ({
  useRoadmapAccess: () => ({ permissions: [], features: s.features }),
}));
vi.mock("../access/useRoadmapNeedsYou", () => ({ useRoadmapNeedsYou: () => ({ count: 0 }) }));
vi.mock("../access/RoadmapGate", () => ({ useRoadmapRole: () => ({ role: "viewer" }) }));
vi.mock("@components/idea-capture/IdeaCapture", () => ({ IdeaCaptureLauncher: () => null }));
vi.mock("../../Builder/roadmap/components/RoadmapAreaNav", () => ({
  MoreSheetContent: () => null,
}));

const { RoadmapBottomBar } = await import("../../Builder/roadmap/components/RoadmapBottomBar");

const bugs = () => screen.queryByRole("link", { name: en.roadmapV2.mobile.bugs });
const renderBar = () =>
  render(
    <MemoryRouter>
      <RoadmapBottomBar hidden={false} />
    </MemoryRouter>,
  );

beforeEach(() => {
  s.features = [FeatureToggleKey.PRODUCT_ROADMAP];
});

describe("the phone bar's Bugs", () => {
  it("is there without the Product Hub toggle", () => {
    renderBar();
    expect(bugs()).toBeTruthy();
  });

  it("is gone for Product Hub holders", () => {
    s.features = [FeatureToggleKey.PRODUCT_ROADMAP, FeatureToggleKey.PRODUCT_HUB];
    renderBar();
    expect(bugs()).toBeNull();
  });
});
