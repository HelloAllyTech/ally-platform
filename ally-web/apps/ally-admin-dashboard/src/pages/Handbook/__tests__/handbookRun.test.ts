import { describe, expect, it } from "vitest";

import { parseChapterBody, safeHref } from "../book/chapterBody";
import {
  capProblem,
  failureHeadline,
  GATE_CODES,
  gateSentence,
  madeNoNewVersion,
  overviewView,
  phasesFor,
  suggestRaise,
  summaryLine,
  usd,
  usdRange,
} from "../handbookRun";
import { run, versionRow } from "./fakeEngine";
import { overviewOf, source } from "./harness";

describe("quality-check codes → sentences", () => {
  // Every code CONTRACT.md lists under "Engine behaviour the admin UI can rely on".
  const CONTRACT_CODES = [
    "diagram_broken",
    "diagram_alt_missing",
    "dead_link",
    "word_count",
    "missing_in_short",
    "missing_takeaways",
    "copy_overlap",
    "source_reference",
    "views_format",
    "raw_html",
    "ia_limits",
    "cycle",
    "too_few_key_points",
    "missing_chapter",
  ];

  it("knows every code in the contract", () => {
    expect([...GATE_CODES].sort()).toEqual([...CONTRACT_CODES].sort());
  });

  it.each(CONTRACT_CODES)("%s has its own plain sentence, never the code", code => {
    const sentence = gateSentence(code);
    expect(sentence).toMatch(/^[A-Z].*\.$/);
    expect(sentence).not.toContain(code);
    expect(sentence).not.toContain("_");
    expect(sentence).not.toBe(gateSentence("something_new"));
  });

  it("gives every code a different sentence", () => {
    expect(new Set(CONTRACT_CODES.map(gateSentence)).size).toBe(CONTRACT_CODES.length);
  });

  it("answers an unknown code calmly", () => {
    expect(gateSentence("brand_new_gate")).toBe("Something in this version needs a look.");
  });

  it.each(["processing_failed", "model_output_unusable", "no_material", null, "weird"])(
    "says why an update failed in words, for %s",
    code => {
      const line = failureHeadline(code);
      expect(line).toMatch(/^The update stopped/);
      expect(line).not.toContain("_");
    },
  );
});

describe("overviewView", () => {
  const base = (over = {}) => overviewOf([source({ includedInVersion: "v7" })], over);

  it.each([
    "empty",
    "reading",
    "ready_first",
    "pending",
    "up_to_date",
    "running",
    "paused_cap",
    "failed",
    "held",
  ] as const)("follows the server's state %s", state => {
    const runFor =
      state === "running" || state === "paused_cap" || state === "failed" || state === "held"
        ? run({ status: state })
        : null;
    expect(overviewView(base({ state, run: runFor, version: null }))).toBe(state);
  });

  it("shows an update that's running even while a new document is being read", () => {
    expect(overviewView(base({ state: "reading", reading: 1, run: run() }))).toBe("running");
  });

  it("never calls a book with no readable document and no version 'up to date'", () => {
    const view = overviewView(
      overviewOf([source({ status: "failed" })], { state: "up_to_date", version: null }),
    );
    expect(view).toBe("none_ready");
  });

  it("treats a finished run as history, not a state", () => {
    expect(overviewView(base({ state: "up_to_date", run: run({ status: "done" }) }))).toBe(
      "up_to_date",
    );
  });
});

describe("money and phases", () => {
  it("writes dollars plainly", () => {
    expect(usd(10)).toBe("$10");
    expect(usd(4.2)).toBe("$4.20");
    expect(usd(1000)).toBe("$1,000");
    expect(usdRange(4.1, 6.8)).toBe("$4–7");
    expect(usdRange(0.42, 0.9)).toBe("$0.42–0.90");
    expect(usdRange(18.2, 41.6)).toBe("$18–42");
  });

  it("checks a spending limit against the server's bounds and what's spent", () => {
    expect(capProblem(10)).toBeNull();
    expect(capProblem(null)).toMatch(/\$0\.50 to \$1,000/);
    expect(capProblem(0.2)).toMatch(/\$0\.50/);
    expect(capProblem(1001)).toMatch(/\$1,000/);
    expect(capProblem(2.345)).toMatch(/cents/);
    expect(capProblem(10, 10.04)).toBe("Enter more than the $10.04 already spent.");
  });

  it("suggests a higher limit that is always above what's spent", () => {
    expect(suggestRaise(run({ capUsd: 10, spentUsd: 10.04 }))).toBe(15);
    expect(suggestRaise(run({ capUsd: 1, spentUsd: 1.4 }))).toBeGreaterThan(1.4);
  });

  it("outlines only on a first version", () => {
    expect(phasesFor("first")).toContain("outlining");
    expect(phasesFor("update")).not.toContain("outlining");
  });

  it("lists only what happened in a version, new first", () => {
    expect(summaryLine({ added: 3, updated: 22, merged: 1, removed: 0 })).toBe(
      "+3 new · 22 updated · 1 merged",
    );
    expect(summaryLine({ added: 0, updated: 0, merged: 0, removed: 0 })).toBe("No chapter changes");
  });

  it("knows when a finished update made no new version", () => {
    const r = run({ status: "done", startedAt: "2026-12-03T09:00:00.000Z" });
    expect(madeNoNewVersion(r, versionRow({ publishedAt: "2026-12-01T00:00:00.000Z" }))).toBe(true);
    expect(madeNoNewVersion(r, versionRow({ publishedAt: "2026-12-03T10:00:00.000Z" }))).toBe(
      false,
    );
  });
});

describe("chapter body format (CONTRACT)", () => {
  it("splits Going deeper, Where views differ and diagrams out of the Markdown", () => {
    const blocks = parseChapterBody(
      [
        "## Why it matters",
        "Intro.",
        ":::deeper The detail",
        "Deep text.",
        ":::",
        ":::views Which is it?",
        "First view.",
        "",
        "Second view.",
        ":::",
        '```mermaid alt="Two boxes" caption="A flow"',
        "flowchart LR",
        "  A --> B",
        "```",
        "```js",
        ":::views not a block inside code",
        "```",
      ].join("\n"),
    );
    expect(blocks.map(b => b.kind)).toEqual(["md", "deeper", "views", "diagram", "md"]);
    expect(blocks[1]).toMatchObject({ kind: "deeper", label: "The detail" });
    expect(blocks[2]).toMatchObject({
      kind: "views",
      question: "Which is it?",
      views: ["First view.", "Second view."],
    });
    expect(blocks[3]).toMatchObject({ kind: "diagram", alt: "Two boxes", caption: "A flow" });
    expect(blocks[4]).toMatchObject({ kind: "md" });
  });

  it("reads one view per top-level list item, and closes an unclosed block at the end", () => {
    const blocks = parseChapterBody(":::views\n- One.\n- Two.\n");
    expect(blocks).toEqual([{ kind: "views", question: null, views: ["One.", "Two."] }]);
  });

  it("keeps only /book/, https: and mailto: links", () => {
    expect(safeHref("/book/ai/x")).toBe("/book/ai/x");
    expect(safeHref("https://example.invalid")).toBe("https://example.invalid");
    expect(safeHref("mailto:team@example.invalid")).toBe("mailto:team@example.invalid");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("http://example.invalid")).toBeNull();
    expect(safeHref("/admin")).toBeNull();
  });
});
