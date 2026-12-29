import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Image } from "../index";

describe("Image", () => {
  it("shows the picture, lazy and covering its box by default", () => {
    render(<Image src="/a.png" alt="A cat" />);
    const img = screen.getByAltText("A cat");
    expect(img).toHaveAttribute("src", "/a.png");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img.className).toContain("object-cover");
  });

  it("can contain the picture and round or circle its corners", () => {
    const { rerender } = render(<Image src="/a.png" alt="x" fit="contain" shape="circle" />);
    expect(screen.getByAltText("x").className).toContain("object-contain");
    expect(screen.getByAltText("x").className).toContain("rounded-ds-full");
    rerender(<Image src="/a.png" alt="x" shape="rounded" />);
    expect(screen.getByAltText("x").className).toContain("rounded-ds-control");
  });

  it("shows the fallback text when there is no address", () => {
    render(<Image src="" alt="x" fallbackText="No photo" />);
    expect(screen.getByText("No photo")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("falls back when the file fails to load, and retries a new address", () => {
    const { rerender } = render(<Image src="/bad.png" alt="x" />);
    fireEvent.error(screen.getByAltText("x"));
    expect(screen.getByText("Image not available")).toBeInTheDocument();
    rerender(<Image src="/good.png" alt="x" />);
    expect(screen.getByAltText("x")).toHaveAttribute("src", "/good.png");
  });

  it("passes a test id to whichever it renders", () => {
    const { rerender } = render(<Image src="/a.png" alt="x" data-testid="pic" />);
    expect(screen.getByTestId("pic").tagName).toBe("IMG");
    rerender(<Image src="" data-testid="pic" />);
    expect(screen.getByTestId("pic").tagName).toBe("DIV");
  });
});
