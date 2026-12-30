import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TabNav, TabStrip, Tabs } from "../index";

const sizes = { scrollWidth: 0, clientWidth: 0, scrollLeft: 0 };
const original = ["scrollWidth", "clientWidth", "scrollLeft"].map(key => [
  key,
  Object.getOwnPropertyDescriptor(Element.prototype, key),
]) as [keyof typeof sizes, PropertyDescriptor | undefined][];

beforeEach(() => {
  for (const [key] of original) {
    Object.defineProperty(Element.prototype, key, {
      configurable: true,
      get: () => sizes[key],
      set: v => {
        sizes[key] = v;
      },
    });
  }
});
afterEach(() => {
  for (const [key, descriptor] of original) {
    if (descriptor) Object.defineProperty(Element.prototype, key, descriptor);
    else delete (Element.prototype as unknown as Record<string, unknown>)[key];
  }
  Object.assign(sizes, { scrollWidth: 0, clientWidth: 0, scrollLeft: 0 });
});

const strip = () => (
  <TabStrip
    label="Sections"
    value="a"
    onValueChange={() => {}}
    items={[
      { value: "a", label: "Users" },
      { value: "b", label: "Ally admins" },
    ]}
  />
);
const mask = (el: HTMLElement) => el.style.maskImage || el.style.webkitMaskImage;

describe("tab rows that scroll sideways", () => {
  it("fade out the clipped end, so a cut label reads as more to scroll to", () => {
    Object.assign(sizes, { scrollWidth: 500, clientWidth: 300, scrollLeft: 0 });
    render(strip());
    expect(mask(screen.getByRole("tablist"))).toContain("transparent");
  });

  it("fade the start too once scrolled, and only the start at the far end", () => {
    Object.assign(sizes, { scrollWidth: 500, clientWidth: 300, scrollLeft: 100 });
    render(strip());
    const list = screen.getByRole("tablist");
    fireEvent.scroll(list);
    expect(mask(list)).toMatch(/transparent, black 24px.*transparent\)/);
    Object.assign(sizes, { scrollLeft: 200 });
    fireEvent.scroll(list);
    expect(mask(list)).toMatch(/transparent, black 24px, black calc\(100% - 24px\), black\)/);
  });

  it("draw no fade when everything fits", () => {
    Object.assign(sizes, { scrollWidth: 300, clientWidth: 300, scrollLeft: 0 });
    render(strip());
    expect(mask(screen.getByRole("tablist"))).toBeFalsy();
  });

  it("apply to TabNav and Tabs as well", () => {
    Object.assign(sizes, { scrollWidth: 500, clientWidth: 300, scrollLeft: 0 });
    const { unmount } = render(
      <TabNav
        label="Pages"
        activeId="a"
        items={[
          { id: "a", label: "One", href: "/a" },
          { id: "b", label: "Two", href: "/b" },
        ]}
      />,
    );
    expect(mask(screen.getByRole("navigation"))).toContain("transparent");
    unmount();
    render(
      <Tabs
        label="Views"
        items={[
          { value: "a", label: "One", content: "A" },
          { value: "b", label: "Two", content: "B" },
        ]}
      />,
    );
    expect(mask(screen.getByRole("tablist"))).toContain("transparent");
  });
});
