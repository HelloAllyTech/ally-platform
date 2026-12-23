import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hook = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../home/SinceAway", () => ({
  useMissedUpdates: () => hook.value,
  quotedTitle: () => "A title",
  updateTarget: () => "/product-hub/ideas/1",
}));

const { HomeUpdates } = await import("../home/HomeUpdates");

const update = { id: "u1", text: "It became an Opportunity", createdAt: "2026-12-23T00:00:00Z" };
const show = () =>
  render(
    <MemoryRouter>
      <HomeUpdates />
    </MemoryRouter>,
  );

describe("Home: unread updates (12-23, moved from Settings › Notifications)", () => {
  const markOne = vi.fn();
  const markAll = vi.fn(() => Promise.resolve(true));
  beforeEach(() => {
    vi.clearAllMocks();
    hook.value = { missed: [update], updates: [update], markOne, markAll, marking: false };
  });

  it("lists what you missed, and marks one or all read", () => {
    show();
    expect(screen.getByRole("heading").textContent).toBe("Updates · 1 you missed");
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    expect(markOne).toHaveBeenCalledWith("u1");
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    expect(markAll).toHaveBeenCalled();
  });

  it("says when there is nothing new, but only once it has read them", () => {
    hook.value = { ...hook.value, missed: [] };
    const view = show();
    expect(screen.getByTestId("hub-home-updates-none")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark all read" })).toBeNull();
    view.unmount();
    hook.value = { ...hook.value, updates: undefined };
    show();
    expect(screen.queryByTestId("hub-home-updates")).toBeNull();
  });
});
