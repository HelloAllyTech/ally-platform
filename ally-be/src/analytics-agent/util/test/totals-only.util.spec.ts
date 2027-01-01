import {
  checkTotalsQuery,
  checkTotalsResult,
  outerSelectItems,
  TOTALS_ONLY,
  totalsLines,
} from '../totals-only.util';

const ok = (sql: string) => expect(checkTotalsQuery(sql)).toEqual({ ok: true });
const refused = (sql: string) => expect(checkTotalsQuery(sql).ok).toBe(false);
const S = 'analytics_agent_scenario_sessions';
const U = 'analytics_agent_users';

describe('totals only (questions another agent asks)', () => {
  it('lets through figures about groups that say how many people they cover', () => {
    ok(
      `SELECT l.name AS language, COUNT(DISTINCT s.counselor_id) AS people, COUNT(*) AS sessions
         FROM ${S} s JOIN languages l ON l.id = s.language_id GROUP BY l.name LIMIT 20`,
    );
    ok(
      `SELECT COUNT(DISTINCT u.id) AS people FROM ${U} u WHERE u."createdAt" > now() - interval '90 days'`,
    );
    ok(
      `WITH runs AS (SELECT counselor_id, COUNT(*) AS n FROM ${S} GROUP BY counselor_id)
       SELECT COUNT(DISTINCT counselor_id) AS learners, AVG(n) AS average_runs FROM runs`,
    );
    // Nobody is in this one, so it needs no count of people.
    ok(
      `SELECT task, SUM(cost_usd) AS cost FROM analytics_agent_llm_usage GROUP BY task`,
    );
  });

  it('reads the language of a roleplay, and nothing else of its metadata', () => {
    const by = (key: string) =>
      `SELECT COALESCE(l.value, 'en') AS language, COUNT(DISTINCT s."counselorId") AS people
         FROM ${S} s LEFT JOIN languages l ON l.id = NULLIF(s.metadata->>'${key}', '')::int
        WHERE s.status = 'ENDED' GROUP BY 1 LIMIT 20`;
    ok(by('languageId'));
    ok(by('languageId').replace('s.metadata', 's."metadata"'));
    refused(by('caseNotes'));
    refused(
      `SELECT COUNT(*) AS n FROM analytics_agent_tenants t WHERE t.settings->>'reminders' = 'true'`,
    );
    refused(
      by('languageId').replace('WHERE', "WHERE s.metadata->>'x' = '' AND"),
    );
  });

  it('counts how often a screen is used, who makes events and which reminders are on', () => {
    ok(
      `SELECT SUM(hits) AS calls, MIN(day) AS counted_since FROM endpoint_usage_daily
        WHERE method = 'GET' AND route LIKE '%customer-statistics%'`,
    );
    ok(
      `SELECT COUNT(*) AS organisations FROM analytics_agent_tenant_reminders WHERE engagement_reminders_on`,
    );
    const events =
      'FROM analytics_agent_event_library WHERE "deletedAt" IS NULL';
    ok(
      `SELECT COUNT(*) AS events, COUNT(DISTINCT "createdBy") AS people ${events}`,
    );
    // Who made them is a person: never without how many, and never one by one.
    refused(`SELECT COUNT(*) AS events ${events}`);
    refused(
      `SELECT tenant_id, COUNT(*) AS n FROM analytics_agent_tenant_reminders GROUP BY tenant_id`,
    );
  });

  it('refuses a person, their id, their name or a listing', () => {
    refused(
      `SELECT counselor_id, COUNT(*) AS n FROM ${S} GROUP BY counselor_id`,
    );
    refused(
      `SELECT s.counselor_id AS learner, COUNT(DISTINCT s.id) AS people FROM ${S} s GROUP BY 1`,
    );
    refused(
      `SELECT u.name, COUNT(DISTINCT u.id) AS people FROM ${U} u GROUP BY u.name`,
    );
    refused(
      `SELECT name, COUNT(DISTINCT id) AS people FROM ${U} GROUP BY name`,
    );
    refused(
      `SELECT username, COUNT(DISTINCT id) AS people FROM ${U} GROUP BY 1`,
    );
    refused(`SELECT * FROM ${S}`);
    refused(
      `SELECT string_agg(u.status, ',') AS x, COUNT(DISTINCT u.id) AS people FROM ${U} u`,
    );
    refused(
      `WITH p AS (SELECT counselor_id AS who, COUNT(*) AS n FROM ${S} GROUP BY 1)
       SELECT who, SUM(n) AS runs, COUNT(DISTINCT who) AS people FROM p GROUP BY who`,
    );
    refused(
      `SELECT COUNT(DISTINCT id) AS people FROM ${U} UNION SELECT COUNT(DISTINCT id) FROM ${S}`,
    );
  });

  it('sees an id through a cast, a function or MIN and MAX', () => {
    refused(
      `SELECT s.counselor_id::text AS x, COUNT(DISTINCT s.id) AS people FROM ${S} s GROUP BY 1`,
    );
    refused(
      `SELECT md5(s.counselor_id::text) AS x, COUNT(DISTINCT s.id) AS people FROM ${S} s GROUP BY 1`,
    );
    refused(
      `SELECT MIN(s.counselor_id) AS x, COUNT(DISTINCT s.counselor_id) AS people FROM ${S} s`,
    );
  });

  it('refuses what people typed, and a figure about people that hides how many', () => {
    refused(
      `SELECT query, COUNT(*) AS n FROM analytics_agent_kb_retrievals GROUP BY query`,
    );
    refused(
      `SELECT status, COUNT(*) AS n FROM kb_retrieval_judgments GROUP BY status`,
    );
    refused(
      `SELECT AVG(d.score) AS average FROM analytics_agent_scenario_session_details d`,
    );
    refused(`SELECT COUNT(*) AS people FROM ${S}`);
  });

  it('checks the rows again before anyone reads them', () => {
    expect(
      checkTotalsResult(
        ['language', 'people'],
        [{ language: 'Hindi', people: '40' }],
      ).ok,
    ).toBe(true);
    expect(checkTotalsResult(['user_id', 'n'], []).ok).toBe(false);
    expect(checkTotalsResult(['g', 'n'], [{ g: 'a@b.co', n: 1 }]).ok).toBe(
      false,
    );
    expect(
      checkTotalsResult(
        ['g', 'n'],
        [{ g: '0b0e3c1a-0000-4000-8000-000000000001', n: 1 }],
      ).ok,
    ).toBe(false);
    expect(checkTotalsResult(['g'], [{ g: { a: 1 } }]).ok).toBe(false);
    expect(
      checkTotalsResult(
        ['n'],
        Array.from({ length: TOTALS_ONLY.MAX_ROWS + 1 }, () => ({ n: 1 })),
      ).ok,
    ).toBe(false);
  });

  it('withholds the figures of a group smaller than five people', () => {
    expect(
      totalsLines(
        ['language', 'people', 'average_score'],
        [
          { language: 'Hindi', people: '40', average_score: '3.456' },
          { language: 'Tamil', people: '2', average_score: '4.9' },
          { language: 'Odia', people: '0', average_score: null },
        ],
      ),
    ).toEqual([
      'language: Hindi, people: 40, average score: 3.46',
      'language: Tamil, fewer than 5 people, figures withheld',
      'language: Odia, people: 0, average score: none',
    ]);
  });

  it('reads the outer select list, not a CTE or a subquery', () => {
    expect(
      outerSelectItems(
        `WITH a AS (SELECT x, y FROM t) SELECT COALESCE(a.x, 0) AS x, (SELECT 1 FROM b) AS z FROM a`,
      ),
    ).toEqual(['COALESCE(a.x, 0) AS x', '(SELECT 1 FROM b) AS z']);
  });
});
