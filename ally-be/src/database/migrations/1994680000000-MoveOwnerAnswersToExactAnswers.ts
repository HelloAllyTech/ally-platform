import { MigrationInterface, QueryRunner } from 'typeorm';
import { planOwnerAnswersMove } from '../../chatbot/exact-answers/migrate-owner-answers';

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
    // The same plan `npm run exact-answers:dry-run` reports.
    const plans = await planOwnerAnswersMove((sql, params) =>
      queryRunner.query(sql, params),
    );
    for (const plan of plans) {
      const json = JSON.stringify(plan.items);
      await queryRunner.query(
        `INSERT INTO chatbot_exact_answers (chatbot_id, items, updated_by, updated_at)
         VALUES ($1, $2::jsonb, NULL, now()) ON CONFLICT (chatbot_id) DO NOTHING`,
        [plan.chatbotId, json],
      );
      await queryRunner.query(
        `UPDATE bot_drafts
            SET draft_config = jsonb_set(draft_config, '{exactAnswers}', $2::jsonb)
          WHERE id = $1 AND draft_config->'exactAnswers' IS NULL`,
        [plan.draftId, json],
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
