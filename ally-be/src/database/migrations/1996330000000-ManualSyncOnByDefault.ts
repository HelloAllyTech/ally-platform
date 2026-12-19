import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Manual sync is ON by default (owner's decision, 2026-12-19): `sync_mode` defaults to 'live', and
 * the existing settings row moves from 'off' to 'live'. It runs whether or not the weekly agent is switched
 * on. Setting `sync_mode` to 'shadow' (records, applies nothing) or 'off' stops it applying at any time.
 */
export class ManualSyncOnByDefault1996330000000 implements MigrationInterface {
  name = 'ManualSyncOnByDefault1996330000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_settings" ALTER COLUMN "sync_mode" SET DEFAULT 'live'`,
    );
    await queryRunner.query(
      `UPDATE "manual_settings" SET "sync_mode" = 'live' WHERE "sync_mode" = 'off'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "manual_settings" ALTER COLUMN "sync_mode" SET DEFAULT 'off'`,
    );
  }
}
