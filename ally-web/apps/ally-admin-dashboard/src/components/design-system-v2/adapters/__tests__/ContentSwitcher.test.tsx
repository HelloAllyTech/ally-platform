import { fireEvent, render, screen } from "@testing-library/react";
import { Switch } from "@ally-ui-mono/ui-shared";
import { describe, expect, it, vi } from "vitest";

import { ContentSwitcher } from "../Controls";

const render3 = (onChange = vi.fn(), extra: Record<string, unknown> = {}) =>
  render(
    <ContentSwitcher selectedIndex={0} onChange={onChange} {...extra}>
      <Switch name="one" text="One" />
      <Switch name="two" text="Two" />
    </ContentSwitcher>,
  );

describe("ContentSwitcher adapter", () => {
  it("draws segmented tabs and reports name, index and text", () => {
    const onChange = vi.fn();
    render3(onChange);
    expect(document.querySelector(".cds--content-switcher")).toBeNull();
    const two = screen.getByRole("tab", { name: "Two" });
    fireEvent.mouseDown(two);
    fireEvent.click(two);
    expect(onChange).toHaveBeenCalledWith({ name: "two", index: 1, text: "Two" });
  });

  it("a switch with its own aria-label keeps the old switcher", () => {
    render(
      <ContentSwitcher selectedIndex={0} onChange={() => undefined}>
        <Switch name="one" text="One" aria-label="First view" />
        <Switch name="two" text="Two" />
      </ContentSwitcher>,
    );
    expect(document.querySelector(".cds--content-switcher")).not.toBeNull();
  });
});
