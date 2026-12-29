import { describe, expect, it } from "vitest";

import { buildCsv } from "../ChartDetailModal";
import { single } from "../chartKit";

describe("buildCsv", () => {
  it("writes the window, filters and n above the header row", () => {
    // A bare table of numbers loses its context the moment it lands in a
    // spreadsheet, and then gets quoted in a meeting without it.
    const csv = buildCsv(
      "Roleplay quality",
      { columns: ["Week", "Score"], rows: [["2024-06-10", 82.5]] },
      ["Window: Last 30 days", "n = 412 evaluated sessions"],
    );

    expect(csv.split("\n")).toEqual([
      "# Roleplay quality",
      "# Window: Last 30 days",
      "# n = 412 evaluated sessions",
      "Week,Score",
      "2024-06-10,82.5",
    ]);
  });

  it("renders a null as an empty cell, never as a zero", () => {
    const csv = buildCsv("t", { columns: ["Week", "Score"], rows: [["2024-06-10", null]] });

    expect(csv.endsWith("2024-06-10,")).toBe(true);
    expect(csv).not.toContain("2024-06-10,0");
  });

  it("quotes and escapes cells containing commas or quotes", () => {
    const csv = buildCsv("t", {
      columns: ["Org", "Note"],
      rows: [["Acme, Inc.", 'said "hello"']],
    });

    expect(csv).toContain('"Acme, Inc."');
    expect(csv).toContain('"said ""hello"""');
  });

  it("still emits the header when there are no rows", () => {
    expect(buildCsv("t", { columns: ["A"], rows: [] })).toBe("# t\nA");
  });
});
