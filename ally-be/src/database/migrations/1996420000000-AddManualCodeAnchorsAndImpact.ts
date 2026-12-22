import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Manual sync, chunk S2 (docs/product-manual-sync): pages say which code they describe, and each
 * queued commit records which pages it touched. Additive. Anchors are paths and globs (public facts about
 * the repo); no manual text is stored on the events.
 *
 * - `manual_pages.code_anchors`: path prefixes or globs; empty = fall back to the page's surface folders.
 * - `manual_pages.synced_sha`: the master commit the page was last brought up to (set by S3/S4).
 * - `manual_sync_events.files / affected_pages / gap_files / impact_at`: the no-model impact analysis.
 */
export class AddManualCodeAnchorsAndImpact1996420000000 implements MigrationInterface {
  name = 'AddManualCodeAnchorsAndImpact1996420000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_pages"
         ADD COLUMN "code_anchors" text[] NOT NULL DEFAULT '{}',
         ADD COLUMN "synced_sha" varchar(40)`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_sync_events"
         ADD COLUMN "files" jsonb,
         ADD COLUMN "affected_pages" text[] NOT NULL DEFAULT '{}',
         ADD COLUMN "gap_files" text[] NOT NULL DEFAULT '{}',
         ADD COLUMN "impact_at" timestamptz`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_sync_events"
         DROP COLUMN "impact_at", DROP COLUMN "gap_files",
         DROP COLUMN "affected_pages", DROP COLUMN "files"`,
    );
    await queryRunner.query(
      `ALTER TABLE "manual_pages" DROP COLUMN "synced_sha", DROP COLUMN "code_anchors"`,
    );
  }
}
