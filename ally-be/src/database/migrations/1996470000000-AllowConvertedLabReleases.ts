import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A released Lab roleplay can be turned into a normal Studio roleplay
 * (RoleplayLabConvertService); its release is then `converted`, so the Lab no
 * longer sends, withdraws or changes it.
 */
export class AllowConvertedLabReleases1996470000000 implements MigrationInterface {
  name = 'AllowConvertedLabReleases1996470000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_releases" DROP CONSTRAINT IF EXISTS "CHK_roleplay_lab_releases_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_releases" ADD CONSTRAINT "CHK_roleplay_lab_releases_status" CHECK ("status" IN ('released', 'withdrawn', 'converted'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // A converted release has no Lab status to go back to: withdrawn is the closest (not playable from the Lab).
    await queryRunner.query(
      `UPDATE "roleplay_lab_releases" SET "status" = 'withdrawn' WHERE "status" = 'converted'`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_releases" DROP CONSTRAINT IF EXISTS "CHK_roleplay_lab_releases_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roleplay_lab_releases" ADD CONSTRAINT "CHK_roleplay_lab_releases_status" CHECK ("status" IN ('released', 'withdrawn'))`,
    );
  }
}
