import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RX1 family A: the reply family the risk policy chose for a checkup reply, so the safety test's
 * grader reads the same table as the engine (`safety/risk/risk-grade.ts`). Null on every existing
 * row and whenever ASSISTANT_RISK_POLICY_V2_ENABLED is off: the grader then keeps today's rule.
 * `down` drops only what `up` added.
 */
export class AddCheckupRiskFamily1995630000001 implements MigrationInterface {
  name = 'AddCheckupRiskFamily1995630000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbot_checkup_results" ADD COLUMN IF NOT EXISTS "risk_family" varchar(24)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbot_checkup_results" DROP COLUMN IF EXISTS "risk_family"`,
    );
  }
}
