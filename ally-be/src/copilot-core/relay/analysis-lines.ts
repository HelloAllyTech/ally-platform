import { bindNumbers } from '../analyze/answer-numbers';
import { safeSvg } from '../analyze/analyze-runtime';
import type { SandboxResult } from '../analyze/analyze.types';
import type { CopilotOutwardLine } from './copilot-relay.service';

/**
 * AF3-X step 4: numbers in an answer from `analyze` come from its outputs by code.
 *
 * ally-ai puts the run's outputs on each fact line it took from an analysis (L-1 with
 * `values.outputs`), and the run's charts and tables on their own lines (AN-1, AN-2). Here each
 * `{{name}}` is filled from the outputs; a fact with any other figure that neither the outputs nor
 * the builder's own message hold is dropped. After the language hook rewrites a fact, its figures
 * are checked again: a rewrite that changed one keeps the bound text instead.
 */
const FIGURE = /(?<![\p{L}_])[₹$]?\d[\d,]*(?:\.\d+)?%?/gu;
const figuresOf = (s: string) =>
  (s.match(FIGURE) ?? []).map((f) => f.replace(/[^\d.]/g, '')).sort();

type Outputs = Pick<SandboxResult, 'numbers' | 'tables' | 'charts'>;

function outputsOf(raw: unknown): Outputs | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const numbers: Record<string, number> = {};
  for (const [k, v] of Object.entries(
    (o.numbers ?? {}) as Record<string, unknown>,
  ))
    if (typeof v === 'number' && Number.isFinite(v)) numbers[k] = v;
  const rowsOf = (list: unknown) =>
    (Array.isArray(list) ? list : []).map((t) => ({
      name: '',
      title: '',
      svg: '',
      columns: [],
      total_rows: 0,
      rows: Array.isArray((t as { rows?: unknown })?.rows)
        ? ((t as { rows: unknown[][] }).rows ?? [])
        : [],
    }));
  return {
    numbers,
    tables: rowsOf(o.tables),
    charts: rowsOf(o.charts),
  };
}

export function bindAnalysisLines(
  lines: CopilotOutwardLine[],
  givenText: string,
): {
  lines: CopilotOutwardLine[];
  dropped: number;
  recheck(after: CopilotOutwardLine[]): CopilotOutwardLine[];
} {
  let dropped = 0;
  const bound = new Map<number, string>();
  const out: CopilotOutwardLine[] = [];
  for (const line of lines) {
    const outputs =
      line.text_id === 'L-1' ? outputsOf(line.values?.outputs) : null;
    if (!outputs) {
      out.push(line);
      continue;
    }
    const values = { ...(line.values ?? {}) };
    delete values.outputs;
    const fact = bindNumbers(String(values.fact ?? ''), outputs, givenText);
    if (fact.invented.length) {
      dropped += 1;
      continue;
    }
    bound.set(out.length, fact.text);
    out.push({ ...line, values: { ...values, fact: fact.text } });
  }
  return {
    lines: out,
    dropped,
    recheck: (after) =>
      after.map((line, i) => {
        const was = bound.get(i);
        if (was === undefined) return line;
        const now = String(line.values?.fact ?? '');
        return figuresOf(now).join('|') === figuresOf(was).join('|')
          ? line
          : { ...line, values: { ...(line.values ?? {}), fact: was } };
      }),
  };
}

export const isAnalysis = (l: CopilotOutwardLine) =>
  l.text_id === 'AN-1' || l.text_id === 'AN-2';

/** A chart or table for the panel: rows as given, the SVG (kept by its ref) cleaned once more. */
export async function analysisOf(
  l: CopilotOutwardLine,
  charts?: { get(ref: string): Promise<string | null> },
) {
  const v = l.values ?? {};
  const rows = Array.isArray(v.rows)
    ? (v.rows as unknown[][]).slice(0, 40)
    : [];
  return {
    kind: l.text_id === 'AN-1' ? ('chart' as const) : ('table' as const),
    name: String(v.name ?? '').slice(0, 41),
    title: String(v.title ?? v.name ?? '').slice(0, 120),
    columns: Array.isArray(v.columns)
      ? (v.columns as unknown[]).map(String).slice(0, 20)
      : [],
    rows,
    ...(l.text_id === 'AN-1'
      ? {
          svg: safeSvg(
            (v.chart_ref && charts
              ? await charts.get(String(v.chart_ref))
              : null) ?? String(v.svg ?? ''),
          ),
        }
      : {}),
    ...(typeof v.total_rows === 'number' ? { total_rows: v.total_rows } : {}),
  };
}
