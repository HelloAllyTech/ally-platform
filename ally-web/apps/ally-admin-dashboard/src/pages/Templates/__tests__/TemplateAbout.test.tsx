import "@constants";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { TemplateAbout } from "@types";

import { AboutTemplateButton, hasAbout, TemplateAboutBody } from "../TemplateAbout";

const ABOUT: TemplateAbout = {
  what: "A short neutral note about what it is.",
  who: "Anyone who sets it up.",
  how: "It answers, then asks one question.",
  science: "A neutral sentence about the evidence.",
  evidence: "tested_other_format",
  sources: [
    { title: "First source", url: "https://example.org/one" },
    { title: "Second source", url: "https://example.org/two" },
  ],
  limits: "It does not diagnose.",
  before_live: "Read the documents first.",
};

describe("TemplateAboutBody", () => {
  it("reads in the order a builder decides, and labels the evidence plainly", () => {
    render(<TemplateAboutBody about={ABOUT} documents={[{ title: "Read me" }]} />);
    const headings = screen
      .getAllByRole("heading", { level: 3 })
      .map(h => h.firstChild?.textContent);
    expect(headings).toEqual([
      "What it is",
      "Who it's for",
      "How it works",
      "The science",
      "Sources",
      "What it won't do",
      "Before it goes live",
      "Starter documents it adds",
    ]);
    // The evidence label sits in the science section's header, beside its heading.
    expect(screen.getByText("Tested in another format")).toBeTruthy();
    expect(screen.getByText("It does not diagnose.")).toBeTruthy();
    expect(
      screen.getByText(
        "They become your good bot's own. Fill in the gaps in [brackets] before it goes live.",
      ),
    ).toBeTruthy();
  });

  it("opens each source in a new tab, and says so to screen readers", () => {
    render(<TemplateAboutBody about={ABOUT} />);
    const link = screen.getByRole("link", { name: /First source/ });
    expect(link.getAttribute("href")).toBe("https://example.org/one");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(within(link).getByText("(opens in a new tab)")).toBeTruthy();
  });

  it("leaves out Sources when there are none, and shows only documents when there is no note", () => {
    const { unmount } = render(<TemplateAboutBody about={{ ...ABOUT, sources: [] }} />);
    expect(screen.queryByText("Sources")).toBeNull();
    unmount();

    render(<TemplateAboutBody about={null} documents={[{ title: "Read me" }]} />);
    expect(screen.queryByText("What it is")).toBeNull();
    expect(
      within(screen.getByTestId("template-about-documents")).getByText("Read me"),
    ).toBeTruthy();
  });

  it("each evidence level has its own label", () => {
    const labels = (["tested_as_is", "tested_other_format", "guidance", "practice"] as const).map(
      evidence => {
        const { unmount } = render(<TemplateAboutBody about={{ ...ABOUT, evidence }} />);
        const present = [
          "Tested in this format",
          "Tested in another format",
          "Based on expert guidance",
          "Based on practice, not research",
        ].filter(label => screen.queryByText(label) !== null);
        unmount();
        return present;
      },
    );
    // Exactly one label shows for each level, and each level shows its own.
    expect(labels).toEqual([
      ["Tested in this format"],
      ["Tested in another format"],
      ["Based on expert guidance"],
      ["Based on practice, not research"],
    ]);
  });
});

describe("AboutTemplateButton", () => {
  it("renders nothing for a template with no note and no starter documents", () => {
    expect(hasAbout(null, [])).toBe(false);
    expect(hasAbout(undefined, undefined)).toBe(false);
    const { container } = render(<AboutTemplateButton name="Plain" about={null} documents={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("opens a side panel named for the template, and closes it", () => {
    render(<AboutTemplateButton name="Neutral template" about={ABOUT} testId="about" />);
    fireEvent.click(screen.getByTestId("about"));
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByText("Neutral template")).toBeTruthy();
    expect(within(panel).getByText("A short neutral note about what it is.")).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
