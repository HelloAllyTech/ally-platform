import { DataSource } from 'typeorm';
import { CreateAnalyticsAgentUsageViews1996861000000 } from '../../../database/migrations/1996861000000-CreateAnalyticsAgentUsageViews';

/**
 * The two views on real Postgres, in a schema of their own. Runs only with PRODUCT_HUB_TEST_DB (a
 * scratch database), like the Hub's Postgres specs.
 */
const url = process.env.PRODUCT_HUB_TEST_DB;
const describePg = url ? describe : describe.skip;
const SCHEMA = 'analytics_usage_views_test';

describePg(
  'The Analytics Agent views over events and reminders (Postgres)',
  () => {
    let db: DataSource;
    const migration = new CreateAnalyticsAgentUsageViews1996861000000();

    beforeAll(async () => {
      db = await new DataSource({
        type: 'postgres',
        url,
        extra: { max: 1, options: `-c search_path=${SCHEMA}` },
      }).initialize();
      await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
      await db.query(`CREATE SCHEMA ${SCHEMA}`);
      await db.query(
        `CREATE TABLE tenants (id int, code text, status text, settings jsonb, "isTestOrganization" bool, "deletedAt" timestamp)`,
      );
      await db.query(`CREATE TABLE users (id int, tenant_id text)`);
      await db.query(
        `CREATE TABLE session_events (id text, name text, message text, "createdBy" int, "createdAt" timestamp, "updatedAt" timestamp, "deletedAt" timestamp, "detectionType" text, "visibilityType" text)`,
      );
      await db.query(`INSERT INTO tenants VALUES
      (1, 'a', 'ACTIVE', '{"engagementReminder":{"remindersEnabled":true},"branding":{"x":1}}', false, NULL),
      (2, 'b', 'ACTIVE', NULL, false, NULL),
      (3, 't', 'ACTIVE', '{"practiceStreak":{"remindersEnabled":true}}', true, NULL)`);
      await db.query(`INSERT INTO users VALUES (10, '1'), (30, 't')`);
      await db.query(`INSERT INTO session_events (id, name, "createdBy") VALUES
      ('e1', 'words', 10), ('e2', 'words', 30), ('e3', 'words', NULL)`);
      const runner = db.createQueryRunner();
      await migration.up(runner);
      await migration.up(runner); // safe to run again
      await runner.release();
    });

    afterAll(async () => {
      const runner = db.createQueryRunner();
      await migration.down(runner);
      await runner.release();
      await db.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
      await db.destroy();
    });

    it('leaves out test organisations, and the words of an event', async () => {
      const rows = await db.query(
        `SELECT * FROM analytics_agent_event_library ORDER BY id`,
      );
      expect(rows.map((r: { id: string }) => r.id)).toEqual(['e1', 'e3']);
      expect(Object.keys(rows[0])).not.toEqual(
        expect.arrayContaining(['name']),
      );
      expect(rows[0]).not.toHaveProperty('message');
    });

    it('says which reminders are on, and nothing else of the settings', async () => {
      expect(
        await db.query(
          `SELECT * FROM analytics_agent_tenant_reminders ORDER BY tenant_id`,
        ),
      ).toEqual([
        {
          tenant_id: 1,
          status: 'ACTIVE',
          engagement_reminders_on: true,
          streak_reminders_on: false,
        },
        {
          tenant_id: 2,
          status: 'ACTIVE',
          engagement_reminders_on: false,
          streak_reminders_on: false,
        },
      ]);
    });
  },
);
