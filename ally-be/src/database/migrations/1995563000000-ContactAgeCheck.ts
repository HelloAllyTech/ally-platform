import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Good Bots phase 5, the age check (`chatbot/age-check/age-check.ts`): where a contact is in a good
 * bot's age check, `{ askedAt?, age?, answeredAt? }`. The first age they gave stands, so WhatsApp
 * asks once per number and the chat page once per browser. Null: never asked. Cleared when the
 * contact is erased.
 */
export class ContactAgeCheck1995563000000 implements MigrationInterface {
  name = 'ContactAgeCheck1995563000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE chatbot_contacts ADD COLUMN IF NOT EXISTS age_check jsonb NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE chatbot_contacts DROP COLUMN IF EXISTS age_check`,
    );
  }
}
