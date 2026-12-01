/**
 * The chapter's text as one string, and the maps between that string and the DOM.
 *
 * Anchors (anchor.ts) are stored against this string, never against markup, so the
 * way it is built must be stable: the same chapter always flattens to the same text,
 * whether a "Going deeper" part is open or folded, and whether a diagram has been
 * drawn yet. That is why folded blocks still count (they are in the DOM, only
 * hidden) while drawn diagrams, glossary cards and heading-link icons — which
 * appear and disappear with interaction — are skipped.
 */

/** Text under these is not part of the chapter's own words. */
const SKIPPED =
  "svg, figure, script, style, .book-term__card, .book-h__anchor, [data-book-noanchor]";
const BLOCKS =
  "p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th, tr, section, aside, div, ul, ol, table, figure";

type Entry = { node: Text; start: number; end: number };
export type TextMap = { text: string; entries: Entry[] };

const blockOf = (node: Node): Element | null => node.parentElement?.closest(BLOCKS) ?? null;

/**
 * Flattens `root`. Different blocks are separated by a single "\n" so two
 * paragraphs never run together ("…end.Next…"), which would also make a selection
 * that spans a paragraph break look like one sentence.
 */
export const buildTextMap = (root: HTMLElement): TextMap => {
  const entries: Entry[] = [];
  let text = "";
  let lastBlock: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const node = n as Text;
    const value = node.data;
    if (!value) continue;
    if (node.parentElement?.closest(SKIPPED)) continue;
    const block = blockOf(node);
    if (text && block !== lastBlock && !text.endsWith("\n")) text += "\n";
    lastBlock = block;
    entries.push({ node, start: text.length, end: text.length + value.length });
    text += value;
  }
  return { text, entries };
};

/** The offset in the flattened text of a DOM point (a text node + offset, or an element + child index). */
export const offsetOfPoint = (map: TextMap, node: Node, offset: number): number => {
  if (node.nodeType === Node.TEXT_NODE) {
    const hit = map.entries.find(e => e.node === node);
    if (hit) return hit.start + Math.min(offset, hit.end - hit.start);
  }
  // An element boundary (or a skipped text node): the first mapped text at or after it.
  const ref: Node | null =
    node.nodeType === Node.TEXT_NODE ? node : (node.childNodes[offset] ?? null);
  if (!ref) {
    // After the node's last child: the first text that follows the node itself.
    const after = map.entries.find(
      e =>
        node.compareDocumentPosition(e.node) & Node.DOCUMENT_POSITION_FOLLOWING &&
        !(node.compareDocumentPosition(e.node) & Node.DOCUMENT_POSITION_CONTAINED_BY),
    );
    return after ? after.start : map.text.length;
  }
  const next = map.entries.find(e => {
    if (e.node === ref) return true;
    const pos = ref.compareDocumentPosition(e.node);
    return (
      !!(pos & Node.DOCUMENT_POSITION_FOLLOWING) || !!(pos & Node.DOCUMENT_POSITION_CONTAINED_BY)
    );
  });
  return next ? next.start : map.text.length;
};

/** A DOM Range covering `[start, end)` of the flattened text, or null if it maps to nothing. */
export const rangeOf = (map: TextMap, start: number, end: number): Range | null => {
  const first = map.entries.find(e => e.end > start);
  const last = [...map.entries].reverse().find(e => e.start < end);
  if (!first || !last || end <= start) return null;
  const range = document.createRange();
  try {
    range.setStart(first.node, Math.max(0, start - first.start));
    range.setEnd(last.node, Math.min(last.node.data.length, end - last.start));
  } catch {
    return null;
  }
  return range.collapsed ? null : range;
};

/** The selection as offsets in `map`, if it is a non-empty selection wholly inside `root`. */
export const selectionOffsets = (
  root: HTMLElement,
  map: TextMap,
  selection: Selection | null,
): { start: number; end: number; range: Range } | null => {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const start = offsetOfPoint(map, range.startContainer, range.startOffset);
  const end = offsetOfPoint(map, range.endContainer, range.endOffset);
  if (end <= start) return null;
  return { start, end, range };
};
