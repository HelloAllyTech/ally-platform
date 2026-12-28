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
  /** The run's text as pdfjs gave it, ligature glyphs and all. */
  raw: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** pdfjs's font id, when it gave one (FX21 E: a table's header row is set in its own font). */
  font?: string;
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
/**
 * FX20 J (T20-16): how close two runs on a line must be, as a share of the font size, to be one
 * word. A space is about a quarter of the font size; pdfjs splits a word into runs at a
 * ligature glyph ("ﬁ" + "eld") or a kerning step, and those runs touch. Joined with a space, the
 * farmers' brochure answered "fi eld".
 */
const SAME_WORD_GAP = 0.12;
/** FX21 E: after a run with no width, the next run within this many font sizes is the same cell. */
const UNKNOWN_END_GAP = 2;
/** FX21 E: after a run ending in Devanagari, the next run within this many font sizes is the same cell. */
const DEVANAGARI_GAP = 1.5;
const DEVANAGARI_END = /[\u0900-\u0963\u0966-\u097F]$/;
/** FX21 E (TA-22): a two-column table's header cells are short labels: at most this many characters. */
const HEADER_MAX_CHARS = 40;

const NUL = /\u0000/g;
/** The Latin ligatures (U+FB00–FB06: ﬀ ﬁ ﬂ ﬃ ﬄ ﬅ ﬆ). */
export const LIGATURE = /[\uFB00-\uFB06]/;
const LIGATURES = /[\uFB00-\uFB06]/g;

/**
 * A run's text as the passage keeps it: no NUL characters, and each ligature glyph as its letters
 * (FX20 J, T20-16: "ﬁeld" is "field", so a search for "field" finds it and the reply says it).
 * Only the ligatures are decomposed: full NFKC would also rewrite superscripts, fractions and
 * full-width forms that may carry meaning.
 */
export function plainPdfText(s: string): string {
  return s.replace(NUL, '').replace(LIGATURES, (ch) => ch.normalize('NFKC'));
}

