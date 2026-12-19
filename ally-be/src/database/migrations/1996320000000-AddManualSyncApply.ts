import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Manual sync, chunk S4 (docs/product-manual-sync): applying, alerts, the sync's budget slice.
 *
 * - `manual_revisions.author_kind` also accepts `sync_agent` (a page change made by the merge sync).
 * - `manual_sync_drafts.applied_revision_id / note`: which revision a draft became, or why it was rejected.
 * - `manual_settings.last_sync_alert_at`: when staff were last told the sync is behind (no repeat for 12 h).
 * `sync_mode` now also takes 'live' (no constraint to change: it is a plain varchar).
 */
export class AddManualSyncApply1996320000000 implements MigrationInterface {
  name = 'AddManualSyncApply1996320000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_revisions" DROP CONSTRAINT "CHK_manual_revisions_author_kind"`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_revisions" ADD CONSTRAINT "CHK_manual_revisions_author_kind"
         CHECK ("author_kind" IN ('seed', 'weekly_agent', 'chat_agent', 'proposal', 'human', 'revert', 'sync_agent'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_sync_drafts"
         ADD COLUMN "applied_revision_id" uuid,
         ADD COLUMN "note" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_settings" ADD COLUMN "last_sync_alert_at" timestamptz`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_settings" DROP COLUMN "last_sync_alert_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_sync_drafts" DROP COLUMN "note", DROP COLUMN "applied_revision_id"`,
    );
    await queryRunner.query(
      `UPDATE "manual_revisions" SET "author_kind" = 'weekly_agent' WHERE "author_kind" = 'sync_agent'`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_revisions" DROP CONSTRAINT "CHK_manual_revisions_author_kind"`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_revisions" ADD CONSTRAINT "CHK_manual_revisions_author_kind"
         CHECK ("author_kind" IN ('seed', 'weekly_agent', 'chat_agent', 'proposal', 'human', 'revert'))`,
    );
  }
}
