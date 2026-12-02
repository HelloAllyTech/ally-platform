import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * UX3: two of the checklist's items tick only from the owner's own action, so it's remembered when
 * they did it. `shared_at`: Copy link, Share on WhatsApp or the QR code. `learned_checked_at`:
 * "Looks right" on what it learned. Both nullable, so nothing changes for an existing assistant
 * until the owner does it.
 */
export class ChatbotChecklistMarks1992100000000 implements MigrationInterface {
  name = 'ChatbotChecklistMarks1992100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS shared_at timestamptz`,
    );
    await queryRunner.query(
      `ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS learned_checked_at timestamptz`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE chatbots DROP COLUMN IF EXISTS learned_checked_at`,
    );
    await queryRunner.query(
      `ALTER TABLE chatbots DROP COLUMN IF EXISTS shared_at`,
    );
  }
}
