/**
 * FX21 E (TA-15): a PDF's `/ActualText`, so Devanagari conjuncts and vowel signs survive.
 *
 * Chrome and every Skia-made PDF (and Word, for some fonts) draw a shaped cluster such as "ज्ये"
 * or "रि" as glyphs that have no Unicode of their own: a half form, a conjunct, a vowel sign drawn
 * before its consonant. pdfjs reads those glyphs through the font's ToUnicode map, finds nothing
 * and gives NUL, so "ज्येष्ठ नागरिक" came out as "ेष्ठ नागरक". The producer wraps each such
 * cluster in a marked-content span that says what it really reads:
 *
 *     /Span <</ActualText <FEFF091C094D092F0947>>> BDC  …glyphs…  EMC
 *
 * pdfjs (v6) reports where each span begins and ends (`includeMarkedContent`) but not its
 * ActualText. So the page's content stream is read here, for the marked-content operators only,
 * and each span's text is put in place of the glyphs pdfjs gave for it.
 *
 * Safe by construction: the spans are matched to pdfjs's by position in the page's sequence of
 * marked-content operators, and only when both sequences have the same length and the same tags.
 * Anything this reader can't follow (a page dict in an object stream, a filter other than Flate,
 * a form XObject that pdfjs walks into) makes the sequences differ, and the page keeps pdfjs's
 * text as before.
 */
import * as zlib from 'zlib';
import type { TextItem } from './pdf.extractor';

/** One BMC/BDC operator of a content stream, in order. */
export interface MarkedContent {
  tag: string | null;
  /** The span's `/ActualText`, decoded; null when it has none. */
  actualText: string | null;
}

/** pdfjs's marked-content items (`getTextContent({ includeMarkedContent: true })`). */
export interface MarkedItem {
  type: 'beginMarkedContent' | 'beginMarkedContentProps' | 'endMarkedContent';
  tag?: string | null;
}

export type ContentItem = TextItem | MarkedItem;

const isMark = (item: ContentItem): item is MarkedItem =>
  typeof (item as MarkedItem)?.type === 'string';

const isBegin = (item: ContentItem) =>
  isMark(item) &&
  (item.type === 'beginMarkedContent' ||
    item.type === 'beginMarkedContentProps');

/** Whether a page has spans worth reading the content stream for. */
export function hasSpans(items: ContentItem[]): boolean {
  return items.some((i) => isBegin(i) && (i as MarkedItem).tag === 'Span');
}

/** The page's text items only, marked-content items dropped (what the layout reads). */
export function textItemsOf(items: ContentItem[]): TextItem[] {
  return items.filter((i): i is TextItem => !isMark(i));
}

// ---------------------------------------------------------------------------------------------
// Decoding a PDF string
// ---------------------------------------------------------------------------------------------

/** A PDF text string's bytes (latin1) as text: UTF-16BE with its BOM, UTF-8 with its, else latin1. */
export function decodePdfString(bytes: string): string {
  if (bytes.startsWith('þÿ')) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode(
        (bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1),
      );
    }
    return out;
  }
  if (bytes.startsWith('ï»¿')) {
    return Buffer.from(bytes.slice(3), 'latin1').toString('utf8');
  }
  // PDFDocEncoding matches latin1 for every letter a span would carry.
  return bytes;
}

// ---------------------------------------------------------------------------------------------
// Reading a content stream's marked-content operators
// ---------------------------------------------------------------------------------------------

type Operand =
  | { kind: 'name'; value: string }
  | { kind: 'string'; value: string }
  | { kind: 'dict'; value: Map<string, Operand> }
  | { kind: 'other' };

const WHITESPACE = /[\0\t\n\f\r ]/;
const DELIMITER = /[()<>[\]{}/%]/;

/**
 * The marked-content operators of a content stream (latin1), in order, with each span's
 * ActualText. A small tokenizer: strings, hex strings, names, dicts and arrays are read whole so
 * that "BDC" inside a shown string is never taken for the operator, and inline image data is
 * skipped.
 */
