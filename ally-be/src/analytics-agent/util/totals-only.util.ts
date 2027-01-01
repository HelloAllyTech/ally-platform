import { stripStringLiterals } from './sql-guard.util';

/**
 * Totals only: the rules for a question another agent asks (the Hub's, 12-23), on top of
 * `guardSelectQuery`. An administrator may read rows on their own screen; an agent passes what it
 * reads to a model, so its answers must be figures about groups. The query may not name a person,
 * read free text or return one row per person, and a figure about fewer than `MIN_PEOPLE` people is
 * withheld. Checked in code before any row reaches a model; nobody narrates the rows either.
 */
export const TOTALS_ONLY = Object.freeze({
  MIN_PEOPLE: 5,
  /** A breakdown an agent can read; more is a listing. */
  MAX_ROWS: 24,
  MAX_COLUMNS: 6,
  MAX_CELL_CHARS: 80,
  /** Plans asked for one question: a broken rule or a question back leaves room for another. */
  ATTEMPTS: 3,
});

export const TOTALS_ONLY_RULES =
  'Totals only: return figures about groups, never about one person. Every column is an aggregate ' +
  'or the group it is broken down by. Never select a person, their name or an id, and never read ' +
  `free text. At most ${TOTALS_ONLY.MAX_ROWS} rows. Whenever the figures are about learners or other ` +
  'people, also return how many distinct people each row covers, in a column named "people". Say the ' +
  'period in the query (the last 90 days unless the question names one; none for how things stand today). Another program asks, so ' +
  'nobody can answer a question back: never return intent="clarify". Take the most usual meaning, ' +
  'and let the column names say what was counted. When only part can be counted, count that part. ' +
  'Refuse only when nothing in the catalogue comes close, and name in `message` the nearest thing ' +
  'that can be counted.';

const USERS = 'analytics_agent_users';
/** Relations that hold what people typed. */
const TEXT_TABLES = /\bkb_retriev|\banalytics_agent_kb_|\bblogs\b/i;
/** Columns that name a person or hold words they wrote, whichever table they are in. */
const PERSON_COLUMNS =
  /\b(username|user_name|full_name|first_name|last_name|externalid|profileimageurl|metadata|query|comments?|description|reason)\b/i;
/** The one key of `metadata` that may be read: which language a roleplay was held in. */
const LANGUAGE_KEY =
  /(?:\b[a-z_][a-z0-9_]*\s*\.\s*)?"?\bmetadata\b"?\s*->>\s*'languageId'/gi;
/** Relations with no person in them: every other `analytics_agent_*` view, and the plain ones named. */
const NO_PEOPLE =
  /^analytics_agent_(tenants|tenant_reminders|scenario_tenants|track_tenants|case_tenants|llm_usage)$/i;
const readsPeople = (text: string): boolean =>
  (text.match(/\banalytics_agent_\w+/gi) ?? []).some((t) => !NO_PEOPLE.test(t));
