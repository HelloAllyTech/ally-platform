import { layoutPage, plainPdfText } from '../pdf-layout';
import { joinTextItems, type TextItem } from '../pdf.extractor';

/**
 * FX20 J (T20-16): the farmers' brochure answered "fi eld". pdfjs split the word into two runs at
 * the "ﬁ" ligature glyph, and both joins put a space between runs. A ligature reads as its
 * letters, and runs that touch (or meet at a ligature) are one word.
 */
const run = (str: string, x: number, width: number, y = 700): TextItem => ({
  str,
  hasEOL: false,
  height: 10,
  width,
  transform: [10, 0, 0, 10, x, y],
});

describe('PDF ligatures (FX20 J)', () => {
  it('reads every Latin ligature glyph as its letters', () => {
    expect(plainPdfText('ﬁeld ﬂow oﬀer oﬃce baﬄe')).toBe(
      'field flow offer office baffle',
    );
    // Only the ligatures: a superscript or a full-width digit is left as written.
    expect(plainPdfText('m² ２')).toBe('m² ２');
    expect(plainPdfText('a\u0000b')).toBe('ab');
  });

  it('keeps a word split at a ligature glyph whole, with positions', () => {
    const page = layoutPage([
      run('Keep the crop in the ', 78, 100),
      run('ﬁ', 178, 5),
      run('eld until the survey.', 183, 95),
    ])!;
    expect(page.text).toBe('Keep the crop in the field until the survey.');
  });

  it('keeps touching runs one word and spaced runs two', () => {
    const page = layoutPage([
      run('Soil', 78, 20),
      run('health', 98, 30), // touches: one word
      run('card', 131, 20), // 3 pt apart at 10 pt: a space
    ])!;
    expect(page.text).toBe('Soilhealth card');
  });

  it('keeps a word split at a ligature glyph whole, without positions', () => {
    expect(
      joinTextItems([{ str: 'in the ' }, { str: 'ﬁ' }, { str: 'eld.' }]),
    ).toBe('in the field. ');
    expect(joinTextItems([{ str: 'oﬃ' }, { str: 'ce' }])).toBe('office ');
    expect(joinTextItems([{ str: 'Ask' }, { str: 'directly' }])).toBe(
      'Ask directly ',
    );
  });

  it('never leaves a ligature split in a page of text', () => {
    const page = layoutPage([
      run('The ', 78, 18),
      run('ﬂ', 96, 5),
      run('ood ', 101, 18),
      run('oﬀ', 122, 12),
      run('ice is open.', 134, 50),
    ])!;
    expect(page.text).toBe('The flood office is open.');
    expect(page.text).not.toMatch(/\b(?:f|fi|fl|ff|ffi|ffl) [a-z]/);
  });
});
