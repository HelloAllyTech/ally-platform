import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OpenAI shuts gpt-5 and gpt-5-mini down on 2026-12-11 (`shutdown_date` on /v1/models). After that
 * every call naming them fails, so every stored setting that names one moves to its successor:
 *
 *   gpt-5-mini (and its dated snapshot) -> gpt-5.4-mini
 *   gpt-5      (and its dated snapshot) -> gpt-5.4
 *
 * Settings, not history: Skills Store prompt rows and every version of them (a rollback to an old
 * version must not bring a dead model back), LLM configs, chatbots, Builder settings, Lab skills,
 * Strategy Agent settings, scenario metadata, and the language -> model links. Run logs, usage and
 * judgments keep the model they were recorded with.
 *
 * Also adds the two models to the pickers' catalogue (`llm_models`) and the cost books
 * (`billing_models` + a first price: OpenAI list prices checked 9 Dec 2026), and takes the old two
 * out of the pickers and marks them retired in the books.
 *
 * `down` puts the catalogues back but cannot know which settings named an old model, and the old
 * models no longer answer, so it leaves settings on the new ones.
 */
const MOVES: Array<[from: string[], to: string]> = [
  [['gpt-5-mini', 'gpt-5-mini-2025-08-07'], 'gpt-5.4-mini'],
  [['gpt-5', 'gpt-5-2025-08-07'], 'gpt-5.4'],
];

const NEW_MODELS: Array<
  [model: string, label: string, input: number, cached: number, output: number]
> = [
  ['gpt-5.4-mini', 'GPT-5.4 mini', 0.75, 0.075, 4.5],
  ['gpt-5.4', 'GPT-5.4', 2.5, 0.25, 15],
];

const TEXT_COLUMNS: Array<[table: string, column: string]> = [
  ['prompts', 'model'],
  ['prompts_versions', 'model'],
  ['builder_settings', 'defaultModel'],
  ['builder_settings', 'plannerModel'],
  ['builder_settings', 'coderModel'],
  ['builder_settings', 'verifierModel'],
  ['lab_skills', 'model'],
];

const JSON_COLUMNS: Array<[table: string, column: string]> = [
  ['llm_configs', 'config'],
  ['chatbots', 'model'],
  ['strategy_agent_settings', 'models'],
  ['scenarios', 'metadata'],
];

const micros = (usd: number) => Math.round(usd * 1_000_000);

export class MoveOffShutDownGpt5Models1994900000000 implements MigrationInterface {
  name = 'MoveOffShutDownGpt5Models1994900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const has = async (table: string, column: string) => {
      const [row]: Array<{ n: number }> = await queryRunner.query(
        `SELECT count(*)::int AS n FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2`,
        [table, column],
      );
      return row.n > 0;
    };

    // The pickers' catalogue: add the successors, then repoint languages before hiding the old.
    if (await has('llm_models', 'model')) {
      for (const [model, label] of NEW_MODELS) {
        await queryRunner.query(
          `INSERT INTO "llm_models" ("provider", "model", "label", "supportsTemperature")
           VALUES ('openai', $1, $2, false)
           ON CONFLICT ("provider", "model") DO UPDATE SET "active" = true`,
          [model, label],
        );
      }
      if (await has('languages', 'llmModelId')) {
        for (const [from, to] of MOVES) {
          await queryRunner.query(
            `UPDATE "languages" SET "llmModelId" =
               (SELECT "id" FROM "llm_models" WHERE "provider" = 'openai' AND "model" = $2)
             WHERE "llmModelId" IN
               (SELECT "id" FROM "llm_models" WHERE "provider" = 'openai' AND "model" = ANY($1))`,
            [from, to],
          );
        }
      }
      await queryRunner.query(
        `UPDATE "llm_models" SET "active" = false
         WHERE "provider" = 'openai' AND "model" = ANY($1)`,
        [MOVES.flatMap(([from]) => from)],
      );
    }

    // The cost books: the successors with their first price, the old two retired.
    if (await has('billing_models', 'model')) {
      for (const [model, label, input, cached, output] of NEW_MODELS) {
        const created: Array<{ id: string }> = await queryRunner.query(
          `INSERT INTO "billing_models" ("provider", "model", "label", "type", "status", "notes")
           VALUES ('openai', $1, $2, 'chat', 'active', $3)
           ON CONFLICT ("provider", "model") DO NOTHING
           RETURNING "id"`,
          [model, label, 'Replaced gpt-5 / gpt-5-mini (shut down 2026-12-11)'],
        );
        if (!created.length) continue;
        await queryRunner.query(
          `INSERT INTO "billing_model_prices"
             ("modelId", "version", "inputPer1MMicros", "cachedInputPer1MMicros", "outputPer1MMicros",
              "unitPriceMicros", "unit", "effectiveFrom", "note")
           VALUES ($1, 1, $2, $3, $4, NULL, NULL, '2026-03-01', $5)`,
          [
            created[0].id,
            micros(input),
            micros(cached),
            micros(output),
            'OpenAI list price, checked 9 Dec 2026',
          ],
        );
      }
      await queryRunner.query(
        `UPDATE "billing_models" SET "status" = 'retired'
         WHERE "provider" = 'openai' AND "model" = ANY($1)`,
        [MOVES.flatMap(([from]) => from)],
      );
    }

    for (const [table, column] of TEXT_COLUMNS) {
      if (!(await has(table, column))) continue;
      for (const [from, to] of MOVES) {
        await queryRunner.query(
          `UPDATE "${table}" SET "${column}" = $2 WHERE "${column}" = ANY($1)`,
          [from, to],
        );
      }
    }

    // A JSON setting holds a model id as a whole string value, sometimes "provider:model". Only a
    // whole quoted value is replaced, so "gpt-5.4" or a prose mention is never touched.
    for (const [table, column] of JSON_COLUMNS) {
      if (!(await has(table, column))) continue;
      for (const [from, to] of MOVES) {
        const pattern = `"((openai:)?)(${from.map((m) => m.replace(/[.-]/g, '\\$&')).join('|')})"`;
        await queryRunner.query(
          `UPDATE "${table}"
           SET "${column}" = regexp_replace("${column}"::text, $1, '"\\1${to}"', 'g')::jsonb
           WHERE "${column}"::text ~ $1`,
          [pattern],
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const old = MOVES.flatMap(([from]) => from);
    await queryRunner.query(
      `UPDATE "llm_models" SET "active" = true WHERE "provider" = 'openai' AND "model" = ANY($1)`,
      [old],
    );
    await queryRunner.query(
      `UPDATE "billing_models" SET "status" = 'active' WHERE "provider" = 'openai' AND "model" = ANY($1)`,
      [old],
    );
  }
}
