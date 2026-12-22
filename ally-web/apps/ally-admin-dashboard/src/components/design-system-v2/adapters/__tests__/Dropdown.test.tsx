import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Dropdown } from "../Controls";

const toggle = vi.hoisted(() => ({ v2: false }));
vi.mock("@hooks/useDesignSystemV2", () => ({ useDesignSystemV2: () => toggle.v2 }));

const items = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
];

describe("Dropdown adapter", () => {
  it("toggle off: draws the old Carbon dropdown", () => {
    toggle.v2 = false;
    render(
      <Dropdown
        id="d"
        titleText="Pick one"
        label="Choose"
        items={items}
        itemToString={i => i?.label ?? ""}
        selectedItem={items[0]}
        onChange={() => undefined}
      />,
    );
    expect(document.querySelector(".cds--dropdown")).not.toBeNull();
  });

  it("toggle on: a short list draws the design-system select", () => {
    toggle.v2 = true;
    render(
      <Dropdown
        id="d"
        titleText="Pick one"
        label="Choose"
        items={items}
        itemToString={i => i?.label ?? ""}
        selectedItem={items[0]}
        onChange={() => undefined}
      />,
    );
    expect(document.querySelector(".cds--dropdown")).toBeNull();
    expect(screen.getByRole("combobox")).toHaveTextContent("Alpha");
  });

  it("toggle on: eight or more items keep the old dropdown", () => {
    toggle.v2 = true;
    const many = Array.from({ length: 8 }, (_, i) => ({ id: String(i), label: `Item ${i}` }));
    render(
      <Dropdown
        id="d"
        titleText="Pick one"
        label="Choose"
        items={many}
        itemToString={i => i?.label ?? ""}
        selectedItem={many[0]}
        onChange={() => undefined}
      />,
    );
    expect(document.querySelector(".cds--dropdown")).not.toBeNull();
  });
});
