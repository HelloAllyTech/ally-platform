import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ExpandableCard, SearchField } from "../index";

describe("SearchField", () => {
  it("submits what was typed and clears it", async () => {
    const onSearch = vi.fn();
    render(<SearchField onSearch={onSearch} placeholder="Search here" initialValue="hi" />);
    const input = screen.getByRole("combobox", { name: "Search here" });
    expect(input).toHaveValue("hi");
    await userEvent.clear(input);
    await userEvent.type(input, "hello{enter}");
    expect(onSearch).toHaveBeenCalledWith("hello");
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input).toHaveValue("");
  });
  it("offers matching suggestions on focus and searches the picked one", async () => {
    const onSearch = vi.fn();
    render(
      <SearchField
        onSearch={onSearch}
        placeholder="Search here"
        suggestions={["Safety plan", "Self-care", "Violence"]}
      />,
    );
    await userEvent.type(screen.getByRole("combobox"), "s");
    const list = screen.getByRole("listbox");
    expect(list).toHaveTextContent("Safety plan");
    expect(list).not.toHaveTextContent("Violence");
    fireEvent.mouseDown(screen.getByRole("option", { name: /Self-care/ }));
    expect(onSearch).toHaveBeenCalledWith("Self-care");
  });
  it("takes at most maxLength characters", async () => {
    render(<SearchField onSearch={() => undefined} placeholder="Search here" maxLength={5} />);
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "abcdefgh");
    expect(input).toHaveValue("abcde");
  });
});

describe("ExpandableCard", () => {
  const base = {
    title: "Safety planning",
    description: "Line 1\nLine 2",
    category: "guidelines",
    tags: ["crisis", "risk"],
  };
  it("shows the category, tags, title and description", () => {
    render(<ExpandableCard {...base} expanded={false} onExpandedChange={() => undefined} />);
    expect(screen.getByText("guidelines")).toBeInTheDocument();
    expect(screen.getByText("crisis")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Safety planning" })).toBeInTheDocument();
    expect(screen.getByText(/Line 1/)).toBeInTheDocument();
  });
  it("toggles when the card is clicked, and shows View less while expanded", async () => {
    const onExpandedChange = vi.fn();
    const { rerender } = render(
      <ExpandableCard {...base} expanded={false} onExpandedChange={onExpandedChange} />,
    );
    await userEvent.click(screen.getByText("Safety planning"));
    expect(onExpandedChange).toHaveBeenCalledWith(true);
    rerender(
      <ExpandableCard {...base} expanded onExpandedChange={onExpandedChange} lessLabel="Less" />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Less" }));
    expect(onExpandedChange).toHaveBeenLastCalledWith(false);
  });
});
