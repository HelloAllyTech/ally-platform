import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TagList } from "../index";

const items = ["Self-harm", "Violence", "Grief", "Abuse"].map(name => ({ id: name, name }));

describe("TagList", () => {
  it("shows the first tags and folds the rest into +N, naming the hidden ones", () => {
    render(<TagList items={items} maxVisible={2} aria-label="Trigger warnings" />);
    const list = screen.getByRole("list", { name: "Trigger warnings" });
    expect(list).toHaveTextContent("Self-harm");
    expect(list).toHaveTextContent("Violence");
    expect(list).not.toHaveTextContent("Grief");
    const more = screen.getByText("+2");
    expect(more).toHaveAttribute("title", "Grief, Abuse");
    expect(more).toHaveAttribute("aria-label", "2 more: Grief, Abuse");
  });
  it("shows no overflow tag when everything fits", () => {
    render(<TagList items={items} maxVisible={20} />);
    expect(screen.queryByText(/^\+\d/)).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });
  it("renders nothing visible for an empty list", () => {
    render(<TagList items={[]} aria-label="Empty" />);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});
