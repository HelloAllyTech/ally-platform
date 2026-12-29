import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SuggestionsContainer from "../SuggestionsContainer";

describe("SuggestionsContainer", () => {
  it("renders suggestions and the default header", () => {
    render(<SuggestionsContainer suggestions={["one", "two"]} onSelect={vi.fn()} />);
    expect(screen.getByText("Try:")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "one" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "two" })).toBeInTheDocument();
  });

  it("uses a custom title when given", () => {
    render(
      <SuggestionsContainer suggestions={["one"]} onSelect={vi.fn()} suggestionsTitle="Ideas" />,
    );
    expect(screen.getByTestId("suggestions-header")).toHaveTextContent("Ideas");
  });

  it("calls onSelect with the chosen suggestion", () => {
    const onSelect = vi.fn();
    render(<SuggestionsContainer suggestions={["alpha"]} onSelect={onSelect} />);
    fireEvent.click(screen.getByText("alpha"));
    expect(onSelect).toHaveBeenCalledWith("alpha");
  });

  it("lays chips out in a column unless asked for a row, and centres on request", () => {
    const { rerender } = render(
      <SuggestionsContainer suggestions={["a"]} onSelect={vi.fn()} isRow={false} />,
    );
    expect(screen.getByTestId("suggestions-list").className).not.toContain("sm:flex-row");
    rerender(<SuggestionsContainer suggestions={["a"]} onSelect={vi.fn()} isCenter />);
    expect(screen.getByTestId("suggestions-list").className).toContain("sm:flex-row");
    expect(screen.getByTestId("suggestions-container").className).toContain("justify-center");
  });
});
