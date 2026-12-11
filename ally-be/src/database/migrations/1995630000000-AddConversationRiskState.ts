import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RX1 family A: the conversation's risk state (`safety/risk/risk-policy.ts`, `RiskState`): what
 * the assistant last sent for a risk (a crisis reply, a check-in …), when, and when the team was
 * last alerted. Read and written only while ASSISTANT_RISK_POLICY_V2_ENABLED is on. Null on every
 * existing conversation, which reads as "none". The partial index serves the 30-minute
 * unanswered-check-in job: it holds only conversations waiting on a check-in (a text-to-timestamptz
 * cast can't be indexed: it isn't IMMUTABLE). `down` drops only what `up` added.
 */
export class AddConversationRiskState1995630000000 implements MigrationInterface {
  name = 'AddConversationRiskState1995630000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbot_conversations" ADD COLUMN IF NOT EXISTS "risk_state" jsonb`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_chatbot_conversations_risk_checkin"
         ON "chatbot_conversations" ("chatbot_id")
         WHERE "risk_state"->>'step' = 'checkin_sent'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_chatbot_conversations_risk_checkin"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbot_conversations" DROP COLUMN IF EXISTS "risk_state"`,
    );
  }
}
