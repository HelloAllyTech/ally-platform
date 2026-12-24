import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Tabs } from "../adapters/Tabs";

vi.mock("@ally-ui-mono/ui-shared", () => ({
  Tabs: () => <div data-testid="old-tabs" />,
}));

const items = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
];

describe("helpline Tabs adapter", () => {
  it("draws library tabs and reports a change", () => {
    const onChange = vi.fn();
    render(
      <Tabs items={items} activeId="a" onChange={onChange} className="px-4" showCount={false} />,
    );
    expect(screen.queryByTestId("old-tabs")).toBeNull();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Beta" }));
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it.each([
    ["counts", { items: [{ id: "a", label: "A", count: 2 }], activeId: "a" }],
    ["layout classes", { items, activeId: "a", className: "sticky top-0" }],
    ["custom styles", { items, activeId: "a", tabStyles: { color: "red" } }],
    ["unknown active tab", { items, activeId: "zzz" }],
  ])("keeps the old tabs for %s", (_n, extra) => {
    render(<Tabs onChange={() => {}} {...(extra as object)} />);
    expect(screen.getByTestId("old-tabs")).toBeTruthy();
  });
});
