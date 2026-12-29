import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { LegalPage } from "../LegalPage";

vi.mock("@assets", () => ({ Ally: () => <svg data-testid="ally-logo" /> }));
vi.mock("@constants", () => ({ ROUTES: { BLOG: "/blog" } }));
vi.mock("@utils", () => ({ sanitizeHtml: (html: string) => html }));

const renderPage = (html?: string) =>
  render(
    <MemoryRouter>
      <LegalPage title="Terms" html={html} />
    </MemoryRouter>,
  );

describe("LegalPage", () => {
  it("sits on the one paper token, not its own white", () => {
    const { container } = renderPage("<p>Body</p>");
    const root = container.firstChild as HTMLElement;
    expect(root.className).toContain("bg-ds-paper");
    expect(root.className).not.toContain("bg-white");
  });

  it("links back to the app and the blog", () => {
    renderPage("<p>Body</p>");
    expect(screen.getByTestId("legal-back-to-app")).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Blog" })).toHaveAttribute("href", "/blog");
  });

  it("says plainly that nothing is published, in a readable token colour", () => {
    renderPage("");
    const note = screen.getByTestId("legal-unpublished");
    expect(note).toHaveTextContent("This content has not been published yet.");
    expect(note.className).toContain("text-ds-ink-2");
  });
});
