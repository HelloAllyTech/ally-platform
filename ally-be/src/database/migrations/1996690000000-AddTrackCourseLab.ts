import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Course Lab: a course loaded from a course file remembers when, and keeps
 * the file's `lab:` notes (skills, time budget, clinical sign-off, item
 * purposes) so the Course Lab page can list it and re-run its checks.
 * NULL for every course made in the builder.
 */
export class AddTrackCourseLab1996690000000 implements MigrationInterface {
  name = 'AddTrackCourseLab1996690000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tracks" ADD COLUMN IF NOT EXISTS "courseLab" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tracks" DROP COLUMN IF EXISTS "courseLab"`,
    );
  }
}
