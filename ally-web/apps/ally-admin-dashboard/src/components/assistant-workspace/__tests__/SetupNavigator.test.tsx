import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SECTION_SCREENS, WORKSPACE_SECTIONS } from "../sections";
import { SetupNavigator, firstNeedingYou, sectionState } from "../SetupNavigator";

const checklist = vi.hoisted(() => ({
  items: [] as { item: string; done: boolean; message: string }[],
}));

// The wired section screens have their own tests; here they are stubs.
vi.mock("../sections/ExactAnswersScreen", () => ({
  ExactAnswersScreen: () => <div data-testid="exact-answers-screen" />,
}));
vi.mock("../sections/GapsScreen", () => ({
  GapsScreen: () => <div data-testid="gaps-screen" />,
}));

vi.mock("@api", () => ({
  useGetGoLiveChecklistQuery: () => ({ data: { items: checklist.items } }),
}));

beforeEach(() => {
  checklist.items = [
    { item: "purpose", done: true, message: "" },
    { item: "human_contact", done: true, message: "" },
    { item: "safety_terms", done: false, message: "Accept" },
  ];
});
afterEach(() => vi.restoreAllMocks());

const nav = (props: Partial<React.ComponentProps<typeof SetupNavigator>> = {}) =>
  render(<SetupNavigator chatbotId="bot" current={null} onSelect={() => undefined} {...props} />);

describe("SetupNavigator (OX1 §1)", () => {
  it("lists the seven sections in the approved order (TEXTS-OX1 N7)", () => {
    nav();
    expect(screen.getAllByRole("button").map(b => b.textContent?.replace(/[✓]/g, ""))).toEqual(
      [
        "Profile",
        "Exact answers",
        "Knowledge",
        "Skills",
        "SafetyNeeds youLocked",
        "Channels",
        "Settings",
      ].map(t => expect.stringContaining(t)),
    );
  });

  it("marks a section that needs you, the done ones, and always locks Safety", () => {
    nav();
    const safety = screen.getByTestId("nav-safety");
    expect(safety.querySelector("[data-testid=nav-needs-you]")).toBeTruthy();
    expect(safety.querySelector("[data-testid=nav-locked]")).toBeTruthy();
    expect(screen.getByTestId("nav-profile").textContent).toContain("Done");
    expect(screen.getByTestId("nav-skills").textContent).toBe("Skills");
  });

  it("opens a section on select and shows which is open", () => {
    const onSelect = vi.fn();
    nav({ onSelect, current: "knowledge" });
    fireEvent.click(screen.getByTestId("nav-exactAnswers"));
    expect(onSelect).toHaveBeenCalledWith("exactAnswers");
    expect(screen.getByTestId("nav-knowledge").getAttribute("aria-current")).toBe("page");
  });

  it("folds to icons and back, keeping each name for screen readers (N11)", () => {
    const onCollapse = vi.fn();
    const { rerender } = nav({ onCollapse });
    fireEvent.click(screen.getByRole("button", { name: "Hide setup" }));
    expect(onCollapse).toHaveBeenCalledWith(true);
    rerender(
      <SetupNavigator
        chatbotId="bot"
        current={null}
        onSelect={() => undefined}
        collapsed
        onCollapse={onCollapse}
      />,
    );
    expect(screen.getByTestId("nav-profile").getAttribute("title")).toBe("Profile");
    expect(screen.getByRole("button", { name: /Profile/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show setup" }));
    expect(onCollapse).toHaveBeenLastCalledWith(false);
  });

  it("has no fold control in the menu or the phone tab", () => {
    nav();
    expect(screen.queryByTestId("nav-fold")).toBeNull();
  });
});

describe("section states and screens", () => {
  it("the first section needing you is where Before you go live opens", () => {
    expect(firstNeedingYou(checklist.items)).toBe("safety");
    expect(firstNeedingYou([{ item: "purpose", done: false }])).toBe("profile");
    expect(firstNeedingYou([])).toBeNull();
    expect(sectionState(WORKSPACE_SECTIONS[3], checklist.items)).toBeNull();
  });

  it("every navigator section has a slot in SECTION_SCREENS, empty until a screen is wired", () => {
    for (const section of WORKSPACE_SECTIONS) {
      expect(section.id in SECTION_SCREENS).toBe(true);
    }
    expect("gaps" in SECTION_SCREENS).toBe(true);
  });
});