export function markedContentOf(content: string): MarkedContent[] {
  const out: MarkedContent[] = [];
  const stack: (Operand | '<<' | '[')[] = [];
  const n = content.length;
  let i = 0;

  const readLiteral = (): string => {
    // At "(": up to its matching ")", with escapes.
    let depth = 1;
    let s = '';
    i += 1;
    while (i < n && depth > 0) {
      const c = content[i];
      if (c === '\\') {
        const e = content[i + 1];
        i += 2;
        if (e === undefined) break;
        if (e === 'n') s += '\n';
        else if (e === 'r') s += '\r';
        else if (e === 't') s += '\t';
        else if (e === 'b') s += '\b';
        else if (e === 'f') s += '\f';
        else if (e === '\r') {
          if (content[i] === '\n') i += 1;
        } else if (e === '\n') {
          // A line continuation.
        } else if (/[0-7]/.test(e)) {
          let oct = e;
          while (oct.length < 3 && /[0-7]/.test(content[i] ?? '')) {
            oct += content[i];
            i += 1;
          }
          s += String.fromCharCode(parseInt(oct, 8) & 0xff);
        } else s += e;
        continue;
      }
      if (c === '(') depth += 1;
      if (c === ')') {
        depth -= 1;
        if (depth === 0) {
          i += 1;
          break;
        }
      }
      s += c;
      i += 1;
    }
    return s;
  };

  const readHex = (): string => {
    // At "<" (not "<<"): hex digits up to ">".
    const end = content.indexOf('>', i + 1);
    const hex = content
      .slice(i + 1, end === -1 ? n : end)
      .replace(/[^0-9a-fA-F]/g, '');
    i = end === -1 ? n : end + 1;
    const padded = hex.length % 2 ? `${hex}0` : hex;
    let s = '';
    for (let k = 0; k < padded.length; k += 2) {
      s += String.fromCharCode(parseInt(padded.slice(k, k + 2), 16));
    }
    return s;
  };

  const readRegular = (): string => {
    const start = i;
    while (
      i < n &&
      !WHITESPACE.test(content[i]) &&
      !DELIMITER.test(content[i])
    ) {
      i += 1;
    }
    return content.slice(start, i);
  };

  const closeDict = () => {
    const parts: (Operand | '<<' | '[')[] = [];
    while (stack.length && stack[stack.length - 1] !== '<<') {
      parts.unshift(stack.pop()!);
    }
    stack.pop();
    const map = new Map<string, Operand>();
    for (let k = 0; k + 1 < parts.length; k += 2) {
      const key = parts[k];
      const value = parts[k + 1];
      if (
        typeof key === 'object' &&
        key.kind === 'name' &&
        typeof value === 'object'
      ) {
        map.set(key.value, value);
      }
    }
    stack.push({ kind: 'dict', value: map });
  };

  const closeArray = () => {
    while (stack.length && stack[stack.length - 1] !== '[') stack.pop();
    stack.pop();
    stack.push({ kind: 'other' });
  };

  const operator = (op: string) => {
    if (op === 'BDC' || op === 'BMC') {
      const operands = stack.filter((s): s is Operand => typeof s === 'object');
      const tagOperand =
        op === 'BDC'
          ? operands[operands.length - 2]
          : operands[operands.length - 1];
      const tag = tagOperand?.kind === 'name' ? tagOperand.value : null;
      let actualText: string | null = null;
      const props = operands[operands.length - 1];
      if (op === 'BDC' && props?.kind === 'dict') {
        const value = props.value.get('ActualText');
        if (value?.kind === 'string') actualText = decodePdfString(value.value);
      }
      out.push({ tag, actualText });
    } else if (op === 'ID') {
      // Inline image data: binary up to "EI" after whitespace.
      const end = content.slice(i).search(/[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/);
      i = end === -1 ? n : i + end + 3;
    }
    stack.length = 0;
  };

  while (i < n) {
    const c = content[i];
    if (WHITESPACE.test(c)) {
      i += 1;
    } else if (c === '%') {
      while (i < n && content[i] !== '\n' && content[i] !== '\r') i += 1;
    } else if (c === '(') {
      stack.push({ kind: 'string', value: readLiteral() });
    } else if (c === '<' && content[i + 1] === '<') {
      stack.push('<<');
      i += 2;
    } else if (c === '>' && content[i + 1] === '>') {
      closeDict();
      i += 2;
    } else if (c === '<') {
      stack.push({ kind: 'string', value: readHex() });
    } else if (c === '[') {
      stack.push('[');
      i += 1;
    } else if (c === ']') {
      closeArray();
      i += 1;
    } else if (c === '/') {
      i += 1;
      const raw = readRegular();
      stack.push({
        kind: 'name',
        value: raw.replace(/#([0-9a-fA-F]{2})/g, (_, h) =>
          String.fromCharCode(parseInt(h, 16)),
        ),
      });
    } else if (c === '{' || c === '}' || c === ')' || c === '>') {
      i += 1;
    } else {
      const word = readRegular();
      if (!word) {
        i += 1;
      } else if (
        /^[+-]?(\d+\.?\d*|\.\d+)$/.test(word) ||
        word === 'true' ||
        word === 'false' ||
        word === 'null'
      ) {
        stack.push({ kind: 'other' });
      } else if (stack.some((s) => s === '<<' || s === '[')) {
        // A bare word inside a dict or array is a malformed value: keep it as one.
        stack.push({ kind: 'other' });
      } else {
        operator(word);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Finding a page's content streams in the file
// ---------------------------------------------------------------------------------------------

/**
 * A minimal reader for one PDF's objects, enough to find a page's content streams: plain
 * `N G obj` objects (the last definition wins, as after an incremental update) and Flate or
 * unfiltered streams. Returns null for what it can't read; the caller keeps pdfjs's text.
 */
export class PdfObjects {
  private readonly source: string;
  private index: Map<string, number> | null = null;

  constructor(buffer: Buffer) {
    this.source = buffer.toString('latin1');
  }

  private offsets(): Map<string, number> {
    if (this.index) return this.index;
    const index = new Map<string, number>();
    const pattern = /(?:^|[^0-9])(\d+)\s+(\d+)\s+obj\b/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(this.source))) {
      index.set(`${match[1]} ${match[2]}`, pattern.lastIndex);
    }
    this.index = index;
    return index;
  }

  /** The object's text after "obj" up to "endobj" (or its stream's start), or null. */
  private body(num: number, gen: number): { dict: string; at: number } | null {
    const at = this.offsets().get(`${num} ${gen}`);
    if (at === undefined) return null;
    const end = this.source.indexOf('endobj', at);
    const streamAt = this.source.indexOf('stream', at);
    const stop =
      streamAt !== -1 && (end === -1 || streamAt < end) ? streamAt : end;
    if (stop === -1) return null;
    return { dict: this.source.slice(at, stop), at: stop };
  }

  private integer(value: string): number | null {
    const ref = /^\s*(\d+)\s+(\d+)\s+R/.exec(value);
    if (ref) {
      const target = this.body(Number(ref[1]), Number(ref[2]));
      const direct = target && /^\s*(\d+)\s*$/.exec(target.dict);
      return direct ? Number(direct[1]) : null;
    }
    const direct = /^\s*(\d+)/.exec(value);
    return direct ? Number(direct[1]) : null;
  }

  /** A stream object's decoded bytes (latin1), or null. */
  stream(num: number, gen: number): string | null {
    const object = this.body(num, gen);
    if (!object || !this.source.startsWith('stream', object.at)) return null;
    const { dict } = object;
    const filter =
      /\/Filter\s*(\[[^\]]*\]|\/[A-Za-z0-9]+)/.exec(dict)?.[1] ?? '';
    const filters = filter.match(/\/[A-Za-z0-9]+/g) ?? [];
    if (filters.some((f) => f !== '/FlateDecode' && f !== '/Fl')) return null;
    if (/\/DecodeParms/.test(dict)) return null;
    let start = object.at + 'stream'.length;
    if (this.source[start] === '\r') start += 1;
    if (this.source[start] === '\n') start += 1;
    const lengthValue = /\/Length\s+([^/>]+)/.exec(dict)?.[1];
    const length = lengthValue ? this.integer(lengthValue) : null;
    const end =
      length !== null && length >= 0
        ? start + length
        : this.source.indexOf('endstream', start);
    if (end < start) return null;
    const raw = Buffer.from(this.source.slice(start, end), 'latin1');
    if (!filters.length) return raw.toString('latin1');
    try {
      return zlib.inflateSync(raw).toString('latin1');
    } catch {
      try {
        return zlib
          .inflateSync(raw, { finishFlush: zlib.constants.Z_SYNC_FLUSH })
          .toString('latin1');
      } catch {
        return null;
      }
    }
  }

  /** The page's content, its streams joined in order, or null when it can't be read. */
  pageContent(ref: { num: number; gen: number }): string | null {
    const page = this.body(ref.num, ref.gen);
    if (!page) return null;
    const contents = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(
      page.dict,
    )?.[1];
    if (!contents) return null;
    let refs = refsIn(contents);
    if (!contents.startsWith('[') && refs.length === 1) {
      // One reference: a stream, or an array object of streams.
      const [only] = refs;
      const target = this.body(only.num, only.gen);
      if (
        target &&
        /^\s*\[/.test(target.dict) &&
        !this.source.startsWith('stream', target.at)
      ) {
        refs = refsIn(target.dict);
      }
    }
    const parts: string[] = [];
    for (const r of refs) {
      const stream = this.stream(r.num, r.gen);
      if (stream === null) return null;
      parts.push(stream);
    }
    // Content streams are concatenated with whitespace between them (PDF 32000 7.8.2).
    return parts.join('\n');
  }
}

function refsIn(text: string): { num: number; gen: number }[] {
  return [...text.matchAll(/(\d+)\s+(\d+)\s+R/g)].map((m) => ({
    num: Number(m[1]),
    gen: Number(m[2]),
  }));
}

// ---------------------------------------------------------------------------------------------
// Putting the ActualText in place
// ---------------------------------------------------------------------------------------------

/**
 * The page's text items with each span's glyphs replaced by its ActualText, or null when the
 * spans don't line up with pdfjs's (then the caller keeps pdfjs's text).
 *
 * A replaced span becomes one item at its first glyph's position, as wide as its glyphs, so the
 * layout still sees where it sits. Whitespace items pdfjs put at its edges stay as they were (one
 * can stretch across a table's column gap: merged in, it moved the cell). A span inside a span:
 * the outer one's text wins (PDF 32000 14.9.4).
 */
export function withActualText(
  items: ContentItem[],
  marks: MarkedContent[],
): TextItem[] | null {
  const begins = items.filter(isBegin) as MarkedItem[];
  if (begins.length !== marks.length) return null;
  for (let k = 0; k < begins.length; k += 1) {
    if ((begins[k].tag ?? null) !== marks[k].tag) return null;
  }
  if (!marks.some((m) => m.actualText !== null)) return null;

  const out: TextItem[] = [];
  const open: { actualText: string | null; start: number }[] = [];
  let next = 0;
  for (const item of items) {
    if (!isMark(item)) {
      out.push(item);
      continue;
    }
    if (isBegin(item)) {
      open.push({ actualText: marks[next].actualText, start: out.length });
      next += 1;
      continue;
    }
    const span = open.pop();
    if (!span || span.actualText === null) continue;
    out.push(...replaced(out.splice(span.start), span.actualText));
  }
  return out;
}

const blank = (item: TextItem) => !(item.str ?? '').trim();

function replaced(group: TextItem[], actualText: string): TextItem[] {
  let from = 0;
  let to = group.length;
  while (from < to && blank(group[from])) from += 1;
  while (to > from && blank(group[to - 1])) to -= 1;
  const core = group.slice(from, to);
  // ActualText on a span with no text (a picture, a rule) has nowhere to sit: left out.
  if (!core.length) return group;
  const first = core[0];
  const positioned = core.filter(
    (g) => Array.isArray(g.transform) && g.transform.length >= 6,
  );
  const x0 = positioned.length ? Number(positioned[0].transform![4]) : 0;
  const right = positioned.reduce(
    (max, g) => Math.max(max, Number(g.transform![4]) + Number(g.width ?? 0)),
    x0,
  );
  const merged: TextItem = {
    ...(positioned[0] ?? first),
    str: actualText,
    width: positioned.length ? right - x0 : first.width,
    height: Math.max(...core.map((g) => Number(g.height ?? 0))),
    hasEOL: core.some((g) => g.hasEOL),
  };
  return [...group.slice(0, from), merged, ...group.slice(to)];
}
