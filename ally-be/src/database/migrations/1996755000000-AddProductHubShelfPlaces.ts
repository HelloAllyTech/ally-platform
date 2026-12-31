import { MigrationInterface, QueryRunner } from 'typeorm';

/** 12-30 (owner), additive only: more PRDs asked for on one day. */
export class AddProductHubShelfPlaces1996755000000 implements MigrationInterface {
  name = 'AddProductHubShelfPlaces1996755000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "product_hub_settings"
         ADD COLUMN IF NOT EXISTS "shelfPlaces" int,
         ADD COLUMN IF NOT EXISTS "shelfPlacesOn" date`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "product_hub_settings"
         DROP COLUMN IF EXISTS "shelfPlaces",
         DROP COLUMN IF EXISTS "shelfPlacesOn"`,
    );
  }
}
