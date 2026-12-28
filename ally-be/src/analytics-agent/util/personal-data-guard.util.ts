import { createMiddleware, ToolMessage } from 'langchain';
import { Logger } from '@nestjs/common';
import {
  BIGQUERY_DENIED_COLUMNS,
  BIGQUERY_DENIED_DATASETS,
  BIGQUERY_DENIED_TABLES,
} from '../constants/analytics-agent.constants';
import { isTool } from '../service/analytical-agent-trace';

/**
 * Keeps a person's name and contact details out of the BigQuery analytics agent.
 *
 * The agent is an aggregate tool. The dbt docs say never to show these values, but
 * a rule in documentation was read and ignored in testing (110 learners' emails
 * came back), so it is enforced here, on the tool call, whatever the model or the
 * user says. Two checks around `execute_sql_readonly` / `execute_sql`:
 *
 *  1. Before the query runs: refuse SQL that names a denied column, table or dataset.
 *  2. After it runs: refuse a result that has a denied column in it, or a value that
 *     is an email address or an international phone number. This catches what the
 *     first check cannot see (`SELECT *` over a table that carries one). A name has
 *     no recognisable shape, so it is only caught by its column, never by its value.
 *
 * A refusal comes back to the model as an error tool result saying why, so it can
 * answer with counts instead. It never echoes the data. Like the Postgres guard
 * this is conservative, not a SQL parser: it may refuse a harmless query, and it is
 * one layer, next to the prompt rule and the allowed-table list.
 */

const logger = new Logger('AnalyticsPersonalDataGuard');

const IDENTIFIER_RE = /[A-Za-z_][A-Za-z0-9_]*/g;
const EMAIL_ADDRESS_RE =
  /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/i;
// Only with the leading `+` and country code: bare digits look the same as an id or a count.
const PHONE_NUMBER_RE = /(?<![\w.+-])\+[1-9](?:[ ().-]{0,2}\d){9,14}(?!\d)/;

export const PERSONAL_DATA_REFUSAL =
  "This was blocked: it would return a person's name or contact details (for example an email address). The analytics agent only returns aggregates, such as counts and rates, and never an individual's name or contact details, whoever asks. Rewrite it without those fields, and tell the user plainly that personal data is not available.";

/** Its own message, so the agent switches table instead of blaming personal data. */
export const RAW_DATASET_REFUSAL =
  'This was blocked: it reads a raw table, and raw tables are not available to the analytics agent. Use the matching table from the list of available tables instead. This says nothing about whether the data itself is available, so do not tell the user that it is personal data.';

/** True when the quote at `index` opens a raw string (`r'..'`, `rb".."`, `br'..'`). */
function isRawPrefix(sql: string, index: number): boolean {
  const before = ` ${sql.slice(Math.max(0, index - 3), index).toLowerCase()}`;
  return /[^a-z0-9_](?:rb|br|r)$/.test(before);
}

/**
 * The query with string literals and comments blanked out and backtick quoting
 * removed, so only code is left. BigQuery strings use single, double or triple
 * quotes with backslash escapes (none inside raw strings). Returns null when a
 * literal, comment or quoted name is never closed: the text can't be read
 * reliably, so the caller refuses it.
 */
