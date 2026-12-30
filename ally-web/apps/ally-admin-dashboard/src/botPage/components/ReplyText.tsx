import { Fragment, type ReactNode } from "react";

/**
 * An assistant reply with the small set of markdown a model sometimes slips into, drawn as
 * elements: paragraphs and line breaks, **bold**, *italic*, `code`, fenced code, headings (shown as
 * bold text, never big), bulleted and numbered lists, and links.
 *
 * Safe by construction: the text is parsed into React elements and never into HTML, so a "<script>"
 * or "<img onerror>" in a reply is just words. A link is drawn only for http, https, mailto and
 * tel, with rel="noopener noreferrer"; anything else (javascript:, data:) is left as plain text.
 * A simple table (a header row, a divider row, then rows) is drawn as a table that scrolls sideways
 * inside the bubble; table-looking lines that are not one stay as written. Kept small on purpose,
 * the public page has a size budget (scripts/check-bot-page-size.mjs).
 */

type Align = "left" | "right" | "center" | undefined;
type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "raw"; lines: string[] }
  | { kind: "table"; head: string[]; align: Align[]; rows: string[][] }
  | { kind: "h"; text: string }
  | { kind: "ul" | "ol"; items: string[]; start?: number }
  | { kind: "code"; text: string };

const FENCE = /^\s*```/;
const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;
const BULLET = /^\s*[-*\u2022]\s+(.+)$/;
const NUMBERED = /^\s*(\d{1,3})[.)]\s+(.+)$/;
// A table row ("| a | b |") or its divider ("|---|---|").
const TABLE = /^\s*\|.*\S|^\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/;
const DIVIDER_CELL = /^:?-+:?$/;

/** A table row's cells: the outer pipes dropped, split on pipes that are not written `\|`. */
const splitCells = (line: string): string[] => {
  const cells: string[] = [];
  let cell = "";
  const text = line.trim();
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\" && text[i + 1] === "|") {
      cell += "|";
      i += 1;
    } else if (ch === "|") {
      cells.push(cell);
      cell = "";
    } else cell += ch;
  }
  cells.push(cell);
  if (text.startsWith("|")) cells.shift();
  if (text.endsWith("|") && !text.endsWith("\\|")) cells.pop();
  return cells.map(c => c.trim());
};

/** The lines as a table (header, divider, rows), or null when they are not one. */
const tableFrom = (lines: string[]): Block | null => {
  if (lines.length < 2) return null;
  const head = splitCells(lines[0]);
  const divider = splitCells(lines[1]);
  if (head.length !== divider.length || !divider.every(c => DIVIDER_CELL.test(c))) return null;
  const align = divider.map<Align>(c =>
    c.startsWith(":")
      ? c.endsWith(":")
        ? "center"
        : "left"
      : c.endsWith(":")
        ? "right"
        : undefined,
  );
  // A row with too few cells is padded and one with too many is cut, as GitHub does.
  const rows = lines
    .slice(2)
    .map(line => splitCells(line))
    .map(cells => head.map((_, i) => cells[i] ?? ""));
  return { kind: "table", head, align, rows };
};

export const parseBlocks = (text: string): Block[] => {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let open: Block | null = null;
  const close = () => {
    if (open) blocks.push(open.kind === "raw" ? (tableFrom(open.lines) ?? open) : open);
    open = null;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (FENCE.test(line)) {
      close();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    if (!line.trim()) {
      close();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      close();
      blocks.push({ kind: "h", text: heading[1] });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const item = bullet ? bullet[1] : (numbered as RegExpExecArray)[2];
      if (open && open.kind === kind) open.items.push(item);
      else {
        close();
        open = {
          kind,
          items: [item],
          start: numbered ? Number((numbered as RegExpExecArray)[1]) : undefined,
        };
      }
      continue;
    }
    const kind = TABLE.test(line) ? "raw" : "p";
    if (open && open.kind === kind) open.lines.push(line);
    else {
      close();
      open = { kind, lines: [line] };
    }
  }
  close();
  return blocks;
};

/** An address a reply may link to, or null. Only these four ways of reaching someone are links. */
export const safeHref = (raw: string): string | null => {
  try {
    const url = new URL(raw.trim());
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

// One pass, left to right: `code`, **bold**, *italic*, [text](address), a bare web address.
const INLINE =
  /`([^`\n]+)`|\*\*([^\n]+?)\*\*|\*([^\s*][^*\n]*?)\*|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>]+)/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]'"\u2019\u201d]+$/;
