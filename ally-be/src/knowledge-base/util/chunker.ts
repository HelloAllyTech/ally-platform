import { encode } from 'gpt-tokenizer';
import {
  KB_CHUNK_PROFILES,
  KbChunkProfile,
} from '../constants/knowledge-base.constants';
import { KbCorpus } from '../enum/knowledge-base.enum';
import {
  ExtractedDocument,
  ExtractedPage,
  ExtractedSection,
} from '../extractor/extracted-document.type';

/**
 * One produced chunk. Offsets index into the ExtractedDocument's `text`, so every chunk can be
 * traced back to the exact characters it came from — which is what makes a citation checkable.
 */
export interface Chunk {
  chunkIndex: number;
  text: string;
  charStart: number;
  charEnd: number;
  pageFrom: number;
  pageTo: number;
  sectionPath: string | null;
  tokenCount: number;
}

/** How a document is cut beyond its size profile. */
export interface ChunkOptions {
  /**
   * Assistant book: every heading travels with the passage under it, and no chunk is a heading
   * alone. A section that starts just after its heading is moved back to start AT it (HTML, DOCX,
   * EPUB and plain-paste sections all start after their heading line, which leaves the heading at
   * the END of the previous chunk), and a section with no body of its own (a heading followed by
   * another heading, or a short line the paste heuristic took for a heading) joins the section
   * after it. Off, the cut is exactly as it was, so pre-book documents chunk as before.
   *
   * Why: heading-only chunks ("Opening hours", "Contact us") are short, so they sit very close to
   * any question that names them and outrank the passage that actually answers it.
   */
  headingsWithPassage?: boolean;
  /**
   * Every line is one fact (the owner's notes: "What does the course cost? Rs 1500."), so every
   * line is its own passage, whatever the document's length. Without it a short document is cut
   * into facts anyway (see `factSpans`), and a long one is packed as before.
   */
  linePerFact?: boolean;
}

/**
 * A fact this short (a title line, "Notes") is not a passage of its own: it joins the fact after
 * it, or the one before when it is last.
 */
const MIN_FACT_TOKENS = 8;

/** A candidate split point with its span, produced by the splitting hierarchy. */
interface Piece {
  text: string;
  start: number;
  end: number;
  tokens: number;
}

/**
 * Split a document into overlapping, token-sized, section-respecting chunks.
 *
 * The hierarchy is: document → section → paragraph → sentence → hard token cut. Each level is only
 * used when the level above produced something too big, so natural boundaries win wherever they
 * exist and the hard cut is a last resort for a single pathological sentence.
 *
 * SECTIONS ARE HARD BOUNDARIES. A chunk never spans two headings, even when that leaves a short
 * chunk. This costs a little packing efficiency and buys the thing the whole citation chain rests
 * on: a passage cited as being under "Chapter 3 > Risk assessment" really is entirely from there.
 * A chunk straddling two sections would have to be attributed to one of them, which makes the
 * citation a guess.
 *
 * Token counting uses gpt-tokenizer's default cl100k_base encoding, matching
 * text-embedding-3-small. A mismatched encoding would not break anything visibly — it would just
 * make every "400 token" chunk quietly the wrong size.
 *
 * `profile` carries only the SIZES (see KB_CHUNK_PROFILES) — how big a chunk should be is set by
 * what the consuming answer needs, and that differs between a 1600-character WhatsApp reply and
 * a drafted character. The hierarchy above does not differ and is not parameterised: a passage
 * that respects headings and sentences is right for every consumer, and two splitters would be
 * two things to keep correct. Defaults to the WhatsApp profile so a caller that has no corpus in
 * hand still gets the shipped behaviour rather than an accidental zero.
 */
