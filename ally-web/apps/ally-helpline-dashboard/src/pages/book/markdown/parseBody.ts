/**
 * Splits a chapter's `bodyMd` into the blocks the reader renders differently.
 *
 * Plain Markdown (GFM) plus three conventions, fixed in plans/book-ai/CONTRACT.md:
 *
 *   :::deeper [optional label]      a "Going deeper" part — foldable, and folded
 *   …markdown…                      away when the reader picks Depth: Essentials
 *   :::
 *
 *   :::views [optional question]    "Where views differ" — unattributed. Each
 *   One view, as a paragraph.       paragraph (or each top-level list item) is one
 *                                   view; a leading bold label such as
 *   Another view, as a paragraph.   "**One view:**" is dropped, since the reader
 *   :::                             labels views itself.
 *
 *   ```mermaid alt="…" caption="…"  a diagram, drawn lazily; alt is its text
 *   flowchart LR …                  alternative, caption the line under it
 *   ```
 *
 * A `:::` inside a fenced code block is code, not a fence. An unclosed block ends
 * at the end of the body rather than swallowing nothing or throwing.
 */

export type MdBlock = { kind: "md"; id: number; text: string };
export type DiagramBlock = { kind: "diagram"; code: string; alt: string; caption: string };
export type DeeperBlock = {
  kind: "deeper";
  label: string | null;
  blocks: BodyBlock[];
  words: number;
};
export type ViewsBlock = { kind: "views"; question: string | null; views: MdBlock[] };
export type BodyBlock = MdBlock | DiagramBlock | DeeperBlock | ViewsBlock;

export type GlossaryEntry = { term: string; definition: string };

export type ParsedBody = {
  blocks: BodyBlock[];
  words: { total: number; deeper: number };
  /** Which glossary terms are underlined in which Markdown chunk (by MdBlock id). */
  glossaryByChunk: Map<number, GlossaryEntry[]>;
};

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const OPEN = /^ {0,3}:::\s*(deeper|views)\b\s*(.*)$/i;
const CLOSE = /^ {0,3}:::\s*$/;

/** `alt="…" caption='…'` from a fence's info string. */
export const parseFenceMeta = (meta: string): Record<string, string> => {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(meta))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? "";
  return out;
};

/** Visible words in a Markdown fragment — rough, but only used for proportions. */
export const countWords = (md: string): number =>
  md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`|[\]()-]/g, " ")
    .split(/\s+/)
    .filter(w => /[\p{L}\p{N}]/u.test(w)).length;

type Frame = {
  kind: "root" | "deeper" | "views";
  label: string | null;
  lines: string[];
  blocks: BodyBlock[];
};

export const parseBody = (bodyMd: string, glossary: GlossaryEntry[] = []): ParsedBody => {
  let nextId = 0;
  const lines = (bodyMd ?? "").replace(/\r\n?/g, "\n").split("\n");
  const stack: Frame[] = [{ kind: "root", label: null, lines: [], blocks: [] }];
  const top = () => stack[stack.length - 1];

  const flushMd = (frame: Frame) => {
    const text = frame.lines.join("\n").trim();
    frame.lines = [];
    if (text) frame.blocks.push({ kind: "md", id: nextId++, text });
  };

  const closeFrame = () => {
    const frame = stack.pop();
    if (!frame || frame.kind === "root") return;
    let block: BodyBlock;
    if (frame.kind === "views") {
      // Views keep their raw text: split, not parsed as nested blocks.
      block = {
        kind: "views",
        question: frame.label,
        views: splitViews(frame.lines.join("\n")).map(text => ({ kind: "md", id: nextId++, text })),
      };
    } else {
      flushMd(frame);
      block = {
        kind: "deeper",
        label: frame.label,
        blocks: frame.blocks,
        words: wordsIn(frame.blocks),
      };
    }
    const parent = top();
    flushMd(parent);
    parent.blocks.push(block);
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1];
      const info = fence[2].trim();
      const body: string[] = [];
      let j = i + 1;
      const closing = new RegExp(`^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
      while (j < lines.length && !closing.test(lines[j])) body.push(lines[j++]);
      const lang = info.split(/\s+/)[0]?.toLowerCase();
      if (lang === "mermaid" && top().kind !== "views") {
        const meta = parseFenceMeta(info.slice(lang.length));
        const frame = top();
        flushMd(frame);
        const caption = meta.caption ?? "";
        frame.blocks.push({
          kind: "diagram",
          code: body.join("\n"),
          alt: meta.alt || caption,
          caption,
        });
      } else {
        top().lines.push(line, ...body, ...(j < lines.length ? [lines[j]] : []));
      }
      i = j + 1;
      continue;
    }
    const open = OPEN.exec(line);
    if (open && top().kind !== "views") {
      flushMd(top());
      stack.push({
        kind: open[1].toLowerCase() as "deeper" | "views",
        label: open[2].trim() || null,
        lines: [],
        blocks: [],
      });
      i++;
      continue;
    }
    if (CLOSE.test(line) && stack.length > 1) {
      closeFrame();
      i++;
      continue;
    }
    top().lines.push(line);
    i++;
  }
  while (stack.length > 1) closeFrame();
  flushMd(stack[0]);

  const blocks = stack[0].blocks;
  return {
    blocks,
    words: { total: wordsIn(blocks), deeper: deeperWords(blocks) },
    glossaryByChunk: assignGlossary(blocks, glossary),
  };
};

