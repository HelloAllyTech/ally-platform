import React from "react";

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import { SIDEBAR_ITEMS } from "@constants";

const h = vi.hoisted(() => ({
  visible: [] as string[],
  loading: false,
  sessions: [] as { status: string; trackStatus?: string }[] | undefined,
}));

vi.mock("@hooks", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUser: () => ({
    filteredNavigationItems: h.visible.map(id => ({ id, label: id, path: `/${id}` })),
    isAuthLoading: h.loading,
    permissions: ["p"],
    features: ["learning_hub"],
  }),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetCourseCopilotSessionsQuery: (_: unknown, o?: { skip?: boolean }) => ({
    data: o?.skip ? undefined : h.sessions,
    isLoading: false,
  }),
}));
vi.mock("../panels/embedded", () => {
  const panel = (name: string) => () => <div>{name}</div>;
  return {
    CoursesPanel: panel("courses panel"),
    CopilotPanel: panel("copilot panel"),
    TracksPanel: panel("tracks panel"),
    RoleplaysPanel: panel("roleplays panel"),
    CasesPanel: panel("cases panel"),
    EventsPanel: panel("events panel"),
    CharactersPanel: panel("characters panel"),
    CompetenciesPanel: panel("competencies panel"),
    ComponentsPanel: panel("components panel"),
    LogsPanel: panel("logs panel"),
    DebriefsPanel: panel("debriefs panel"),
    BadgesPanel: panel("badges panel"),
  };
});

// eslint-disable-next-line import/first
import { Learning } from "../Learning";

const Where: React.FC = () => {
  const l = useLocation();
  return <div data-testid="where">{`${l.pathname}${l.search}`}</div>;
};

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/learning/:section" element={<Learning />} />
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
// The views are a segmented control (role tab) in the views row; no row means no switcher.
const viewLabels = () => {
  const row = screen.queryByTestId("learning-views-row");
  return row
    ? within(row)
        .queryAllByRole("tab")
        .map(v => v.textContent?.trim())
    : [];
};

const I = SIDEBAR_ITEMS;
const ALL = [
  I.SIMULATION_STUDIO,
  I.COURSE_COPILOT,
  I.EVENTS,
  I.CHARACTER_LIBRARY,
  I.COMPETENCIES,
  I.COMPONENT_LIBRARY,
  I.ROLEPLAY_SESSION_LOGS,
  I.DEBRIEFS,
  I.USER_BADGES,
];

describe("Learning", () => {
  beforeEach(() => {
    h.visible = ALL;
    h.loading = false;
    h.sessions = [];
  });

  it("shows all five sections to someone who can open every learning screen", async () => {
    renderAt("/learning/overview");
    expect(await screen.findByTestId("learning")).toBeInTheDocument();
    expect(tabLabels()).toEqual(["Overview", "Courses", "Roleplays", "Library", "Learners"]);
  });

  it("shows a section only with the views whose screens the person can open", async () => {
    h.visible = [I.COMPETENCIES, I.CHARACTER_LIBRARY];
    renderAt("/learning/library?view=competencies");
    await screen.findByText("competencies panel");
    expect(tabLabels()).toEqual(["Overview", "Library"]);
    expect(viewLabels()).toEqual(["Characters", "Competencies"]);
  });

  it("opens Course Copilot inside Courses without the studio when that is all they hold", async () => {
    h.visible = [I.COURSE_COPILOT];
    renderAt("/learning/courses");
    expect(await screen.findByText("copilot panel")).toBeInTheDocument();
    // One view left: no switcher.
    expect(viewLabels()).toEqual([]);
  });

  it("sends a link to a section the person can't use to Overview", async () => {
    h.visible = [I.COMPETENCIES];
    renderAt("/learning/learners");
    expect(await screen.findByTestId("where")).toHaveTextContent("/learning/overview");
  });

  it("says plainly when none of the learning screens is open to them", () => {
    h.visible = [I.SETTINGS];
    renderAt("/learning/overview");
    expect(screen.getByTestId("learning-no-access")).toBeInTheDocument();
  });

  it("offers only the shortcuts that lead somewhere the person can open", async () => {
    h.visible = [I.COMPETENCIES];
    renderAt("/learning/overview");
    await screen.findByTestId("learning-overview");
    expect(screen.getByTestId("learning-task-competency")).toHaveAttribute(
      "href",
      "/learning/library?view=competencies",
    );
    expect(screen.queryByTestId("learning-task-copilot")).not.toBeInTheDocument();
    // No Course Copilot, no cards read from it.
    expect(screen.queryByTestId("learning-card-failed")).not.toBeInTheDocument();
  });

  it("counts what Course Copilot is waiting on", async () => {
    h.sessions = [
      { status: "AWAITING_BLUEPRINT" },
      { status: "BUILD_FAILED" },
      { status: "BUILD_FAILED" },
      { status: "EDITING", trackStatus: "DRAFT" },
      { status: "EDITING", trackStatus: "ACTIVE" },
    ];
    renderAt("/learning/overview");
    expect(await screen.findByTestId("learning-card-blueprints")).toHaveTextContent(
      "1 course blueprint waiting for approval",
    );
    expect(screen.getByTestId("learning-card-failed")).toHaveTextContent("2 course builds failed");
    expect(screen.getByTestId("learning-card-drafts")).toHaveTextContent(
      "1 built course not published yet",
    );
    // A card is a button: a click moves inside the app.
    await userEvent.click(screen.getByTestId("learning-card-failed"));
    await waitFor(() =>
      expect(screen.getByTestId("where")).toHaveTextContent("/learning/courses?view=copilot"),
    );
  });

  it("shows a skeleton while the grants load", () => {
    h.loading = true;
    renderAt("/learning/overview");
    expect(screen.getByTestId("learning-loading")).toBeInTheDocument();
  });
});
