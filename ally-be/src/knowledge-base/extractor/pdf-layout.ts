/**
 * RX1 B1: a PDF page read with its layout, so a one-page guide is no longer one passage.
 *
 * pdfjs gives each text run its position (`transform[4]` x, `transform[5]` y), its `height` (the
 * font size) and `width`. The plain join (`joinTextItems`) keeps only line breaks, so a page comes
 * out with no blank line between paragraphs and no headings: the chunker then sees one paragraph,
 * and a 400–520-token page is exactly one passage (family-B.md, B1: 10 of 24 test questions found
 * their answer; split by heading, 19). Read here:
 *
 * - a gap between two lines of more than 1.3 times the page's usual line gap is a paragraph break
 *   (`\n\n`); a page set with wide, even spacing has none, and keeps its lines as before;
 * - a short line in a larger font than the body is a heading, and starts a section (a title that
 *   wraps onto two lines is one heading);
 * - a table (a row of three or more cells, and rows below with their cells under the same
 *   columns) is read a row at a time, each cell with its column's header: "Workshop: Clay and
 *   pottery wheel; Fee: Rs 2,400 (4 sessions)".
 *
 * Items without a position (older or unusual producers, and the unit tests' fakes) can't be laid
 * out; the caller then keeps the plain join.
 */
import type { TextItem } from './pdf.extractor';

export interface PdfHeading {
  title: string;
  /** Offsets into the page text the layout returns. */
  start: number;
  end: number;
}

export interface LaidOutPage {
  text: string;
  headings: PdfHeading[];
  /**
   * Where a table row starts, and where the text after a table resumes, each under the heading
   * above it (`title`). Each is its own passage: a table of five workshops as one passage answered
   * "which pottery workshop?" with all five.
   */
  cuts: { title: string; start: number }[];
}

