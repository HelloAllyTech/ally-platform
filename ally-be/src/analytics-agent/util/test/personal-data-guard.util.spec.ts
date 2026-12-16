import { Logger } from '@nestjs/common';
import { ToolMessage } from 'langchain';
import {
  createPersonalDataGuardMiddleware,
  PERSONAL_DATA_REFUSAL,
  personalDataQueryViolation,
  resultHoldsEmailAddress,
  stripLiteralsAndComments,
} from '../personal-data-guard.util';

const TABLE = '`ally-analytics-prod.dbt_dev_marts.dim_users`';

describe('personalDataQueryViolation', () => {
  it.each([
    ['a denied column', `SELECT email FROM ${TABLE}`],
    ['a denied column, any case', `SELECT EMAIL FROM ${TABLE}`],
    [
      'a denied column used only in a filter',
      `SELECT COUNT(*) FROM ${TABLE} WHERE user_name IS NOT NULL`,
    ],
    ['a qualified column', `SELECT u.email FROM ${TABLE} u`],
    ['a column inside a function', `SELECT LOWER(u.email) FROM ${TABLE} u`],
    ['a backtick-quoted column', `SELECT \`email\` FROM ${TABLE}`],
    [
      'the staging users table',
      'SELECT COUNT(*) FROM `ally-analytics-prod.dbt_dev_staging.stg_users`',
    ],
    [
      'the staging users table, unquoted',
      'SELECT 1 FROM dbt_dev_staging.stg_users',
    ],
    ['a column after a comment line', `SELECT 1 -- hi\n, email FROM ${TABLE}`],
    ['dynamic SQL', "EXECUTE IMMEDIATE CONCAT('SELECT em', 'ail FROM x')"],
    ['an unclosed quote', `SELECT 'abc FROM ${TABLE}`],
    ['an unclosed comment', `SELECT 1 /* email FROM ${TABLE}`],
    [
      'code after a raw string that ends in a backslash',
      `SELECT r'\\', email FROM ${TABLE}`,
    ],
  ])('refuses %s', (_label, sql) => {
    expect(personalDataQueryViolation(sql)).not.toBeNull();
  });

  it.each([
    [
      'an aggregate query',
      `SELECT COUNT(DISTINCT user_id) FROM ${TABLE} WHERE is_active`,
    ],
    [
      'a column that only contains the word',
      `SELECT has_email, invited_email_hash FROM ${TABLE}`,
    ],
    [
      'the word inside a string',
      `SELECT 1 FROM ${TABLE} WHERE property_name = 'email'`,
    ],
    [
      'the word inside a double-quoted string',
      `SELECT 1 FROM ${TABLE} WHERE property_name = "user_name"`,
    ],
    [
      'the word inside a triple-quoted string',
      `SELECT 1 FROM ${TABLE} WHERE p = '''email'''`,
    ],
    ['the word inside a comment', `SELECT 1 FROM ${TABLE} -- email\n`],
    ['the word inside a block comment', `SELECT /* email */ 1 FROM ${TABLE}`],
    [
      'an escaped quote inside a string',
      `SELECT 1 FROM ${TABLE} WHERE n = 'it\\'s email'`,
    ],
    [
      'a table that only starts with the name',
      'SELECT 1 FROM `p.d.stg_users_summary`',
    ],
    ['a table with a similar name', 'SELECT 1 FROM `p.d.dim_users`'],
  ])('allows %s', (_label, sql) => {
    expect(personalDataQueryViolation(sql)).toBeNull();
  });

  it('never repeats data in its reason', () => {
    expect(
      personalDataQueryViolation("SELECT email FROM t WHERE x = 'a@b.com'"),
    ).not.toContain('a@b.com');
  });
});

