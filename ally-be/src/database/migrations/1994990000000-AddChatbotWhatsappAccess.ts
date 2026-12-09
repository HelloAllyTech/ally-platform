import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Good Bots phase 1: who can chat on WhatsApp gets its own column.
 *
 * Until now "Who can chat on WhatsApp" wrote `chatbots.access_mode`, the same column every channel's
 * access check reads, so changing it for WhatsApp changed it everywhere. `whatsapp_access` is
 * WhatsApp's own; every bot starts with the value it has today, so nothing changes for anyone on the
 * day this runs. A null (a row written by older code before it is backfilled) means "same as
 * `access_mode`".
 *
 * `down` drops the column: WhatsApp then reads `access_mode` again, as before.
 */
export class AddChatbotWhatsappAccess1994990000000 implements MigrationInterface {
  name = 'AddChatbotWhatsappAccess1994990000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD COLUMN IF NOT EXISTS "whatsapp_access" varchar(16) NULL`,
    );
    await queryRunner.query(
      `UPDATE "chatbots" SET "whatsapp_access" = "access_mode" WHERE "whatsapp_access" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP COLUMN IF EXISTS "whatsapp_access"`,
    );
  }
}
