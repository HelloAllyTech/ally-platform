import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { applyLabAudienceFilter } from '../query/lab-audience.query';
import { LAB_USAGE_SQL } from '../service/roleplay-lab-availability.service';

/**
 * The release's raw SQL against a migrated database: the audience predicate
 * the learner list adds, and the deletes that clear an organization's groups.
 * Mocked specs cannot catch a wrong column name ("scenarioId" vs scenario_id).
 * Everything runs in a transaction that is rolled back.
 */
describePg('Roleplay Lab releases: raw SQL (Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(async () => {
    await closeTestDataSource(dataSource);
  });

  const inRollback = async (
    fn: (
      q: (sql: string, p?: unknown[]) => Promise<unknown[]>,
    ) => Promise<void>,
  ) => {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await fn((sql, p) => runner.query(sql, p));
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  };

  it('the audience predicate runs on the real tables', async () => {
    const captured: { sql: string; params: Record<string, unknown> }[] = [];
    applyLabAudienceFilter(
      {
        andWhere: (sql: string, params: Record<string, unknown>) =>
          captured.push({ sql, params }),
      } as never,
      { alias: 'scenario', tenantId: '00000000-0000-4000-8000-000000000001' },
    );
    const { sql, params } = captured[0];
    const positional = sql
      .replace(/:labEngine/g, '$1')
      .replace(/:labAudTenantId/g, '$2');
    await inRollback(async (q) => {
      const rows = await q(
        `SELECT "scenario"."id" FROM "scenarios" "scenario" WHERE ${positional} LIMIT 1`,
        [params.labEngine, params.labAudTenantId],
      );
      expect(Array.isArray(rows)).toBe(true);
    });
  });

  it('clearing groups and organizations uses the real column names', async () => {
    await inRollback(async (q) => {
      await q(
        `DELETE FROM "scenario_cohort_restrictions" WHERE "tenantId" = $1 AND "scenarioId" = $2::int`,
        ['00000000-0000-4000-8000-000000000001', 1],
      );
      await q(
        `DELETE FROM "scenario_cohort_restrictions" WHERE "scenarioId" = $1::int AND "tenantId" = ANY($2::uuid[])`,
        [1, ['00000000-0000-4000-8000-000000000001']],
      );
      await q(
        `SELECT "audience", "tenant_id", "scenario_session_id" FROM "roleplay_lab_runs" LIMIT 1`,
      );
      await q(
        `SELECT "scenario_id", "tenant_id", "audience" FROM "roleplay_lab_release_audiences" LIMIT 1`,
      );
    });
  });

  it('the budget usage query and the sign-offs table run on the real tables', async () => {
    await inRollback(async (q) => {
      const rows = await q(LAB_USAGE_SQL, [['lab-none-1', 'lab-none-2']]);
      expect(rows).toEqual([]);
      await q(
        `SELECT "roleplay_id", "story_version", "story_fingerprint", "signed_by", "created_at" FROM "roleplay_lab_signoffs" LIMIT 1`,
      );
    });
  });
});
