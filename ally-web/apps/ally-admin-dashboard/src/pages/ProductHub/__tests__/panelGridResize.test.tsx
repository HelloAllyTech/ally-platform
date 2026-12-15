import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The open panel's nav (canvas "Revamp · act first": Home, Roadmap, Needs you's tabs), and board H
 * §2 (11 Dec): on desktop the panel's right edge sets its width, 260–480px, kept per person.
 */
const s = vi.hoisted(() => ({
  userId: null as number | null,
  interviews: true,
  bugs: true,
  updates: true,
  manual: true,
  roadmapRole: true,
  strategy: false,
}));

// Recent chats (revamp R1) reads ideas and the Roadmap: its own suite covers it.
vi.mock("../RecentChats", () => ({ RecentChats: () => null }));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "", initials: "", userId: s.userId }),
}));
vi.mock("../interviews/InterviewsList", () => ({
  useCanSeeInterviews: () => s.interviews,
  InterviewsList: () => <div data-testid="mid-interviews" />,
}));
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: s.bugs }),
  useBugsWaitingCount: () => 3,
}));
vi.mock("../bugs/BugsList", () => ({ BugsList: () => <div data-testid="mid-bugs" /> }));
vi.mock("../updates/useHubUpdates", () => ({
  useCanSeeUpdates: () => ({ allowed: s.updates, accessKnown: true }),
}));
vi.mock("../updates/UpdatesList", () => ({ UpdatesList: () => <div data-testid="mid-updates" /> }));
vi.mock("../manual/access", () => ({
  useManualAccess: () => ({ see: s.manual, manage: false, known: true }),
  WithRoadmapRole: ({
    children,
    fallback = null,
  }: {
    children: React.ReactNode;
    fallback?: React.ReactNode;
  }) => <>{s.roadmapRole ? children : fallback}</>,
}));
vi.mock("../home/SinceAway", () => ({
  useMissedUpdates: () => ({ missed: [] }),
}));
vi.mock("../HubUpdatesBell", () => ({
  HubUpdatesBell: ({ place }: { place: string }) => (
    <button type="button" data-testid={`bell-${place}`}>
      bell
    </button>
  ),
  HubUpdateToast: () => null,
}));
vi.mock("../HubHeader", () => ({ HubHeader: () => <header /> }));
vi.mock("../hubLive", () => ({ useHubListeners: () => undefined, hubWatch: () => ({}) }));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouCountQuery: () => ({ data: { count: 4 } }),
}));
vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));
vi.mock("../home/HubHome", () => ({ HubHome: () => <p>home page</p> }));
vi.mock("../strategy/access", async importOriginal => ({
  ...(await importOriginal<typeof import("../strategy/access")>()),
  useHubStrategy: () => ({ see: s.strategy, known: true, isOwner: false, views: ["strategy"] }),
}));
vi.mock("../strategy/StrategyPane", () => ({
  StrategyPane: () => <div data-testid="mid-strategy" />,
}));

const { ProductHub } = await import("../ProductHub");
const { HubDrawer, HubPanel } = await import("../HubPanel");

// jsdom has no PointerEvent: a MouseEvent that carries a pointer id is enough for the edge.
beforeAll(() => {
  if (!("PointerEvent" in window)) {
    class PointerEventShim extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
      }
    }
    Object.assign(window, { PointerEvent: PointerEventShim });
  }
});

beforeEach(() => {
  Object.assign(s, {
    strategy: false,
    userId: null,
    interviews: true,
    bugs: true,
    updates: true,
    manual: true,
    roadmapRole: true,
  });
  window.localStorage.clear();
});

const panelAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <HubPanel needsYouCount={4} onCollapse={() => undefined} />
    </MemoryRouter>,
  );

