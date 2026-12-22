import { fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import { TabNav } from "../index";

const items = [
  { id: "home", label: "Home", href: "/home" },
  { id: "needs", label: "Needs you", href: "/needs", badge: <span>3</span> },
];

describe("TabNav", () => {
  it("marks the active link and lets the router handle a plain click", () => {
    const onNavigate = vi.fn();
    render(
      <TabNav
        label="Sections"
        items={items}
        endItems={[{ id: "set", label: "Settings", href: "/set" }]}
        activeId="home"
        onNavigate={onNavigate}
      />,
    );
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Settings" })).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("link", { name: /Needs you/ }));
    expect(onNavigate).toHaveBeenCalledWith(items[1], expect.anything());
  });

  it("leaves a modified click to the browser", () => {
    const onNavigate = vi.fn();
    render(<TabNav label="Sections" items={items} activeId="home" onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole("link", { name: "Home" }), { ctrlKey: true });
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<TabNav label="Sections" items={items} activeId="home" />);
    const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(r.violations).toEqual([]);
  });
});
