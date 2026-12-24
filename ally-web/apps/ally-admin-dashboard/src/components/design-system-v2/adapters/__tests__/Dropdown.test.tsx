import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Dropdown } from "../Controls";

const items = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
];

describe("Dropdown adapter", () => {
  it("a short list draws the design-system select", () => {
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

  it("eight or more items keep the old dropdown", () => {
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
