import React from "react";

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { AdminHub, hubPath, type HubSection } from "../AdminHub";

type Id = "overview" | "courses" | "library";
interface Access {
  courses: boolean;
}

const panel = (name: string) => () => <div>{name}</div>;

const ALL: HubSection<Id, Access>[] = [
  {
    id: "overview",
    label: "Overview",
    purpose: "Start here.",
    allowed: () => true,
    views: [{ id: "main", label: "Overview", Panel: panel("overview panel") }],
  },
  {
    id: "courses",
    label: "Courses",
    purpose: "Build and publish courses.",
    tasks: ["Publish a course"],
    allowed: a => a.courses,
    views: [
      { id: "list", label: "Courses", hint: "Every course.", Panel: panel("courses panel") },
      { id: "copilot", label: "Copilot", hint: "Draft one.", Panel: panel("copilot panel") },
    ],
    note: { text: "Characters live in", linkLabel: "Library", to: { section: "library" } },
  },
  {
    id: "library",
    label: "Library",
    purpose: "What courses are built from.",
    allowed: () => true,
    views: [{ id: "characters", label: "Characters", Panel: panel("characters panel") }],
  },
];

const COPY = {
  title: "Learning",
  subtitle: "Everything for courses.",
  viewsLabel: "Views",
  noAccessTitle: "No access",
  noAccessBody: "Ask an admin.",
};

const Where: React.FC = () => {
  const l = useLocation();
  return <div data-testid="where">{`${l.pathname}${l.search}`}</div>;
};

const renderAt = (path: string, access: Access = { courses: true }, loading = false) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/hub/:section"
          element={
            <AdminHub
              base="/hub"
              copy={COPY}
              sections={ALL.filter(s => s.allowed(access))}
              loading={loading}
              testId="hub"
              testIdPrefix="h"
            />
          }
        />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );

// Section tabs are the tabs outside the views row.
const tabLabels = () =>
  screen
    .getAllByRole("tab")
    .filter(t => !t.closest('[data-testid$="-views-row"]'))
    .map(t => t.textContent?.trim());

describe("AdminHub", () => {
  it("shows only the sections it is given, the home section without an intro", () => {
    renderAt("/hub/overview", { courses: false });
    expect(tabLabels()).toEqual(["Overview", "Library"]);
    expect(screen.getByText("overview panel")).toBeInTheDocument();
    expect(screen.queryByText("Start here.")).not.toBeInTheDocument();
  });

  it("opens a section's first view with its intro, jobs, hint and cross-link", () => {
    renderAt("/hub/courses");
    expect(screen.getByRole("heading", { name: "Courses" })).toBeInTheDocument();
    expect(screen.getByText("Publish a course")).toBeInTheDocument();
    expect(screen.getByText("Every course.")).toBeInTheDocument();
    expect(screen.getByTestId("h-panel-courses-list")).toHaveTextContent("courses panel");
    expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/hub/library");
  });

  it("keeps the view in ?view= and drops it for the first view", async () => {
    renderAt("/hub/courses?view=copilot");
    expect(screen.getByText("copilot panel")).toBeInTheDocument();
    await userEvent.click(
      within(screen.getByTestId("h-views-row")).getByRole("tab", { name: "Courses" }),
    );
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/hub\/courses$/));
  });

  it("sends a link to a section the person can't use to the home section", () => {
    renderAt("/hub/courses", { courses: false });
    expect(screen.getByTestId("where")).toHaveTextContent("/hub/overview");
  });

  it("says plainly when only the home section is left", () => {
    render(
      <MemoryRouter initialEntries={["/hub/overview"]}>
        <Routes>
          <Route
            path="/hub/:section"
            element={
              <AdminHub
                base="/hub"
                copy={COPY}
                sections={ALL.slice(0, 1)}
                loading={false}
                testId="hub"
                testIdPrefix="h"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("hub-no-access")).toHaveTextContent("No access");
  });

  it("shows a skeleton while the grants load", () => {
    renderAt("/hub/overview", { courses: true }, true);
    expect(screen.getByTestId("hub-loading")).toBeInTheDocument();
  });

  it("builds section links", () => {
    expect(hubPath("/hub", "courses")).toBe("/hub/courses");
    expect(hubPath("/hub", "courses", "copilot")).toBe("/hub/courses?view=copilot");
  });
});