export function chunkDocument(
  extracted: ExtractedDocument,
  profile: KbChunkProfile = KB_CHUNK_PROFILES[KbCorpus.WHATSAPP_QA],
  options: ChunkOptions = {},
): Chunk[] {
  const { text } = extracted;
  if (!text.trim()) return [];

  const spans = options.headingsWithPassage
    ? joinHeadingOnlySpans(
        text,
        sectionSpans(text, anchorAtHeadings(text, extracted.sections)),
      )
    : sectionSpans(text, extracted.sections);
  const chunks: Chunk[] = [];
  // A document that fits in one chunk is cut into its facts instead (10 Dec findings, #2): a
  // whole handbook page or the owner's notes as one passage sits under the decline gate for a
  // short question about any one thing in it (0.40 against 0.56-0.76 for the line itself).
  const byFact =
    options.linePerFact === true || countTokens(text) <= profile.targetTokens;

  for (const span of spans) {
    const body = text.slice(span.start, span.end);
    if (!body.trim()) continue;

    const facts = byFact
      ? factSpans(body, span.start, options.linePerFact === true)
      : [];
    const cut = facts.flatMap((fact) =>
      countTokens(text.slice(fact.start, fact.end)) <= profile.maxTokens
        ? [fact]
        : packPieces(
            splitIntoPieces(
              text.slice(fact.start, fact.end),
              fact.start,
              profile,
            ),
            profile,
          ),
    );

    for (const piece of byFact
      ? cut
      : packPieces(splitIntoPieces(body, span.start, profile), profile)) {
      const trimmed = trimSpan(text, piece.start, piece.end);
      if (!trimmed) continue;

      const { pageFrom, pageTo } = pageRange(
        extracted.pages,
        trimmed.start,
        trimmed.end,
      );
      chunks.push({
        chunkIndex: chunks.length,
        text: trimmed.text,
        charStart: trimmed.start,
        charEnd: trimmed.end,
        pageFrom,
        pageTo,
        sectionPath: span.path,
        tokenCount: countTokens(trimmed.text),
      });
    }
  }

  return chunks;
}

export function countTokens(text: string): number {
  // gpt-tokenizer's default export is cl100k_base, which is what text-embedding-3-small uses.
  return encode(text).length;
}

/**
 * Turn heading spans into a complete, non-overlapping cover of the document.
 *
 * Extractors report only where headings are, so the text before the first heading (a preface, or
 * the entire document when there are no headings at all) has no span. Without filling that gap
 * the content would be silently dropped — a document that indexes as zero chunks while reporting
 * success.
 */
function sectionSpans(
  text: string,
  sections: ExtractedSection[],
): { path: string | null; start: number; end: number }[] {
  const sorted = [...sections]
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);

  if (!sorted.length) return [{ path: null, start: 0, end: text.length }];

  const spans: { path: string | null; start: number; end: number }[] = [];
  if (sorted[0].start > 0) {
    spans.push({ path: null, start: 0, end: sorted[0].start });
  }
  for (let i = 0; i < sorted.length; i += 1) {
    const end = i + 1 < sorted.length ? sorted[i + 1].start : text.length;
    if (end > sorted[i].start) {
      spans.push({ path: sorted[i].path, start: sorted[i].start, end });
    }
  }
  return spans;
}

type Span = { path: string | null; start: number; end: number };

/** The last step of a heading trail ("Services > Opening hours" → "Opening hours"). */
const headingOf = (path: string | null): string =>
  (path ?? '').split(' > ').pop()?.trim() ?? '';

/**
 * Move each section's start back over its own heading line when the heading sits just before it
 * (separated only by whitespace), so the heading opens its section instead of closing the one
 * before. A section already starting at its heading is left alone.
 */
function anchorAtHeadings(
  text: string,
  sections: ExtractedSection[],
): ExtractedSection[] {
  return sections.map((section) => {
    const heading = headingOf(section.path);
    if (!heading) return section;
    let at = section.start;
    while (at > 0 && /\s/.test(text[at - 1])) at -= 1;
    const before = at - heading.length;
    if (before >= 0 && text.slice(before, at) === heading) {
      return { ...section, start: before };
    }
    return section;
  });
}

/**
 * True when a span holds nothing but headings: every non-blank line is its own heading, or the
 * span's single line is a short title-like line with no sentence punctuation (the preamble span of
 * a document whose first section starts after its heading).
 */
function isHeadingOnly(text: string, span: Span): boolean {
  const lines = text
    .slice(span.start, span.end)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return true;
  const heading = headingOf(span.path);
  if (heading && lines.every((l) => l === heading)) return true;
  return (
    lines.length === 1 &&
    lines[0].length <= 80 &&
    !/[.!?;:]$/.test(lines[0]) &&
    lines[0].split(/\s+/).length <= 10 &&
    // Only a line that is a heading of something: the next span's path names it, or this span
    // is the untitled preamble before the first heading.
    (span.path === null || heading === lines[0])
  );
}

/**
 * Join every heading-only span to the span after it (its heading then opens that section's first
 * chunk), carrying the later span's path. A heading-only span at the very end joins the span
 * before it; a document that is nothing but one heading keeps it, rather than producing no chunk.
 */
