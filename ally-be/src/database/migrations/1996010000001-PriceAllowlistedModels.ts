import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH3-FX C (M3-8): every model a builder may choose (`BUILDER_MODEL_ALLOWLIST`) has a price.
 * The allowlist grew in MESH1 and MESH3 without its prices, so six of its nine models showed no
 * cost and their usage was recorded unpriced. List prices per 1M tokens (input, cached input,
 * output) as OpenRouter publishes them, checked 16 Dec 2026; gpt-5.6-luna matches CM1's OpenAI
 * list price. A model already priced is left as it is. `llm/router/test/allowlist-prices.pg.spec.ts`
 * fails when an allowlisted model has no price.
 */
type Seed = [
  provider: string,
  model: string,
  label: string,
  input: number,
  cached: number,
  output: number,
];

const MODELS: Seed[] = [
  ['openai', 'gpt-5.6-luna', 'GPT-5.6 Luna', 0.2, 0.02, 1.2],
  ['openai', 'gpt-6.1-terra', 'GPT-6.1 Terra', 1, 0.05, 5],
  ['anthropic', 'claude-haiku-5.5', 'Claude Haiku 5.5', 0.1, 0.01, 0.5],
  ['anthropic', 'claude-sonnet-5.5', 'Claude Sonnet 5.5', 2, 0.1, 10],
  ['gemini', 'gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite', 0.3, 0.03, 2.5],
  ['gemini', 'gemini-3.8-flash', 'Gemini 3.8 Flash', 0.825, 0.0825, 4.125],
];

const micros = (usd: number) => Math.round(usd * 1_000_000);
const NOTE = 'OpenRouter list price, checked 16 Dec 2026 (MESH3-FX)';

export class PriceAllowlistedModels1996010000001 implements MigrationInterface {
  name = 'PriceAllowlistedModels1996010000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [provider, model, label, input, cached, output] of MODELS) {
      const created: Array<{ id: string }> = await queryRunner.query(
        `INSERT INTO "billing_models" ("provider", "model", "label", "type", "status", "notes")
         VALUES ($1, $2, $3, 'chat', 'active', $4)
         ON CONFLICT ("provider", "model") DO NOTHING
         RETURNING "id"`,
        [provider, model, label, 'A model builders may choose (MESH3-FX)'],
      );
      if (!created.length) continue;
      await queryRunner.query(
        `INSERT INTO "billing_model_prices"
           ("modelId", "version", "inputPer1MMicros", "cachedInputPer1MMicros", "outputPer1MMicros",
            "unitPriceMicros", "unit", "effectiveFrom", "note")
         VALUES ($1, 1, $2, $3, $4, NULL, NULL, '2026-03-01', $5)`,
        [created[0].id, micros(input), micros(cached), micros(output), NOTE],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Only the rows this migration made (its note); usage priced with them keeps its cost.
    await queryRunner.query(
      `DELETE FROM "billing_models" m
        WHERE "notes" = 'A model builders may choose (MESH3-FX)'
          AND NOT EXISTS (SELECT 1 FROM "billing_model_prices" p
                           WHERE p."modelId" = m."id" AND p."note" <> $1)`,
      [NOTE],
    );
  }
}
