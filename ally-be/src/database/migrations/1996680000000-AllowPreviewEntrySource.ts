import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OPP-0818: a course builder's own run-through of an unpublished course is an
 * enrolment with `entrySource = 'preview'`. It does not lock the course's
 * structure, and it is cleared when the structure changes or the course is
 * published, so it never mixes with real learners.
 */
export class AllowPreviewEntrySource1996680000000 implements MigrationInterface {
  name = 'AllowPreviewEntrySource1996680000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "track_enrollments" DROP CONSTRAINT IF EXISTS "CHK_track_enrollments_entry_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "track_enrollments" ADD CONSTRAINT "CHK_track_enrollments_entry_source"
        CHECK ("entrySource" IS NULL OR "entrySource" IN ('public_link', 'in_app', 'guided', 'outreach', 'preview'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "track_enrollments" SET "deletedAt" = now() WHERE "entrySource" = 'preview' AND "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `UPDATE "track_enrollments" SET "entrySource" = NULL WHERE "entrySource" = 'preview'`,
    );
    await queryRunner.query(
      `ALTER TABLE "track_enrollments" DROP CONSTRAINT IF EXISTS "CHK_track_enrollments_entry_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "track_enrollments" ADD CONSTRAINT "CHK_track_enrollments_entry_source"
        CHECK ("entrySource" IS NULL OR "entrySource" IN ('public_link', 'in_app', 'guided', 'outreach'))`,
    );
  }
}