function joinHeadingOnlySpans(text: string, spans: Span[]): Span[] {
  const out: Span[] = [];
  let pending: Span | null = null;
  for (const span of spans) {
    if (isHeadingOnly(text, span)) {
      pending = pending
        ? {
            path: span.path ?? pending.path,
            start: pending.start,
            end: span.end,
          }
        : { ...span };
      continue;
    }
    out.push(
      pending
        ? {
            path: span.path ?? pending.path,
            start: pending.start,
            end: span.end,
          }
        : span,
    );
    pending = null;
  }
  if (pending) {
    const last = out.pop();
    out.push(last ? { ...last, end: pending.end } : pending);
  }
  return out;
}

/**
 * Break a section into the smallest pieces worth packing: paragraphs, then sentences for any
 * paragraph over the max, then a hard token cut for any single sentence over the max.
 */
function splitIntoPieces(
  body: string,
  offset: number,
  profile: KbChunkProfile,
): Piece[] {
  const pieces: Piece[] = [];

  for (const para of splitWithOffsets(body, /\n{2,}/g)) {
    const paraTokens = countTokens(para.text);
    if (paraTokens <= profile.maxTokens) {
      pieces.push({ ...shift(para, offset), tokens: paraTokens });
      continue;
    }

    for (const sentence of splitWithOffsets(para.text, /(?<=[.!?])\s+/g)) {
      const abs = shift(sentence, offset + para.start);
      const sentenceTokens = countTokens(sentence.text);
      if (sentenceTokens <= profile.maxTokens) {
        pieces.push({ ...abs, tokens: sentenceTokens });
        continue;
      }
      // A single sentence over the max is pathological (a table flattened to one line, a
      // reference list with no punctuation). Cut it on whitespace so no word is split.
      pieces.push(...hardCut(abs, profile));
    }
  }

  return pieces.filter((p) => p.text.trim().length > 0);
}

/** A line that ends a sentence (or a bracket or quote after one). */
const ENDS_SENTENCE = /[.!?;)\]"'”’]\s*$/;

/**
 * A section's facts, as absolute spans: each paragraph, and within it each run of lines up to one
 * that ends a sentence (a PDF wraps a sentence over several lines; a line ending in "." is where
 * one ends, and a list's lead-in "Bring:" stays with its items). With `everyLine`, every line is a
 * fact. A fact under MIN_FACT_TOKENS joins the one after it (or the one before, when it is last),
 * so a title line travels with what it names.
 */
function factSpans(
  body: string,
  offset: number,
  everyLine: boolean,
): { start: number; end: number }[] {
  const facts: { start: number; end: number; tokens: number }[] = [];
  const push = (start: number, end: number) => {
    const piece = body.slice(start, end);
    if (piece.trim()) {
      facts.push({
        start: start + offset,
        end: end + offset,
        tokens: countTokens(piece),
      });
    }
  };
  for (const para of splitWithOffsets(body, /\n{2,}/g)) {
    let open: number | null = null;
    let last = para.start;
    for (const line of splitWithOffsets(para.text, /\n/g)) {
      if (!line.text.trim()) continue;
      const start = para.start + line.start;
      last = para.start + line.end;
      if (open === null) open = start;
      if (everyLine || ENDS_SENTENCE.test(line.text)) {
        push(open, last);
        open = null;
      }
    }
    if (open !== null) push(open, last);
  }

  const out: { start: number; end: number }[] = [];
  let tinyStart: number | null = null;
  let tinyEnd = 0;
  for (const fact of facts) {
    if (fact.tokens < MIN_FACT_TOKENS) {
      tinyStart ??= fact.start;
      tinyEnd = fact.end;
      continue;
    }
    out.push({ start: tinyStart ?? fact.start, end: fact.end });
    tinyStart = null;
  }
  if (tinyStart !== null) {
    const before = out.pop();
    out.push({ start: before?.start ?? tinyStart, end: tinyEnd });
  }
  return out;
}

function splitWithOffsets(
  body: string,
  separator: RegExp,
): { text: string; start: number; end: number }[] {
  const out: { text: string; start: number; end: number }[] = [];
  let cursor = 0;
  const re = new RegExp(
    separator.source,
    separator.flags.includes('g') ? separator.flags : `${separator.flags}g`,
  );

  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    if (match.index > cursor) {
      out.push({
        text: body.slice(cursor, match.index),
        start: cursor,
        end: match.index,
      });
    }
    cursor = match.index + match[0].length;
    // Zero-length matches would loop forever.
    if (match[0].length === 0) re.lastIndex += 1;
  }
  if (cursor < body.length) {
    out.push({ text: body.slice(cursor), start: cursor, end: body.length });
  }
  return out;
}

