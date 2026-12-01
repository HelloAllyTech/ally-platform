import { describe, expect, it } from "vitest";

import { buildAnchor, charLength, locateAnchor, similarity } from "../model/anchor";

// Synthetic text only.
const CHAPTER =
  "A model is a function that turns inputs into outputs. Training adjusts its settings until the outputs are useful.\n" +
  "Data matters. The quality of the examples decides the quality of the result, and gaps in the examples become gaps in the model.\n" +
  "Evaluation asks whether the model is good enough for the job it was built to do.";

const pick = (text: string, needle: string) => {
  const start = text.indexOf(needle);
  expect(start).toBeGreaterThanOrEqual(0);
  const built = buildAnchor(text, start, start + needle.length)!;
  return built;
};

describe("buildAnchor", () => {
  it("keeps the words verbatim with up to 60 characters either side", () => {
    const { anchor, truncated } = pick(CHAPTER, "Training adjusts its settings");
    expect(anchor.exact).toBe("Training adjusts its settings");
    expect(anchor.prefix).toBe("A model is a function that turns inputs into outputs. ");
    expect(anchor.suffix.length).toBeLessThanOrEqual(60);
    expect(anchor.suffix.startsWith(" until the outputs")).toBe(true);
    expect(truncated).toBe(false);
  });

  it("trims whitespace from the selection's edges, not from the stored context", () => {
    const start = CHAPTER.indexOf("Data matters");
    const built = buildAnchor(CHAPTER, start - 1, start + "Data matters. ".length)!;
    expect(built.anchor.exact).toBe("Data matters.");
    expect(built.anchor.prefix.endsWith("useful.\n")).toBe(true);
  });

  it("a blank selection is no anchor", () => {
    expect(buildAnchor("abc   def", 3, 6)).toBeNull();
  });

  it("a passage over 300 characters keeps its first 300, cut at a word", () => {
    const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");
    const built = buildAnchor(long, 0, long.length)!;
    expect(built.truncated).toBe(true);
    expect(charLength(built.anchor.exact)).toBeLessThanOrEqual(300);
    expect(long.startsWith(built.anchor.exact)).toBe(true);
    expect(/\s$/.test(built.anchor.exact)).toBe(false);
    expect(built.end).toBe(built.anchor.exact.length);
  });

  it("counts characters, not UTF-16 units (an emoji is one)", () => {
    const text = "😀".repeat(200) + " tail";
    const built = buildAnchor(text, 0, text.length)!;
    expect(charLength(built.anchor.exact)).toBeLessThanOrEqual(300);
  });
});

describe("locateAnchor", () => {
  it("finds the exact words again", () => {
    const { anchor } = pick(CHAPTER, "gaps in the examples become gaps in the model");
    const at = locateAnchor(CHAPTER, anchor)!;
    expect(at.how).toBe("exact");
    expect(CHAPTER.slice(at.start, at.end)).toBe(anchor.exact);
  });

  it("uses prefix and suffix to pick between repeats", () => {
    const text = "Alpha. The same words. Beta.\nGamma. The same words. Delta.";
    const second = text.lastIndexOf("The same words");
    const { anchor } = pick(text, "The same words");
    // Re-pick the second occurrence explicitly.
    const built = buildAnchor(text, second, second + "The same words".length)!;
    const at = locateAnchor(text, built.anchor)!;
    expect(at.start).toBe(second);
    const first = locateAnchor(text, anchor)!;
    expect(first.start).toBe(text.indexOf("The same words"));
  });

  it("follows the passage when the text around it moved", () => {
    const { anchor } = pick(CHAPTER, "Evaluation asks whether the model is good enough");
    const revised = "A new opening paragraph.\n" + CHAPTER + "\nAn extra closing line.";
    const at = locateAnchor(revised, anchor)!;
    expect(revised.slice(at.start, at.end)).toBe(anchor.exact);
  });

  it("matches across a re-flow (line breaks became spaces)", () => {
    const { anchor } = pick(CHAPTER, "useful.\nData matters.");
    const flowed = CHAPTER.replace("useful.\nData", "useful. Data");
    const at = locateAnchor(flowed, anchor)!;
    expect(at.how).toBe("exact");
    expect(flowed.slice(at.start, at.end)).toBe("useful. Data matters.");
  });

  it("re-anchors an edited passage by its neighbourhood (fuzzy)", () => {
    const { anchor } = pick(
      CHAPTER,
      "The quality of the examples decides the quality of the result",
    );
    const revised = CHAPTER.replace(
      "The quality of the examples decides the quality of the result",
      "The quality of the examples largely decides the quality of the final result",
    );
    const at = locateAnchor(revised, anchor)!;
    expect(at.how).toBe("fuzzy");
    expect(revised.slice(at.start, at.end)).toContain("quality of the examples");
  });

  it("re-anchors an edited passage when the context moved too (closest text)", () => {
    const { anchor } = pick(
      CHAPTER,
      "Evaluation asks whether the model is good enough for the job it was built to do.",
    );
    const revised =
      "Entirely new introduction that shares nothing with the old one.\n" +
      "Evaluation asks whether a model is good enough for the job it was built to do well.";
    const at = locateAnchor(revised, anchor)!;
    expect(at.how).toBe("fuzzy");
    expect(revised.slice(at.start, at.end)).toContain("good enough for the job");
  });

  it("returns null when the passage changed beyond recognition — the caller orphans it", () => {
    const { anchor } = pick(CHAPTER, "Training adjusts its settings until the outputs are useful.");
    const rewritten =
      "Completely different material about something else entirely, with no overlap.";
    expect(locateAnchor(rewritten, anchor)).toBeNull();
  });

  it("a short passage is exact or gone", () => {
    const { anchor } = pick(CHAPTER, "Data matters.");
    expect(locateAnchor(CHAPTER.replace("Data matters.", "Data counts."), anchor)).toBeNull();
  });
});

describe("similarity", () => {
  it("ignores case and spacing, and scores unrelated text low", () => {
    expect(similarity("Hello   World", "hello world")).toBe(1);
    expect(similarity("abcdefgh", "zyxwvuts")).toBeLessThan(0.2);
    expect(similarity("the quality of examples", "the quality of the examples")).toBeGreaterThan(
      0.8,
    );
  });
});
