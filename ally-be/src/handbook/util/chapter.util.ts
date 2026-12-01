import {
  HANDBOOK_CHAPTER_COPY_MAX_RUN_WORDS,
  HANDBOOK_CHAPTER_COPY_MAX_SHARED_FRACTION,
  HANDBOOK_DIAGRAM_MAX_NODES,
  HANDBOOK_GLOSSARY_MAX,
  HANDBOOK_TAKEAWAYS_MAX,
  HANDBOOK_TAKEAWAYS_MIN,
  HANDBOOK_VIEWS_MIN_STANCES,
  HANDBOOK_WORDS_GATE_MAX,
  HANDBOOK_WORDS_GATE_MIN,
  HANDBOOK_WORDS_PER_MINUTE,
  HANDBOOK_WORDS_TARGET_MAX,
  HANDBOOK_WORDS_TARGET_MIN,
} from '../constants/handbook-generation.constants';
import { HandbookGateCode } from '../enum/handbook.enum';
import { overlapOf, wordsOf } from './no-copy.util';

/**
 * A written chapter's shape and its quality checks (plans/book-ai §7.7, §8), in code. The writer
 * prompt asks for all of this; these functions are what actually decide.
 *
 * `body_md` format (also in CONTRACT.md):
 * - `## ` headings only (the reader renders the title); `## Why it matters` and `## A worked example`
 *   are part of the template.
 * - `:::deeper [label]` … `:::` wraps "Going deeper"; `:::views [question]` … `:::` wraps "Where
 *   views differ", where EACH paragraph (or top-level list item) is one view, at least two, with no
 *   "One view" prefix: the reader adds those labels.
 * - Diagrams are ```` ```mermaid alt="…" caption="…" ```` flowcharts: alt text and caption live in
 *   the fence's info string, both required.
 * - No raw HTML and no images (the reader drops them). Tables are GFM, at most 5 columns.
 * - Internal links are `[label](/book/<slug>/<path>)`; there are no external links.
 */

export interface WrittenChapter {
  inShort: string;
  bodyMd: string;
  takeaways: string[];
  glossary: { term: string; definition: string }[];
}

export interface ChapterCheckContext {
  bookSlug: string;
  /** Paths (no leading slash) of chapters a link may point at. */
  linkablePaths: Set<string>;
  /** The texts of the key points this chapter was written from (for the no-copy check). */
  noteTexts: string[];
}

export interface ChapterProblem {
  code: HandbookGateCode | 'template' | 'length_target';
  /** Plain words for the writer's retry prompt. Never shown to readers. */
  hint: string;
}

const FENCE_RE = /```[\s\S]*?```/g;
const MERMAID_RE = /^```mermaid([^\n]*)\n([\s\S]*?)^```/gm;
const VIEW_PREFIX_RE =
  /^(\s*(?:[-*+]\s+)?)\*\*(?:one|another|a (?:second|third)|third) view:?\*\*:?\s*/gim;
const HAS_VIEW_PREFIX_RE = /\*\*(?:one|another|a (?:second|third)|third) view/i;

/** `key="value"` pairs from a fence info string. */
export function fenceAttrs(info: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of info.matchAll(/([a-z]+)\s*=\s*"([^"]*)"/gi))
    out[m[1].toLowerCase()] = m[2].trim();
  return out;
}

/** The `:::views` blocks' inner text. */
function viewsBlocks(body: string): string[] {
  return [...body.matchAll(/^:::views[^\n]*\n([\s\S]*?)^:::\s*$/gm)].map(
    (m) => m[1],
  );
}

/** Views in one block: paragraphs, or top-level list items when it is a list. */
export function countViews(inner: string): number {
  const items = inner
    .split('\n')
    .filter((l) => /^[-*+]\s+\S|^\d+[.)]\s+\S/.test(l)).length;
  if (items) return items;
  return inner.split(/\n\s*\n/).filter((p) => p.trim()).length;
}

