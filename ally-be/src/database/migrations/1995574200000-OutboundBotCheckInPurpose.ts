import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Good Bots phase 5, the Follow-ups lever: `wa_outbound_sends.purpose` may also be `bot_check_in`,
 * a check-in a bot's owner set up to follow a session (`chatbot/follow-ups/follow-ups.ts`). Only
 * widens what is allowed, so no existing send changes.
 */
export class OutboundBotCheckInPurpose1995574200000 implements MigrationInterface {
  name = 'OutboundBotCheckInPurpose1995574200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "wa_outbound_sends" DROP CONSTRAINT IF EXISTS "chk_wa_outbound_sends_purpose"`,
    );
    await queryRunner.query(
      `ALTER TABLE "wa_outbound_sends" ADD CONSTRAINT "chk_wa_outbound_sends_purpose" CHECK (purpose IN ('reminder', 'confirmation', 'follow_up', 'campaign', 'check_in', 'bot_check_in'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "wa_outbound_sends" WHERE purpose = 'bot_check_in'`,
    );
    await queryRunner.query(
      `ALTER TABLE "wa_outbound_sends" DROP CONSTRAINT IF EXISTS "chk_wa_outbound_sends_purpose"`,
    );
    await queryRunner.query(
      `ALTER TABLE "wa_outbound_sends" ADD CONSTRAINT "chk_wa_outbound_sends_purpose" CHECK (purpose IN ('reminder', 'confirmation', 'follow_up', 'campaign', 'check_in'))`,
    );
  }
}
