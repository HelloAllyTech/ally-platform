/**
 * Splits an HTML document into pieces that can be translated one by one.
 *
 * A long article sent to the model in one go can come back with a tag missing
 * (94 tags in, 93 out), and the translation is then rejected. Pieces with a
 * few dozen tags each almost never lose one. Joining the translated pieces in
 * order gives back the document's tag sequence exactly.
 *
 * - Top-level blocks (`<p>`, `<ul>`, `<h2>`…) become their own pieces.
 * - Inline tags (`<strong>`, `<a>`…) and void tags (`<br>`) at the top level
 *   stay in the surrounding run of text, so a sentence is never cut in two.
 * - A block with more than `maxTags` tags (a long list, a wrapper `<div>`) is
 *   opened: its own opening and closing tags are kept as they are, and its
 *   inside is split the same way.
 * - Whitespace between blocks is kept as it is and never translated.
 */
export interface HtmlTranslationPiece {
  text: string;
  translate: boolean;
}

const TAG_PATTERN = /<\/?([a-zA-Z][\w-]*)[^>]*>/g;

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

const INLINE_TAGS = new Set([
  'a',
  'abbr',
  'b',
  'bdi',
  'bdo',
  'cite',
  'code',
  'del',
  'dfn',
  'em',
  'i',
  'ins',
  'kbd',
  'mark',
  'q',
  's',
  'samp',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'time',
  'u',
  'var',
]);

export function countHtmlTags(html: string): number {
  return (html.match(TAG_PATTERN) ?? []).length;
}

export function splitHtmlForTranslation(
  html: string,
  maxTags = 24,
): HtmlTranslationPiece[] {
  const pieces: HtmlTranslationPiece[] = [];
  const push = (text: string) => {
    if (!text) return;
    pieces.push({ text, translate: text.trim() !== '' });
  };

  for (const block of splitTopLevel(html)) {
    if (!block.isElement || countHtmlTags(block.text) <= maxTags) {
      push(block.text);
      continue;
    }
    const open = block.text.match(/^<[a-zA-Z][\w-]*[^>]*>/)?.[0];
    const close = block.text.match(/<\/[a-zA-Z][\w-]*\s*>$/)?.[0];
    if (!open || !close || open.length + close.length > block.text.length) {
      push(block.text);
      continue;
    }
    const inner = block.text.slice(
      open.length,
      block.text.length - close.length,
    );
    pieces.push({ text: open, translate: false });
    pieces.push(...splitHtmlForTranslation(inner, maxTags));
    pieces.push({ text: close, translate: false });
  }

  return mergeFixed(pieces);
}

interface TopLevelBlock {
  text: string;
  /** A single block-level element, from its opening tag to its closing tag. */
  isElement: boolean;
}

function splitTopLevel(html: string): TopLevelBlock[] {
  const blocks: TopLevelBlock[] = [];
  const stack: string[] = [];
  let start = 0;
  let blockOpen = false;

  const cut = (end: number, isElement: boolean) => {
    if (end > start) blocks.push({ text: html.slice(start, end), isElement });
    start = end;
  };

  for (const match of html.matchAll(TAG_PATTERN)) {
    const tag = match[0];
    const name = match[1].toLowerCase();
    const index = match.index ?? 0;
    const end = index + tag.length;
    const closing = tag.startsWith('</');
    const selfClosing = VOID_TAGS.has(name) || tag.endsWith('/>');

    if (closing) {
      const at = stack.lastIndexOf(name);
      if (at !== -1) stack.length = at;
      if (blockOpen && stack.length === 0) {
        cut(end, true);
        blockOpen = false;
      }
      continue;
    }
    if (selfClosing) continue;

    if (stack.length === 0 && !INLINE_TAGS.has(name)) {
      cut(index, false);
      blockOpen = true;
    }
    stack.push(name);
  }

  cut(html.length, false);
  return blocks;
}

/** Joins neighbouring pieces that are not translated, so there are fewer. */
function mergeFixed(pieces: HtmlTranslationPiece[]): HtmlTranslationPiece[] {
  const merged: HtmlTranslationPiece[] = [];
  for (const piece of pieces) {
    const last = merged[merged.length - 1];
    if (last && !last.translate && !piece.translate) last.text += piece.text;
    else merged.push({ ...piece });
  }
  return merged;
}
