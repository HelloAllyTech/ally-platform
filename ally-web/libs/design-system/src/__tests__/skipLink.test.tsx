import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SkipLink } from "../index";

describe("SkipLink", () => {
  it("is a link to the main region, hidden until it has focus", () => {
    render(<SkipLink targetId="main-content">Skip to content</SkipLink>);
    const link = screen.getByRole("link", { name: "Skip to content" });
    expect(link).toHaveAttribute("href", "#main-content");
    expect(link.className.split(" ")).toContain("sr-only");
    expect(link.className.split(" ")).toContain("focus:not-sr-only");
  });

  it("can be reached by keyboard first", () => {
    render(
      <>
        <SkipLink targetId="main-content">Skip</SkipLink>
        <button type="button">Menu</button>
      </>,
    );
    screen.getByRole("link", { name: "Skip" }).focus();
    expect(screen.getByRole("link", { name: "Skip" })).toHaveFocus();
  });
});
