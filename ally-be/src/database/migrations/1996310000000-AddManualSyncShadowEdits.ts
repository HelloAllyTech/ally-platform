import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Manual sync, chunk S3 (docs/product-manual-sync): the triage + editor agent runs in SHADOW mode.
 * It records the edit it would make as a draft and changes no page.
 *
 * - `manual_settings.sync_mode`: 'off' (default) or 'shadow'. 'live' arrives with S4.
 * - `manual_sync_events.triage / triaged_at`: the triage verdict for the commit.
 * - `manual_sync_drafts`: one row per edit the agent would make (an exact-text replace, an insert after a
 *   quoted line, or a new page), with the diff lines that back it. Page text lives in the database only.
 */
export class AddManualSyncShadowEdits1996310000000 implements MigrationInterface {
  name = 'AddManualSyncShadowEdits1996310000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_settings" ADD COLUMN "sync_mode" varchar(8) NOT NULL DEFAULT 'off'`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_sync_events"
         ADD COLUMN "triage" jsonb,
         ADD COLUMN "triaged_at" timestamptz`,
    );
    await queryRunner.query(
      `CREATE TABLE "manual_sync_drafts" (
         "id" uuid NOT NULL DEFAULT gen_random_uuid(),
         "event_id" uuid NOT NULL,
         "kind" varchar(12) NOT NULL,
         "page_slug" varchar(120) NOT NULL,
         "op" jsonb NOT NULL,
         "reason" text NOT NULL DEFAULT '',
         "evidence" jsonb NOT NULL DEFAULT '[]',
         "status" varchar(10) NOT NULL DEFAULT 'shadow',
         "created_at" timestamptz NOT NULL DEFAULT now(),
         CONSTRAINT "pk_manual_sync_drafts" PRIMARY KEY ("id"),
         CONSTRAINT "fk_manual_sync_drafts_event" FOREIGN KEY ("event_id")
           REFERENCES "manual_sync_events" ("id") ON DELETE CASCADE,
         CONSTRAINT "ck_manual_sync_drafts_kind" CHECK ("kind" IN ('replace','insert_after','new_page')),
         CONSTRAINT "ck_manual_sync_drafts_status" CHECK ("status" IN ('shadow','applied','rejected'))
       )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_manual_sync_drafts_event" ON "manual_sync_drafts" ("event_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "manual_sync_drafts"`);
    await queryRunner.query(
      `ALTER TABLE "manual_sync_events" DROP COLUMN "triaged_at", DROP COLUMN "triage"`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_settings" DROP COLUMN "sync_mode"`,
    );
  }
}
