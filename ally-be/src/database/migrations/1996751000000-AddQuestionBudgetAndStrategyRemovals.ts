import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 12-29 (owner), additive only:
 *
 *  - `product_hub_asked_questions`: which questions were put in front of a person who decides, by
 *    day (India time), so the whole system asks at most ten a day;
 *  - `strategy_edits.kind` also takes `remove` and `restore`: the owner takes a statement out of
 *    the strategy, or puts it back. The statement itself is kept (`strategy_elements.retiredAt`).
 */
export class AddQuestionBudgetAndStrategyRemovals1996751000000 implements MigrationInterface {
  name = 'AddQuestionBudgetAndStrategyRemovals1996751000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_asked_questions" (
        "userId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "day" date NOT NULL,
        "kind" varchar(16) NOT NULL,
        "questionId" varchar(200) NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_asked_questions" PRIMARY KEY ("userId", "day", "kind", "questionId"),
        CONSTRAINT "CHK_product_hub_asked_questions_kind"
          CHECK ("kind" IN ('card', 'passed', 'bet', 'draft', 'proposal'))
      )`);
    await q.query(
      `ALTER TABLE "strategy_edits" DROP CONSTRAINT IF EXISTS "CHK_strategy_edits_kind"`,
    );
    await q.query(`
      ALTER TABLE "strategy_edits" ADD CONSTRAINT "CHK_strategy_edits_kind"
        CHECK ("kind" IN ('edit', 'comment', 'remove', 'restore'))`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "strategy_edits" DROP CONSTRAINT IF EXISTS "CHK_strategy_edits_kind"`,
    );
    // NOT VALID: rows written meanwhile stay as the history they are.
    await q.query(`
      ALTER TABLE "strategy_edits" ADD CONSTRAINT "CHK_strategy_edits_kind"
        CHECK ("kind" IN ('edit', 'comment')) NOT VALID`);
    await q.query(`DROP TABLE IF EXISTS "product_hub_asked_questions"`);
  }
}
