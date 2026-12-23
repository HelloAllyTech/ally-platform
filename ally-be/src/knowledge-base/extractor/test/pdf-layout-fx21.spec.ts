import { chunkDocument } from '../../util/chunker';
import { layoutPage } from '../pdf-layout';
import { extractPdf, type TextItem } from '../pdf.extractor';
import { fakePdfjs } from './fixture';

/**
 * FX21 E: the layout fixes behind TA-15 and TA-22, on invented pages shaped like the Chrome-made
 * brochure (11 pt body, 14 pt headings, rows 25 pt apart, table headers in their own bold font).
 *
 * - TA-22: "When is the next library fair?" had no date. The dates sat in a two-column table
 *   ("Fair | Date"), and only tables of three or more columns were read as tables, so each date
 *   lost its column and its heading.
 * - TA-15: a heading or a cell whose Devanagari conjunct pdfjs measured as nothing ("ल्क", "प्र")
 *   was split in two, so the heading was lost and the fee table misread; and a header cell that
 *   wraps ("BPL card / holders") ended the table at its second line.
 */
const run = (
  str: string,
  x: number,
  y: number,
  options: { width?: number; height?: number; font?: string } = {},
): TextItem => ({
  str,
  hasEOL: false,
  height: options.height ?? 11,
  width: options.width ?? str.length * 5.5,
  transform: [11, 0, 0, 11, x, y],
  fontName: options.font ?? 'body',
});

const BOLD = { font: 'bold' };

/** A heading, a sentence, and a two-column table of fair dates. */
const FAIR_PAGE: TextItem[] = [
  run('Free book fair', 51, 600, { height: 14, font: 'head' }),
  run('On the first Saturday of the month, at the Aundh library.', 51, 570),
  run('Fair', 58, 540, BOLD),
  run('Date', 247, 540, BOLD),
  run('January fair', 58, 515),
  run('Saturday 2 January 2027', 247, 515),
  run('February fair', 58, 490),
  run('Saturday 6 February 2027', 247, 490),
  run('For volunteers', 51, 450, { height: 14, font: 'head' }),
  run('Call the desk to help at a fair.', 51, 420),
];

describe('PDF layout (FX21 E)', () => {
  it('reads a two-column table with its header in its own font, a row at a time (TA-22)', () => {
    const page = layoutPage(FAIR_PAGE)!;
    expect(page.text).toContain(
      'Fair: January fair; Date: Saturday 2 January 2027',
    );
    expect(page.text).toContain(
      'Fair: February fair; Date: Saturday 6 February 2027',
    );
    expect(page.headings.map((h) => h.title)).toEqual([
      'Free book fair',
      'For volunteers',
    ]);
    // Each row opens its own passage under the heading above it.
    expect(page.cuts.map((c) => c.title)).toEqual([
      'Free book fair',
      'Free book fair',
    ]);
  });

  it('keeps each date with its fair and the heading in one passage (TA-22)', async () => {
    const doc = await extractPdf(Buffer.from('x'), async () =>
      fakePdfjs({ pages: [FAIR_PAGE] as never }),
    );
    const chunks = chunkDocument(doc);
    const january = chunks.find((c) => c.text.includes('2 January 2027'))!;
    expect(january.text).toContain('January fair');
    expect(january.text).toContain('Date:');
    expect(january.sectionPath).toBe('Free book fair');
  });

  it('leaves a label and its value alone: same fonts on every line, so not a table', () => {
    const page = layoutPage([
      run('Contact', 51, 600, { height: 14, font: 'head' }),
      run('Desk', 58, 570, BOLD),
      run('Aundh library', 247, 570),
      run('Hours', 58, 545, BOLD),
      run('Mornings only', 247, 545),
      run('Helper', 58, 520, BOLD),
      run('Ask for Leela', 247, 520),
    ])!;
    expect(page.text).not.toContain('Desk:');
    expect(page.text).toContain('Hours Mornings only');
  });

  it('reads two cells without fonts as before: not a table', () => {
    const plain = FAIR_PAGE.map((item) => ({ ...item, fontName: undefined }));
    const page = layoutPage(plain)!;
    expect(page.text).not.toContain('Fair: January fair');
    expect(page.text).toContain('January fair Saturday 2 January 2027');
  });

  it('keeps a heading whole when pdfjs gives a conjunct no width (TA-15)', () => {
    // "शुल्क तक्ता": "ल्क" comes with width 0, so the gap to "तक्ता" looked like a column gap.
    const page = layoutPage([
      run('३.', 51, 700, { height: 14, width: 12, font: 'head' }),
      run('शु', 67, 700, { height: 14, width: 11, font: 'head' }),
      run('ल्क', 78, 700, { height: 14, width: 0, font: 'head' }),
      run('तक्ता / Fee table', 100, 700, {
        height: 14,
        width: 100,
        font: 'head',
      }),
      run('Fees can be paid in cash or by UPI.', 51, 670),
    ])!;
    expect(page.headings.map((h) => h.title)).toEqual([
      '३. शुल्क तक्ता / Fee table',
    ]);
  });

  it('reads a table whose header cell wraps, Devanagari cells whole (TA-15)', () => {
    const page = layoutPage([
      run('Service', 58, 730, BOLD),
      run('Fee', 306, 730, BOLD),
      run('Members of', 403, 730, BOLD),
      run('the club', 403, 714, BOLD),
      run('Reading hour', 58, 688),
      // "प्र" measured short: "ति भेट" starts 10 pt after it.
      run('₹40 प्र', 306, 688, { width: 24 }),
      run('ति भेट', 340, 688, { width: 20 }),
      run('₹10', 403, 688),
      run('Book binding', 58, 662),
      run('₹90', 306, 662),
      run('₹30', 403, 662),
    ])!;
    expect(page.text).toContain(
      'Service: Reading hour; Fee: ₹40 प्र ति भेट; Members of the club: ₹10',
    );
    expect(page.text).toContain(
      'Service: Book binding; Fee: ₹90; Members of the club: ₹30',
    );
  });
});
