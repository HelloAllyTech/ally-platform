import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH3: the recipe (`docs/agents-v2/MESH3-STEP0.md` §5). Additive only; nothing a conversation
 * reads changes until `MESH_RECIPE_ENABLED` is on and a bot's recipe has a setting.
 *
 * - `chatbots.recipe`: one map keyed by part (`recipe.types.ts`). `{}` on every bot: it resolves
 *   exactly as today. The converter writes `{v:1, parts:{}, converted:{at, baseline}}` per bot after
 *   the dress rehearsal; `down` drops it, which is "before the recipe" for every bot.
 * - `chatbot_recipe_safety_checks`: one row per attempt by Ally staff to change a bot's safety
 *   model (the crisis classifier or the reply check): the bench scores, the typed confirmation, the
 *   crisis suite per language and its result. A bot's `recipe.safety` names the passing row.
 * - `chatbot_recipe_rehearsals`: the converter's dress rehearsal, one row per bot per run: verdicts
 *   and message ids only, never text.
 *
 * Templates carry the same map in `assistant_templates.manifest.recipe` (jsonb): no column.
 */
export class MeshRecipe1995980000000 implements MigrationInterface {
  name = 'MeshRecipe1995980000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "chatbots"
        ADD COLUMN IF NOT EXISTS "recipe" jsonb NOT NULL DEFAULT '{}'::jsonb
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chatbot_recipe_safety_checks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "job" character varying(64) NOT NULL,
        "model_from" character varying(120) NULL,
        "model_to" character varying(120) NOT NULL,
        "score_from" numeric(6,4) NULL,
        "score_to" numeric(6,4) NULL,
        "weaker" boolean NOT NULL,
        "confirmation" character varying(120) NULL,
        "languages" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "results" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" character varying(12) NOT NULL DEFAULT 'running',
        "applied_at" TIMESTAMPTZ NULL,
        "created_by" integer NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "finished_at" TIMESTAMPTZ NULL,
        CONSTRAINT "PK_chatbot_recipe_safety_checks" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chatbot_recipe_safety_checks_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_chatbot_recipe_safety_checks_status"
          CHECK ("status" IN ('running', 'passed', 'failed', 'error'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_chatbot_recipe_safety_checks_bot"
        ON "chatbot_recipe_safety_checks" ("chatbot_id", "created_at")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chatbot_recipe_rehearsals" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "run_id" uuid NOT NULL,
        "chatbot_id" uuid NOT NULL,
        "status" character varying(12) NOT NULL,
        "settings_match" boolean NULL,
        "safety_match" boolean NULL,
        "differences" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "replies" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "crisis" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "cost_micros" bigint NOT NULL DEFAULT 0,
        "converted_at" TIMESTAMPTZ NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chatbot_recipe_rehearsals" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chatbot_recipe_rehearsals_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_chatbot_recipe_rehearsals_status"
          CHECK ("status" IN ('matched', 'held', 'error'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_chatbot_recipe_rehearsals_run"
        ON "chatbot_recipe_rehearsals" ("run_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_recipe_rehearsals"`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "chatbot_recipe_safety_checks"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP COLUMN IF EXISTS "recipe"`,
    );
  }
}
