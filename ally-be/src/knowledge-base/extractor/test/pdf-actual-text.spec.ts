import {
  decodePdfString,
  markedContentOf,
  PdfObjects,
  withActualText,
  type ContentItem,
} from '../pdf-actual-text';
import { extractPdf, type TextItem } from '../pdf.extractor';
import { buildPdfFromStreams } from './fixture';

/**
 * FX21 E (TA-15): a Chrome-made Marathi brochure read as "ेष्ठ नागरक" for "ज्येष्ठ नागरिक".
 * Chrome draws a conjunct ("ज्ये") or a vowel sign before its consonant ("रि") as glyphs with no
 * Unicode, which pdfjs gives as NUL, and wraps each such cluster in
 * `/Span <</ActualText …>> BDC … EMC`. The span's text is now read from the page's content stream
 * and put in place of the glyphs. All text here is invented.
 */

/** "ज्ये" and "रि" as a PDF UTF-16BE hex string. */
const hex = (s: string) =>
  `<FEFF${[...s]
    .map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'))
    .join('')}>`;

/** A page's stream the way Chrome writes one: "ज्येष्ठ नागरिक" with two spans. */
const STREAM = [
  '/P <</MCID 0>> BDC',
  'BT /F1 12 Tf 72 720 Td',
  `/Span <</ActualText ${hex('ज्ये')}>> BDC`,
  '(\\000a) Tj',
  'EMC',
  '(xyz) Tj',
  '( ) Tj',
  '(na) Tj',
  `/Span <</ActualText ${hex('रि')}>> BDC`,
  '(\\000r) Tj',
  'EMC',
  '(k) Tj',
  'ET',
  'EMC',
].join('\n');

const at = (str: string, x: number, width: number): TextItem => ({
  str,
  hasEOL: false,
  height: 12,
  width,
  transform: [12, 0, 0, 12, x, 700],
  fontName: 'g_d0_f1',
});

/** What pdfjs gives for STREAM with `includeMarkedContent`: the NUL glyphs, the spans' bounds. */
const PDFJS_ITEMS: ContentItem[] = [
  { type: 'beginMarkedContentProps', tag: 'P' },
  { type: 'beginMarkedContentProps', tag: 'Span' },
  at('\u0000े', 72, 8),
  { type: 'endMarkedContent' },
  at('ष्ठ', 80, 14),
  at(' ', 94, 3),
  at('ना', 97, 12),
  at('ग', 109, 8),
  { type: 'beginMarkedContentProps', tag: 'Span' },
  at('\u0000र', 117, 9),
  { type: 'endMarkedContent' },
  at('क', 126, 8),
  { type: 'endMarkedContent' },
];

describe('PDF ActualText (FX21 E, TA-15)', () => {
  it('reads the marked-content operators and each span’s ActualText, in order', () => {
    expect(markedContentOf(STREAM)).toEqual([
      { tag: 'P', actualText: null },
      { tag: 'Span', actualText: 'ज्ये' },
      { tag: 'Span', actualText: 'रि' },
    ]);
  });

  it('is not fooled by "BDC" inside a shown string, and reads BMC and named properties', () => {
    const stream = [
      'BT (a BDC b) Tj (nested (BDC) here) Tj <42444320> Tj ET',
      '/Artifact BMC EMC',
      '/OC /oc1 BDC EMC',
      '/Span <</ActualText (fi)>> BDC (x) Tj EMC',
    ].join('\n');
    expect(markedContentOf(stream)).toEqual([
      { tag: 'Artifact', actualText: null },
      { tag: 'OC', actualText: null },
      { tag: 'Span', actualText: 'fi' },
    ]);
  });

  it('decodes UTF-16BE, UTF-8 and plain strings', () => {
    expect(decodePdfString('þÿ\u0009र\u0009ि')).toBe('रि');
    expect(
      decodePdfString('ï»¿' + Buffer.from('रि', 'utf8').toString('latin1')),
    ).toBe('रि');
    expect(decodePdfString('fi')).toBe('fi');
  });

  it('puts each span’s text in place of its glyphs, keeping positions', () => {
    const items = withActualText(PDFJS_ITEMS, markedContentOf(STREAM))!;
    expect(items.map((i) => i.str).join('')).toBe('ज्येष्ठ नागरिक');
    const ra = items.find((i) => i.str === 'रि')!;
    expect(ra.transform![4]).toBe(117);
    expect(ra.width).toBe(9);
  });

  it('keeps whitespace pdfjs put at a span’s edge out of the replaced glyphs', () => {
    // pdfjs can open a span with a space as wide as a table's column gap; merged into the span,
    // it moved the next cell's text into the previous cell.
    const items = withActualText(
      [
        at('Camp', 72, 30),
        { type: 'beginMarkedContentProps', tag: 'Span' },
        at(' ', 102, 150),
        at('\u0000ा', 252, 10),
        { type: 'endMarkedContent' },
      ],
      [{ tag: 'Span', actualText: 'ता' }],
    )!;
    expect(items.map((i) => [i.str, i.transform![4]])).toEqual([
      ['Camp', 72],
      [' ', 102],
      ['ता', 252],
    ]);
  });

  it('gives up (null) when the spans don’t line up, so pdfjs’s text is kept', () => {
    const marks = markedContentOf(STREAM);
    expect(withActualText(PDFJS_ITEMS.slice(1), marks)).toBeNull();
    expect(
      withActualText(PDFJS_ITEMS, [
        ...marks.slice(0, 2),
        { tag: 'Artifact', actualText: null },
      ]),
    ).toBeNull();
    // No ActualText at all: nothing to do.
    expect(
      withActualText(
        [{ type: 'beginMarkedContent', tag: 'P' }, at('x', 1, 1)],
        [{ tag: 'P', actualText: null }],
      ),
    ).toBeNull();
  });

  it('finds a page’s content stream in the file, compressed or not', () => {
    for (const compress of [false, true]) {
      const pdf = buildPdfFromStreams([STREAM, 'BT (two) Tj ET'], { compress });
      // Objects: contents 1 and 2, the font 3, the pages 4 and 5.
      const objects = new PdfObjects(pdf);
      expect(objects.pageContent({ num: 4, gen: 0 })).toBe(STREAM);
      expect(objects.pageContent({ num: 5, gen: 0 })).toBe('BT (two) Tj ET');
      expect(objects.pageContent({ num: 99, gen: 0 })).toBeNull();
    }
  });

  it('reads the page whole through extractPdf, falling back when the stream can’t be read', async () => {
    const pdf = buildPdfFromStreams([STREAM], { compress: true });
    const fake = (ref: { num: number; gen: number }) => () =>
      Promise.resolve({
        getDocument: () => ({
          promise: Promise.resolve({
            numPages: 1,
            getPage: () =>
              Promise.resolve({
                ref,
                getTextContent: () => Promise.resolve({ items: PDFJS_ITEMS }),
                cleanup: () => true,
              }),
          }),
        }),
      });

    const read = await extractPdf(pdf, fake({ num: 3, gen: 0 }));
    expect(read.text).toBe('ज्येष्ठ नागरिक');

    // A page this reader can't find: pdfjs's own text, NUL glyphs dropped, as before.
    const kept = await extractPdf(pdf, fake({ num: 42, gen: 0 }));
    expect(kept.text).toBe('ेष्ठ नागरक');
  });
});
