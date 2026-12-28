import type { SandboxResult } from './analyze.types';

/**
 * AF3-X step 4: numbers in the Copilot's answer come from the outputs by code, never retyped by
 * the model (chunk-af3 §3 AF3-X 4).
 *
 * The model writes `{{name}}` where a number goes; code puts the output's value there. Any other
 * figure in the text must already be in the builder's own words (a "30" from "last 30 days") or
 * in the outputs; anything else is an invented number and the answer is refused.
 */
const SLOT = /\{\{\s*([a-z][a-z0-9_]{0,40})\s*\}\}/g;
const FIGURE = /(?<![\p{L}_])[₹$]?\d[\d,]*(?:\.\d+)?%?/gu;

export interface BoundAnswer {
  text: string;
  /** Slots that named no output, and figures nobody gave: empty when the answer is honest. */
  invented: string[];
}

export function formatNumber(n: number, locale = 'en-IN'): string {
  const rounded = Math.round(n * 100) / 100;
  return rounded.toLocaleString(locale, { maximumFractionDigits: 2 });
}

function digitsOf(s: string): string {
  return s
    .replace(/[^\d.]/g, '')
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '')
    .replace(/^0+(?=\d)/, '');
}

export function bindNumbers(
  text: string,
  outputs: Pick<SandboxResult, 'numbers' | 'tables' | 'charts'>,
  givenText = '',
  locale = 'en-IN',
): BoundAnswer {
  const invented: string[] = [];
  const known = new Set<string>();
  for (const v of Object.values(outputs.numbers))
    known.add(digitsOf(String(v)));
  for (const t of [...outputs.tables, ...outputs.charts])
    for (const row of t.rows)
      for (const cell of row as unknown[])
        if (typeof cell === 'number' || /^\d[\d.]*$/.test(String(cell)))
          known.add(digitsOf(String(cell)));
  for (const m of givenText.match(FIGURE) ?? []) known.add(digitsOf(m));

  // Figures the model typed itself, outside the slots.
  for (const m of text.replace(SLOT, ' ').match(FIGURE) ?? []) {
    const d = digitsOf(m);
    if (d && !known.has(d)) invented.push(m);
  }
  const bound = text.replace(SLOT, (_all, name: string) => {
    const v = outputs.numbers[name];
    if (typeof v !== 'number') {
      invented.push(`{{${name}}}`);
      return '';
    }
    return formatNumber(v, locale);
  });
  return { text: bound, invented };
}
