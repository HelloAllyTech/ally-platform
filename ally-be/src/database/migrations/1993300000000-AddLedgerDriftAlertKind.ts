import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Back on 1993300000000, the name be-v1.302.0 shipped it under (#477 had moved it to 1993600000000,
 * which then collided with another migration that release shipped). A shipped migration's name
 * is its identity in `migrations`, so this is the one production already knows.
 *
 * FX2 M6: the nightly ledger rebuild alerts Ally when it corrected a balance (`ledger_drift`), like
 * every other cost alert (the Costs banner, email and Slack). Only the CHECK constraint changes.
 */
export class AddLedgerDriftAlertKind1993300000000 implements MigrationInterface {
  name = 'AddLedgerDriftAlertKind1993300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cost_alerts" DROP CONSTRAINT IF EXISTS "CHK_cost_alerts_kind"`,
    );
    // Written out in full: `check-constraints-cover-enums.spec.ts` reads this SQL as text.
    await queryRunner.query(`
      ALTER TABLE "cost_alerts" ADD CONSTRAINT "CHK_cost_alerts_kind"
        CHECK ("kind" IN ('daily_budget','assistant_spike','conversation_cost','unpriced_model','usage_feed_off','token_drift','seat_renewal','spend_cap','ledger_drift'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "cost_alerts" WHERE "kind" = 'ledger_drift'`,
    );
    await queryRunner.query(
      `ALTER TABLE "cost_alerts" DROP CONSTRAINT IF EXISTS "CHK_cost_alerts_kind"`,
    );
    await queryRunner.query(`
      ALTER TABLE "cost_alerts" ADD CONSTRAINT "CHK_cost_alerts_kind"
        CHECK ("kind" IN ('daily_budget','assistant_spike','conversation_cost','unpriced_model','usage_feed_off','token_drift','seat_renewal','spend_cap'))
    `);
  }
}
