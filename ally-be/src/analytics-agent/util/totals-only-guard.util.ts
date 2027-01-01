import { Logger } from '@nestjs/common';
import { createMiddleware, ToolMessage } from 'langchain';
import { isTool, parseToolResult } from '../service/analytical-agent-trace';
import { stripLiteralsAndComments } from './personal-data-guard.util';
import {
  checkTotalsQuery,
  checkTotalsResult,
  coversFew,
  TOTALS_ONLY,
  totalsLines,
} from './totals-only.util';

/**
 * Totals only, for the BigQuery agent (01-01): what `askTotals` holds the Postgres planner to, held
 * here on every query the agent runs when another agent asks it (the Product Hub's). An
 * administrator may see rows on their own screen; an agent passes what it reads to a model, so:
 *
 *  1. Before a query runs: it returns figures about groups, says how many people each row covers,
 *     and names no person. From a table that holds what people said or wrote it may only count.
 *  2. After it ran: the model reads the rows as plain lines, without the figures of a group of fewer
 *     than `TOTALS_ONLY.MIN_PEOPLE` people. Anything else is withheld.
 *
 * It stands next to the personal-data guard, which every question gets.
 */
const logger = new Logger('AnalyticsTotalsOnlyGuard');

/** Warehouse tables whose text columns are people's own words, or a model's words about them. */
const WORDS_TABLE =
  /\b\w*(messages|_turns|debrief_chats|discussion|supervisor_memory|feedback|claim|annotation|custom_field|summary_attempts|call_details|preference|notifications|reviews|judgment|assessments|session_events|uploads)\w*\b/i;
/** Warehouse tables with no person in them: a row needs no count of people. */
const NO_PEOPLE_TABLE =
  /\b(dim_organizations|dim_scenarios|int_organizations_joined|int_scenarios_joined|int_tenant_cohorts_joined|stg_(agent_test_cases|analytics_\w+|badges|badge_groups|badge_tenants|behaviors|cases|case_items|case_tenants|competenc\w+|languages|llm_models|scenarios?|scenario_(?!sessions?)\w+|tenants?|tracks?|track_items?))\b/gi;
