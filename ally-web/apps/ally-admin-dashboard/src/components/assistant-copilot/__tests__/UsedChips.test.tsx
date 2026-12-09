import React from "react";

import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { en } from "@constants";

// eslint-disable-next-line import/first
import { UsedChips, chipsFor, improveRequestFor, shortAddress } from "../UsedChips";

const U = en.assistantCopilot.used;

const renderChips = (used: Parameters<typeof chipsFor>[0]) =>
  render(
    <MemoryRouter>
      <UsedChips used={used} />
    </MemoryRouter>,
  );

describe("Used chips (OX1 §5)", () => {
  it("names each thing the reply used, with TEXTS-OX1 wording", () => {
    const labels = chipsFor([
      { kind: "exact_answer", id: "e1", question: "What are your fees?" },
      { kind: "page", title: "Timings", url: "https://www.example.org/timings/" },
      { kind: "document", title: "Fees.pdf", documentId: "d1" },
      { kind: "list", key: "slots", name: "Appointments", wrote: true },
      { kind: "list", key: "menu", name: "Menu", wrote: false },
      { kind: "handover" },
      { kind: "media", id: "m1", title: "Clinic map" },
    ]).map(c => c.label);
    expect(labels).toEqual([
      "Exact answer · What are your fees?",
      "Page · example.org/timings",
      "Document · Fees.pdf",
      "List · Appointments (added a row)",
      "List · Menu (looked up)",
      "Hand-over",
      "Media · Clinic map",
    ]);
  });

  it("opens a popover saying what it used, with a link to open it", () => {
    renderChips([{ kind: "page", title: "Timings", url: "https://example.org/t" }]);
    const chip = screen.getByTestId("used-chip");
    expect(within(chip).getByText("Page · example.org/t")).toBeInTheDocument();
    expect(within(chip).getByText(U.pagePop(null))).toBeInTheDocument();
    const link = within(chip).getByRole("link", { name: U.openPage });
    expect(link).toHaveAttribute("href", "https://example.org/t");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("says the crisis reply was fixed and that a real chat would alert the team", () => {
    renderChips([{ kind: "crisis" }]);
    expect(screen.getByText(U.crisis)).toBeInTheDocument();
    expect(screen.getByText(U.crisisTest)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: U.seeSafety })).toHaveAttribute(
      "href",
      "/?section=safety",
    );
  });

  it("says when it didn't know, with a link to add the answer", () => {
    renderChips([{ kind: "no_source" }]);
    expect(screen.getByText(U.noSource)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: U.addAnswer })).toBeInTheDocument();
  });

  it("says 'Not recorded' for a reply with no record, and nothing for one that used nothing", () => {
    expect(chipsFor(undefined).map(c => c.label)).toEqual([U.notRecorded]);
    const { container } = renderChips([]);
    expect(container).toBeEmptyDOMElement();
  });

  it("shortens long addresses and hands the reply to the copilot word for word", () => {
    expect(shortAddress("https://www.example.org/a/very/long/path/that/goes/on/and/on")).toMatch(
      /…$/,
    );
    expect(improveRequestFor(" We open at 9. ").message).toBe(
      'Improve this answer: "We open at 9."',
    );
  });
});