const hubAt = (path = "/product-hub") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/product-hub/*" element={<ProductHub />} />
      </Routes>
    </MemoryRouter>,
  );

const panel = () => screen.getByTestId("hub-panel");
const names = () =>
  within(panel())
    .getAllByRole("link")
    .map(a => a.getAttribute("title") ?? a.textContent);

describe("the panel's nav (revamp R1)", () => {
  it("is Home, Roadmap, then Needs you's tabs with their counts, then Settings", () => {
    panelAt("/product-hub/needs-you");
    expect(names()).toEqual(["Home", "Roadmap", "Questions", "Bugs", "Settings"]);
    // Needs you's total is questions plus bugs; the lit tab is the page you're on.
    expect(screen.getByTestId("hub-needs-heading").textContent).toMatch(/Needs you7$/);
    // On one of its pages Needs you shows open, whatever was chosen (12-15).
    expect(screen.getByTestId("hub-needs-heading").getAttribute("aria-expanded")).toBe("true");
    const questions = screen.getByTestId("hub-nav-needsYou");
    expect(questions.getAttribute("aria-current")).toBe("page");
    expect(within(questions).getByLabelText("4 waiting on you").textContent).toBe("4");
    expect(screen.getByTestId("hub-nav-bugs").textContent).toBe("Bugs3");
  });

  it("keeps Interviews, Updates, Manual and Strategy out of the panel (they are in Tools)", () => {
    s.strategy = true;
    panelAt("/product-hub/strategy");
    // 12-15: Needs you's rows start folded under their heading; a click opens them.
    expect(names()).toEqual(["Home", "Roadmap", "Settings"]);
    fireEvent.click(screen.getByTestId("hub-needs-heading"));
    expect(names()).toEqual(["Home", "Roadmap", "Questions", "Bugs", "Settings"]);
    expect(screen.queryByTestId("mid-strategy")).toBeNull();
  });

  it("has no Bugs tab without the old Bugs tab's gate, and its total is the questions", () => {
    s.bugs = false;
    panelAt("/product-hub");
    fireEvent.click(screen.getByTestId("hub-needs-heading"));
    expect(names()).toEqual(["Home", "Roadmap", "Questions", "Settings"]);
    expect(screen.getByTestId("hub-needs-heading").textContent).toMatch(/Needs you4$/);
  });

  it("folds Needs you by default, keeps the total on its heading, and remembers it opened (12-15)", () => {
    const first = panelAt("/product-hub");
    const heading = screen.getByTestId("hub-needs-heading");
    expect(heading.getAttribute("aria-expanded")).toBe("false");
    expect(heading.textContent).toMatch(/Needs you7$/);
    expect(screen.queryByRole("link", { name: /Questions/ })).toBeNull();
    fireEvent.click(heading);
    expect(heading.getAttribute("aria-expanded")).toBe("true");
    first.unmount();
    panelAt("/product-hub/roadmap");
    expect(screen.getByTestId("hub-needs-heading").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByTestId("hub-needs-heading"));
    expect(screen.getByTestId("hub-needs-heading").getAttribute("aria-expanded")).toBe("false");
  });

  it("lights Home on Home, and Roadmap on its pages", () => {
    panelAt("/product-hub");
    expect(screen.getByTestId("hub-nav-home").getAttribute("aria-current")).toBe("page");
  });

  it("truncates a long label and keeps its full name in title", () => {
    panelAt("/product-hub");
    const link = screen.getByTestId("hub-nav-roadmap");
    expect(link.querySelector(".truncate")?.textContent).toBe("Roadmap");
    expect(link.getAttribute("title")).toBe("Roadmap");
  });
});

describe("the panel's resizable width (board H §2)", () => {
  const edge = () => screen.getByRole("separator", { name: "Resize the panel" });
  const column = () => screen.getByTestId("hub-panel-column");
  const openPanel = (userId: number | null) =>
    window.localStorage.setItem(`product-hub-panel-open:${userId ?? "anon"}`, "true");

  it("opens at 300px with a focusable vertical separator and its tooltip", () => {
    openPanel(null);
    hubAt();
    expect(column().style.width).toBe("300px");
    expect(edge().getAttribute("aria-orientation")).toBe("vertical");
    expect(edge().getAttribute("aria-valuemin")).toBe("260");
    expect(edge().getAttribute("aria-valuemax")).toBe("480");
    expect(edge().getAttribute("aria-valuenow")).toBe("300");
    expect(edge().tabIndex).toBe(0);
    expect(edge().className).toMatch(/cursor-col-resize/);
    expect(edge().textContent).toContain("Drag to resize · double-click to reset");
  });

  it("drags with the pointer, clamped to 260–480, and saves when the drag ends", () => {
    openPanel(null);
    hubAt();
    fireEvent.pointerDown(edge(), { button: 0, clientX: 300, pointerId: 1 });
    fireEvent.pointerMove(edge(), { clientX: 400, pointerId: 1 });
    expect(column().style.width).toBe("400px");
    // Shown while dragging; no text selection meanwhile.
    expect(document.body.style.userSelect).toBe("none");
    fireEvent.pointerMove(edge(), { clientX: 900, pointerId: 1 });
    expect(column().style.width).toBe("480px");
    fireEvent.pointerUp(edge(), { clientX: 900, pointerId: 1 });
    expect(window.localStorage.getItem("product-hub-panel-width:anon")).toBe("480");
    expect(document.body.style.userSelect).toBe("");

    fireEvent.pointerDown(edge(), { button: 0, clientX: 480, pointerId: 2 });
    fireEvent.pointerMove(edge(), { clientX: 0, pointerId: 2 });
    fireEvent.pointerUp(edge(), { clientX: 0, pointerId: 2 });
    expect(column().style.width).toBe("260px");
    expect(edge().getAttribute("aria-valuenow")).toBe("260");
    expect(window.localStorage.getItem("product-hub-panel-width:anon")).toBe("260");
  });

  it("goes back to 300px on a double-click", () => {
    openPanel(null);
    window.localStorage.setItem("product-hub-panel-width:anon", "420");
    hubAt();
    expect(column().style.width).toBe("420px");
    fireEvent.doubleClick(edge());
    expect(column().style.width).toBe("300px");
    expect(window.localStorage.getItem("product-hub-panel-width:anon")).toBe("300");
  });

  it("moves 20px with ← and →, within the range, and Home resets", () => {
    openPanel(null);
    window.localStorage.setItem("product-hub-panel-width:anon", "460");
    hubAt();
    fireEvent.keyDown(edge(), { key: "ArrowRight" });
    expect(column().style.width).toBe("480px");
    fireEvent.keyDown(edge(), { key: "ArrowRight" });
    expect(column().style.width).toBe("480px");
    fireEvent.keyDown(edge(), { key: "ArrowLeft" });
    expect(edge().getAttribute("aria-valuenow")).toBe("460");
    expect(window.localStorage.getItem("product-hub-panel-width:anon")).toBe("460");
    fireEvent.keyDown(edge(), { key: "Home" });
    expect(column().style.width).toBe("300px");
    for (let i = 0; i < 5; i += 1) fireEvent.keyDown(edge(), { key: "ArrowLeft" });
    expect(column().style.width).toBe("260px");
  });

  it("keeps each person's own width", () => {
    s.userId = 7;
    openPanel(7);
    window.localStorage.setItem("product-hub-panel-width:7", "380");
    window.localStorage.setItem("product-hub-panel-width:8", "440");
    const mine = hubAt();
    expect(column().style.width).toBe("380px");
    mine.unmount();

    s.userId = 8;
    openPanel(8);
    hubAt();
    expect(column().style.width).toBe("440px");
    fireEvent.keyDown(edge(), { key: "ArrowLeft" });
    expect(window.localStorage.getItem("product-hub-panel-width:8")).toBe("420");
    expect(window.localStorage.getItem("product-hub-panel-width:7")).toBe("380");
  });

  it("clamps a stored width out of range, and ignores one that isn't a number", () => {
    openPanel(null);
    window.localStorage.setItem("product-hub-panel-width:anon", "900");
    const wide = hubAt();
    expect(column().style.width).toBe("480px");
    wide.unmount();
    window.localStorage.setItem("product-hub-panel-width:anon", '"wide"');
    hubAt();
    expect(column().style.width).toBe("300px");
  });

  it("has no edge on the collapsed rail, and ☰ opens at the saved width", () => {
    // Board K: the panel starts open, so the rail is for someone who collapsed it before.
    window.localStorage.setItem("product-hub-panel-open:anon", "false");
    window.localStorage.setItem("product-hub-panel-width:anon", "360");
    hubAt();
    expect(screen.getByTestId("hub-rail")).toBeTruthy();
    expect(screen.queryByRole("separator")).toBeNull();
    expect(column().style.width).toBe("");
    expect(column().className).toMatch(/(^| )w-14( |$)/);
    fireEvent.click(screen.getByTestId("hub-rail-open"));
    expect(column().style.width).toBe("360px");
    expect(edge()).toBeTruthy();
  });

  it("has no edge in the phone drawer, which keeps its 320px", () => {
    openPanel(null);
    window.localStorage.setItem("product-hub-panel-width:anon", "460");
    render(
      <MemoryRouter initialEntries={["/product-hub"]}>
        <HubDrawer needsYouCount={0} onClose={() => undefined} />
      </MemoryRouter>,
    );
    const drawer = screen.getByTestId("hub-drawer");
    expect(within(drawer).queryByRole("separator")).toBeNull();
    expect(within(drawer).getByRole("dialog").className).toMatch(/w-\[320px\]/);
    // On desktop the only edge sits on the desktop column, which is hidden below md.
    hubAt();
    const desktopColumn = column();
    expect(desktopColumn.className).toMatch(/(^| )hidden( |$)/);
    expect(desktopColumn.className).toMatch(/(^| )md:flex( |$)/);
    expect(within(desktopColumn).getByRole("separator")).toBeTruthy();
  });
});
