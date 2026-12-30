import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LegalPage } from "../LegalPage";

vi.mock("@assets", () => ({ Ally: () => <svg data-testid="ally-logo" /> }));
vi.mock("@components/rich-text-editor/richTextSanitizer", () => ({
  sanitizeHtml: (html: string) => html,
}));

describe("LegalPage landmark", () => {
  it("puts the title and the text in exactly one main", () => {
    render(<LegalPage title="Terms of Service" html="<p>Body</p>" />);
    const mains = screen.getAllByRole("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toContainElement(screen.getByRole("heading", { name: "Terms of Service" }));
    expect(mains[0]).toHaveTextContent("Body");
  });

  it("keeps the main while loading and when nothing is published", () => {
    const { rerender } = render(<LegalPage title="Privacy Policy" isLoading />);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    rerender(<LegalPage title="Privacy Policy" html="" />);
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });
});
