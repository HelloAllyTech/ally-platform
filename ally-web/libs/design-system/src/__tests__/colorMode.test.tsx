import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import {
  COLOR_MODE_STORAGE_KEY,
  ColorModeToggle,
  initColorMode,
  setColorMode,
  useColorMode,
} from "../index";

const reset = () => {
  localStorage.clear();
  document.documentElement.className = "";
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.style.colorScheme = "";
};

describe("colour mode", () => {
  beforeEach(reset);

  it("starts light for a first-time visitor, whatever the device prefers", () => {
    initColorMode();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("restores the remembered choice, including the one the admin wrote before", () => {
    localStorage.setItem("ally-admin-color-mode", "dark");
    initColorMode();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("prefers the shared key over an older one", () => {
    localStorage.setItem("ally-admin-color-mode", "dark");
    localStorage.setItem(COLOR_MODE_STORAGE_KEY, "light");
    initColorMode();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("setColorMode flips the page, the native colour scheme and the saved choice", () => {
    act(() => setColorMode("dark"));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe("dark");
  });

  it("the toggle names what a tap will do and switches", () => {
    render(<ColorModeToggle switchToDarkLabel="Go dark" switchToLightLabel="Go light" />);
    const button = screen.getByRole("button", { name: "Go dark" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Go light" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Go light" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("every reader of the hook follows a change", () => {
    const Reader = () => <span data-testid="mode">{useColorMode().mode}</span>;
    render(<Reader />);
    expect(screen.getByTestId("mode")).toHaveTextContent("light");
    act(() => setColorMode("dark"));
    expect(screen.getByTestId("mode")).toHaveTextContent("dark");
  });
});
