import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ally Good Bots rename (2026-12-08): the product-update area "WhatsApp assistant" becomes
 * "Good Bots", the name the product now goes by. Rewrites the stored rows so the public change
 * log, the Good Bots Change log panel and the admin filter all read the new name. The old name
 * stays accepted on the way in (`LEGACY_UPDATE_AREAS`) while the services are released one at a
 * time, so nothing that still sends it breaks.
 */
export class RenameGoodBotsProductUpdateArea1994641000000 implements MigrationInterface {
  name = 'RenameGoodBotsProductUpdateArea1994641000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "product_updates" SET "area" = 'Good Bots' WHERE "area" = 'WhatsApp assistant'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "product_updates" SET "area" = 'WhatsApp assistant' WHERE "area" = 'Good Bots'`,
    );
  }
}
