import { describe, expect, it } from "vitest";

import {
  marksByLine,
  quoteOf,
  rangeFromSelection,
  segmentsForLine,
  trimRange,
} from "../transcriptComments";

const lines = [
  { seq: 1, text: "Hi Priya, what brings you in?" },
  { seq: 2, text: "I guess... exams. I can't sleep." },
  { seq: 3, text: "That sounds hard." },
];

/** The transcript as the component renders it: a label, then the line's text, per line. */
const renderLines = () => {
  const root = document.createElement("div");
  root.innerHTML = lines
    .map(
      line =>
        `<li><p>Speaker</p><p data-line-text="${line.seq}">${line.text.replace(
          "exams",
          "<mark>exams</mark>",
        )}</p></li>`,
    )
    .join("");
  document.body.appendChild(root);
  const text = (seq: number) => root.querySelector(`[data-line-text="${seq}"]`) as HTMLElement;
  return { root, text };
};

describe("rangeFromSelection", () => {
  it("counts characters into each line, across highlights", () => {
    const { root, text } = renderLines();
    const range = document.createRange();
    // "exams" sits in a <mark>; the text after it is its own node.
    const afterMark = text(2).childNodes[2];
    range.setStart(text(1).firstChild as Text, 10);
    range.setEnd(afterMark, 3);
    expect(rangeFromSelection(range, root)).toEqual({
      startSeq: 1,
      startOffset: 10,
      endSeq: 2,
      endOffset: 19,
    });
  });

  it("clamps a selection that starts on a speaker label", () => {
    const { root, text } = renderLines();
    const label = root.querySelectorAll("li")[1].firstChild as HTMLElement;
    const range = document.createRange();
    range.setStart(label.firstChild as Text, 2);
    range.setEnd(text(3).firstChild as Text, 4);
    expect(rangeFromSelection(range, root)).toEqual({
      startSeq: 2,
      startOffset: 0,
      endSeq: 3,
      endOffset: 4,
    });
  });

  it("is null for an empty selection or one on labels only", () => {
    const { root, text } = renderLines();
    const empty = document.createRange();
    empty.setStart(text(1).firstChild as Text, 3);
    expect(rangeFromSelection(empty, root)).toBeNull();
    const label = root.querySelector("li p") as HTMLElement;
    const onLabel = document.createRange();
    onLabel.selectNodeContents(label);
    expect(rangeFromSelection(onLabel, root)).toBeNull();
  });
});

describe("trimRange", () => {
  it("drops blanks and line ends at either side", () => {
    expect(trimRange(lines, { startSeq: 1, startOffset: 29, endSeq: 2, endOffset: 11 })).toEqual({
      startSeq: 2,
      startOffset: 0,
      endSeq: 2,
      endOffset: 10,
    });
    expect(trimRange(lines, { startSeq: 2, startOffset: 17, endSeq: 3, endOffset: 0 })).toEqual({
      startSeq: 2,
      startOffset: 18,
      endSeq: 2,
      endOffset: 32,
    });
  });

  it("is null when only blanks were selected", () => {
    expect(trimRange(lines, { startSeq: 3, startOffset: 4, endSeq: 3, endOffset: 5 })).toBeNull();
    expect(trimRange(lines, { startSeq: 1, startOffset: 29, endSeq: 2, endOffset: 0 })).toBeNull();
  });
});

describe("marksByLine and quoteOf", () => {
  it("places a range on each line it covers", () => {
    const marks = marksByLine(lines, [
      { id: "a", startSeq: 1, startOffset: 10, endSeq: 3, endOffset: 4 },
      { id: "b", startSeq: 2, startOffset: 18, endSeq: 2, endOffset: 31 },
      { id: "gone", startSeq: 9, startOffset: 0, endSeq: 9, endOffset: 1 },
    ]);
    expect(marks.get(0)).toEqual([{ id: "a", from: 10, to: 29 }]);
    expect(marks.get(1)).toEqual([
      { id: "a", from: 0, to: 32 },
      { id: "b", from: 18, to: 31 },
    ]);
    expect(marks.get(2)).toEqual([{ id: "a", from: 0, to: 4 }]);
  });

  it("quotes the selected words, a line per line", () => {
    expect(quoteOf(lines, { startSeq: 2, startOffset: 18, endSeq: 3, endOffset: 4 })).toBe(
      "I can't sleep.\nThat",
    );
  });
});

describe("segmentsForLine", () => {
  it("cuts the text wherever a mark starts or ends, and joins back unchanged", () => {
    const text = "I guess... exams. I can't sleep.";
    const segments = segmentsForLine(text, [
      { id: "a", from: 0, to: 17 },
      { id: "b", from: 11, to: 25 },
    ]);
    expect(segments).toEqual([
      { text: "I guess... ", marks: ["a"] },
      { text: "exams.", marks: ["a", "b"] },
      { text: " I can't", marks: ["b"] },
      { text: " sleep.", marks: [] },
    ]);
    expect(segments.map(s => s.text).join("")).toBe(text);
  });

  it("gives an unmarked line back whole", () => {
    expect(segmentsForLine("Hello", [])).toEqual([{ text: "Hello", marks: [] }]);
  });
});
