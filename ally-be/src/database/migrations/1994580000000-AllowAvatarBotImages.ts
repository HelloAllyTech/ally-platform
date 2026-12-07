import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * CP1 (chat page looks): the assistant's picture beside its replies is a `bot_images` row of kind
 * `avatar`. Widens `CHK_bot_images_kind` to allow it. Additive only (expand-contract safe): every
 * existing row still passes, and older code never writes the new kind.
 */
export class AllowAvatarBotImages1994580000000 implements MigrationInterface {
  name = 'AllowAvatarBotImages1994580000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "bot_images" DROP CONSTRAINT IF EXISTS "CHK_bot_images_kind"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bot_images" ADD CONSTRAINT "CHK_bot_images_kind" CHECK ("kind" IN ('logo', 'cover', 'share', 'landing', 'person', 'avatar'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Avatars go first, so the narrower check holds again.
    await queryRunner.query(`DELETE FROM "bot_images" WHERE "kind" = 'avatar'`);
    await queryRunner.query(
      `ALTER TABLE "bot_images" DROP CONSTRAINT IF EXISTS "CHK_bot_images_kind"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bot_images" ADD CONSTRAINT "CHK_bot_images_kind" CHECK ("kind" IN ('logo', 'cover', 'share', 'landing', 'person'))`,
    );
  }
}
