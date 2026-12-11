import { chunkDocument } from '../../util/chunker';
import { layoutPage } from '../pdf-layout';
import { extractPdf, type TextItem } from '../pdf.extractor';
import { fakePdfjs } from './fixture';

/**
 * RX1 B1: a PDF page read with its layout. The items copy the shape pdfjs gave for the 11 Dec
 * test PDFs (nirmal-clinic-first-visit.pdf, kalakriti-winter-programme-2027.pdf): a two-line
 * title at 18 pt, 14 pt headings, 10 pt body lines 12 pt apart, paragraphs 32 pt apart.
 */
let x = 78;
const item = (
  str: string,
  y: number,
  height = 10,
  at = x,
  hasEOL = true,
): TextItem => ({
  str,
  hasEOL,
  height,
  width: str.length * height * 0.5,
  transform: [height, 0, 0, height, at, y],
});
// pdfjs puts an empty item with the line break before each new block.
const gap = (y: number): TextItem => ({
  str: '',
  hasEOL: true,
  height: 0,
  width: 0,
  transform: [1, 0, 0, 1, 78, y],
});

const NIRMAL: TextItem[] = [
  item('Nirmal Child Development Clinic, Pune: Your First', 745.9, 18, 83.6),
  item('Visit', 723.9, 18, 278.6, false),
  gap(703.9),
  item('Nirmal is a child development clinic in Kothrud, Pune.', 703.9),
  item('We see children from birth to 16 years.', 691.9, 10, x, false),
  gap(659.9),
  item('Waiting list', 659.9, 14, x, false),
  gap(639.9),
  item('The wait for a first assessment is about 6', 639.9),
  item('to 8 weeks. Children under 3 are seen within 2 weeks.', 627.9),
  item('We call families in the order they joined.', 615.9, 10, x, false),
  gap(583.9),
  item('Fees', 583.9, 14, x, false),
  gap(563.9),
  item('First assessment: Rs 1,500. Therapy sessions: Rs 600 each.', 563.9),
  item('We accept UPI, cards and cash.', 551.9, 10, x, false),
];

describe('layoutPage (RX1 B1)', () => {
  it('keeps paragraphs apart and finds the headings, a wrapped title as one', () => {
    const page = layoutPage(NIRMAL)!;
    expect(page.headings.map((h) => h.title)).toEqual([
      'Nirmal Child Development Clinic, Pune: Your First Visit',
      'Waiting list',
      'Fees',
    ]);
    for (const h of page.headings) {
      expect(page.text.slice(h.start, h.end)).toBe(h.title);
    }
    expect(page.text).toContain(
      'Waiting list\n\nThe wait for a first assessment is about 6\nto 8 weeks.',
    );
    expect(page.text).toContain('joined.\n\nFees\n\nFirst assessment');
  });

  it('reads a table a row at a time, each cell with its column', () => {
    x = 25.8;
    const cols = [25.8, 184.4, 403.4];
    const row = (y: number, cells: string[]): TextItem[] =>
      cells.map((c, i) => item(c, y, 9, cols[i], i === cells.length - 1));
    const page = layoutPage([
      item('Programme at a glance', 647.9, 14, 78, false),
      ...row(625.9, ['Workshop', 'Dates', 'Fee']),
      ...row(607.9, ['Gond painting', 'Sat 9 Jan 2027', 'Rs 800']),
      ...row(589.9, ['Clay and pottery wheel', 'Every Saturday', 'Rs 2,400']),
      item('Register on WhatsApp at 98260 41177.', 560, 10, 78),
      item('A seat is confirmed after payment.', 548, 10, 78),
      item('Cancel 48 hours before for a full refund.', 536, 10, 78),
    ])!;
    expect(page.text).toContain(
      'Workshop: Gond painting; Dates: Sat 9 Jan 2027; Fee: Rs 800\n\n' +
        'Workshop: Clay and pottery wheel; Dates: Every Saturday; Fee: Rs 2,400',
    );
    expect(page.text).not.toMatch(/^Workshop Dates Fee$/m);
    expect(page.text).toContain('Rs 2,400\n\nRegister on WhatsApp');
    // The second row and the text after the table each open a passage; the first row stays with
    // its heading.
    expect(
      page.cuts.map((c) => page.text.slice(c.start, c.start + 20)),
    ).toEqual(['Workshop: Clay and p', 'Register on WhatsApp']);
    expect(page.cuts.map((c) => c.title)).toEqual([
      'Programme at a glance',
      'Programme at a glance',
    ]);
  });

  it('keeps the lines of an evenly, widely spaced page together', () => {
    const page = layoutPage([
      item('Widow pension: Aadhaar, death certificate,', 764, 13, 78),
      item('bank passbook. Age 18 or above.', 746, 13, 78),
      item('e-Shram card: Aadhaar and a bank account.', 728, 13, 78),
    ])!;
    expect(page.text).toBe(
      'Widow pension: Aadhaar, death certificate,\nbank passbook. Age 18 or above.\ne-Shram card: Aadhaar and a bank account.',
    );
    expect(page.headings).toEqual([]);
  });

  it('gives up without positions, so the caller keeps the plain join', () => {
    expect(layoutPage([{ str: 'Hello', hasEOL: true }])).toBeNull();
  });

  it('gives a PDF its sections, so each heading is its own passage', async () => {
    const doc = await extractPdf(Buffer.from('x'), async () =>
      fakePdfjs({ pages: [NIRMAL, NIRMAL] as never }),
    );
    expect(doc.sections.map((s) => s.path)).toEqual([
      'Nirmal Child Development Clinic, Pune: Your First Visit',
      'Waiting list',
      'Fees',
      'Nirmal Child Development Clinic, Pune: Your First Visit',
      'Waiting list',
      'Fees',
    ]);
    for (const section of doc.sections) {
      expect(doc.text.slice(section.start).startsWith(section.path)).toBe(true);
    }
    // Before: no sections, so no chunk had a heading and none was cut at one.
    const chunks = chunkDocument(doc);
    expect(chunks.every((c) => c.sectionPath)).toBe(true);
    expect([...new Set(chunks.map((c) => c.sectionPath))]).toEqual([
      'Nirmal Child Development Clinic, Pune: Your First Visit',
      'Waiting list',
      'Fees',
    ]);
    expect(chunks.find((c) => c.sectionPath === 'Fees')?.text).toContain(
      'Rs 1,500',
    );
    expect(chunks.find((c) => c.sectionPath === 'Fees')?.pageFrom).toBe(1);
  });
});
