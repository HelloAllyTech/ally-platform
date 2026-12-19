import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Manual sync (docs/product-manual-sync, chunk S1): one durable row per master commit the manual
 * must account for, and a per-repo watermark so a lost notification is found by the nightly reconcile.
 * Additive; holds shas and statuses only, never manual text.
 */
export class CreateManualSyncQueue1996295000000 implements MigrationInterface {
  name = 'CreateManualSyncQueue1996295000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "manual_sync_events" (
         "id" uuid NOT NULL DEFAULT gen_random_uuid(),
         "repo" varchar(100) NOT NULL,
         "sha" varchar(40) NOT NULL,
         "status" varchar(12) NOT NULL DEFAULT 'queued',
         "attempts" integer NOT NULL DEFAULT 0,
         "last_error" text,
         "received_via" varchar(10) NOT NULL,
         "next_attempt_at" timestamptz NOT NULL DEFAULT now(),
         "claimed_at" timestamptz,
         "created_at" timestamptz NOT NULL DEFAULT now(),
         "processed_at" timestamptz,
         CONSTRAINT "pk_manual_sync_events" PRIMARY KEY ("id"),
         CONSTRAINT "uq_manual_sync_events_repo_sha" UNIQUE ("repo", "sha")
       )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_manual_sync_events_status" ON "manual_sync_events" ("status")`,
    );
    await queryRunner.query(
      `CREATE TABLE "manual_sync_state" (
         "repo" varchar(100) NOT NULL,
         "last_sha" varchar(40) NOT NULL,
         "checked_at" timestamptz NOT NULL DEFAULT now(),
         CONSTRAINT "pk_manual_sync_state" PRIMARY KEY ("repo")
       )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "manual_sync_state"`);
    await queryRunner.query(`DROP INDEX "idx_manual_sync_events_status"`);
    await queryRunner.query(`DROP TABLE "manual_sync_events"`);
  }
}