const VIEW_LABEL = /^\s*(?:\*\*|__)[^*_\n]{1,40}?(?:\*\*|__)\s*[:.—-]?\s*/;

/** Paragraphs (or top-level list items) → one view each, labels stripped. */
export const splitViews = (raw: string): string[] => {
  const text = raw.trim();
  if (!text) return [];
  const nonEmpty = text.split("\n").filter(l => l.trim());
  const isList = nonEmpty.every(l => /^\s*([-*+]|\d+\.)\s+/.test(l) || /^\s{2,}\S/.test(l));
  const chunks = isList
    ? text
        .split(/\n(?=\s{0,1}(?:[-*+]|\d+\.)\s+)/)
        .map(c => c.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""))
    : text.split(/\n\s*\n/);
  return chunks.map(c => c.trim().replace(VIEW_LABEL, "").trim()).filter(Boolean);
};

const wordsIn = (blocks: BodyBlock[]): number =>
  blocks.reduce((sum, b) => {
    if (b.kind === "md") return sum + countWords(b.text);
    if (b.kind === "deeper") return sum + wordsIn(b.blocks);
    if (b.kind === "views") return sum + b.views.reduce((s, v) => s + countWords(v.text), 0);
    return sum + countWords(b.caption);
  }, 0);

const deeperWords = (blocks: BodyBlock[]): number =>
  blocks.reduce((sum, b) => sum + (b.kind === "deeper" ? b.words : 0), 0);

/** Markdown chunks in reading order, wherever they sit. */
export const mdChunks = (blocks: BodyBlock[]): MdBlock[] =>
  blocks.flatMap(b => {
    if (b.kind === "md") return [b];
    if (b.kind === "deeper") return mdChunks(b.blocks);
    if (b.kind === "views") return b.views;
    return [];
  });

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Prose only: what a reader sees as running text (no code, headings or link targets). */
const proseOf = (md: string): string =>
  md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/^ {0,3}#{1,6}\s.*$/gm, " ")
    .replace(/\]\([^)]*\)/g, "]");

export const termPattern = (term: string): RegExp =>
  new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRe(term)})(?=$|[^\\p{L}\\p{N}])`, "iu");

/**
 * "Dotted-underlined on first use only" (PLAN §9.8): each term is assigned to the
 * first Markdown chunk whose prose mentions it. Worked out once per chapter from
 * the text, so re-rendering never moves the underline.
 */
export const assignGlossary = (
  blocks: BodyBlock[],
  glossary: GlossaryEntry[],
): Map<number, GlossaryEntry[]> => {
  const out = new Map<number, GlossaryEntry[]>();
  const chunks = mdChunks(blocks).map(c => ({ id: c.id, prose: proseOf(c.text) }));
  for (const entry of glossary) {
    if (!entry.term?.trim()) continue;
    const re = termPattern(entry.term.trim());
    const first = chunks.find(c => re.test(c.prose));
    if (first) out.set(first.id, [...(out.get(first.id) ?? []), entry]);
  }
  return out;
};

/** URL fragment for a heading. */
export const slugify = (text: string): string =>
  text
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "section";