function shift(
  piece: { text: string; start: number; end: number },
  offset: number,
): { text: string; start: number; end: number } {
  return {
    text: piece.text,
    start: piece.start + offset,
    end: piece.end + offset,
  };
}

function hardCut(
  piece: { text: string; start: number; end: number },
  profile: KbChunkProfile,
): Piece[] {
  const out: Piece[] = [];
  const words = splitWithOffsets(piece.text, /\s+/g);
  let bucket: { start: number; end: number } | null = null;
  let tokens = 0;

  const flush = () => {
    if (!bucket) return;
    out.push({
      text: piece.text.slice(bucket.start, bucket.end),
      start: piece.start + bucket.start,
      end: piece.start + bucket.end,
      tokens,
    });
    bucket = null;
    tokens = 0;
  };

  for (const word of words) {
    const wordTokens = countTokens(word.text);
    if (bucket && tokens + wordTokens > profile.targetTokens) flush();
    if (!bucket) bucket = { start: word.start, end: word.end };
    else bucket.end = word.end;
    tokens += wordTokens;
  }
  flush();
  return out;
}

/**
 * Greedily pack pieces up to the target, then start the next chunk with an overlap of the previous
 * chunk's trailing pieces.
 *
 * Overlap is measured in whole pieces rather than raw tokens so a chunk always begins at a sentence
 * or paragraph boundary. Starting mid-sentence would put a fragment at the top of a retrieved
 * passage, which reads to the model as context it cannot resolve.
 */
function packPieces(
  pieces: Piece[],
  profile: KbChunkProfile,
): { start: number; end: number }[] {
  if (!pieces.length) return [];

  // Spans only, deliberately no text: the chunk's text is re-sliced from the document by the
  // caller, so the offsets stay the single source of truth. Carrying a copy of the text here
  // would let the two drift, and the offsets are what a citation resolves through.
  const chunks: { start: number; end: number }[] = [];
  let current: Piece[] = [];
  let tokens = 0;

  const flush = () => {
    if (!current.length) return;
    chunks.push({
      start: current[0].start,
      end: current[current.length - 1].end,
    });
  };

  for (const piece of pieces) {
    if (current.length && tokens + piece.tokens > profile.targetTokens) {
      flush();
      current = overlapTail(current, profile);
      tokens = current.reduce((sum, p) => sum + p.tokens, 0);
    }
    current.push(piece);
    tokens += piece.tokens;
  }
  flush();

  return chunks;
}

/** The trailing pieces of a chunk that should also open the next one. */
function overlapTail(current: Piece[], profile: KbChunkProfile): Piece[] {
  if (profile.overlapTokens <= 0) return [];

  const tail: Piece[] = [];
  let tokens = 0;
  for (let i = current.length - 1; i >= 0; i -= 1) {
    // Never carry the whole chunk forward: with a single oversized piece that would repeat it
    // indefinitely and never advance, producing an infinite stream of identical chunks.
    if (tail.length && tokens + current[i].tokens > profile.overlapTokens)
      break;
    tail.unshift(current[i]);
    tokens += current[i].tokens;
    if (tokens >= profile.overlapTokens) break;
  }
  return tail.length === current.length ? tail.slice(1) : tail;
}

/** Trim whitespace off a span while keeping the offsets honest. */
function trimSpan(
  text: string,
  start: number,
  end: number,
): { text: string; start: number; end: number } | null {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(text[s])) s += 1;
  while (e > s && /\s/.test(text[e - 1])) e -= 1;
  if (s >= e) return null;
  return { text: text.slice(s, e), start: s, end: e };
}

/** The 1-based page range a span falls in. Zeroes when the format has no pages. */
function pageRange(
  pages: ExtractedPage[],
  start: number,
  end: number,
): { pageFrom: number; pageTo: number } {
  if (!pages.length) return { pageFrom: 0, pageTo: 0 };

  let pageFrom = 0;
  let pageTo = 0;
  for (const page of pages) {
    // Any overlap counts: a chunk spanning a page break legitimately cites both pages.
    if (page.end > start && page.start < end) {
      if (!pageFrom) pageFrom = page.number;
      pageTo = page.number;
    }
  }
  return { pageFrom, pageTo: pageTo || pageFrom };
}
