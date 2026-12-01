import { describe, expect, it } from "vitest";

import {
  activePreset,
  prefsToIsland,
  PRESETS,
  readingMinutesForDepth,
  resolveTheme,
  stepSize,
} from "../model/prefs";
import { COPY } from "../copy";
import { minDwellMs, shouldMarkRead } from "../model/readDetection";
import { chapterStatus } from "../model/status";
import { buildNav, filterByTitle, highlightParts } from "../model/tree";
import { DEFAULT_PREFS } from "../state/bookLocalState";
import type { TreeNode } from "../types";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

describe("chapterStatus — one mark, strict precedence (PLAN §9.5)", () => {
  const node = { revision: 3, meaningfulRevision: 3, firstPublishedAt: daysAgo(5) };

  it("unread and inside the New window → new", () => {
    expect(chapterStatus(node, undefined, 30, NOW)).toBe("new");
  });
  it("unread and outside the window → none (quiet default)", () => {
    expect(chapterStatus({ ...node, firstPublishedAt: daysAgo(40) }, undefined, 30, NOW)).toBe(
      "none",
    );
  });
  it("a read chapter is never New, even inside the window", () => {
    expect(chapterStatus(node, { readRevision: 3, readAt: daysAgo(1) }, 30, NOW)).toBe("read");
  });
  it("read before a meaningful revision → updated (beats Read)", () => {
    expect(chapterStatus(node, { readRevision: 2, readAt: daysAgo(10) }, 30, NOW)).toBe("updated");
  });
  it("an unread chapter is never Updated", () => {
    expect(chapterStatus({ ...node, firstPublishedAt: daysAgo(90) }, undefined, 30, NOW)).toBe(
      "none",
    );
  });
  it("a small-fix revision after reading doesn't flag Updated", () => {
    // revision 4 was a small fix; the last meaningful one is still 3.
    expect(
      chapterStatus({ ...node, revision: 4 }, { readRevision: 3, readAt: daysAgo(2) }, 30, NOW),
    ).toBe("read");
  });
  it("opened but not finished (readRevision 0) counts as unread", () => {
    expect(chapterStatus(node, { readRevision: 0, readAt: "", scroll: 0.4 }, 30, NOW)).toBe("new");
  });
  it("a zero-day window never shows New", () => {
    expect(chapterStatus(node, undefined, 0, NOW)).toBe("none");
  });
});

describe("read detection (PLAN §9.10)", () => {
  it("dwell is the shorter of 20 s and 60% of reading time", () => {
    expect(minDwellMs(10)).toBe(20_000);
    expect(minDwellMs(0.5)).toBe(18_000);
  });
  it("needs both the end and the dwell", () => {
    expect(
      shouldMarkRead({ reachedEnd: true, dwellMs: 5_000, readingMinutes: 8, alreadyRead: false }),
    ).toBe(false);
    expect(
      shouldMarkRead({ reachedEnd: false, dwellMs: 60_000, readingMinutes: 8, alreadyRead: false }),
    ).toBe(false);
    expect(
      shouldMarkRead({ reachedEnd: true, dwellMs: 20_000, readingMinutes: 8, alreadyRead: false }),
    ).toBe(true);
  });
  it("never re-marks a chapter already read", () => {
    expect(
      shouldMarkRead({ reachedEnd: true, dwellMs: 99_000, readingMinutes: 8, alreadyRead: true }),
    ).toBe(false);
  });
});

