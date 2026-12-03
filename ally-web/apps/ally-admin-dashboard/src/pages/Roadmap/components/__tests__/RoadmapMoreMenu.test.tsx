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

import { RoadmapMoreMenu } from "../RoadmapAreaNav";

const Where: React.FC = () => <span data-testid="where">{useLocation().pathname}</span>;

const renderMenu = () => {
  const store = configureStore({ reducer: { user: () => ({ features: [], permissions: [] }) } });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <RoadmapMoreMenu role="idea" />
        <Where />
      </MemoryRouter>
    </Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: en.roadmapV2Tools.tabs.moreTitle }));
};

describe("RoadmapMoreMenu", () => {
  afterEach(() => vi.restoreAllMocks());

  it("lists User Interviews and Your bug reports, and no longer Core concepts", () => {
    renderMenu();
    expect(screen.getByText(en.nav.items.userInterviews)).toBeInTheDocument();
    expect(screen.getByText(en.roadmapV2.newIdea.myBugReports)).toBeInTheDocument();
    // Core concepts moved to the Product Manual's toolbar (2026-12-03).
    expect(screen.queryByText(en.roadmapV2Tools.concepts.button)).not.toBeInTheDocument();
  });

  it("opens User Interviews from the menu", () => {
    renderMenu();
    fireEvent.click(screen.getByText(en.nav.items.userInterviews));
    expect(screen.getByTestId("where")).toHaveTextContent(ROUTES.USER_INTERVIEWS);
  });

  it("opens the reporter's own bug reports with where each one stands (US-12)", () => {
    renderMenu();
    expect(screen.queryByText("Save does nothing")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(en.roadmapV2.newIdea.myBugReports));
    expect(screen.getByText("Save does nothing")).toBeInTheDocument();
    expect(screen.getByText("Received")).toBeInTheDocument();
  });
});