/** Raw HTML tags outside code fences (the reader never renders them). */
export function hasRawHtml(body: string): boolean {
  return /<\/?[a-z][a-z0-9-]*(\s[^>]*)?\/?>/i.test(
    body.replace(FENCE_RE, ' ').replace(/`[^`\n]*`/g, ' '),
  );
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : '';
}

/** Pull the JSON object out of a model reply, tolerating code fences and stray prose. */
export function parseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  const attempt = (s: string): Record<string, unknown> | null => {
    try {
      const v = JSON.parse(s) as unknown;
      return v && typeof v === 'object' && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };
  const direct = attempt(trimmed);
  if (direct) return direct;
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  return start >= 0 && end > start
    ? attempt(trimmed.slice(start, end + 1))
    : null;
}

/** Remove a `:::name` … `:::` block (all of them). */
function stripBlock(body: string, name: string): string {
  const re = new RegExp(`^:::${name}[^\\n]*\\n[\\s\\S]*?^:::\\s*$\\n?`, 'gm');
  return body.replace(re, '');
}

/**
 * Tidy a model's chapter into the stored shape. Mechanical fixes only, each one counted:
 * external links lose their URL (no sources, no off-site trails), a `#` title becomes `##`,
 * an unclosed `:::` block is closed, and a "Where views differ" block is removed when the key
 * points carry no real disagreement to show.
 */
export function normaliseChapter(
  raw: Record<string, unknown>,
  stanceCount: number,
): { chapter: WrittenChapter; fixes: string[] } {
  const fixes: string[] = [];
  let body = str(raw.bodyMd ?? raw.body);

  const before = body;
  body = body.replace(/\[([^\]]+)\]\((?:https?:|www\.|mailto:)[^)]*\)/gi, '$1');
  body = body.replace(/(?<![(<])\bhttps?:\/\/[^\s)>\]]+/gi, '');
  if (body !== before) fixes.push('external_links_removed');

  if (/^#\s/m.test(body)) {
    body = body.replace(/^#\s/gm, '## ');
    fixes.push('h1_demoted');
  }

  // Close any :::block left open, outside code fences.
  const lines = body.split('\n');
  let open = false;
  let inFence = false;
  for (const line of lines) {
    if (/^```/.test(line)) inFence = !inFence;
    if (inFence) continue;
    if (/^:::(deeper|views)\b/.test(line)) open = true;
    else if (/^:::\s*$/.test(line)) open = false;
  }
  if (open) {
    body = `${body}\n:::`;
    fixes.push('block_closed');
  }

  if (stanceCount < HANDBOOK_VIEWS_MIN_STANCES && /^:::views/m.test(body)) {
    body = stripBlock(body, 'views');
    fixes.push('views_removed');
  }

  // The reader labels each view itself; a written "**One view:**" would show twice.
  if (HAS_VIEW_PREFIX_RE.test(body)) {
    body = body.replace(/^:::views[^\n]*\n[\s\S]*?^:::\s*$/gm, (block) =>
      block.replace(VIEW_PREFIX_RE, '$1'),
    );
    fixes.push('view_labels_removed');
  }

  // Images are dropped by the reader; an empty hole is worse than nothing.
  if (/!\[[^\]]*\]\([^)]*\)/.test(body)) {
    body = body.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
    fixes.push('images_removed');
  }

  const takeaways = (Array.isArray(raw.takeaways) ? raw.takeaways : [])
    .map(str)
    .filter(Boolean)
    .slice(0, HANDBOOK_TAKEAWAYS_MAX);
  const glossary = (Array.isArray(raw.glossary) ? raw.glossary : [])
    .map((g) => {
      const o = (g ?? {}) as Record<string, unknown>;
      return { term: str(o.term), definition: str(o.definition) };
    })
    .filter((g) => g.term && g.definition && g.term.length <= 60)
    .slice(0, HANDBOOK_GLOSSARY_MAX);

  return {
    chapter: {
      inShort: str(raw.inShort ?? raw.in_short),
      bodyMd: body.replace(/\n{3,}/g, '\n\n').trim(),
      takeaways,
      glossary,
    },
    fixes,
  };
}

/** Words a reader reads: body without diagrams, code and block markers. */
export function bodyWordCount(bodyMd: string): number {
  const prose = bodyMd.replace(FENCE_RE, ' ').replace(/^:::.*$/gm, ' ');
  return wordsOf(prose).length;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / HANDBOOK_WORDS_PER_MINUTE));
}

// ── Diagrams ────────────────────────────────────────────────────────────────────────────────────

const NODE_RE =
  /^([A-Za-z][\w-]*)(\[\[[^[\]]*\]\]|\(\([^()]*\)\)|\(\[[^[\]]*\]\)|\[\([^()]*\)\]|\[[^[\]]*\]|\([^()]*\)|\{[^{}]*\})?/;
const EDGE_RE = /^(-->|---|-\.->|-\.-|==>|===)(\|[^|]*\|)?/;

export interface DiagramReport {
  ok: boolean;
  hasAlt: boolean;
  hasCaption: boolean;
  nodes: number;
}

/**
 * Structural check of one mermaid flowchart. The `mermaid` package is a browser library and is
 * not a dependency of ally-be, so this is a strict subset parser instead: only `flowchart`/`graph`
 * with a direction; node ids with one of the plain shapes; edges `-->`, `---`, `-.->`, `==>` with
 * an optional `|label|`; `subgraph … end`. No `style`, `classDef`, `click` or init directives (the
 * reader themes diagrams with CSS variables, in light, sepia and dark), no HTML in labels, and at
 * most 8 nodes so it stays legible on a phone. Anything else is "broken": the reader would
 * otherwise show an error box where a picture should be.
 */
export function checkDiagram(source: string, info = ''): DiagramReport {
  const lines = source.split('\n').map((l) => l.trim());
  const attrs = fenceAttrs(info);
  const report: DiagramReport = {
    ok: true,
    hasAlt: wordsOf(attrs.alt ?? '').length >= 3,
    hasCaption: wordsOf(attrs.caption ?? '').length >= 1,
    nodes: 0,
  };
  const code = lines.filter((l) => l && !l.startsWith('%%'));
  if (
    !code.length ||
    !/^(flowchart|graph)\s+(TD|TB|BT|LR|RL)\s*;?$/.test(code[0])
  ) {
    return { ...report, ok: false };
  }
  const ids = new Set<string>();
  let depth = 0;
  for (const raw of code.slice(1)) {
    if (
      /^(style|classDef|class|click|linkStyle)\b/.test(raw) ||
      raw.startsWith('%%{')
    ) {
      return { ...report, ok: false };
    }
    if (/<\s*\/?\s*[a-z]/i.test(raw.replace(/-\.?->|==>/g, ''))) {
      return { ...report, ok: false };
    }
    for (const stmt of raw
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)) {
      if (/^subgraph\b/.test(stmt)) {
        depth += 1;
        continue;
      }
      if (stmt === 'end') {
        depth -= 1;
        if (depth < 0) return { ...report, ok: false };
        continue;
      }
      let rest = stmt;
      let expectNode = true;
      while (rest.length) {
        if (expectNode) {
          const m = NODE_RE.exec(rest);
          if (!m) return { ...report, ok: false };
          ids.add(m[1]);
          rest = rest.slice(m[0].length).trimStart();
          expectNode = false;
        } else {
          const e = EDGE_RE.exec(rest);
          if (!e) return { ...report, ok: false };
          rest = rest.slice(e[0].length).trimStart();
          expectNode = true;
        }
      }
      if (expectNode) return { ...report, ok: false }; // dangling edge
    }
  }
  if (depth !== 0) return { ...report, ok: false };
  report.nodes = ids.size;
  if (ids.size === 0 || ids.size > HANDBOOK_DIAGRAM_MAX_NODES)
    report.ok = false;
  return report;
}

// ── Source references (owner's rule) ────────────────────────────────────────────────────────────

/**
 * Wording that names or alludes to a source. Narrower than the key-point filter on purpose: a
 * chapter may say "this chapter" or "the handbook"; it may not say "the author", cite a figure or
 * page, give a name-and-year citation, or attribute a view to a named person.
 */
const CHAPTER_SOURCE_PATTERNS: RegExp[] = [
  /\b(the|this|that|these|whose)\s+(author|authors|book|books|paper|papers|report|whitepaper|white paper|publisher|edition|volume|source|sources document)\b/i,
  /\bin (his|her|their) (book|paper|report|article|essay)\b/i,
  /\baccording to (the )?(author|book|report|paper|study|survey|research|[A-Z][a-z]+)/,
  /\bet al\b/i,
  /\b[A-Z][a-z]+ \((19|20)\d{2}\)/,
  /\b(figure|fig\.|exhibit|appendix|page|pp?\.)\s*\d+/i,
  /\b(isbn|all rights reserved)\b|©/i,
  /\b[A-Z][a-z]+ [A-Z][a-z]+ (argues|argued|writes|wrote|says|said|claims|claimed|contends|believes)\b/,
];

export function chapterReferencesSource(text: string): boolean {
  return CHAPTER_SOURCE_PATTERNS.some((re) => re.test(text));
}

// ── The checks ──────────────────────────────────────────────────────────────────────────────────

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/**
 * Every problem with a written chapter. Gate codes hold the version; `template` and
 * `length_target` only make the writer try once more (they never hold).
 */
export function checkChapter(
  ch: WrittenChapter,
  ctx: ChapterCheckContext,
): ChapterProblem[] {
  const problems: ChapterProblem[] = [];
  const words = bodyWordCount(ch.bodyMd);

  if (words < HANDBOOK_WORDS_GATE_MIN || words > HANDBOOK_WORDS_GATE_MAX) {
    problems.push({
      code: HandbookGateCode.WORD_COUNT,
      hint: `The body has ${words} words; it must be ${HANDBOOK_WORDS_TARGET_MIN}–${HANDBOOK_WORDS_TARGET_MAX}.`,
    });
  } else if (
    words < HANDBOOK_WORDS_TARGET_MIN ||
    words > HANDBOOK_WORDS_TARGET_MAX
  ) {
    problems.push({
      code: 'length_target',
      hint: `The body has ${words} words; aim for ${HANDBOOK_WORDS_TARGET_MIN}–${HANDBOOK_WORDS_TARGET_MAX}.`,
    });
  }
  if (wordsOf(ch.inShort).length < 8) {
    problems.push({
      code: HandbookGateCode.MISSING_IN_SHORT,
      hint: '"inShort" must be 2–3 full sentences.',
    });
  }
  if (ch.takeaways.length < HANDBOOK_TAKEAWAYS_MIN) {
    problems.push({
      code: HandbookGateCode.MISSING_TAKEAWAYS,
      hint: `Give ${HANDBOOK_TAKEAWAYS_MIN}–${HANDBOOK_TAKEAWAYS_MAX} key takeaways.`,
    });
  }
  if (
    !/^##\s+Why it matters\s*$/im.test(ch.bodyMd) ||
    !/^##\s+A worked example\s*$/im.test(ch.bodyMd)
  ) {
    problems.push({
      code: 'template',
      hint: 'Use the headings "## Why it matters" and "## A worked example" exactly.',
    });
  }

  // Diagrams. An unclosed mermaid fence is a broken diagram too.
  const fences = (ch.bodyMd.match(/^```/gm) ?? []).length;
  if (fences % 2 !== 0) {
    problems.push({
      code: HandbookGateCode.DIAGRAM_BROKEN,
      hint: 'A code fence is not closed.',
    });
  }
  for (const m of ch.bodyMd.matchAll(MERMAID_RE)) {
    const d = checkDiagram(m[2], m[1]);
    if (!d.ok) {
      problems.push({
        code: HandbookGateCode.DIAGRAM_BROKEN,
        hint: `A diagram is not a simple flowchart of at most 8 boxes (or uses styling).`,
      });
    }
    if (!d.hasAlt || !d.hasCaption) {
      problems.push({
        code: HandbookGateCode.DIAGRAM_ALT_MISSING,
        hint: 'Every diagram fence must be ```mermaid alt="a short description" caption="a one-line caption"',
      });
    }
  }

  // Where views differ: at least two views, and no written "One view" labels.
  for (const inner of viewsBlocks(ch.bodyMd)) {
    if (countViews(inner) < 2) {
      problems.push({
        code: HandbookGateCode.VIEWS_FORMAT,
        hint: 'A "Where views differ" block needs at least two views, one paragraph each.',
      });
    }
  }
  if (HAS_VIEW_PREFIX_RE.test(ch.bodyMd)) {
    problems.push({
      code: HandbookGateCode.VIEWS_FORMAT,
      hint: 'Do not write "One view:" or "Another view:"; each paragraph in the block is one view.',
    });
  }
  if (hasRawHtml(ch.bodyMd)) {
    problems.push({
      code: HandbookGateCode.RAW_HTML,
      hint: 'Do not use HTML tags; use markdown only.',
    });
  }
  const wide = ch.bodyMd
    .replace(FENCE_RE, ' ')
    .split('\n')
    .some(
      (l) => /^\s*\|.*\|\s*$/.test(l) && l.trim().split('|').length - 2 > 5,
    );
  if (wide) {
    problems.push({
      code: 'template',
      hint: 'Tables may have at most 5 columns.',
    });
  }

  // Links: only to real chapters of this book.
  const prefix = `/book/${ctx.bookSlug}/`;
  for (const m of ch.bodyMd.matchAll(LINK_RE)) {
    const href = m[2];
    const path = href.startsWith(prefix)
      ? href.slice(prefix.length).replace(/[#?].*$/, '')
      : null;
    if (!path || !ctx.linkablePaths.has(path)) {
      problems.push({
        code: HandbookGateCode.DEAD_LINK,
        hint: `The link "${href.slice(0, 80)}" is not one of the chapter links you were given.`,
      });
    }
  }

  // No copying of the key points' wording (which would carry any lifted phrasing forward).
  const reader = [
    ch.inShort,
    ch.bodyMd.replace(FENCE_RE, ' '),
    ...ch.takeaways,
  ].join('\n');
  if (copiesNotes(reader, ctx.noteTexts)) {
    problems.push({
      code: HandbookGateCode.COPY_OVERLAP,
      hint: 'Some sentences repeat a key point word for word. Explain in your own words.',
    });
  }

  const allText = [
    ch.inShort,
    ch.bodyMd,
    ...ch.takeaways,
    ...ch.glossary.map((g) => `${g.term} ${g.definition}`),
  ].join('\n');
  if (chapterReferencesSource(allText)) {
    problems.push({
      code: HandbookGateCode.SOURCE_REFERENCE,
      hint: 'Never mention or allude to sources, authors, books, papers, figures or pages.',
    });
  }
  return problems;
}

/** Whether `text` lifts wording from any of the notes (longest verbatim run, or overall share). */
export function copiesNotes(text: string, noteTexts: string[]): boolean {
  if (!noteTexts.length) return false;
  // One index over every note's own shingles: runs never span two notes.
  const index = new Set<string>();
  for (const n of noteTexts) {
    const w = wordsOf(n);
    for (let i = 0; i + 7 <= w.length; i++)
      index.add(w.slice(i, i + 7).join(' '));
  }
  const { sharedFraction, longestRunWords } = overlapOf(text, index);
  return (
    longestRunWords >= HANDBOOK_CHAPTER_COPY_MAX_RUN_WORDS ||
    sharedFraction > HANDBOOK_CHAPTER_COPY_MAX_SHARED_FRACTION
  );
}

/** The gate codes among a chapter's problems (the ones that hold a version). */
export function gateCodes(problems: ChapterProblem[]): HandbookGateCode[] {
  return [
    ...new Set(
      problems
        .map((p) => p.code)
        .filter(
          (c): c is HandbookGateCode =>
            c !== 'template' && c !== 'length_target',
        ),
    ),
  ];
}

/** Rough shingle similarity of two bodies (0–1), used to grade a restore without a model. */
export function textSimilarity(a: string, b: string): number {
  const sh = (t: string) => {
    const w = wordsOf(t);
    const s = new Set<string>();
    for (let i = 0; i + 3 <= w.length; i++) s.add(w.slice(i, i + 3).join(' '));
    return s;
  };
  const A = sh(a);
  const B = sh(b);
  if (!A.size && !B.size) return 1;
  let both = 0;
  for (const x of A) if (B.has(x)) both += 1;
  return both / (A.size + B.size - both);
}
