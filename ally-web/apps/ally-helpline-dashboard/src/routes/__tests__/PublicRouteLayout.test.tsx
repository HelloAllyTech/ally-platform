import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

import PublicRouteLayout from "../PublicRouteLayout";

// Mock react-router-dom
const location = vi.hoisted(() => ({ pathname: "/login" }));
vi.mock("react-router-dom", () => ({
  Outlet: () => <div data-testid="outlet">Outlet Content</div>,
  useLocation: () => location,
}));

describe("PublicRouteLayout", () => {
  it("renders without crashing", () => {
    render(<PublicRouteLayout />);
    expect(screen.getByTestId("outlet")).toBeInTheDocument();
  });

  it("renders the Outlet component", () => {
    render(<PublicRouteLayout />);

    const outlet = screen.getByTestId("outlet");
    expect(outlet).toBeInTheDocument();
    expect(outlet).toHaveTextContent("Outlet Content");
  });

  it("has correct structure with div wrapper", () => {
    const { container } = render(<PublicRouteLayout />);

    const wrapperDiv = container.firstChild as HTMLElement;
    expect(wrapperDiv).toBeInTheDocument();
    expect(wrapperDiv?.tagName).toBe("DIV");
  });

  it("renders children through Outlet", () => {
    render(<PublicRouteLayout />);

    // The Outlet should be rendered inside the wrapper div
    const outlet = screen.getByTestId("outlet");
    expect(outlet).toBeInTheDocument();
  });

  it("has minimal styling structure", () => {
    const { container } = render(<PublicRouteLayout />);

    const wrapperDiv = container.firstChild as HTMLElement;
    expect(wrapperDiv).toBeInTheDocument();
    // Should be a simple div without complex styling
    expect(wrapperDiv.className).toBe("");
  });

  it("floats the colour switch on a page with no header of its own", () => {
    location.pathname = "/login";
    render(<PublicRouteLayout />);
    expect(screen.getByTestId("public-color-mode-toggle")).toBeInTheDocument();
  });

  it("leaves the switch to the blog header, so it never sits on the Try Ally button", () => {
    location.pathname = "/blog/some-post";
    render(<PublicRouteLayout />);
    expect(screen.queryByTestId("public-color-mode-toggle")).not.toBeInTheDocument();
    location.pathname = "/login";
  });

  it("keeps the switch in a strip of its own above a page with a toolbar, so it cannot sit on it", () => {
    location.pathname = "/SJT1/edit";
    render(<PublicRouteLayout />);
    const strip = screen.getByTestId("public-color-mode-strip");
    const outlet = screen.getByTestId("outlet");
    expect(strip).toContainElement(screen.getByTestId("public-color-mode-toggle"));
    // In the flow before the page, not floated over it.
    expect(strip.className).not.toMatch(/\b(fixed|absolute)\b/);
    expect(strip.compareDocumentPosition(outlet) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    location.pathname = "/login";
  });

  it("floats the switch only over the full-bleed sign-in picture", () => {
    location.pathname = "/login";
    render(<PublicRouteLayout />);
    expect(screen.queryByTestId("public-color-mode-strip")).not.toBeInTheDocument();
  });

  it("wraps every public page in the one main region, after a skip link", () => {
    location.pathname = "/terms";
    const { container } = render(<PublicRouteLayout />);
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toContainElement(screen.getByTestId("outlet"));
    const skip = screen.getByRole("link", { name: "Skip to main content" });
    expect(skip).toHaveAttribute("href", "#main-content");
    // The skip link comes before the region it skips to.
    expect(skip.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll("main")).toHaveLength(1);
  });

  it("leaves the Handbook's own skip link and main region alone", () => {
    location.pathname = "/book/some-handbook/chapter-1";
    render(<PublicRouteLayout />);
    expect(screen.queryByRole("main")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Skip to main content" })).not.toBeInTheDocument();
  });
});
