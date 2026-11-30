import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Review notices that wait out the undo window, durably (Roadmap flow fixes S2-13, US-42 seam).
 *
 * An Owner's accept, decline or reopen is told to the people who follow the idea only once the
 * undo window has passed and only if the decision still stands. The wait used to be an
 * in-process timer: a deploy or restart inside the window dropped the notice. Each held notice
 * is now a row, swept every minute (RoadmapHeldNoticeService):
 *
 * - `notice` (jsonb): what to tell and what must still hold (the review state); written and read
 *   only by that service, so it carries no CHECK of its own.
 * - `dueAt`: when it may go (the undo window plus a margin).
 * - `sentAt` / `cancelledAt`: set once; an undo, or a newer decision on the same idea, cancels.
 *
 * Additive and idempotent. FK to `roadmap_opportunities` with ON DELETE CASCADE (ideas are
 * soft-deleted, so a hard delete is a deliberate purge).
 */
export class CreateRoadmapHeldNotices1990200000200 implements MigrationInterface {
  name = 'CreateRoadmapHeldNotices1990200000200';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roadmap_held_notices" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "itemId" uuid NOT NULL,
        "notice" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "dueAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "sentAt" TIMESTAMP WITH TIME ZONE NULL,
        "cancelledAt" TIMESTAMP WITH TIME ZONE NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roadmap_held_notices" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roadmap_held_notices_item" FOREIGN KEY ("itemId")
          REFERENCES "roadmap_opportunities"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_roadmap_held_notices_notice"
          CHECK (jsonb_typeof("notice") = 'object')
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_roadmap_held_notices_due"
        ON "roadmap_held_notices" ("dueAt")
        WHERE "sentAt" IS NULL AND "cancelledAt" IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_roadmap_held_notices_item"
        ON "roadmap_held_notices" ("itemId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "roadmap_held_notices"`);
  }
}
