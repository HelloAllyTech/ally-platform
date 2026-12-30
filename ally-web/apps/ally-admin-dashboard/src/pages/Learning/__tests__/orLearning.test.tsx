import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import { SIDEBAR_ITEMS } from "@constants";

const h = vi.hoisted(() => ({ visible: [] as string[] }));

vi.mock("@hooks", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUser: () => ({
    filteredNavigationItems: h.visible.map(id => ({ id, label: id, path: `/${id}` })),
  }),
}));

// eslint-disable-next-line import/first
import { OrLearning, learningPlaceFor } from "../OrLearning";

const Where: React.FC = () => {
  const l = useLocation();
  return <div data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</div>;
};

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/learning/:section" element={<div>learning</div>} />
        <Route
          path="*"
          element={
            <OrLearning>
              <div>old page</div>
            </OrLearning>
          }
        />
      </Routes>
      <Where />
    </MemoryRouter>,
  );

describe("learningPlaceFor", () => {
  it("sends each Simulation Studio tab to its view", () => {
    expect(learningPlaceFor("/simulation-studio", "")).toBe("/learning/roleplays?view=roleplays");
    expect(learningPlaceFor("/simulation-studio", "?tab=cases")).toBe(
      "/learning/roleplays?view=cases",
    );
    expect(learningPlaceFor("/simulation-studio", "?tab=courses")).toBe(
      "/learning/courses?view=list",
    );
    expect(learningPlaceFor("/simulation-studio", "?tab=tracks")).toBe(
      "/learning/courses?view=tracks",
    );
    expect(learningPlaceFor("/simulation-studio", "?tab=nonsense")).toBe(
      "/learning/roleplays?view=roleplays",
    );
  });

  it("sends each other old list page to its view", () => {
    expect(learningPlaceFor("/course-copilot", "")).toBe("/learning/courses?view=copilot");
    expect(learningPlaceFor("/manage-events", "")).toBe("/learning/roleplays?view=events");
    expect(learningPlaceFor("/character-library", "")).toBe("/learning/library?view=characters");
    expect(learningPlaceFor("/competencies", "")).toBe("/learning/library?view=competencies");
    expect(learningPlaceFor("/component-library", "")).toBe("/learning/library?view=components");
    expect(learningPlaceFor("/roleplay-session-logs", "")).toBe("/learning/learners?view=logs");
    expect(learningPlaceFor("/debriefs", "")).toBe("/learning/learners?view=debriefs");
    expect(learningPlaceFor("/user-badges", "")).toBe("/learning/learners?view=badges");
  });

  it("keeps the rest of the query and the hash", () => {
    expect(learningPlaceFor("/simulation-studio", "?tab=courses&search=grief", "#top")).toBe(
      "/learning/courses?view=list&search=grief#top",
    );
  });

  it("leaves an old Debriefs tab link to the Debriefs page, which already sends it on", () => {
    expect(learningPlaceFor("/debriefs", "?tab=queue")).toBeNull();
  });

  it("leaves detail pages and anything else where they are", () => {
    expect(learningPlaceFor("/debriefs/run-1", "")).toBeNull();
    expect(learningPlaceFor("/settings", "")).toBeNull();
  });
});

describe("OrLearning", () => {
  beforeEach(() => {
    h.visible = [SIDEBAR_ITEMS.LEARNING, SIDEBAR_ITEMS.EVENTS];
  });

  it("opens the view in Ally Learning for someone who has it", async () => {
    renderAt("/manage-events");
    expect(await screen.findByText("learning")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/learning/roleplays?view=events");
  });

  it("shows the access-check spinner, not an empty page, while Ally Learning loads", async () => {
    renderAt("/manage-events");
    // Before the screen is ready the old URL stays and the content area says it is checking.
    expect(screen.getByTestId("entitlements-loading")).toHaveTextContent("Checking your access");
    expect(screen.getByTestId("where")).toHaveTextContent("/manage-events");
    await screen.findByText("learning");
  });

  it("shows the old page, unchanged, to someone without Ally Learning", () => {
    h.visible = [SIDEBAR_ITEMS.EVENTS];
    renderAt("/manage-events");
    expect(screen.getByText("old page")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/manage-events");
  });
});
