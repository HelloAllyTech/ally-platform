import { MigrationInterface, QueryRunner } from 'typeorm';
import { exactAnswersFromOwnerCases } from '../../chatbot/exact-answers/migrate-owner-answers';

/**
 * OX1 §3, E17 ("Your answers are now exact answers. Nothing you wrote was lost."): each good bot's
 * owner answers to questions people ask (owner-confirmed checkup questions) become its exact
 * answers, in the working copy and live alike, so nothing shows as waiting to publish. They were
 * already live as Owner notes; the notes are left exactly as they are.
 *
 * Only good bots with no exact answers yet, so it can run again safely. `down` removes the lists
 * this made (every item `migrated`) and leaves any list an owner has since changed.
 */
export class MoveOwnerAnswersToExactAnswers1994680000000 implements MigrationInterface {
  name = 'MoveOwnerAnswersToExactAnswers1994680000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const bots = (await queryRunner.query(`
      SELECT c.id, c.safety_pack AS "safetyPack", d.id AS "draftId"
        FROM chatbots c
        JOIN bot_drafts d ON d.chatbot_id = c.id
       WHERE NOT EXISTS (SELECT 1 FROM chatbot_exact_answers e WHERE e.chatbot_id = c.id)
         AND d.draft_config->'exactAnswers' IS NULL
         AND EXISTS (
           SELECT 1 FROM chatbot_checkup_cases k
            WHERE k.chatbot_id = c.id AND k.origin = 'owner' AND k.expect = 'answer'
              AND k.confirmed AND k.status = 'active' AND k.deleted_at IS NULL)
    `)) as { id: string; safetyPack: string | null; draftId: string }[];
    for (const bot of bots) {
      const cases = (await queryRunner.query(
        `SELECT id, question, facts FROM chatbot_checkup_cases
          WHERE chatbot_id = $1 AND origin = 'owner' AND expect = 'answer'
            AND confirmed AND status = 'active' AND deleted_at IS NULL
          ORDER BY "createdAt" ASC`,
        [bot.id],
      )) as { id: string; question: string; facts: unknown }[];
      const items = exactAnswersFromOwnerCases(cases, bot.safetyPack);
      if (!items.length) continue;
      const json = JSON.stringify(items);
      await queryRunner.query(
        `INSERT INTO chatbot_exact_answers (chatbot_id, items, updated_by, updated_at)
         VALUES ($1, $2::jsonb, NULL, now()) ON CONFLICT (chatbot_id) DO NOTHING`,
        [bot.id, json],
      );
      await queryRunner.query(
        `UPDATE bot_drafts
            SET draft_config = jsonb_set(draft_config, '{exactAnswers}', $2::jsonb)
          WHERE id = $1 AND draft_config->'exactAnswers' IS NULL`,
        [bot.draftId, json],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const onlyMigrated = (column: string) => `
      jsonb_array_length(${column}) > 0 AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(${column}) x
         WHERE x->>'origin' IS DISTINCT FROM 'migrated')`;
    await queryRunner.query(
      `DELETE FROM chatbot_exact_answers WHERE ${onlyMigrated('items')}`,
    );
    await queryRunner.query(
      `UPDATE bot_drafts SET draft_config = draft_config - 'exactAnswers'
        WHERE jsonb_typeof(draft_config->'exactAnswers') = 'array'
          AND ${onlyMigrated("draft_config->'exactAnswers'")}`,
    );
  }
}
