import {
  HANDBOOK_CHUNK_MAX_CHARS,
  HANDBOOK_CHUNK_TARGET_CHARS,
} from '../../constants/handbook.constants';
import { chunkDocument } from '../chunk.util';

const para = (n: number, label = 'x') => `${label} `.repeat(n).trim() + '.';

describe('chunkDocument', () => {
  it('packs paragraphs up to the target size', () => {
    // Each paragraph is about 1,200 characters, so twelve of them cannot fit one 9,000-char chunk.
    const text = Array.from({ length: 12 }, () => para(600)).join('\n\n');
    const chunks = chunkDocument(text);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.text.length).toBeLessThanOrEqual(HANDBOOK_CHUNK_TARGET_CHARS);
    }
  });

  it('never spans two headings', () => {
    const a = para(200, 'alpha');
    const b = para(200, 'beta');
    const text = `${a}\n\n${b}`;
    const chunks = chunkDocument(text, [
      { path: 'One', start: 0, end: a.length },
      { path: 'Two', start: a.length + 2, end: text.length },
    ]);
    expect(chunks.map((c) => c.heading)).toEqual(['One', 'Two']);
    expect(chunks[0].text).not.toContain('beta');
    expect(chunks[1].text).not.toContain('alpha');
  });

  it('keeps text that precedes the first heading', () => {
    const intro = para(150, 'intro');
    const body = para(150, 'body');
    const text = `${intro}\n\n${body}`;
    const chunks = chunkDocument(text, [
      { path: 'Main', start: intro.length + 2, end: text.length },
    ]);
    expect(chunks[0].text).toContain('intro');
  });

  it('splits an over-long paragraph on sentence ends', () => {
    const sentence = 'This is one sentence about models and data. ';
    const long = sentence.repeat(
      Math.ceil((HANDBOOK_CHUNK_MAX_CHARS * 2) / sentence.length),
    );
    const chunks = chunkDocument(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.text.length).toBeLessThanOrEqual(HANDBOOK_CHUNK_MAX_CHARS);
    }
  });

  it('hard-cuts debris with no sentence ends', () => {
    const debris = 'a'.repeat(HANDBOOK_CHUNK_MAX_CHARS * 2);
    const chunks = chunkDocument(debris);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.text.length).toBeLessThanOrEqual(HANDBOOK_CHUNK_MAX_CHARS);
    }
  });

  it('returns nothing for empty text', () => {
    expect(chunkDocument('   \n\n  ')).toEqual([]);
  });
});
