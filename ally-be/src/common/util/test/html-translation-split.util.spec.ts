import {
  countHtmlTags,
  splitHtmlForTranslation,
} from '../html-translation-split.util';

const join = (html: string, maxTags?: number) =>
  splitHtmlForTranslation(html, maxTags)
    .map((piece) => piece.text)
    .join('');

describe('splitHtmlForTranslation', () => {
  it('puts each top-level block in its own piece and keeps whitespace aside', () => {
    const html =
      '<h2>Title</h2>\n<p>One <strong>bold</strong> line.</p>\n<p>Two<br>lines</p>';
    expect(splitHtmlForTranslation(html)).toEqual([
      { text: '<h2>Title</h2>', translate: true },
      { text: '\n', translate: false },
      { text: '<p>One <strong>bold</strong> line.</p>', translate: true },
      { text: '\n', translate: false },
      { text: '<p>Two<br>lines</p>', translate: true },
    ]);
    expect(join(html)).toBe(html);
  });

  it('keeps top-level inline tags inside their sentence', () => {
    const html =
      'Plain text with <em>emphasis</em> and <a href="x">a link</a>.<p>Next</p>';
    expect(splitHtmlForTranslation(html)).toEqual([
      {
        text: 'Plain text with <em>emphasis</em> and <a href="x">a link</a>.',
        translate: true,
      },
      { text: '<p>Next</p>', translate: true },
    ]);
  });

  it('opens a big wrapper or list and keeps its own tags untranslated', () => {
    const items = Array.from(
      { length: 6 },
      (_, i) => `<li>Item ${i}</li>`,
    ).join('');
    const html = `<div class="a"><p>Intro</p><ul>${items}</ul></div>`;
    const pieces = splitHtmlForTranslation(html, 4);

    expect(pieces[0]).toEqual({ text: '<div class="a">', translate: false });
    expect(pieces).toContainEqual({ text: '<p>Intro</p>', translate: true });
    expect(pieces).toContainEqual({ text: '<li>Item 3</li>', translate: true });
    expect(pieces[pieces.length - 1]).toEqual({
      text: '</ul></div>',
      translate: false,
    });
    expect(
      pieces.every((p) => !p.translate || countHtmlTags(p.text) <= 4),
    ).toBe(true);
    expect(join(html, 4)).toBe(html);
  });

  it('gives back the original document for broken HTML too', () => {
    const html = '<p>Unclosed <b>bold<p>Second</p></div>tail';
    expect(join(html)).toBe(html);
  });
});
