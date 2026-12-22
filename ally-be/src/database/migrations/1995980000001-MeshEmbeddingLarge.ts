import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MESH3 (decision 6): a bot's knowledge may be read with OpenAI's text-embedding-3-large. Costs
 * bills every call by model, so the model needs its row and list price beside 3-small's (CR1's
 * catalogue): $0.13 per 1M input tokens, OpenAI's list price checked 16 Dec 2026. Nothing is
 * changed if the row is already there (an admin may have added it by hand in Costs).
 */
export class MeshEmbeddingLarge1995980000001 implements MigrationInterface {
  name = 'MeshEmbeddingLarge1995980000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const [row]: Array<{ id: string }> = await queryRunner.query(
      `INSERT INTO "billing_models" ("provider", "model", "label", "type", "status", "notes")
       VALUES ('openai', 'text-embedding-3-large', 'Embedding 3 large', 'embedding', 'active',
               'Knowledge read with 3-large (MESH3), per bot')
       ON CONFLICT ("provider", "model") DO NOTHING
       RETURNING "id"`,
    );
    if (!row) return;
    await queryRunner.query(
      `INSERT INTO "billing_model_prices"
         ("modelId", "version", "inputPer1MMicros", "cachedInputPer1MMicros", "outputPer1MMicros",
          "unitPriceMicros", "unit", "effectiveFrom", "note")
       VALUES ($1, 1, 130000, NULL, 0, NULL, NULL, '2026-12-16',
               'MESH3: OpenAI list price checked 16 Dec 2026')`,
      [row.id],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "billing_models"
        WHERE "provider" = 'openai' AND "model" = 'text-embedding-3-large'
          AND "notes" = 'Knowledge read with 3-large (MESH3), per bot'`,
    );
  }
}
