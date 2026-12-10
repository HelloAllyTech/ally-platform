import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SECTION_SCREENS, WORKSPACE_SECTIONS, screenIdOf, workspaceSection } from "../sections";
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

describe("SetupNavigator (OX1 §1, Good Bots phase 2)", () => {
  it("lists the form's eight groups in catalogue order, with Exact answers under Knowledge", () => {
    nav();
    expect(screen.getAllByRole("button").map(b => b.textContent?.replace(/[✓]/g, ""))).toEqual(
      [
        "About the bot",
        "Knowledge",
        "Exact answers",
        "Answers",
        "Conversations",
        "Actions",
        "Safety and privacyNeeds youLocked",
        "Channels",
        "Running it",
      ].map(t => expect.stringContaining(t)),
    );
    expect(screen.getByTestId("nav-exactAnswers").className).toContain("ally-ws-nav__item--within");
  });

  it("names the groups as the settings carry them, and leaves out a group with nothing to show", () => {
    nav({
      groups: [{ id: "about", label: "Who it is", question: "Who?" }],
      hidden: ["conversations"],
    });
    expect(screen.getByTestId("nav-about").textContent).toContain("Who it is");
    // A group the settings didn't name keeps its own copy.
    expect(screen.getByTestId("nav-answers").textContent).toContain("Answers");
    expect(screen.queryByTestId("nav-conversations")).toBeNull();
  });

  it("marks a section that needs you, the done ones, and always locks Safety and privacy", () => {
    nav();
    const safety = screen.getByTestId("nav-safety_privacy");
    expect(safety.querySelector("[data-testid=nav-needs-you]")).toBeTruthy();
    expect(safety.querySelector("[data-testid=nav-locked]")).toBeTruthy();
    // What it is for is in Answers; how people reach a person is in Actions.
    expect(screen.getByTestId("nav-answers").textContent).toContain("Done");
    expect(screen.getByTestId("nav-actions").textContent).toContain("Done");
    expect(screen.getByTestId("nav-conversations").textContent).toBe("Conversations");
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
    expect(screen.getByTestId("nav-about").getAttribute("title")).toBe("About the bot");
    expect(screen.getByRole("button", { name: /About the bot/ })).toBeTruthy();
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
    expect(firstNeedingYou(checklist.items)).toBe("safety_privacy");
    expect(firstNeedingYou([{ item: "purpose", done: false }])).toBe("answers");
    expect(firstNeedingYou([{ item: "human_contact", done: false }])).toBe("actions");
    expect(firstNeedingYou([])).toBeNull();
    expect(sectionState(workspaceSection("conversations")!, checklist.items)).toBeNull();
  });

  it("opens an older section or group name on the group that now holds it", () => {
    expect(screenIdOf("profile")).toBe("about");
    expect(screenIdOf("skills")).toBe("answers");
    expect(screenIdOf("safety")).toBe("safety_privacy");
    expect(screenIdOf("settings")).toBe("running");
    expect(screenIdOf("personality")).toBe("about");
    expect(screenIdOf("answering")).toBe("answers");
    expect(screenIdOf("knowledge")).toBe("knowledge");
    expect(screenIdOf("channels")).toBe("channels");
    expect(screenIdOf("exactAnswers")).toBe("exactAnswers");
    expect(screenIdOf("gaps")).toBe("gaps");
    expect(screenIdOf("nowhere")).toBeNull();
  });

  it("every navigator section has a slot in SECTION_SCREENS, empty until a screen is wired", () => {
    for (const section of WORKSPACE_SECTIONS) {
      expect(section.id in SECTION_SCREENS).toBe(true);
    }
    expect("gaps" in SECTION_SCREENS).toBe(true);
  });
});
