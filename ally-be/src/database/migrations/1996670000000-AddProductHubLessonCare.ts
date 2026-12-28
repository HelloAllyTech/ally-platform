import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-25 (owner), additive only. Each draft keeps which lessons it was written with, so the Hub
 * agent can see what became of them; and a lesson keeps when it was last looked at, what the agent
 * changed and why, and whether a person put it back (then the agent leaves it alone).
 */
const statusCheck = (statuses: string) => `
  ALTER TABLE "product_hub_agent_lessons"
    DROP CONSTRAINT IF EXISTS "CHK_product_hub_agent_lessons_status",
    ADD CONSTRAINT "CHK_product_hub_agent_lessons_status" CHECK ("status" IN (${statuses}))`;

export class AddProductHubLessonCare1996670000000 implements MigrationInterface {
  name = 'AddProductHubLessonCare1996670000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE "product_hub_generated_drafts"
        ADD COLUMN IF NOT EXISTS "lessonIds" uuid[] NOT NULL DEFAULT '{}'`);
    await q.query(`
      ALTER TABLE "product_hub_agent_lessons"
        ADD COLUMN IF NOT EXISTS "lookedAt" timestamptz NULL,
        ADD COLUMN IF NOT EXISTS "pinned" boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "change" jsonb NULL,
        ADD COLUMN IF NOT EXISTS "replacedById" uuid NULL
          REFERENCES "product_hub_agent_lessons" ("id") ON DELETE SET NULL`);
    await q.query(statusCheck(`'active', 'replaced', 'retired', 'removed'`));
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `UPDATE "product_hub_agent_lessons" SET "status" = 'replaced' WHERE "status" = 'retired'`,
    );
    await q.query(statusCheck(`'active', 'replaced', 'removed'`));
    await q.query(`
      ALTER TABLE "product_hub_agent_lessons"
        DROP COLUMN IF EXISTS "replacedById", DROP COLUMN IF EXISTS "change",
        DROP COLUMN IF EXISTS "pinned", DROP COLUMN IF EXISTS "lookedAt"`);
    await q.query(
      `ALTER TABLE "product_hub_generated_drafts" DROP COLUMN IF EXISTS "lessonIds"`,
    );
  }
}
