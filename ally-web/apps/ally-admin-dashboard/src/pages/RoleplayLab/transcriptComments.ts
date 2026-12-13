/**
 * Comments on words in a run's saved conversation, like comments in a shared doc
 * (ally-be `roleplay_lab_comments`). A selection is kept as the line `seq` and character offset
 * where it starts and ends (end not included). ally-be checks it against the stored lines and
 * copies the words itself, so the offsets here must count characters exactly as `line.text` does.
 */

/** Where a selection starts and ends in the conversation. */
export interface TranscriptRange {
  startSeq: number;
  startOffset: number;
  endSeq: number;
  endOffset: number;
}

interface LineText {
  seq: number;
  text: string;
}

/** The attribute on each line's text element; its value is the line's seq. */
export const LINE_TEXT_ATTR = "data-line-text";

/** Characters from the start of `element`'s text to (`node`, `offset`). */
const offsetWithin = (element: HTMLElement, node: Node, offset: number): number => {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  range.setEnd(node, offset);
  return range.toString().length;
};

/**
 * The transcript range a browser selection covers inside `root`, or null when it covers no
 * line's words. A selection that starts or ends outside a line's text (on a speaker label, say)
 * is clamped to the first and last lines it touches.
 */
export const rangeFromSelection = (range: Range, root: HTMLElement): TranscriptRange | null => {
  if (range.collapsed) return null;
  const touched = Array.from(root.querySelectorAll<HTMLElement>(`[${LINE_TEXT_ATTR}]`)).filter(
    element => range.intersectsNode(element),
  );
  if (!touched.length) return null;
  const first = touched[0];
  const last = touched[touched.length - 1];
  const startOffset = first.contains(range.startContainer)
    ? offsetWithin(first, range.startContainer, range.startOffset)
    : 0;
  const endOffset = last.contains(range.endContainer)
    ? offsetWithin(last, range.endContainer, range.endOffset)
    : (last.textContent ?? "").length;
  return {
    startSeq: Number(first.getAttribute(LINE_TEXT_ATTR)),
    startOffset,
    endSeq: Number(last.getAttribute(LINE_TEXT_ATTR)),
    endOffset,
  };
};

/** A highlighted stretch of one line: a comment's, or the selection being commented on. */
export interface LineMark {
  id: string;
  from: number;
  to: number;
}

/**
 * Where each range falls, line by line: the line's index in `lines`, and the stretch of its text
 * the range covers. Ranges whose lines aren't in `lines` are left out.
 */
export const marksByLine = (
  lines: LineText[],
  ranges: (TranscriptRange & { id: string })[],
): Map<number, LineMark[]> => {
  const indexOf = new Map(lines.map((line, index) => [line.seq, index]));
  const byLine = new Map<number, LineMark[]>();
  for (const range of ranges) {
    const first = indexOf.get(range.startSeq);
    const last = indexOf.get(range.endSeq);
    if (first === undefined || last === undefined || last < first) continue;
    for (let index = first; index <= last; index += 1) {
      const from = index === first ? range.startOffset : 0;
      const to = index === last ? range.endOffset : lines[index].text.length;
      if (to > from) byLine.set(index, [...(byLine.get(index) ?? []), { id: range.id, from, to }]);
    }
  }
  return byLine;
};

/**
 * The same range without blank space at either end, so a double-click's trailing space or a
 * drag that starts past the end of a line doesn't count. Null when only blanks were selected.
 */
export const trimRange = (lines: LineText[], range: TranscriptRange): TranscriptRange | null => {
  const first = lines.findIndex(line => line.seq === range.startSeq);
  const last = lines.findIndex(line => line.seq === range.endSeq);
  if (first < 0 || last < first) return null;
  let at = { index: first, offset: range.startOffset };
  let end = { index: last, offset: range.endOffset };
  const isBlank = (index: number, offset: number) => /\s/.test(lines[index].text[offset] ?? " ");
  // Move the start forward past blanks and line ends.
  while (at.index < end.index || (at.index === end.index && at.offset < end.offset)) {
    if (at.offset >= lines[at.index].text.length) {
      at = { index: at.index + 1, offset: 0 };
    } else if (isBlank(at.index, at.offset)) {
      at = { ...at, offset: at.offset + 1 };
    } else {
      break;
    }
  }
  // Move the end back past blanks and line starts.
  while (end.index > at.index || (end.index === at.index && end.offset > at.offset)) {
    if (end.offset <= 0) {
      end = { index: end.index - 1, offset: lines[end.index - 1].text.length };
    } else if (isBlank(end.index, end.offset - 1)) {
      end = { ...end, offset: end.offset - 1 };
    } else {
      break;
    }
  }
  if (at.index > end.index || (at.index === end.index && at.offset >= end.offset)) return null;
  return {
    startSeq: lines[at.index].seq,
    startOffset: at.offset,
    endSeq: lines[end.index].seq,
    endOffset: end.offset,
  };
};

/** The selected words, lines joined with a newline (what ally-be stores as the quote). */
export const quoteOf = (lines: LineText[], range: TranscriptRange): string =>
  [...marksByLine(lines, [{ ...range, id: "quote" }])]
    .sort(([a], [b]) => a - b)
    .map(([index, [mark]]) => lines[index].text.slice(mark.from, mark.to))
    .join("\n");

/** A stretch of a line's text, and which marks cover it. */
export interface LineSegment {
  text: string;
  /** Ids of the marks (comments, or the selection being commented on) over this stretch. */
  marks: string[];
}

/**
 * A line's text cut wherever a mark starts or ends, so overlapping comments can each be
 * highlighted. Joining the segments' text gives the line back unchanged.
 */
export const segmentsForLine = (text: string, marks: LineMark[]): LineSegment[] => {
  const cuts = new Set([0, text.length]);
  for (const mark of marks) {
    cuts.add(Math.max(0, Math.min(mark.from, text.length)));
    cuts.add(Math.max(0, Math.min(mark.to, text.length)));
  }
  const points = [...cuts].sort((a, b) => a - b);
  const segments: LineSegment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [from, to] = [points[i], points[i + 1]];
    if (to <= from) continue;
    segments.push({
      text: text.slice(from, to),
      marks: marks.filter(mark => mark.from <= from && mark.to >= to).map(mark => mark.id),
    });
  }
  return segments.length ? segments : [{ text, marks: [] }];
};