const OUR_TABLE = /\b(dim|fct|int|stg)_[a-z0-9_]+\b|\bINFORMATION_SCHEMA\b/gi;
/** BigQuery's own ways of putting a row's value, or many rows' values, in one cell. */
const SINGLE_VALUES =
  /\b(any_value|approx_top_count|approx_top_sum|to_json|to_json_string|array|struct|first_value|last_value|nth_value|lag|lead|max_by|min_by)\s*\(/i;
const SMALLEST_OR_LARGEST = /\b(min|max)\s*\(/i;
const GROUPED_WORD = /^[\p{L}\p{N} _./:+%-]{0,40}$/u;

const REWRITE =
  'Rewrite the query so that it returns figures about groups only, or leave this part out and say so.';

/** Why a BigQuery query is not totals only, or null. */
export function totalsOnlyQueryViolation(sql: string): string | null {
  const code = stripLiteralsAndComments(sql);
  if (code === null)
    return 'the SQL has an unclosed quote or comment, so it cannot be checked';
  if (SINGLE_VALUES.test(code))
    return 'a cell may not hold one row’s own value';
  const tables = code.match(OUR_TABLE) ?? [];
  const words = tables.some((t) => WORDS_TABLE.test(t));
  if (words && SMALLEST_OR_LARGEST.test(code))
    return 'a table that holds what people wrote may only be counted, not read with MIN or MAX';
  const about = tables.some((t) => !t.match(NO_PEOPLE_TABLE));
  const check = checkTotalsQuery(code, about);
  return check.ok ? null : check.reason;
}

interface Table {
  columns: string[];
  rows: Record<string, unknown>[];
}

/** BigQuery's answer as rows keyed by column; null when it has another shape. */
export function tableOf(content: unknown): Table | null {
  const value = parseToolResult(content) as {
    schema?: { fields?: { name?: string; type?: string }[] };
    rows?: unknown[];
  };
  const fields = value?.schema?.fields;
  if (!Array.isArray(fields)) return null;
  const columns = fields.map((f) => String(f?.name ?? ''));
  const numeric = fields.map((f) =>
    /^(INT|FLOAT|NUMERIC|BIGNUMERIC|DECIMAL)/i.test(f?.type ?? ''),
  );
  const rows = (value.rows ?? []).map((row) => {
    const cells = (row as { f?: { v?: unknown }[] })?.f;
    return Object.fromEntries(
      columns.map((c, i) => {
        const v = Array.isArray(cells)
          ? cells[i]?.v
          : (row as Record<string, unknown>)?.[c];
        return [c, v != null && numeric[i] ? Number(v) : (v ?? null)];
      }),
    );
  });
  return { columns, rows };
}

/** What the model may read of a result, or why it may read nothing. */
export function totalsOnlyResult(
  sql: string,
  content: unknown,
): { ok: true; text: string } | { ok: false; reason: string } {
  const table = tableOf(content);
  if (!table) {
    // A query BigQuery refused has no rows, and its message says what to repair.
    const said = parseToolResult(content);
    const message =
      typeof said === 'string' ? said : (said as { error?: unknown })?.error;
    const text =
      typeof message === 'string'
        ? message
        : (message as { message?: string })?.message;
    return text && /error|not found|unrecognized|invalid|syntax/i.test(text)
      ? { ok: false, reason: `BigQuery said: ${text.slice(0, 300)}` }
      : { ok: false, reason: 'the result could not be checked' };
  }
  const check = checkTotalsResult(table.columns, table.rows);
  if (!check.ok) return check;
  const words = (stripLiteralsAndComments(sql)?.match(OUR_TABLE) ?? []).some(
    (t) => WORDS_TABLE.test(t),
  );
  if (words) {
    // The group itself could be somebody's words: a small one is left out whole.
    table.rows = table.rows.filter((row) => !coversFew(table.columns, row));
    for (const row of table.rows)
      for (const v of Object.values(row))
        if (typeof v === 'string' && !GROUPED_WORD.test(v))
          return { ok: false, reason: 'a cell holds words, not a group' };
  }
  if (!table.rows.length)
    return {
      ok: true,
      text: `No rows about ${TOTALS_ONLY.MIN_PEOPLE} people or more.`,
    };
  return { ok: true, text: totalsLines(table.columns, table.rows).join('\n') };
}

export const TOTALS_ONLY_ASKING = `

---

## Another program is asking

This question comes from another program, not from a person. These rules go before every other one:

- Totals only. Every query returns figures about groups: each column of its outer SELECT is an aggregate or the group it is broken down by. Never select a person, a name or an id, and never read what people said or wrote. This is checked in code, and a query that breaks it is refused with the reason.
- Whenever a query reads about people, its outer SELECT also returns how many distinct people each row covers, as COUNT(DISTINCT ...) AS people. Figures about fewer than ${TOTALS_ONLY.MIN_PEOPLE} people are withheld: fold small groups together.
- One SELECT per query, without UNION, at most ${TOTALS_ONLY.MAX_ROWS} rows and ${TOTALS_ONLY.MAX_COLUMNS} columns. Ask for the steps of a funnel as columns of one row, or in several queries.
- Nobody can answer a question back. Never set needsUserInput: take the most usual meaning and say in the answer which one you took.
- Name organisations never, only how many there are.
- Answer in at most 120 words: the figures with their numerators and denominators, what exactly is counted, the period the data covers, and what is missing. No headings, no follow-ups. When only part can be counted, count that part. When nothing comes close, say so and name the nearest thing that can be counted.
`;

const isQueryTool = (name: string) =>
  isTool(name, 'execute_sql_readonly') || isTool(name, 'execute_sql');

export function createTotalsOnlyGuardMiddleware() {
  return createMiddleware({
    name: 'TotalsOnlyGuard',
    wrapToolCall: async (request, handler) => {
      if (!isQueryTool(request.toolCall.name)) return handler(request);
      const say = (content: string, status: 'error' | 'success' = 'error') =>
        new ToolMessage({
          content,
          tool_call_id: request.toolCall.id ?? '',
          name: request.toolCall.name,
          status,
        });
      const args = (request.toolCall.args ?? {}) as Record<string, unknown>;
      const sql = args.query ?? args.sql;
      // A query that can't be read can't be checked.
      const violation =
        typeof sql === 'string'
          ? totalsOnlyQueryViolation(sql)
          : 'no query was given';
      if (violation) {
        logger.warn(`Refused a query before it ran: ${violation}`);
        return say(`Refused: ${violation}. ${REWRITE}`);
      }
      const result = await handler(request);
      // A failed query has no rows: its message says what to repair.
      if (!('content' in result) || result.status === 'error') return result;
      const out = totalsOnlyResult(sql as string, result.content);
      if (out.ok) return say(out.text, 'success');
      logger.warn(`Withheld a query result: ${out.reason}`);
      return say(`Withheld: ${out.reason}. ${REWRITE}`);
    },
  });
}
