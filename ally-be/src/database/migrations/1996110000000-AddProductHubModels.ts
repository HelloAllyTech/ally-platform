import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub, 12-17: Settings › Models. The Hub's model for each role (drafter, critic, backup),
 * picked from the Language Models catalog. `{}` reads as today's models in code
 * (`HUB_MODEL_DEFAULTS`), so this column changes nothing until someone picks one.
 *
 * Additive, Hub table only; `down` drops what `up` added.
 */
export class AddProductHubModels1996110000000 implements MigrationInterface {
  name = 'AddProductHubModels1996110000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_hub_settings"
        ADD COLUMN IF NOT EXISTS "models" jsonb NOT NULL DEFAULT '{}'::jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_settings" DROP COLUMN IF EXISTS "models"`,
    );
  }
}