interface Run {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Line {
  y: number;
  height: number;
  runs: Run[];
}

/** A paragraph break: the gap to the next line is more than this many of the page's usual gaps. */
const PARAGRAPH_GAP = 1.3;
/** A heading's font is at least this much bigger than the body's. */
const HEADING_SIZE = 1.15;
/** A heading is short: at most this many characters. */
const HEADING_MAX_CHARS = 120;
/** Two runs further apart than this (in points) are two cells of a table row. */
const CELL_GAP = 6;
/** A cell sits under its column when it starts within this many points of the header's cell. */
const COLUMN_SLACK = 4;
const NUL = /\u0000/g;

const clean = (s: string) => s.replace(NUL, '');

function runsOf(items: TextItem[]): Run[] | null {
  const runs: Run[] = [];
  for (const item of items) {
    const str = clean(item?.str ?? '');
    if (!str.trim()) continue;
    const t = item.transform;
    if (!Array.isArray(t) || t.length < 6 || typeof item.height !== 'number') {
      return null;
    }
    runs.push({
      str,
      x: Number(t[4]),
      y: Number(t[5]),
      width: Number(item.width ?? 0),
      height: Number(item.height),
    });
  }
  return runs.length ? runs : null;
}

function linesOf(runs: Run[]): Line[] {
  const lines: Line[] = [];
  for (const run of runs) {
    const line = lines[lines.length - 1];
    const sameLine =
      line && Math.abs(line.y - run.y) <= Math.max(1, 0.3 * line.height);
    if (sameLine) {
      line.runs.push(run);
      line.height = Math.max(line.height, run.height);
    } else {
      lines.push({ y: run.y, height: run.height, runs: [run] });
    }
  }
  return lines;
}

/** A line's cells: runs closer than `CELL_GAP` are one cell, joined as `joinTextItems` would. */
function cellsOf(line: Line): { text: string; x: number }[] {
  const cells: { text: string; x: number; end: number }[] = [];
  for (const run of line.runs) {
    const cell = cells[cells.length - 1];
    if (cell && run.x - cell.end <= CELL_GAP) {
      cell.text +=
        cell.text.endsWith(' ') || run.str.startsWith(' ')
          ? run.str
          : ` ${run.str}`;
      cell.end = run.x + run.width;
    } else {
      cells.push({ text: run.str, x: run.x, end: run.x + run.width });
    }
  }
  return cells
    .map((c) => ({ text: c.text.replace(/\s+/g, ' ').trim(), x: c.x }))
    .filter((c) => c.text);
}

const textOf = (line: Line) =>
  cellsOf(line)
    .map((c) => c.text)
    .join(' ');

/** The body's font size: the size most of the page's characters are set in. */
function bodySize(lines: Line[]): number {
  const weight = new Map<number, number>();
  for (const line of lines) {
    for (const run of line.runs) {
      const size = Math.round(run.height * 2) / 2;
      weight.set(size, (weight.get(size) ?? 0) + run.str.length);
    }
  }
  let best = 0;
  let most = -1;
  for (const [size, chars] of weight) {
    if (chars > most) {
      best = size;
      most = chars;
    }
  }
  return best;
}

/** The gap between lines most of the page uses (its line spacing); 0 with one line. */
function usualGap(lines: Line[]): number {
  const count = new Map<number, number>();
  for (let i = 1; i < lines.length; i += 1) {
    const gap = Math.round((lines[i - 1].y - lines[i].y) * 2) / 2;
    if (gap > 0) count.set(gap, (count.get(gap) ?? 0) + 1);
  }
  let best = 0;
  let most = 0;
  for (const [gap, n] of count) {
    if (n > most || (n === most && gap < best)) {
      best = gap;
      most = n;
    }
  }
  return best;
}

/** Each cell of a row matched to the header column it sits under; null when one sits under none. */
function underColumns(
  header: { text: string; x: number }[],
  row: { text: string; x: number }[],
): string | null {
  const pairs: string[] = [];
  for (const cell of row) {
    const column = header.find((h) => Math.abs(h.x - cell.x) <= COLUMN_SLACK);
    if (!column) return null;
    pairs.push(`${column.text}: ${cell.text}`);
  }
  return pairs.join('; ');
}

/** The page laid out, or null when its items carry no positions. */
export function layoutPage(items: TextItem[]): LaidOutPage | null {
  const runs = runsOf(items);
  if (!runs) return null;
  const lines = linesOf(runs);
  const body = bodySize(lines);
  const spacing = usualGap(lines);

  let text = '';
  const headings: PdfHeading[] = [];
  const cuts: { title: string; start: number }[] = [];
  const under = () => headings[headings.length - 1]?.title ?? '';
  // A cut opens a passage, unless the text since the last heading or cut is that heading alone
  // (the first row of a table right under its heading stays with it, never a heading-only passage).
  const cut = () => {
    const last = Math.max(
      headings[headings.length - 1]?.start ?? -1,
      cuts[cuts.length - 1]?.start ?? -1,
    );
    const since = text.slice(Math.max(last, 0)).trim();
    if (last >= 0 && since === under()) return;
    if (!since) return;
    cuts.push({ title: under(), start: text.length });
  };
  let afterTable = false;
  let header: { text: string; x: number }[] | null = null;
  let previous: Line | null = null;
  let previousWasHeading = false;

  const isHeading = (line: Line) => {
    const words = textOf(line);
    return (
      body > 0 &&
      line.height >= body * HEADING_SIZE &&
      words.length <= HEADING_MAX_CHARS &&
      cellsOf(line).length === 1
    );
  };

  lines.forEach((line, index) => {
    const cells = cellsOf(line);
    if (!cells.length) return;
    const heading = isHeading(line);

    // What separates this line from the one before.
    if (previous) {
      const gap = previous.y - line.y;
      const wrapsHeading =
        heading &&
        previousWasHeading &&
        Math.abs(previous.height - line.height) < 0.5 &&
        gap <= line.height * 1.5;
      const breaks =
        gap < 0 ||
        gap >
          PARAGRAPH_GAP * (spacing || Math.max(previous.height, line.height));
      if (wrapsHeading) {
        text += ' ';
      } else {
        text += breaks || heading || previousWasHeading ? '\n\n' : '\n';
      }
    }

    // A table: a header row of three or more cells, with the next row's cells under its columns.
    const next = lines[index + 1];
    if (!header && cells.length >= 3 && next) {
      const nextCells = cellsOf(next);
      if (nextCells.length >= 2 && underColumns(cells, nextCells)) {
        header = cells;
        // The header row itself says nothing on its own: each row below carries it, after the
        // break the next row adds.
        text = text.replace(/\n+$/, '');
        previous = line;
        previousWasHeading = false;
        return;
      }
    }
    if (header) {
      const row = cells.length >= 2 ? underColumns(header, cells) : null;
      if (row) {
        // Each row is its own paragraph, however tight the table's lines.
        text = text.replace(/\n*$/, text ? '\n\n' : '');
        cut();
        text += row;
        afterTable = true;
        previous = line;
        previousWasHeading = false;
        return;
      }
      header = null;
    }
    if (afterTable && !heading) {
      // The text after a table, up to the next heading, is a passage of its own.
      text = text.replace(/\n*$/, text ? '\n\n' : '');
      cut();
    }
    afterTable = false;

    const words = cells.map((c) => c.text).join(' ');
    if (heading && previousWasHeading && text.endsWith(' ')) {
      // The second line of a wrapped heading.
      const last = headings[headings.length - 1];
      text += words;
      last.title = `${last.title} ${words}`;
      last.end = text.length;
    } else if (heading) {
      headings.push({ title: words, start: text.length, end: 0 });
      text += words;
      headings[headings.length - 1].end = text.length;
    } else {
      text += words;
    }
    previous = line;
    previousWasHeading = heading;
  });

  // Cells are trimmed and joined by single spaces, so the text needs no clean-up that would move
  // the headings' offsets.
  return { text, headings, cuts };
}
