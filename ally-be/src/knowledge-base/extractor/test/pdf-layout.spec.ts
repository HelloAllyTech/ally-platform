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

  it('keeps a row whole when its cells wrap (FIX-14DEC P10)', () => {
    // The items pdfjs gave for pustak-pitara-winter-programme-2027.pdf (14 Dec test): a wrapped
    // cell comes as its own line, after the row's other cells, in drawing order.
    const at = (str: string, ax: number, y: number): TextItem => ({
      ...item(str, y, 8.8, ax, false),
      width: str.length * 3.9,
    });
    const [c1, c2, c3, c4, c5] = [57, 187.4, 261.1, 408.5, 510.6];
    const page = layoutPage([
      item('Programmes', 651, 12.5, 57, false),
      at('Programme', c1, 630.7),
      at('Who', c2, 630.7),
      at('When', c3, 630.7),
      at('Fee', c4, 630.7),
      at('Seats', c5, 630.7),
      at('Kahani Ghar: Hindi story hour', c1, 613.7),
      at('Children 5-8', c2, 613.7),
      at('Every Saturday, 11 am-12 noon', c3, 613.7),
      at('Free', c4, 613.7),
      at('30', c5, 613.7),
      at('Comic-making workshop', c1, 596.7),
      at('Children 9-13', c2, 596.7),
      at('Sun 18 Jan and Sun 25 Jan, 2-5', c3, 596.7),
      at('pm', c3, 585.7),
      at('Rs 400 (materials', c4, 596.7),
      at('included)', c4, 585.7),
      at('20', c5, 596.7),
      at('Spoken English circle', c1, 568.7),
      at('Adults', c2, 568.7),
      at('Every Wednesday, 6-7:30 pm', c3, 568.7),
      at('Rs 200 a month', c4, 568.7),
      at('15', c5, 568.7),
      at('Garhwali folk tales evening', c1, 551.7),
      at('Everyone', c2, 551.7),
      at('Sat 14 Feb, 5-7 pm', c3, 551.7),
      at('Free', c4, 551.7),
      at('60', c5, 551.7),
      at('Book doctor: repair old books', c1, 534.7),
      at('Teens and', c2, 534.7),
      at('adults', c2, 523.7),
      at('Sun 8 Mar, 10 am-1 pm', c3, 534.7),
      at('Free', c4, 534.7),
      at('12', c5, 534.7),
      item('Membership and borrowing', 498, 12.5, 57, false),
      item('Children: Rs 100 a year.', 480, 8.8, 57, false),
    ])!;
    const rows = page.text
      .split('\n\n')
      .filter((p) => p.startsWith('Programme:'));
    expect(rows).toEqual([
      'Programme: Kahani Ghar: Hindi story hour; Who: Children 5-8; When: Every Saturday, 11 am-12 noon; Fee: Free; Seats: 30',
      'Programme: Comic-making workshop; Who: Children 9-13; When: Sun 18 Jan and Sun 25 Jan, 2-5 pm; Fee: Rs 400 (materials included); Seats: 20',
      'Programme: Spoken English circle; Who: Adults; When: Every Wednesday, 6-7:30 pm; Fee: Rs 200 a month; Seats: 15',
      'Programme: Garhwali folk tales evening; Who: Everyone; When: Sat 14 Feb, 5-7 pm; Fee: Free; Seats: 60',
      'Programme: Book doctor: repair old books; Who: Teens and adults; When: Sun 8 Mar, 10 am-1 pm; Fee: Free; Seats: 12',
    ]);
    expect(page.headings.map((h) => h.title)).toEqual([
      'Programmes',
      'Membership and borrowing',
    ]);
    expect(page.text).toContain('Membership and borrowing\n\nChildren: Rs 100');
  });

  it('reads a table whose every row wraps, first cell first (FIX-14DEC P10)', () => {
    // brahmaputra-mann-directory-2027.pdf: pdfjs gives each wrapped cell whole, one after another.
    const at = (str: string, ax: number, y: number): TextItem => ({
      ...item(str, y, 8.8, ax, false),
      width: str.length * 3.9,
    });
    const [c1, c2, c3, c4] = [57, 164.7, 272.5, 329.1];
    const page = layoutPage([
      at('Name', c1, 534.7),
      at('Helps with', c2, 534.7),
      at('Area', c3, 534.7),
      at('Phone', c4, 534.7),
      at('Mann Kendra', c1, 517.7),
      at('counselling room', c1, 506.7),
      at('Stress, sadness,', c2, 517.7),
      at('relationships', c2, 506.7),
      at('Chandmari', c3, 517.7),
      at('+91 361 245', c4, 517.7),
      at('7801', c4, 506.7),
      at('Dispur Psychiatry OPD', c1, 489.7),
      at('(district hospital)', c1, 478.7),
      at("Medicines, a doctor's", c2, 489.7),
      at('diagnosis', c2, 478.7),
      at('Dispur', c3, 489.7),
      at('+91 361 223', c4, 489.7),
      at('4100', c4, 478.7),
      at('We check every entry twice a year.', c1, 461.7),
    ])!;
    expect(page.text).toBe(
      'Name: Mann Kendra counselling room; Helps with: Stress, sadness, relationships; Area: Chandmari; Phone: +91 361 245 7801\n\n' +
        "Name: Dispur Psychiatry OPD (district hospital); Helps with: Medicines, a doctor's diagnosis; Area: Dispur; Phone: +91 361 223 4100\n\n" +
        'We check every entry twice a year.',
    );
  });

  it('a paragraph at the first column right after a table is not a row', () => {
    const cols = [57, 200, 400];
    const page = layoutPage([
      item('Workshop', 700, 9, cols[0], false),
      item('Dates', 700, 9, cols[1], false),
      item('Fee', 700, 9, cols[2], false),
      item('Gond painting', 683, 9, cols[0], false),
      item('Sat 9 Jan', 683, 9, cols[1], false),
      item('Rs 800', 683, 9, cols[2], false),
      item('Register on WhatsApp at 98260 41177.', 655, 9, cols[0], false),
    ])!;
    expect(page.text).toBe(
      'Workshop: Gond painting; Dates: Sat 9 Jan; Fee: Rs 800\n\nRegister on WhatsApp at 98260 41177.',
    );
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
