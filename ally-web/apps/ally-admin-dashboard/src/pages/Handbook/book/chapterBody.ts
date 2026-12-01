/**
 * A chapter's `bodyMd` split into the blocks the reader shows differently (plans/book-ai CONTRACT
 * "Chapter body format"): plain Markdown, `:::deeper [label]` … `:::` ("Going deeper"),
 * `:::views [question]` … `:::` ("Where views differ", one view per paragraph or top-level list
 * item, labelled by the reader, never attributed), and ```` ```mermaid alt="…" caption="…" ````
 * diagrams.
 *
 * The admin's own copy, kept deliberately small: the reader app's parser lives in another app and
 * isn't imported across apps. This one only has to make the preview read like the reader; the
 * engine's quality check is what enforces the format.
 */

export type BodyBlock =
  | { kind: "md"; text: string }
  | { kind: "diagram"; code: string; alt: string; caption: string }
  | { kind: "deeper"; label: string | null; blocks: BodyBlock[] }
  | { kind: "views"; question: string | null; views: string[] };

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const OPEN = /^ {0,3}:::\s*(deeper|views)\b\s*(.*)$/i;
const CLOSE = /^ {0,3}:::\s*$/;

/** `alt="…" caption='…'` from a fence's info string. */
const fenceMeta = (info: string): Record<string, string> => {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(info))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? "";
  return out;
};

/** One view per paragraph, or per top-level list item when the block is a list. */
const splitViews = (raw: string): string[] => {
  const text = raw.trim();
  if (!text) return [];
  const lines = text.split("\n").filter(l => l.trim());
  const isList = lines.every(l => /^\s*([-*+]|\d+\.)\s+/.test(l) || /^\s{2,}\S/.test(l));
  const parts = isList
    ? text.split(/\n(?=\s?(?:[-*+]|\d+\.)\s+)/).map(p => p.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""))
    : text.split(/\n\s*\n/);
  return parts.map(p => p.trim()).filter(Boolean);
};

interface Frame {
  kind: "root" | "deeper" | "views";
  label: string | null;
  lines: string[];
  blocks: BodyBlock[];
}

export const parseChapterBody = (bodyMd: string): BodyBlock[] => {
  const lines = (bodyMd ?? "").replace(/\r\n?/g, "\n").split("\n");
  const stack: Frame[] = [{ kind: "root", label: null, lines: [], blocks: [] }];
  const top = () => stack[stack.length - 1];

  const flush = (frame: Frame) => {
    const text = frame.lines.join("\n").trim();
    frame.lines = [];
    if (text) frame.blocks.push({ kind: "md", text });
  };

  const close = () => {
    const frame = stack.pop();
    if (!frame || frame.kind === "root") return;
    let block: BodyBlock;
    if (frame.kind === "views") {
      block = { kind: "views", question: frame.label, views: splitViews(frame.lines.join("\n")) };
    } else {
      flush(frame);
      block = { kind: "deeper", label: frame.label, blocks: frame.blocks };
    }
    flush(top());
    top().blocks.push(block);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1];
      const info = fence[2].trim();
      const closing = new RegExp(`^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
      const body: string[] = [];
      let j = i + 1;
      while (j < lines.length && !closing.test(lines[j])) body.push(lines[j++]);
      const lang = info.split(/\s+/)[0]?.toLowerCase();
      if (lang === "mermaid" && top().kind !== "views") {
        const meta = fenceMeta(info.slice(lang.length));
        flush(top());
        top().blocks.push({
          kind: "diagram",
          code: body.join("\n"),
          alt: meta.alt ?? "",
          caption: meta.caption ?? "",
        });
      } else {
        top().lines.push(line, ...body, ...(j < lines.length ? [lines[j]] : []));
      }
      i = j;
      continue;
    }
    const open = OPEN.exec(line);
    if (open && top().kind !== "views") {
      flush(top());
      stack.push({
        kind: open[1].toLowerCase() as "deeper" | "views",
        label: open[2].trim() || null,
        lines: [],
        blocks: [],
      });
      continue;
    }
    if (CLOSE.test(line) && stack.length > 1) {
      close();
      continue;
    }
    top().lines.push(line);
  }
  while (stack.length > 1) close();
  flush(stack[0]);
  return stack[0].blocks;
};

/** Only `/book/…`, `https:` and `mailto:` links survive (CONTRACT); anything else is plain text. */
export const safeHref = (href: string | undefined): string | null => {
  const h = href?.trim();
  if (!h) return null;
  if (h.startsWith("/book/")) return h;
  try {
    const url = new URL(h);
    return url.protocol === "https:" || url.protocol === "mailto:" ? h : null;
  } catch {
    return null;
  }
};