describe("Aa preferences", () => {
  it("Match my device follows the OS; sepia only when chosen", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("sepia", true)).toBe("sepia");
  });
  it("applies to the island as attributes and a rem size (so browser font size still scales)", () => {
    const { attrs, style } = prefsToIsland(
      { ...DEFAULT_PREFS, size: 24, font: "dyslexic", depth: "essentials" },
      false,
    );
    expect(attrs).toMatchObject({
      "data-reader-theme": "light",
      "data-reader-font": "dyslexic",
      "data-reader-depth": "essentials",
      "data-reader-width": "comfortable",
      "data-reader-spacing": "comfortable",
    });
    expect(style["--reader-size"]).toBe("1.5rem");
  });
  it("text size steps stop at both ends", () => {
    expect(stepSize(16, -1)).toBe(16);
    expect(stepSize(18, 1)).toBe(20);
    expect(stepSize(24, 1)).toBe(24);
  });
  it("recognises a preset only when every field matches", () => {
    expect(activePreset(DEFAULT_PREFS)).toBe("comfortable");
    expect(activePreset({ ...DEFAULT_PREFS, ...PRESETS.large })).toBe("large");
    expect(activePreset({ ...DEFAULT_PREFS, ...PRESETS.distractionFree })).toBe("distractionFree");
    expect(activePreset({ ...DEFAULT_PREFS, size: 20 })).toBeNull();
  });
  it("no preset is called Focus: that is the name of the hide-the-chrome mode", () => {
    const labels = [
      COPY.settings.presetComfortable,
      COPY.settings.presetLarge,
      COPY.settings.presetDistractionFree,
    ];
    expect(labels).not.toContain(COPY.focus);
  });
  it("reading time recalculates with Depth", () => {
    expect(readingMinutesForDepth(10, { total: 1000, deeper: 300 }, "full")).toBe(10);
    expect(readingMinutesForDepth(10, { total: 1000, deeper: 300 }, "essentials")).toBe(7);
    expect(readingMinutesForDepth(1, { total: 100, deeper: 90 }, "essentials")).toBe(1);
  });
});

const n = (
  id: string,
  parentId: string | null,
  type: TreeNode["type"],
  position: number,
  title = id,
): TreeNode => ({
  id,
  parentId,
  type,
  slug: id,
  path: id,
  title,
  position,
  level: null,
});

describe("building Contents from the flat tree", () => {
  const nodes = [
    n("c2", "u1", "chapter", 1, "Tokens and context"),
    n("s2", null, "section", 1, "Building"),
    n("u1", "s1", "subsection", 0, "How AI works"),
    n("c1", "u1", "chapter", 0, "What is AI"),
    n("s1", null, "section", 0, "Foundations"),
    n("u2", "s2", "subsection", 0, "Prompting"),
    n("c3", "u2", "chapter", 0, "Writing a prompt"),
    n("orphan", "missing", "chapter", 0, "Orphan"),
  ];
  const nav = buildNav({ nodes });

  it("nests by parent and orders by position, not by title or arrival", () => {
    expect(nav.roots.map(r => r.id)).toEqual(["s1", "s2"]);
    expect(nav.byId.get("u1")?.children.map(c => c.id)).toEqual(["c1", "c2"]);
    expect(nav.chapters.map(c => c.id)).toEqual(["c1", "c2", "c3"]);
  });
  it("drops orphans instead of inventing a top-level row", () => {
    expect(nav.byId.has("orphan")).toBe(false);
  });
  it("knows ancestors and chapters under a node", () => {
    expect(nav.ancestors("c2").map(a => a.id)).toEqual(["s1", "u1"]);
    expect(nav.chaptersUnder("s1").map(c => c.id)).toEqual(["c1", "c2"]);
  });
  it("title filter keeps matches and opens their parents", () => {
    const { matches, visible } = filterByTitle(nav, "token");
    expect(matches.map(m => m.id)).toEqual(["c2"]);
    expect([...visible].sort()).toEqual(["c2", "s1", "u1"]);
  });
  it("a matching section brings its chapters", () => {
    expect(filterByTitle(nav, "prompting").matches.map(m => m.id)).toEqual(["c3"]);
  });
  it("highlights each matching word, case-insensitively", () => {
    expect(highlightParts("Tokens and context", "token CONTEXT")).toEqual([
      { text: "Token", hit: true },
      { text: "s and ", hit: false },
      { text: "context", hit: true },
    ]);
    expect(highlightParts("a (b)", "(b")).toEqual([
      { text: "a ", hit: false },
      { text: "(b", hit: true },
      { text: ")", hit: false },
    ]);
  });
});
