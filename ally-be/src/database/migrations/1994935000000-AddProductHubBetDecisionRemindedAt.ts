import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub: an open "outside the strategy bets" decision gets one Needs you reminder after
 * Settings' reminder working days, like a passed question card. `remindedAt` records it.
 *
 * Additive only: one nullable column on a Hub table; no data changes.
 */
export class AddProductHubBetDecisionRemindedAt1994935000000 implements MigrationInterface {
  name = 'AddProductHubBetDecisionRemindedAt1994935000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_bet_decisions" ADD COLUMN IF NOT EXISTS "remindedAt" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_bet_decisions" DROP COLUMN IF EXISTS "remindedAt"`,
    );
  }
}