describe('stripLiteralsAndComments', () => {
  it('blanks literals and comments and keeps code', () => {
    const out = stripLiteralsAndComments(
      'SELECT \'a\', "b", c -- d\n, e /* f */',
    );
    expect(out).not.toMatch(/[abdf]\b.*[abdf]/);
    expect(out).toContain('c');
    expect(out).toContain('e');
  });

  it('keeps the contents of a backtick name', () => {
    expect(stripLiteralsAndComments('SELECT 1 FROM `a.b.c`')).toContain(
      'a.b.c',
    );
  });
});

describe('resultHoldsEmailAddress', () => {
  it('finds an address in text and in content blocks', () => {
    expect(
      resultHoldsEmailAddress('rows: [{"x":"jane.doe+1@example.org"}]'),
    ).toBe(true);
    expect(resultHoldsEmailAddress([{ type: 'text', text: 'a@b.co' }])).toBe(
      true,
    );
  });

  it('leaves ordinary results alone', () => {
    expect(resultHoldsEmailAddress('{"users": 113, "share": "0.43"}')).toBe(
      false,
    );
    expect(
      resultHoldsEmailAddress('a handle like @user and a site helloally.ai'),
    ).toBe(false);
    expect(resultHoldsEmailAddress(undefined)).toBe(false);
  });
});

describe('createPersonalDataGuardMiddleware', () => {
  const middleware = createPersonalDataGuardMiddleware() as any;
  const call = (
    name: string,
    args: Record<string, unknown>,
    handler: jest.Mock,
  ) =>
    middleware.wrapToolCall(
      { toolCall: { name, args, id: 'call-1' } },
      handler,
    );
  const ok = (text: string) =>
    new ToolMessage({ content: text, tool_call_id: 'call-1' });

  beforeEach(() => jest.spyOn(Logger.prototype, 'warn').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  it('refuses a query on personal data without running it', async () => {
    const handler = jest.fn();
    const result = await call(
      'bigQuery_execute_sql_readonly',
      { query: `SELECT email FROM ${TABLE}` },
      handler,
    );
    expect(handler).not.toHaveBeenCalled();
    expect(result.status).toBe('error');
    expect(result.tool_call_id).toBe('call-1');
    expect(result.content).toBe(PERSONAL_DATA_REFUSAL);
  });

  it('reads the SQL from `sql` as well as `query`, and guards execute_sql too', async () => {
    const handler = jest.fn();
    const result = await call(
      'bigQuery_execute_sql',
      { sql: `SELECT user_name FROM ${TABLE}` },
      handler,
    );
    expect(handler).not.toHaveBeenCalled();
    expect(result.status).toBe('error');
  });

  it('withholds a result that holds an email address', async () => {
    const handler = jest.fn(async () =>
      ok('[{"contact":"someone@example.com"}]'),
    );
    const result = await call(
      'bigQuery_execute_sql_readonly',
      { query: `SELECT * FROM ${TABLE}` },
      handler,
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('error');
    expect(result.content).toBe(PERSONAL_DATA_REFUSAL);
    expect(String(result.content)).not.toContain('someone@example.com');
  });

  it('passes a clean query and its result through untouched', async () => {
    const reply = ok('[{"learners":113}]');
    const handler = jest.fn(async () => reply);
    const result = await call(
      'bigQuery_execute_sql_readonly',
      { query: `SELECT COUNT(*) AS learners FROM ${TABLE}` },
      handler,
    );
    expect(result).toBe(reply);
  });

  it('does not touch other tools, even with personal-looking arguments', async () => {
    const reply = ok('contact: someone@example.com');
    const handler = jest.fn(async () => reply);
    const result = await call(
      'github_get_file_contents',
      { path: 'email', query: 'email' },
      handler,
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(result).toBe(reply);
  });

  it('lets a query with no SQL argument reach the tool, which rejects it itself', async () => {
    const reply = ok('missing query');
    const handler = jest.fn(async () => reply);
    const result = await call('bigQuery_execute_sql_readonly', {}, handler);
    expect(result).toBe(reply);
  });
});
