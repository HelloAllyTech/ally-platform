import { Logger } from '@nestjs/common';
import {
  createTotalsOnlyGuardMiddleware,
  tableOf,
  totalsOnlyQueryViolation,
  totalsOnlyResult,
} from '../totals-only-guard.util';

const result = (fields: [string, string][], ...rows: unknown[][]) =>
  JSON.stringify({
    schema: { fields: fields.map(([name, type]) => ({ name, type })) },
    rows: rows.map((r) => ({ f: r.map((v) => ({ v })) })),
  });

describe('totalsOnlyQueryViolation', () => {
  it.each([
    'SELECT COUNT(*) AS sessions, COUNT(DISTINCT user_id) AS people FROM `p.d.fct_sessions`',
    'SELECT status, COUNT(*) AS n, COUNT(DISTINCT user_id) AS people FROM `p.d.fct_sessions` GROUP BY status',
    'SELECT COUNTIF(a) AS n, COUNT(DISTINCT user_id) AS people FROM `p.d.fct_sessions`',
    'SELECT COUNT(*) AS n, COUNT(DISTINCT user_id) AS people FROM `p.d.stg_messages`',
  ])('lets a figure about a group through: %s', (sql) => {
    expect(totalsOnlyQueryViolation(sql)).toBeNull();
  });

  it.each([
    ['rows of people', 'SELECT user_id, score FROM `p.d.fct_sessions`'],
    ['everything', 'SELECT * FROM `p.d.fct_sessions`'],
    [
      'one value of a group',
      'SELECT ANY_VALUE(content) AS a, COUNT(DISTINCT user_id) AS people FROM `p.d.stg_messages`',
    ],
    [
      'what somebody wrote, as a smallest value',
      'SELECT MIN(content) AS a, COUNT(DISTINCT user_id) AS people FROM `p.d.stg_messages`',
    ],
    [
      'a figure about people without how many they are',
      'SELECT COUNT(*) AS sessions FROM `p.d.fct_sessions`',
    ],
    ['an unclosed quote', "SELECT COUNT(*) AS n FROM `p.d.fct` WHERE a = 'x"],
  ])('refuses %s', (_what, sql) => {
    expect(totalsOnlyQueryViolation(sql)).toEqual(expect.any(String));
  });
});

describe('totalsOnlyResult', () => {
  const sql =
    'SELECT status, COUNT(DISTINCT user_id) AS people FROM `p.d.fct_sessions` GROUP BY status';

  it('reads BigQuery rows by their columns', () => {
    expect(
      tableOf(
        result(
          [
            ['status', 'STRING'],
            ['people', 'INTEGER'],
          ],
          ['done', '12'],
        ),
      ),
    ).toEqual({
      columns: ['status', 'people'],
      rows: [{ status: 'done', people: 12 }],
    });
  });

  it('leaves out the figures of a group of fewer than five people', () => {
    const out = totalsOnlyResult(
      'SELECT status, COUNT(*) AS runs, COUNT(DISTINCT user_id) AS people FROM `p.d.fct_sessions` GROUP BY status',
      result(
        [
          ['status', 'STRING'],
          ['runs', 'INTEGER'],
          ['people', 'INTEGER'],
        ],
        ['done', '40', '12'],
        ['stopped', '37', '3'],
      ),
    );
    expect(out).toMatchObject({ ok: true });
    const text = (out as { text: string }).text;
    expect(text).toContain('40');
    expect(text).not.toContain('37');
  });

  it('gives no words of a table that holds what people wrote', () => {
    const wrote =
      'SELECT content, COUNT(DISTINCT user_id) AS people FROM `p.d.stg_messages` GROUP BY content';
    const fields: [string, string][] = [
      ['content', 'STRING'],
      ['people', 'INTEGER'],
    ];
    expect(
      totalsOnlyResult(wrote, result(fields, ['I feel so alone, help?', '9'])),
    ).toMatchObject({ ok: false });
    // A small group could be somebody's own words: it is not even named.
    const few = totalsOnlyResult(wrote, result(fields, ['short words', '2']));
    expect(JSON.stringify(few)).not.toContain('short words');
  });

  it('gives nothing of a result it cannot read, and the reason of a failed query', () => {
    expect(totalsOnlyResult(sql, '[["Jane"]]')).toEqual({
      ok: false,
      reason: 'the result could not be checked',
    });
    expect(
      totalsOnlyResult(sql, 'Error: Unrecognized name: statuss'),
    ).toMatchObject({
      ok: false,
      reason: expect.stringContaining('Unrecognized name'),
    });
  });
});

describe('createTotalsOnlyGuardMiddleware', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  const call = (name: string, args: object, answer: unknown) => {
    const handler = jest.fn(async () => answer);
    const wrap = createTotalsOnlyGuardMiddleware().wrapToolCall as never as (
      r: object,
      h: typeof handler,
    ) => Promise<{ content: string; status?: string }>;
    return {
      handler,
      out: wrap({ toolCall: { id: '1', name, args } }, handler),
    };
  };

  it('does not run a query that reads rows of people', async () => {
    const { handler, out } = call(
      'bigQuery_execute_sql_readonly',
      { query: 'SELECT user_id FROM `p.d.fct_sessions`' },
      null,
    );
    expect((await out).status).toBe('error');
    expect(handler).not.toHaveBeenCalled();
  });

  it('gives the model plain lines, and leaves other tools alone', async () => {
    const { out } = call(
      'bigQuery_execute_sql_readonly',
      {
        query:
          'SELECT COUNT(DISTINCT user_id) AS people FROM `p.d.fct_sessions`',
      },
      { content: result([['people', 'INTEGER']], ['12']) },
    );
    expect(await out).toMatchObject({
      status: 'success',
      content: expect.stringContaining('12'),
    });
    const other = { content: 'a table' };
    expect(await call('bigQuery_get_table_info', {}, other).out).toBe(other);
  });
});