export function stripLiteralsAndComments(sql: string): string | null {
  let out = '';
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    if (sql.startsWith('--', i) || c === '#') {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? n : end;
      out += ' ';
      continue;
    }
    if (sql.startsWith('/*', i)) {
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) return null;
      i = end + 2;
      out += ' ';
      continue;
    }
    if (c === '`') {
      const end = sql.indexOf('`', i + 1);
      if (end === -1) return null;
      out += ` ${sql.slice(i + 1, end)} `;
      i = end + 1;
      continue;
    }
    if (c === "'" || c === '"') {
      const raw = isRawPrefix(sql, i);
      const quote = sql.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      let j = i + quote.length;
      let closed = false;
      while (j < n) {
        if (!raw && sql[j] === '\\') {
          j += 2;
          continue;
        }
        if (sql.startsWith(quote, j)) {
          j += quote.length;
          closed = true;
          break;
        }
        j++;
      }
      if (!closed) return null;
      i = j;
      out += ' ';
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Every name in the code part of a query, lowercased. */
function identifiersIn(code: string): string[] {
  return (code.match(IDENTIFIER_RE) ?? []).map((id) => id.toLowerCase());
}

/** True when a query names a raw dataset. */
export function readsRawDataset(sql: string): boolean {
  return identifiersIn(stripLiteralsAndComments(sql) ?? '').some((id) =>
    BIGQUERY_DENIED_DATASETS.includes(id),
  );
}

/** The personal-data reason a query may not run, or null. Never includes data. */
export function personalDataQueryViolation(sql: string): string | null {
  const code = stripLiteralsAndComments(sql);
  if (code === null) {
    return 'the SQL has an unclosed quote or comment, so it cannot be checked for personal data';
  }
  const identifiers = identifiersIn(code);
  const column = identifiers.find((id) => BIGQUERY_DENIED_COLUMNS.includes(id));
  if (column) return `it references the personal-data column \`${column}\``;
  const table = identifiers.find((id) => BIGQUERY_DENIED_TABLES.includes(id));
  if (table) return `it reads the personal-data table \`${table}\``;
  // Dynamic SQL builds its text at run time, out of reach of the checks above.
  for (let i = 0; i < identifiers.length - 1; i++) {
    if (identifiers[i] === 'execute' && identifiers[i + 1] === 'immediate') {
      return 'dynamic SQL (EXECUTE IMMEDIATE) cannot be checked for personal data';
    }
  }
  return null;
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((block) =>
      typeof block === 'string'
        ? block
        : ((block as { text?: string })?.text ?? ''),
    )
    .join('\n');
}

/** True when a query result holds an email address. */
export function resultHoldsEmailAddress(content: unknown): boolean {
  return EMAIL_ADDRESS_RE.test(contentText(content));
}

/**
 * Every column name in a parsed query result: `schema.fields[].name` as BigQuery sends
 * it (nested for a RECORD), and the keys of rows that come back as objects.
 */
function collectColumnNames(value: unknown, names: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectColumnNames(item, names);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  for (const [key, child] of Object.entries(value)) {
    names.add(key.toLowerCase());
    if (key === 'fields' && Array.isArray(child)) {
      for (const field of child) {
        const name = (field as { name?: unknown } | null)?.name;
        if (typeof name === 'string') names.add(name.toLowerCase());
      }
    }
    collectColumnNames(child, names);
  }
}

/** The denied column a query result carries, if any. Text that is not JSON has none. */
function deniedResultColumn(content: unknown): string | undefined {
  const names = new Set<string>();
  for (const block of Array.isArray(content) ? content : [content]) {
    try {
      collectColumnNames(JSON.parse(contentText([block])), names);
    } catch {
      // Not JSON (an error message, for example): only the value checks apply.
    }
  }
  return BIGQUERY_DENIED_COLUMNS.find((column) => names.has(column));
}

/** Why a query result may not reach the model, or null when it may. Never includes data. */
export function personalDataResultViolation(content: unknown): string | null {
  const column = deniedResultColumn(content);
  if (column) return `it has the personal-data column \`${column}\``;
  if (resultHoldsEmailAddress(content)) return 'it contains an email address';
  if (PHONE_NUMBER_RE.test(contentText(content))) {
    return 'it contains a phone number';
  }
  return null;
}

const isQueryTool = (name: string) =>
  isTool(name, 'execute_sql_readonly') || isTool(name, 'execute_sql');

function refusal(
  request: { toolCall: { id?: string; name: string } },
  content = PERSONAL_DATA_REFUSAL,
) {
  return new ToolMessage({
    content,
    tool_call_id: request.toolCall.id ?? '',
    name: request.toolCall.name,
    status: 'error',
  });
}

export function createPersonalDataGuardMiddleware() {
  return createMiddleware({
    name: 'PersonalDataGuard',
    wrapToolCall: async (request, handler) => {
      if (!isQueryTool(request.toolCall.name)) return handler(request);

      const args = (request.toolCall.args ?? {}) as Record<string, unknown>;
      const sql = args.query ?? args.sql;
      if (typeof sql === 'string') {
        const violation = personalDataQueryViolation(sql);
        if (violation) {
          logger.warn(`Refused a query before it ran: ${violation}`);
          return refusal(request);
        }
        if (readsRawDataset(sql)) {
          logger.warn('Refused a query before it ran: it reads a raw dataset');
          return refusal(request, RAW_DATASET_REFUSAL);
        }
      }

      const result = await handler(request);
      if ('content' in result) {
        const violation = personalDataResultViolation(result.content);
        if (violation) {
          logger.warn(`Withheld a query result: ${violation}`);
          return refusal(request);
        }
      }
      return result;
    },
  });
}
