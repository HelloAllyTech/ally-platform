import "@constants";
import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ROUTES, en } from "@constants";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetMyRoadmapBugReportsQuery: () => ({
    data: {
      reports: [
        {
          id: "r1",
          title: "Save does nothing",
          reportedAt: "2026-11-20T10:00:00.000Z",
          status: { key: "received", label: "Received", detail: "Bug Hunter has it." },
        },
      ],
    },
    isLoading: false,
    isError: false,
  }),
}));

import { MoreSheetContent, RoadmapMoreMenu } from "../RoadmapAreaNav";

const Where: React.FC = () => <span data-testid="where">{useLocation().pathname}</span>;

const renderMenu = (role: "idea" | "owner" = "owner") => {
  const store = configureStore({ reducer: { user: () => ({ features: [], permissions: [] }) } });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <RoadmapMoreMenu role={role} />
        <Where />
      </MemoryRouter>
    </Provider>,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: en.roadmapV2Tools.tabs.moreTitle }), {
    key: "Enter",
  });
};

describe("RoadmapMoreMenu", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens Settings from the menu, for a role that has it", () => {
    renderMenu();
    expect(screen.getByText(en.roadmapV2Tools.tabs.agent)).toBeInTheDocument();
    fireEvent.click(screen.getByText(en.roadmapV2Tools.tabs.settings));
    expect(screen.getByTestId("where")).toHaveTextContent(ROUTES.ROADMAP_SETTINGS);
  });

  it("offers neither page to a role without them, on desktop and on a phone", () => {
    renderMenu("idea");
    expect(screen.queryByText(en.roadmapV2Tools.tabs.agent)).not.toBeInTheDocument();
    expect(screen.queryByText(en.roadmapV2Tools.tabs.settings)).not.toBeInTheDocument();
    expect(screen.getByText(en.roadmapV2.newIdea.myBugReports)).toBeInTheDocument();
  });

  it("lists both pages in the phone's sheet for the owner", () => {
    render(
      <MemoryRouter>
        <MoreSheetContent role="owner" onNavigate={() => undefined} />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("opens the reporter's own bug reports with where each one stands (US-12)", () => {
    renderMenu();
    expect(screen.queryByText("Save does nothing")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(en.roadmapV2.newIdea.myBugReports));
    expect(screen.getByText("Save does nothing")).toBeInTheDocument();
    expect(screen.getByText("Received")).toBeInTheDocument();
  });
});
