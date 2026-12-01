import {
  HANDBOOK_CHUNK_MAX_CHARS,
  HANDBOOK_CHUNK_MIN_CHARS,
  HANDBOOK_CHUNK_TARGET_CHARS,
} from '../constants/handbook.constants';

export interface SectionSpan {
  /** Heading trail. Used in memory as a hint to the model; never stored. */
  path: string;
  start: number;
  end: number;
}

export interface Chunk {
  text: string;
  /** Heading trail this chunk sits under, when the document has headings. */
  heading: string;
}

/**
 * Cut an extracted document into chunks for one distillation call each.
 *
 * Chunks are transient: they exist in memory while a model call runs and are never written to a
 * database, a log or a file. Section boundaries are hard (a chunk never spans two headings, so its
 * heading hint stays true); inside a section, paragraphs are packed up to the target size, and a
 * paragraph longer than the maximum is split on sentence ends.
 */
export function chunkDocument(
  text: string,
  sections: SectionSpan[] = [],
): Chunk[] {
  const spans = normaliseSpans(text, sections);
  const chunks: Chunk[] = [];
  for (const span of spans) {
    const body = text.slice(span.start, span.end);
    for (const piece of packParagraphs(body)) {
      if (piece.trim().length > 0) {
        chunks.push({ text: piece.trim(), heading: span.path });
      }
    }
  }
  return mergeTinyTrailingChunks(chunks);
}

function normaliseSpans(text: string, sections: SectionSpan[]): SectionSpan[] {
  if (sections.length === 0) return [{ path: '', start: 0, end: text.length }];
  const sorted = [...sections]
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  const out: SectionSpan[] = [];
  let cursor = 0;
  for (const s of sorted) {
    // Text before the first heading still belongs to the book.
    if (s.start > cursor) out.push({ path: '', start: cursor, end: s.start });
    out.push({ path: s.path, start: Math.max(s.start, cursor), end: s.end });
    cursor = Math.max(cursor, s.end);
  }
  if (cursor < text.length)
    out.push({ path: '', start: cursor, end: text.length });
  return out;
}

function packParagraphs(body: string): string[] {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap(splitLongParagraph);

  const pieces: string[] = [];
  let current = '';
  for (const p of paragraphs) {
    if (
      current &&
      current.length + p.length + 2 > HANDBOOK_CHUNK_TARGET_CHARS
    ) {
      pieces.push(current);
      current = '';
    }
    current = current ? `${current}\n\n${p}` : p;
  }
  if (current) pieces.push(current);
  return pieces;
}

function splitLongParagraph(p: string): string[] {
  if (p.length <= HANDBOOK_CHUNK_MAX_CHARS) return [p];
  const sentences = p.split(/(?<=[.!?।])\s+/);
  const out: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (s.length > HANDBOOK_CHUNK_MAX_CHARS) {
      // A single sentence this long is extraction debris (a table, a code dump): hard-cut it.
      if (current) out.push(current);
      current = '';
      for (let i = 0; i < s.length; i += HANDBOOK_CHUNK_TARGET_CHARS) {
        out.push(s.slice(i, i + HANDBOOK_CHUNK_TARGET_CHARS));
      }
      continue;
    }
    if (
      current &&
      current.length + s.length + 1 > HANDBOOK_CHUNK_TARGET_CHARS
    ) {
      out.push(current);
      current = '';
    }
    current = current ? `${current} ${s}` : s;
  }
  if (current) out.push(current);
  return out;
}

/** A sliver of text makes a poor distillation call; fold it into the chunk before it. */
function mergeTinyTrailingChunks(chunks: Chunk[]): Chunk[] {
  const out: Chunk[] = [];
  for (const c of chunks) {
    const last = out[out.length - 1];
    if (
      last &&
      c.text.length < HANDBOOK_CHUNK_MIN_CHARS &&
      last.heading === c.heading &&
      last.text.length + c.text.length < HANDBOOK_CHUNK_MAX_CHARS
    ) {
      last.text = `${last.text}\n\n${c.text}`;
    } else if (c.text.length >= HANDBOOK_CHUNK_MIN_CHARS || out.length === 0) {
      out.push({ ...c });
    }
    // else: a stray sliver under a different heading is dropped (a page number, a running header).
  }
  return out;
}