const clean = (s: string) => plainPdfText(s);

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
      raw: item.str ?? '',
      x: Number(t[4]),
      y: Number(t[5]),
      width: Number(item.width ?? 0),
      height: Number(item.height),
      font: item.fontName,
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
  const cells: {
    text: string;
    x: number;
    end: number;
    raw: string;
    endUnknown: boolean;
  }[] = [];
  for (const run of line.runs) {
    const cell = cells[cells.length - 1];
    // FX21 E (TA-15): a run pdfjs gives no width (a Devanagari conjunct glyph, "ल्क") has no
    // known end, so the gap after it is measured from its start: within two letters of the font
    // it is the next word, not the next cell ("शुल्क तक्ता" was split and lost its heading). A run
    // ending in Devanagari may be short by a conjunct pdfjs measured as nothing ("प्र" + "ति"):
    // its reach is a letter and a half.
    const reach = !cell
      ? 0
      : cell.endUnknown
        ? UNKNOWN_END_GAP * run.height
        : DEVANAGARI_END.test(cell.text)
          ? Math.max(CELL_GAP, DEVANAGARI_GAP * run.height)
          : CELL_GAP;
    if (cell && run.x - cell.end <= reach) {
      // Runs that touch, or meet at a ligature glyph, are one word (FX20 J): no space between.
      const touches =
        run.x - cell.end <= SAME_WORD_GAP * run.height ||
        LIGATURE.test(cell.raw.slice(-1)) ||
        LIGATURE.test(run.raw.charAt(0));
      cell.raw = run.raw;
      cell.text +=
        touches || cell.text.endsWith(' ') || run.str.startsWith(' ')
          ? run.str
          : ` ${run.str}`;
      cell.end = run.x + run.width;
      cell.endUnknown = !(run.width > 0);
    } else {
      cells.push({
        text: run.str,
        x: run.x,
        end: run.x + run.width,
        raw: run.raw,
        endUnknown: !(run.width > 0),
      });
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

/** Two lines of a table this close (times the tightest gap in it) are one row's wrapped cells. */
const WRAP_GAP = 1.25;

/** The column a cell sits under, or -1. */
const columnOf = (header: { text: string; x: number }[], x: number) =>
  header.findIndex((h) => Math.abs(h.x - x) <= COLUMN_SLACK);

/**
 * FIX-14DEC (P10, Pustak Pitara): a table's rows, from all the lines of the table at once.
 *
 * pdfjs gives a table's text cell by cell, so a cell that wraps ("Sun 18 Jan and Sun 25 Jan, 2-5"
 * / "pm") splits its row into several "lines", one cell each. Read line by line, the row ended at
 * the wrap, the next row was taken for a header, and the rows after it came out as "Spoken English
 * circle: Garhwali folk tales evening; …; 15: 60": the folk evening's 60 seats were said as 15.
 * Here every cell of the table is placed by its column and height; lines closer than the table's
 * row spacing are one row's wrapped lines.
 */
function tableRows(
  header: { text: string; x: number }[],
  block: Line[],
): {
  rows: { text: string; columns: number }[];
  rowOf: (line: Line) => number;
} {
  const cells = block.flatMap((line) =>
    cellsOf(line).map((cell) => ({
      ...cell,
      y: line.y,
      height: line.height,
      column: columnOf(header, cell.x),
    })),
  );
  // The table's lines, top to bottom.
  const ys: number[] = [];
  for (const cell of [...cells].sort((a, b) => b.y - a.y)) {
    const last = ys[ys.length - 1];
    if (last === undefined || last - cell.y > Math.max(1, 0.3 * cell.height)) {
      ys.push(cell.y);
    }
  }
  const gaps = ys.slice(1).map((y, i) => ys[i] - y);
  const tightest = gaps.length ? Math.min(...gaps) : 0;
  const widest = gaps.length ? Math.max(...gaps) : 0;
  // Every gap alike: a row per line. Otherwise the tight gaps are wraps inside a row.
  const wraps = widest > tightest * WRAP_GAP;
  const rowOfY = new Map<number, number>();
  let count = 0;
  ys.forEach((y, i) => {
    if (i > 0 && (!wraps || gaps[i - 1] > tightest * WRAP_GAP)) count += 1;
    rowOfY.set(y, count);
  });
  const rowAt = (y: number) =>
    rowOfY.get(ys.find((ly) => Math.abs(ly - y) <= 1) ?? y) ?? 0;
  const grid: string[][][] = ys.length
    ? Array.from({ length: count + 1 }, () => header.map(() => []))
    : [];
  for (const cell of [...cells].sort((a, b) => b.y - a.y || a.x - b.x)) {
    grid[rowAt(cell.y)][cell.column].push(cell.text);
  }
  return {
    rows: grid.map((columns) => ({
      text: columns
        .map((parts, i) =>
          parts.length ? `${header[i].text}: ${parts.join(' ')}` : '',
        )
        .filter(Boolean)
        .join('; '),
      columns: columns.filter((parts) => parts.length).length,
    })),
    rowOf: (line) => rowAt(line.y),
  };
}

/**
 * FX21 E (TA-22): whether a two-cell line heads a two-column table. Two cells side by side are
 * also a label and its value ("Phone   020-4000 5678") or two columns of prose, so more is asked
 * than of a wider table: both cells short labels with no digits, every run with a font, and the
 * line below set in none of the header's fonts (a table's header is bold; a label list's labels
 * and values each repeat their own font on every line).
 */
function twoColumnHeader(
  line: Line,
  below: Line,
  cells: { text: string; x: number }[],
): boolean {
  if (
    cells.some(
      (c) => c.text.length > HEADER_MAX_CHARS || /\p{Nd}/u.test(c.text),
    )
  ) {
    return false;
  }
  const fonts = new Set(line.runs.map((r) => r.font));
  if (fonts.has(undefined) || below.runs.some((r) => !r.font)) return false;
  return below.runs.every((r) => !fonts.has(r.font));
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

  /**
   * FIX-14DEC (P10): the table under a header row, read from all its lines at once (see
   * `tableRows`): every line below whose cells sit under the header's columns, no further below
   * the table than a row. A last "row" with one column is the paragraph after the table, not a
   * row. Null when no row fills two columns: then it isn't a table.
   */
  const tableBelow = (index: number, header: { text: string; x: number }[]) => {
    const top = lines[index];
    const first = lines[index + 1];
    if (isHeading(first) || !underColumns(header, cellsOf(first))) return null;
    const rowGap = Math.max(1, top.y - first.y);
    const block: { line: Line; at: number }[] = [];
    let lowest = first.y;
    for (let j = index + 1; j < lines.length; j += 1) {
      const candidate = lines[j];
      const parts = cellsOf(candidate);
      if (!parts.length) continue;
      const fits =
        !isHeading(candidate) &&
        candidate.y < top.y &&
        parts.every((c) => columnOf(header, c.x) >= 0) &&
        lowest - candidate.y <= rowGap * 1.5;
      if (!fits) break;
      block.push({ line: candidate, at: j });
      lowest = Math.min(lowest, candidate.y);
    }
    let read = tableRows(
      header,
      block.map((b) => b.line),
    );
    while (
      read.rows.length > 1 &&
      read.rows[read.rows.length - 1].columns < 2
    ) {
      const last = read.rows.length - 1;
      const keep = block.filter((b) => read.rowOf(b.line) !== last);
      // Only lines at the end of the table can go: a lone row in the middle stays.
      if (keep.some((b, i) => b !== block[i])) break;
      block.length = keep.length;
      read = tableRows(
        header,
        block.map((b) => b.line),
      );
    }
    if (!block.length || !read.rows.some((r) => r.columns >= 2)) return null;
    return {
      filled: read.rows.filter((r) => r.columns >= 2).length,
      rows: read.rows.map((r) => r.text).filter(Boolean),
      last: block[block.length - 1].line,
      end: block[block.length - 1].at,
    };
  };

  /**
   * FX21 E (TA-15): a table whose header cell wraps ("BPL card holders" on two lines). Read with
   * the one-line header, the wrapped line was taken for the first row and the table ended there;
   * then a data row was taken for the header. Here the wrapped words join their header cells, and
   * the table is read under that header. Only tried when the one-line header found no table.
   */
  const belowWrappedHeader = (
    index: number,
    header: { text: string; x: number }[],
  ) => {
    const top = lines[index];
    const wrap = lines[index + 1];
    if (!wrap || !lines[index + 2] || isHeading(wrap)) return null;
    const parts = cellsOf(wrap);
    const gap = top.y - wrap.y;
    const wraps =
      parts.length > 0 &&
      parts.length < header.length &&
      gap > 0 &&
      gap <= PARAGRAPH_GAP * (spacing || Math.max(top.height, wrap.height)) &&
      parts.every((p) => columnOf(header, p.x) >= 0);
    if (!wraps) return null;
    const joined = header.map((h) => ({ ...h }));
    for (const p of parts) {
      const cell = joined[columnOf(header, p.x)];
      cell.text = `${cell.text} ${p.text}`;
    }
    return tableBelow(index + 1, joined);
  };

  let skipTo = -1;
  lines.forEach((line, index) => {
    if (index <= skipTo) return;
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
    // FX21 E (TA-22): or a two-column header set in its own font, with two full rows below (the
    // camp dates' "Camp | Date"); read as lines, each date lost its column.
    const next = lines[index + 1];
    const twoColumns =
      cells.length === 2 && next && twoColumnHeader(line, next, cells);
    let table =
      (cells.length >= 3 || twoColumns) && next
        ? tableBelow(index, cells)
        : null;
    if (table && twoColumns && table.filled < 2) table = null;
    if (!table && cells.length >= 3) table = belowWrappedHeader(index, cells);
    if (table) {
      // The header row itself says nothing on its own: each row below carries it, after the
      // break the next row adds.
      text = text.replace(/\n+$/, '');
      for (const row of table.rows) {
        // Each row is its own paragraph, however tight the table's lines.
        text = text.replace(/\n*$/, text ? '\n\n' : '');
        cut();
        text += row;
      }
      afterTable = true;
      previous = table.last;
      previousWasHeading = false;
      skipTo = table.end;
      return;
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
