import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RichText } from "../index";

describe("RichText", () => {
  it("draws nothing for empty content", () => {
    const { container, rerender } = render(<RichText content="" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RichText content="   " />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RichText content={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("wraps plain text in a paragraph", () => {
    render(<RichText content="Just words" />);
    expect(screen.getByText("Just words").tagName).toBe("P");
  });

  it("keeps allowed formatting and strips scripts, handlers and unknown tags", () => {
    const { container } = render(
      <RichText
        content={
          '<h2>Title</h2><p><strong>bold</strong> <em onclick="x()">it</em></p><script>alert(1)</script><a href="https://x.test">link</a>'
        }
      />,
    );
    expect(container.querySelector("h2")).toHaveTextContent("Title");
    expect(container.querySelector("strong")).toHaveTextContent("bold");
    expect(container.querySelector("em")?.getAttribute("onclick")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container).toHaveTextContent("link");
  });

  it("lets images through only when asked", () => {
    const html = '<p>x</p><img src="https://example.com/a.png" alt="A" onerror="x()">';
    const { container, rerender } = render(<RichText content={html} />);
    expect(container.querySelector("img")).toBeNull();
    rerender(<RichText content={html} allowImages />);
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://example.com/a.png");
    expect(img?.getAttribute("onerror")).toBeNull();
  });

  it("sets the text by variant, tone and size", () => {
    const { rerender } = render(<RichText content="a" />);
    const el = () => screen.getByTestId("rich-text-renderer");
    const has = (cls: string) => el().className.split(" ").includes(cls);
    expect(has("text-ds-ink")).toBe(true);
    expect(has("text-sm")).toBe(true);
    rerender(<RichText content="a" variant="prompt" />);
    expect(el().className).toContain("!font-semibold");
    rerender(<RichText content="a" tone="immersive" size="inherit" />);
    expect(el().className).toContain("!text-ds-immersive-ink");
    expect(has("text-sm")).toBe(false);
    rerender(<RichText content="a" size="responsive" tone="inherit" />);
    expect(el().className).toContain("sm:text-base");
    expect(has("text-ds-ink")).toBe(false);
    rerender(<RichText content="a" variant="article" />);
    expect(has("text-sm")).toBe(false);
  });
});
