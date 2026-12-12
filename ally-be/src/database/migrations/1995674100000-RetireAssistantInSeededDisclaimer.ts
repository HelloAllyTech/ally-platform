import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * RX1 K7: the chat page's notice reads the platform's `whatsapp_bot` settings row, seeded by
 * `1892000000008` with "This is an automated assistant …". The code default moved to "bot" on
 * 8 Dec, but a seeded row never follows the code, so every page still showed the retired word.
 *
 * Only a row still holding the seeded text word for word is moved; wording an admin edited is
 * left alone. The texts are copied here, not imported, so this migration never changes meaning
 * when the code default moves again.
 */
const SEEDED =
  'This is an automated assistant that answers from our reference material. It is not medical ' +
  'advice and not a crisis service. Reply STOP to opt out.';
const CURRENT =
  'This is an automated bot that answers from our reference material. It is not ' +
  'medical advice and not a crisis service. Reply STOP to opt out.';

const MOVE = `UPDATE global_settings
                 SET value = jsonb_set(value, '{disclaimerText}', to_jsonb($2::text))
               WHERE name = 'whatsapp_bot' AND value->>'disclaimerText' = $1`;

export class RetireAssistantInSeededDisclaimer1995674100000 implements MigrationInterface {
  name = 'RetireAssistantInSeededDisclaimer1995674100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(MOVE, [SEEDED, CURRENT]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(MOVE, [CURRENT, SEEDED]);
  }
}
