/**
 * Shared helpers for the studio AI text primitives that remain after the
 * generate/regenerate path was removed: field-level Enhance ("Improve") and the
 * Agent Builder Copilot. Both render a Prompt-Management template with runtime
 * variables and clean up the model's raw text.
 */

/**
 * Fill a prompt template: `{{name}}` and a bare `<name>` placeholder both take
 * `variables[name]`. An unknown `{{name}}` becomes empty; an unknown `<name>` is
 * left as written.
 *
 * A `<name>` tag that opens an element (`<message>\n{{message}}\n</message>`)
 * is a delimiter, not a placeholder, and stays as written. Filling it too used
 * to print the value twice with only the closing tag, which hid where the
 * person's text began (the Good Bots output screen, 2026-12-11).
 */
export function renderTemplate(
  template: string,
  variables: Record<string, string>,
): string {
  const parts: string[] = [];
  let start = 0;
  for (const tag of template.matchAll(/<(\w+)>/g)) {
    const end = tag.index + tag[0].length;
    if (!(tag[1] in variables) || !opensElement(template, tag[1], end)) {
      continue;
    }
    parts.push(fillPlaceholders(template.slice(start, tag.index), variables));
    parts.push(tag[0]);
    start = end;
  }
  parts.push(fillPlaceholders(template.slice(start), variables));
  return parts.join('');
}

function fillPlaceholders(
  text: string,
  variables: Record<string, string>,
): string {
  return text
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => variables[key] ?? '')
    .replace(/<(\w+)>/g, (match, key) =>
      key in variables ? String(variables[key] ?? '') : match,
    );
}

/**
 * Whether the `<name>` tag that ends at `from` opens an element: the next
 * `<name>` or `</name>` after it is the closing tag. A lone `<name>` is a
 * placeholder. `name` is a `\w+` match, so it needs no escaping.
 */
export function opensElement(
  template: string,
  name: string,
  from: number,
): boolean {
  const next = new RegExp(`</?${name}>`, 'g');
  next.lastIndex = from;
  return next.exec(template)?.[0].startsWith('</') ?? false;
}

/**
 * Default instruction used for an "auto-improve" (no specific direction).
 * Substituted into the `{{guidance}}` slot of the enhance prompt when the
 * author leaves the custom box blank.
 */
export const ENHANCE_AUTO_IMPROVE_INSTRUCTION =
  'Improve the overall quality, clarity, coherence and impact of the content ' +
  'while preserving its original meaning, intent and language.';

export function stripMarkdownFences(text: string): string {
  return text
    .replace(/^```[\w-]*\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
}

/**
 * Pull the first JSON object out of a model response.
 *
 * Tries the whole string first, then falls back to the outermost `{ ... }`
 * span, so a JSON answer wrapped in an apology or a stray trailing sentence
 * still parses instead of dropping the whole generation. Returns null when
 * there is no object to be had — callers decide what an unparseable answer
 * means for their field.
 */
export function parseFirstJsonObject(raw: string): any {
  const attempt = (candidate: string): any => {
    try {
      const parsed = JSON.parse(candidate);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };
  const direct = attempt(raw.trim());
  if (direct) return direct;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  return attempt(raw.slice(start, end + 1));
}
