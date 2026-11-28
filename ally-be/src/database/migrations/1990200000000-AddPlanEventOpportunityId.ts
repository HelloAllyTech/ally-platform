import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Review decisions on every idea (Roadmap flow fixes US-19): a plan event can belong to the idea
 * itself, so an idea with no plan session (quick-added, or filed before sessions existed) still
 * keeps who accepted, declined, reopened or undid what, and when.
 *
 * - `plan_events.opportunityId` (uuid, nullable): the idea the event is about. FK to
 *   `roadmap_opportunities` with ON DELETE CASCADE, like the session FK (ideas are soft-deleted,
 *   so a hard delete is a deliberate purge).
 * - `plan_events.sessionId` becomes nullable; `CHK_plan_events_subject` keeps every row tied to
 *   a session, an idea, or both.
 * - A partial index for the idea's timeline read.
 *
 * Additive and idempotent. No backfill: events already written against a session are still read
 * through it. `down` deletes the idea-only rows (history only) before restoring NOT NULL.
 */
export class AddPlanEventOpportunityId1990200000000 implements MigrationInterface {
  name = 'AddPlanEventOpportunityId1990200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "plan_events" ADD COLUMN IF NOT EXISTS "opportunityId" uuid NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "plan_events" ALTER COLUMN "sessionId" DROP NOT NULL`,
    );
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'FK_plan_events_opportunity'
        ) THEN
          ALTER TABLE "plan_events"
            ADD CONSTRAINT "FK_plan_events_opportunity" FOREIGN KEY ("opportunityId")
            REFERENCES "roadmap_opportunities"("id") ON DELETE CASCADE;
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'CHK_plan_events_subject'
        ) THEN
          ALTER TABLE "plan_events"
            ADD CONSTRAINT "CHK_plan_events_subject"
            CHECK ("sessionId" IS NOT NULL OR "opportunityId" IS NOT NULL);
        END IF;
      END
      $$;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_plan_events_opportunity_at"
        ON "plan_events" ("opportunityId", "at")
        WHERE "opportunityId" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_plan_events_opportunity_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "plan_events" DROP CONSTRAINT IF EXISTS "CHK_plan_events_subject"`,
    );
    await queryRunner.query(
      `ALTER TABLE "plan_events" DROP CONSTRAINT IF EXISTS "FK_plan_events_opportunity"`,
    );
    await queryRunner.query(
      `DELETE FROM "plan_events" WHERE "sessionId" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "plan_events" ALTER COLUMN "sessionId" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "plan_events" DROP COLUMN IF EXISTS "opportunityId"`,
    );
  }
}
