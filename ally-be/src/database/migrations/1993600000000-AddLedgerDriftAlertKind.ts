import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Renumbered from 1993300000000 (taken first by #475; neither had shipped).
 *
 * FX2 M6: the nightly ledger rebuild alerts Ally when it corrected a balance (`ledger_drift`), like
 * every other cost alert (the Costs banner, email and Slack). Only the CHECK constraint changes.
 */
export class AddLedgerDriftAlertKind1993600000000 implements MigrationInterface {
  name = 'AddLedgerDriftAlertKind1993600000000';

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
