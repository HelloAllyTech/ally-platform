import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WorkspacePanes } from "../WorkspacePanes";

const media = { matches: true, listeners: new Set<() => void>() };
const setWide = (matches: boolean) => {
  media.matches = matches;
  act(() => media.listeners.forEach(fn => fn()));
};

beforeEach(() => {
  media.matches = true;
  media.listeners.clear();
  window.localStorage.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      get matches() {
        return media.matches;
      },
      addEventListener: (_: string, fn: () => void) => media.listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => media.listeners.delete(fn),
    })),
  );
});
afterEach(() => vi.unstubAllGlobals());

const panes = [
  { id: "form", label: "Form", content: <input aria-label="greeting" /> },
  { id: "copilot", label: "Copilot", content: <textarea aria-label="message" /> },
  { id: "test", label: "Test", content: <p>test pane</p> },
];

const show = (open = ["form", "copilot", "test"], strip?: React.ReactNode) =>
  render(
    <WorkspacePanes
      panes={panes}
      open={open}
      tabOrder={["copilot", "test", "form"]}
      storageKey="ws-test"
      label="Workspace"
      strip={strip}
    />,
  );

describe("WorkspacePanes, 1280px and wider", () => {
  it("shows the open panes as named regions with a divider between each pair", () => {
    show();
    expect(screen.getAllByRole("region").map(r => r.getAttribute("aria-label"))).toEqual([
      "Form",
      "Copilot",
      "Test",
    ]);
    const dividers = screen.getAllByRole("separator");
    expect(dividers).toHaveLength(2);
    expect(dividers[0].getAttribute("aria-label")).toBe("Resize Form and Copilot");
    expect(dividers[0].getAttribute("aria-valuetext")).toBe("Form 33%");
  });

  it("keeps a closed pane mounted but hidden, and shows the strip in its place", () => {
    show(["copilot", "test"], <button type="button">Open form</button>);
    expect(screen.queryByRole("region", { name: "Form" })).toBeNull();
    expect(screen.getByLabelText("greeting", { selector: "input" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open form" })).toBeTruthy();
    expect(screen.getAllByRole("separator")).toHaveLength(1);
  });

  it("resizes with the keyboard, never below 20%, and remembers it", () => {
    show(["copilot", "test"]);
    const divider = screen.getByRole("separator");
    expect(divider.getAttribute("aria-valuenow")).toBe("50");
    fireEvent.keyDown(divider, { key: "ArrowRight", shiftKey: true });
    expect(divider.getAttribute("aria-valuenow")).toBe("60");
    fireEvent.keyDown(divider, { key: "End" });
    expect(divider.getAttribute("aria-valuenow")).toBe("80");
    fireEvent.keyDown(divider, { key: "Home" });
    expect(divider.getAttribute("aria-valuenow")).toBe("20");
    expect(window.localStorage.getItem("ws-test")).toBeTruthy();
  });
});

describe("WorkspacePanes below 1280px", () => {
  it("makes every pane a tab, copilot first, closed panes included", () => {
    media.matches = false;
    show(["copilot", "test"]);
    expect(screen.getAllByRole("tab").map(t => t.textContent)).toEqual(["Copilot", "Test", "Form"]);
    expect(screen.getByRole("tabpanel", { name: "Copilot" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Form" }));
    expect(screen.getByRole("tabpanel", { name: "Form" })).toBeTruthy();
    expect(screen.queryByRole("separator")).toBeNull();
  });
});

describe("WorkspacePanes across 1280px (accessibility spike S1)", () => {
  it("never remounts a pane: typed text and focus survive a zoom past the line and back", () => {
    show();
    const box = screen.getByLabelText("message") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "make it warmer" } });
    box.focus();
    setWide(false);
    expect(screen.getByLabelText("message")).toBe(box);
    expect(box.value).toBe("make it warmer");
    expect(document.activeElement).toBe(box);
    setWide(true);
    expect(screen.getByLabelText("message")).toBe(box);
    expect(document.activeElement).toBe(box);
  });
});