const MAX_DEPTH = 3;

const Link = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="bp-md__link" href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

const inline = (text: string, depth = 0): ReactNode[] => {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const key = n;
    n += 1;
    const [whole, code, bold, italic, label, address, bare] = m;
    let end = at + whole.length;
    if (code !== undefined) {
      out.push(
        <code key={key} className="bp-md__code">
          {code}
        </code>,
      );
    } else if (bold !== undefined) {
      out.push(<strong key={key}>{depth < MAX_DEPTH ? inline(bold, depth + 1) : bold}</strong>);
    } else if (italic !== undefined) {
      out.push(<em key={key}>{depth < MAX_DEPTH ? inline(italic, depth + 1) : italic}</em>);
    } else if (label !== undefined) {
      const href = safeHref(address);
      out.push(
        href ? (
          <Link key={key} href={href}>
            {label}
          </Link>
        ) : (
          whole
        ),
      );
    } else {
      // A bare address: the closing punctuation of the sentence is not part of it.
      const trimmed = bare.replace(TRAILING_PUNCTUATION, "");
      const href = safeHref(trimmed);
      end = at + trimmed.length;
      out.push(
        href ? (
          <Link key={key} href={href}>
            {trimmed}
          </Link>
        ) : (
          trimmed
        ),
      );
    }
    // A trimmed address leaves its punctuation to be written as plain text before the next match.
    last = end;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
};

const lineBreaks = (lines: string[], render: (line: string) => ReactNode, trailing?: ReactNode) =>
  lines.map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {render(line)}
      {i === lines.length - 1 ? trailing : null}
    </Fragment>
  ));

/**
 * `trailing` rides at the end of the last line (the typing caret while a reply streams), so it sits
 * beside the words instead of below a list.
 */
export function ReplyText({ text, trailing }: { text: string; trailing?: ReactNode }) {
  const blocks = parseBlocks(text);
  return (
    <div className="bp-md">
      {blocks.map((block, i) => {
        const tail = i === blocks.length - 1 ? trailing : undefined;

        const key = i;
        switch (block.kind) {
          case "p":
            return (
              <p key={key} className="bp-md__p">
                {lineBreaks(block.lines, l => inline(l), tail)}
              </p>
            );
          case "raw":
            return (
              <p key={key} className="bp-md__p">
                {lineBreaks(block.lines, l => l, tail)}
              </p>
            );
          case "h":
            return (
              <p key={key} className="bp-md__p">
                <strong>{inline(block.text)}</strong>
                {tail}
              </p>
            );
          case "table":
            return (
              <Fragment key={key}>
                {/* Focusable so the keyboard can scroll it sideways. */}
                <div className="bp-md__table-wrap bp-md__scroll" tabIndex={0}>
                  <table className="bp-md__table">
                    <thead>
                      <tr>
                        {block.head.map((cell, j) => (
                          <th key={j} scope="col" style={{ textAlign: block.align[j] }}>
                            {inline(cell)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    {block.rows.length > 0 && (
                      <tbody>
                        {block.rows.map((row, r) => (
                          <tr key={r}>
                            {row.map((cell, j) => (
                              <td key={j} style={{ textAlign: block.align[j] }}>
                                {inline(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    )}
                  </table>
                </div>
                {tail}
              </Fragment>
            );
          case "code":
            return (
              <Fragment key={key}>
                {/* Focusable so the keyboard can scroll a long line sideways. */}
                <pre className="bp-md__pre bp-md__scroll" tabIndex={0}>
                  <code>{block.text}</code>
                </pre>
                {tail}
              </Fragment>
            );
          default: {
            const List = block.kind;
            return (
              <List key={key} className="bp-md__list" start={block.start}>
                {block.items.map((item, j) => (
                  <li key={j}>
                    {inline(item)}
                    {j === block.items.length - 1 ? tail : null}
                  </li>
                ))}
              </List>
            );
          }
        }
      })}
      {blocks.length === 0 ? trailing : null}
    </div>
  );
}
