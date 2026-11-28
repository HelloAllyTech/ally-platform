import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roadmap flow fixes, US-12: a bug report that could not enter Bug Hunter's queue is retried, not
 * lost. `bugHunterQueuedAt` is set once the report is confirmed in `bughunter.bugs`; an hourly
 * sweep re-queues any bug idea where it is still null (the insert is idempotent on its signal key).
 *
 * Additive and idempotent. Existing bug rows are backfilled to their own `createdAt` so the sweep
 * does not replay history into the queue: only reports filed after this change are retried.
 */
export class AddRoadmapBugHunterQueuedAt1990100000100 implements MigrationInterface {
  name = 'AddRoadmapBugHunterQueuedAt1990100000100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities"
         ADD COLUMN IF NOT EXISTS "bugHunterQueuedAt" timestamptz NULL`,
    );
    await queryRunner.query(
      `UPDATE "roadmap_opportunities"
          SET "bugHunterQueuedAt" = "createdAt"
        WHERE type = 'bug' AND "bugHunterQueuedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roadmap_opps_bug_unqueued"
         ON "roadmap_opportunities" ("createdAt")
       WHERE type = 'bug' AND "bugHunterQueuedAt" IS NULL AND "deletedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_roadmap_opps_bug_unqueued"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP COLUMN IF EXISTS "bugHunterQueuedAt"`,
    );
  }
}
