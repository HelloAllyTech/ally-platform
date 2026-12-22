import { fireEvent, render, screen } from "@testing-library/react";
import { Switch } from "@ally-ui-mono/ui-shared";
import { describe, expect, it, vi } from "vitest";

import { ContentSwitcher } from "../Controls";

const toggle = vi.hoisted(() => ({ v2: false }));
vi.mock("@hooks/useDesignSystemV2", () => ({ useDesignSystemV2: () => toggle.v2 }));

const render3 = (onChange = vi.fn(), extra: Record<string, unknown> = {}) =>
  render(
    <ContentSwitcher selectedIndex={0} onChange={onChange} {...extra}>
      <Switch name="one" text="One" />
      <Switch name="two" text="Two" />
    </ContentSwitcher>,
  );

describe("ContentSwitcher adapter", () => {
  it("toggle off: draws the old Carbon switcher", () => {
    toggle.v2 = false;
    render3();
    expect(document.querySelector(".cds--content-switcher")).not.toBeNull();
  });

  it("toggle on: draws segmented tabs and reports name, index and text", () => {
    toggle.v2 = true;
    const onChange = vi.fn();
    render3(onChange);
    expect(document.querySelector(".cds--content-switcher")).toBeNull();
    const two = screen.getByRole("tab", { name: "Two" });
    fireEvent.mouseDown(two);
    fireEvent.click(two);
    expect(onChange).toHaveBeenCalledWith({ name: "two", index: 1, text: "Two" });
  });

  it("toggle on: a switch with its own aria-label keeps the old switcher", () => {
    toggle.v2 = true;
    render(
      <ContentSwitcher selectedIndex={0} onChange={() => undefined}>
        <Switch name="one" text="One" aria-label="First view" />
        <Switch name="two" text="Two" />
      </ContentSwitcher>,
    );
    expect(document.querySelector(".cds--content-switcher")).not.toBeNull();
  });
});
