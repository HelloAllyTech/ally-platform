import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import SearchPageHeader from "../SearchPageHeader";

describe("SearchPageHeader", () => {
  it("shows the logo and the default line", () => {
    render(<SearchPageHeader />);
    expect(screen.getByAltText("Ally Logo")).toBeInTheDocument();
    expect(
      screen.getByText("Guidance, safety, and support — whenever you need it."),
    ).toBeInTheDocument();
  });

  it("takes its own line and logo text, and can hide the line on a phone", () => {
    render(
      <SearchPageHeader description="Find help" logoAlt="Logo" showDescriptionInMobile={false} />,
    );
    expect(screen.getByAltText("Logo")).toBeInTheDocument();
    expect(screen.getByText("Find help")).toHaveClass("hidden");
  });
});