/** Listing functions: they put many rows' values in one cell. */
const LISTS =
  /\b(array_agg|string_agg|json_agg|jsonb_agg|json_object_agg|jsonb_object_agg|json_build_object|jsonb_build_object|row_to_json|to_jsonb?|xmlagg)\s*\(/i;
const AGGREGATES =
  /\b(count|countif|approx_count_distinct|approx_quantiles|logical_or|logical_and|sum|avg|min|max|percentile_cont|percentile_disc|stddev|stddev_pop|stddev_samp)\s*\(/i;
/** An id: `id`, `x_id`, `xId`. */
const ID_COLUMN = /(^|_)(id|uuid)$|[a-z]Id$/;
const PEOPLE_COLUMN =
  /(^|_)(people|learners?|users?|persons?|counsell?ors?|members|trainees|participants)(_count)?$/i;

export type TotalsCheck = { ok: true } | { ok: false; reason: string };
const no = (reason: string): TotalsCheck => ({ ok: false, reason });

/** The select list of the query's outer SELECT (outside every bracket), split at its commas. */
export function outerSelectItems(sql: string): string[] {
  const text = stripStringLiterals(sql);
  let depth = 0;
  let start = -1;
  let end = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0 && !/[A-Za-z0-9_$"]/.test(text[i - 1] ?? ' ')) {
      if (/^select\b/i.test(text.slice(i, i + 7))) {
        start = i + 6;
        end = -1;
      } else if (start >= 0 && end < 0 && /^from\b/i.test(text.slice(i, i + 5)))
        end = i;
    }
  }
  if (start < 0) return [];
  const list = text.slice(start, end < 0 ? undefined : end);
  const items: string[] = [];
  let from = 0;
  depth = 0;
  for (let i = 0; i <= list.length; i++) {
    if (list[i] === '(') depth++;
    else if (list[i] === ')') depth--;
    else if (i === list.length || (list[i] === ',' && depth === 0)) {
      items.push(list.slice(from, i).trim());
      from = i + 1;
    }
  }
  return items.filter(Boolean);
}

/** The expression with every aggregate call, and what is inside it, taken out. */
function withoutAggregates(expr: string): string {
  let out = expr;
  for (let m = AGGREGATES.exec(out); m; m = AGGREGATES.exec(out)) {
    let depth = 0;
    let end = m.index + m[0].length - 1;
    for (; end < out.length; end++) {
      if (out[end] === '(') depth++;
      else if (out[end] === ')' && --depth === 0) break;
    }
    out = `${out.slice(0, m.index)} 0 ${out.slice(end + 1)}`;
  }
  return out;
}

/**
 * Why a query is not totals only, before it runs. `aboutPeople` says so for a catalogue this file
 * doesn't know (the warehouse); otherwise the relations it reads tell.
 */
export function checkTotalsQuery(
  sql: string,
  aboutPeople?: boolean,
): TotalsCheck {
  const text = stripStringLiterals(
    sql.replace(LANGUAGE_KEY, ' language_key '),
  ).replace(/"/g, ' ');
  if (TEXT_TABLES.test(text))
    return no(
      'that table holds what people typed, which this caller may not read',
    );
  if (/\bunion\b|\bintersect\b|\bexcept\b/i.test(text))
    return no('use one SELECT, without UNION');
  if (!AGGREGATES.test(text)) return no('the query has no aggregate');
  if (LISTS.test(text)) return no("a cell may not list several rows' values");
  if (/\bsettings\b/i.test(text))
    return no(
      'nothing says which keys "settings" has, and a guessed one counts 0',
    );
  const named = text.match(PERSON_COLUMNS);
  if (named) return no(`the column "${named[0]}" can name a person`);
  if (new RegExp(`\\b${USERS}\\b`, 'i').test(text)) {
    const aliases = [
      ...text.matchAll(
        new RegExp(`\\b${USERS}\\b\\s+(?:as\\s+)?([a-z_][a-z0-9_]*)`, 'gi'),
      ),
    ]
      .map((m) => m[1].toLowerCase())
      .filter(
        (a) =>
          !/^(where|join|left|right|inner|full|cross|on|group|order|limit|having|using)$/.test(
            a,
          ),
      );
    for (const a of [USERS, ...aliases])
      if (new RegExp(`\\b${a}\\s*\\.\\s*(name|\\*)`, 'i').test(text))
        return no("it reads people's names");
    // An unqualified name beside the people table could be theirs.
    if (/(^|[^.\w])name\b/i.test(text.replace(/\.\s+/g, '.')))
      return no(
        'say which table each "name" comes from; people\'s names are not allowed',
      );
  }
  if (
    /\b(min|max)\s*\(\s*(distinct\s+)?[\w.\s]*id\s*(::\s*\w+\s*)?\)/i.test(text)
  )
    return no('the smallest or largest id is still an id');
  for (const item of outerSelectItems(sql)) {
    // What is read, not what it is called: `u.id AS learner` and `u.id::text` still list people.
    const read = withoutAggregates(item.replace(/"/g, '')).replace(
      /\s+as\s+[A-Za-z_][\w$]*\s*$/i,
      '',
    );
    if (/\*/.test(read)) return no('name each column, without *');
    const id = (read.match(/[A-Za-z_][\w$]*/g) ?? []).find((w) =>
      ID_COLUMN.test(w),
    );
    if (id) return no(`the column "${id}" is an id`);
  }
  // Without it a figure about one person would look like any other (`totalsLines` withholds it).
  if (
    (aboutPeople ?? readsPeople(text)) &&
    !(
      /\bcount\s*\(\s*distinct\b/i.test(text) &&
      outerSelectItems(sql).some((item) =>
        PEOPLE_COLUMN.test(item.replace(/"/g, '').split(/\s+/).pop() ?? ''),
      )
    )
  )
    return no(
      'it reads about people but does not return how many distinct people each row covers, as COUNT(DISTINCT ...) AS people',
    );
  // Renaming a person's id inside a CTE would hide it from the check above.
  if (
    /\b(user_id|counselor_id|learner_id|userId|counselorId|created_by|createdBy|id)\s+as\s+(?!\w*id\b)/i.test(
      text.replace(/\bcount\s*\([^)]*\)/gi, ' '),
    )
  )
    return no("a person's id may not be renamed");
  return { ok: true };
}

/** Why a result is not totals only, after it ran and before any model reads it. */
export function checkTotalsResult(
  columns: string[],
  rows: Record<string, unknown>[],
): TotalsCheck {
  if (rows.length > TOTALS_ONLY.MAX_ROWS)
    return no(`it returned more than ${TOTALS_ONLY.MAX_ROWS} rows`);
  if (columns.length > TOTALS_ONLY.MAX_COLUMNS)
    return no(`it returned more than ${TOTALS_ONLY.MAX_COLUMNS} columns`);
  const id = columns.find((c) => ID_COLUMN.test(c));
  if (id) return no(`the column "${id}" is an id`);
  for (const row of rows)
    for (const c of columns) {
      const v = row[c];
      if (v == null || typeof v === 'number' || typeof v === 'boolean')
        continue;
      if (v instanceof Date) continue;
      if (typeof v !== 'string') return no(`the column "${c}" is not a figure`);
      if (
        v.length > TOTALS_ONLY.MAX_CELL_CHARS ||
        /@|[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v)
      )
        return no(`the column "${c}" is not a figure or a group`);
    }
  return { ok: true };
}

const isNumeric = (v: unknown) =>
  typeof v === 'number' ||
  (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()));

const shown = (v: unknown): string => {
  if (v == null) return 'none';
  // The driver reads a date as midnight here, so its own parts are the day the query meant.
  if (v instanceof Date)
    return [v.getFullYear(), v.getMonth() + 1, v.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-');
  if (isNumeric(v)) return String(Math.round(Number(v) * 100) / 100);
  return String(v);
};

/** Whether a row's figures are about fewer than `MIN_PEOPLE` people. */
export const coversFew = (
  columns: string[],
  row: Record<string, unknown>,
): boolean =>
  columns
    .filter((c) => PEOPLE_COLUMN.test(c))
    .some(
      (c) =>
        isNumeric(row[c]) &&
        Number(row[c]) > 0 &&
        Number(row[c]) < TOTALS_ONLY.MIN_PEOPLE,
    );

/**
 * The rows as plain lines ("language: Hindi, people: 120, average score: 3.4"). A row about fewer
 * than `MIN_PEOPLE` people keeps its group and says so; its figures are withheld.
 */
export function totalsLines(
  columns: string[],
  rows: Record<string, unknown>[],
): string[] {
  const label = (c: string) => c.replace(/_/g, ' ').trim();
  return rows.map((row) => {
    const few = coversFew(columns, row);
    const groups = columns.filter((c) => !isNumeric(row[c]) && row[c] != null);
    if (few)
      return [
        ...groups.map((c) => `${label(c)}: ${shown(row[c])}`),
        `fewer than ${TOTALS_ONLY.MIN_PEOPLE} people, figures withheld`,
      ].join(', ');
    return columns.map((c) => `${label(c)}: ${shown(row[c])}`).join(', ');
  });
}
