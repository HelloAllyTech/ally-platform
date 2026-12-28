import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PartList, rowName } from "../parts/PartListView";

import type { PartRow } from "../parts/partList";

/**
 * FX21 TA-27: at narrow widths the Parts sidebar showed only its ✓ / ! marks and the browser listed
 * its buttons without names. Every button keeps a name that starts with its label.
 */
const ROWS = [
  { id: "knowledge", mark: "needs", parts: [] },
  { id: "instructions", mark: "done", parts: [] },
  { id: "lists", mark: null, parts: [{}, {}] },
  { id: "safety", mark: "done", locked: true, parts: [] },
] as unknown as PartRow[];

const renderList = () =>
  render(
    <PartList
      rows={ROWS}
      places={{ settings: { mark: "needs", left: 1 }, preview: { mark: null, left: 0 } }}
      left={2}
      selected={null}
      onSelect={vi.fn()}
      shelf={{ onOpen: vi.fn(), waiting: 0 }}
    />,
  );

describe("Parts sidebar: every button has a name (TA-27)", () => {
  it("names each row with its label first, then its state", () => {
    renderList();
    expect(screen.getByTestId("part-row-knowledge")).toHaveAccessibleName(
      "Knowledge, Needs something",
    );
    expect(screen.getByTestId("part-row-instructions")).toHaveAccessibleName("Instructions, Done");
    expect(screen.getByTestId("part-row-lists")).toHaveAccessibleName("Lists (2)");
    expect(screen.getByTestId("part-row-safety")).toHaveAccessibleName(
      "Safety, Done, Set by its safety pack",
    );
    expect(screen.getByTestId("part-row-settings")).toHaveAccessibleName(
      "Settings, Needs something",
    );
    expect(screen.getByTestId("part-row-preview")).toHaveAccessibleName("Preview");
  });

  it("leaves no button in the list without a name, and gives each row its label as a tooltip", () => {
    renderList();
    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBeGreaterThan(5);
    for (const b of buttons) {
      expect(b.getAttribute("aria-label") ?? b.textContent ?? "").not.toBe("");
    }
    expect(screen.getByTestId("part-row-knowledge").getAttribute("title")).toBe("Knowledge");
  });

  it("builds the name from the existing words only", () => {
    expect(rowName("Knowledge", null)).toBe("Knowledge");
    expect(rowName("Knowledge", "needs", true)).toBe(
      "Knowledge, Needs something, Set by its safety pack",
    );
  });
});
