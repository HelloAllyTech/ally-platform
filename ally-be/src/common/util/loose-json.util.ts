/**
 * Reads a JSON object from a model's reply when the reply carries more than the object: a
 * markdown fence around it, a sentence before it, or text (even a second object) after it —
 * "Unexpected non-whitespace character after JSON". Takes the first complete top-level object,
 * found by matching braces outside strings. Throws the original parse error when there is none.
 */
export function parseJsonObjectLoosely(content: string): unknown {
  const text = content.trim();
  try {
    return JSON.parse(text);
  } catch (error) {
    const object = firstJsonObject(text);
    if (object !== null) {
      try {
        return JSON.parse(object);
      } catch {
        // fall through to the original error
      }
    }
    throw error;
  }
}

function firstJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}
