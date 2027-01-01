import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Two more views for the Analytics Agent (src/analytics-agent/), allowed by the product owner on
 * 2027-01-01: who makes roleplay events, and which organisations have reminders on. Each names only
 * the columns a count needs, so an event's words and the rest of an organisation's settings stay out
 * of reach. Like every `analytics_agent_*` view, they leave out test organisations.
 */
export class CreateAnalyticsAgentUsageViews1996861000000 implements MigrationInterface {
  name = 'CreateAnalyticsAgentUsageViews1996861000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE VIEW analytics_agent_event_library AS
      SELECT b.id, b."createdBy", b."createdAt", b."updatedAt", b."deletedAt", b."detectionType", b."visibilityType"
      FROM session_events b
      WHERE NOT EXISTS (
        SELECT 1 FROM users ttu
        JOIN tenants tt ON (tt.id::text = ttu."tenant_id" OR tt.code = ttu."tenant_id")
        WHERE ttu.id = b."createdBy" AND tt."isTestOrganization" = true
      )
    `);
    await queryRunner.query(`
      CREATE OR REPLACE VIEW analytics_agent_tenant_reminders AS
      SELECT b.id AS tenant_id, b.status,
        COALESCE(b.settings->'engagementReminder'->>'remindersEnabled', 'false') = 'true' AS engagement_reminders_on,
        COALESCE(b.settings->'practiceStreak'->>'remindersEnabled', 'false') = 'true' AS streak_reminders_on
      FROM tenants b
      WHERE NOT b."isTestOrganization" AND b."deletedAt" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP VIEW IF EXISTS analytics_agent_tenant_reminders`,
    );
    await queryRunner.query(
      `DROP VIEW IF EXISTS analytics_agent_event_library`,
    );
  }
}
