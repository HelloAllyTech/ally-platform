import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import { BotHeader } from "../ui/BotHeader";

import type { SectionId } from "../sections";

const SECTIONS: SectionId[] = ["overview", "build", "checkup", "conversations", "history"];

const show = (over: Partial<React.ComponentProps<typeof BotHeader>> = {}) => {
  const onGo = vi.fn();
  render(
    <MemoryRouter>
      <BotHeader
        name="Sunrise"
        backTo="/assistants"
        backLabel="Manage your bots"
        colour="#123456"
        status={<span>Still learning</span>}
        saving={<span>Changes save as you go</span>}
        sections={SECTIONS}
        current="build"
        onGo={onGo}
        counts={{ unanswered: 0, waiting: 0, unread: 0, live: 0 }}
        {...over}
      />
    </MemoryRouter>,
  );
  return { onGo };
};

describe("BotHeader: one compact header", () => {
  it("holds the way back, the name once, where it stands and the tabs, in one element", () => {
    show();
    const header = screen.getByTestId("bot-header");
    expect(
      within(header).getByRole("link", { name: "Manage your bots" }).getAttribute("href"),
    ).toBe("/assistants");
    // The name is the title; the crumb no longer repeats it.
    expect(within(header).getAllByText("Sunrise")).toHaveLength(1);
    expect(within(header).getByRole("heading", { level: 1, name: "Sunrise" })).toBeTruthy();
    expect(within(header).getByText("Still learning")).toBeTruthy();
    expect(within(header).getByText("Changes save as you go")).toBeTruthy();
    expect(
      [...screen.getByTestId("home-nav").querySelectorAll("button")].map(b => b.textContent),
    ).toEqual(["Home", "Edit", "Test it", "Inbox", "History"]);
  });

  it("marks the open tab and moves on a click", () => {
    const { onGo } = show();
    expect(screen.getByRole("button", { name: "Edit" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "Home" }).getAttribute("aria-current")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(onGo).toHaveBeenCalledWith("history");
  });

  it("hides the tab bar when there is only one section (a Responder)", () => {
    show({ sections: ["conversations"], current: "conversations" });
    expect(screen.getByTestId("home-nav").hasAttribute("hidden")).toBe(true);
  });

  it("puts the counts on the tabs they belong to", () => {
    show({
      sections: ["knowledge", "conversations"],
      current: "knowledge",
      counts: { unanswered: 4, waiting: 0, unread: 3, live: 2 },
    });
    expect(screen.getByRole("button", { name: /What it knows/ }).textContent).toContain("4");
    expect(screen.getByTestId("unread-count").textContent).toBe("3");
    expect(screen.getByRole("img", { name: "2 chatting now" })).toBeTruthy();
    expect(screen.queryByTestId("waiting-count")).toBeNull();
  });

  it("with its actions (the shell), leaves the greeting out and wears the page's accent", () => {
    show({ greeting: "Hi, I'm Sunrise", actions: <span>Try it</span> });
    expect(screen.queryByTestId("assistant-greeting")).toBeNull();
    const face = screen.getByTestId("bot-header").querySelector(".ally-face__avatar");
    expect(face?.classList.contains("ally-face__avatar--accent")).toBe(true);
    expect((face as HTMLElement).style.background).toBe("");
  });

  it("without actions, keeps the greeting and the organisation's colour", () => {
    show({ greeting: "Hi, I'm Sunrise" });
    expect(screen.getByTestId("assistant-greeting")).toBeTruthy();
    const face = screen.getByTestId("bot-header").querySelector(".ally-face__avatar");
    expect(face?.classList.contains("ally-face__avatar--accent")).toBe(false);
  });

  it("shows the waiting count instead of the unread one", () => {
    show({
      sections: ["conversations"],
      current: "conversations",
      counts: { unanswered: 0, waiting: 5, unread: 3, live: 0 },
    });
    expect(screen.getByTestId("waiting-count").textContent).toBe("5");
    expect(screen.queryByTestId("unread-count")).toBeNull();
  });
});
