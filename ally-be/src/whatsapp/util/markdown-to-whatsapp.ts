/**
 * Markdown to WhatsApp text, for the one place a good bot's reply leaves for WhatsApp.
 *
 * A model writes Markdown: `**bold**`, `# headings`, `[text](url)`, `* bullets`, code fences. WhatsApp
 * draws only `*bold*`, `_italic_`, `~strike~`, `` `code` `` and ``` fenced code, plus `- ` and `1. `
 * lists and `> ` quotes, so everything else arrives as literal punctuation, which reads as a broken
 * message. This turns the Markdown into what WhatsApp draws, and touches nothing else.
 *
 * Rules:
 * - `**x**` and `__x__` become `*x*`; `***x***` becomes `*_x_*`; `~~x~~` becomes `~x~`.
 * - A single `*x*` or `_x_` is left alone. In Markdown it is italic, but in WhatsApp `*x*` is bold and
 *   a reply may already be written for WhatsApp; leaving it is what makes the conversion idempotent
 *   (a second pass changes nothing) and plain WhatsApp text pass through unchanged.
 * - A heading line becomes a bold line.
 * - `[text](url)` becomes `text (url)`; a link whose text is its address, or an image, or a `<url>`,
 *   becomes the bare url (an image keeps its alt text before it).
 * - `* ` and `+ ` bullets become `- `; numbered lists and indentation stay.
 * - Code (fenced or inline) is never rewritten inside; a fence loses only its language tag.
 * - A horizontal rule line is dropped; a table keeps its rows as `a | b` without the divider row.
 *
 * Only the text that is SENT goes through this. The stored message, the web chat and the bot page keep
 * the Markdown as written.
 */

// `(?![\s\S])` is the end of the text; `$` would match at every line end under the `m` flag.
const FENCE =
  /^( {0,3})(`{3,}|~{3,})[^\n]*\n([\s\S]*?)(?:\n {0,3}\2[`~]*[ \t]*(?=\n|(?![\s\S]))|(?![\s\S]))/gm;
const INLINE_CODE = /`[^`\n]+`/g;

/** A private-use marker that no reply contains, so held-aside code can be put back exactly. */
const HOLD = '\uE000';

const holdAside = (
  text: string,
  pattern: RegExp,
  make: (match: string, ...groups: string[]) => string,
  held: string[],
): string =>
  text.replace(pattern, (match: string, ...groups: string[]) => {
    held.push(make(match, ...groups));
    return `${HOLD}${held.length - 1}${HOLD}`;
  });

const restore = (text: string, held: string[]): string => {
  // Put back until none is left: a held inline code can sit inside nothing else, but be safe.
  let out = text;
  for (let pass = 0; pass < 3 && out.includes(HOLD); pass++) {
    out = out.replace(
      new RegExp(`${HOLD}(\\d+)${HOLD}`, 'g'),
      (_m, i: string) => held[Number(i)],
    );
  }
  return out;
};

/** Bold text may hold a single-asterisk italic, which WhatsApp cannot nest: make it `_italic_`. */
const boldOf = (inner: string): string =>
  `*${inner.replace(/(?<![*\w])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![*\w])/g, '_$1_')}*`;

export function markdownToWhatsApp(text: string): string {
  if (!text) return text;
  const held: string[] = [];

  // 1. Code first, so nothing inside it is touched.
  let out = holdAside(
    text,
    FENCE,
    (_m, _indent, _fence, body) => `\`\`\`\n${body}\n\`\`\``,
    held,
  );
  out = holdAside(out, INLINE_CODE, (m) => m, held);

  // 2. Escapes: `\*` is a literal asterisk, and so on. WhatsApp has no escape, so the backslash goes
  // and the character is held aside, so it is not read as Markdown by the steps below.
  out = holdAside(
    out,
    /\\([\\`*_{}[\]()#+\-.!~>|])/g,
    (_m, char) => char,
    held,
  );

  // 3. Images and links, then `<https://...>`.
  out = out.replace(/!\[([^\]\n]*)\]\(\s*([^)\s]+)[^)]*\)/g, (_m, alt, url) =>
    alt.trim() && alt.trim() !== url ? `${alt.trim()} ${url}` : url,
  );
  out = out.replace(
    /\[([^\]\n]+)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)/g,
    (_m, label: string, url: string) => {
      const shown = label.trim();
      const plain = shown.replace(/^https?:\/\//, '');
      return !shown ||
        shown === url ||
        plain === url.replace(/^https?:\/\//, '')
        ? url
        : `${shown} (${url})`;
    },
  );
  out = out.replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/g, '$1');

  // 4. Line by line: headings, rules, quotes, bullets, tables.
  out = out
    .split('\n')
    .map((line) => {
      const heading = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
      if (heading) return `*${heading[1].replace(/\*{1,3}|_{2}/g, '').trim()}*`;
      if (/^ {0,3}([-*_])([ \t]*\1){2,}[ \t]*$/.test(line)) return '';
      if (
        /^\s*\|?[ \t]*:?-{2,}:?[ \t]*(\|[ \t]*:?-{2,}:?[ \t]*)*\|?\s*$/.test(
          line,
        ) &&
        line.includes('|')
      ) {
        return '';
      }
      const row = /^\s*\|(.+)\|\s*$/.exec(line);
      if (row) {
        return row[1]
          .split('|')
          .map((cell) => cell.trim())
          .join(' | ');
      }
      return line.replace(/^(\s*)[*+][ \t]+(?=\S)/, '$1- ');
    })
    .join('\n');

  // 5. Emphasis. Bold-italic first, then bold, then strike.
  out = out.replace(
    /(?<![*\w])\*{3}(?=\S)([^*\n]+?)(?<=\S)\*{3}(?![*\w])/g,
    '*_$1_*',
  );
  out = out.replace(
    /(?<![*\\])\*{2}(?=[^\s*])((?:[^*\n]|\*(?!\*))+?)(?<=[^\s*])\*{2}(?!\*)/g,
    (_m, inner: string) => boldOf(inner),
  );
  out = out.replace(
    /(?<![\w_])__(?=\S)([^_\n]+?)(?<=\S)__(?![\w_])/g,
    (_m, inner: string) => boldOf(inner),
  );
  out = out.replace(/~~(?=\S)([^~\n]+?)(?<=\S)~~/g, '~$1~');

  return restore(out, held);
}
