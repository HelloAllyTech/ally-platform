import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Settings › How things get decided (12-23, owner), additive only. What has to be true is set by
 * where work comes from, not by its type:
 * - `product_hub_decision_rules`: one row per save. The manual checks (one criteria set per piece
 *   they belong to, and the order they are shown in), the notes checks (their own criteria set)
 *   and the limits on what the Hub agent may propose;
 * - `product_hub_criteria.who`: who answers a check, the person or the agent. Null on sets from
 *   before this: the three checks code named then;
 * - `product_hub_criteria_sets.forNotes`: the Hub agent's own list, never a piece's current one.
 * Version 1 is what runs today. The pieces, types and matrix stay as they are.
 */
export class CreateProductHubDecisionRules1996550000000 implements MigrationInterface {
  name = 'CreateProductHubDecisionRules1996550000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_hub_criteria" ADD COLUMN IF NOT EXISTS "who" varchar(10)
         CONSTRAINT "CHK_product_hub_criteria_who" CHECK ("who" IN ('person', 'agent'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_criteria_sets" ADD COLUMN IF NOT EXISTS "forNotes" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_decision_rules" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "version" int NOT NULL UNIQUE CHECK ("version" >= 1),
        "isCurrent" boolean NOT NULL DEFAULT false,
        "manualSets" jsonb NOT NULL,
        "manualOrder" jsonb NOT NULL,
        "notesSetId" uuid NOT NULL REFERENCES "product_hub_criteria_sets"("id") ON DELETE RESTRICT,
        "limits" jsonb NOT NULL,
        "createdBy" int,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_decision_rules_current"
         ON "product_hub_decision_rules" ("isCurrent") WHERE "isCurrent"`,
    );
    await this.seed(queryRunner);
  }

  /** Version 1: the checks Feature asks for today, and the Hub agent's copy of the case checks. */
  private async seed(queryRunner: QueryRunner): Promise<void> {
    const [existing] = await queryRunner.query(
      `SELECT 1 FROM "product_hub_decision_rules" LIMIT 1`,
    );
    if (existing) return;
    const sets: { pieceId: string; criteriaSetId: string; key: string }[] =
      await queryRunner.query(
        `SELECT p."id" AS "pieceId", s."id" AS "criteriaSetId", p."key"
           FROM "product_hub_pieces" p
           JOIN "product_hub_criteria_sets" s ON s."pieceId" = p."id" AND s."isCurrent"
          WHERE p."key" IN ('opportunity_case', 'strategy_fit', 'prd') AND p."archivedAt" IS NULL
          ORDER BY p."position", p."key"`,
      );
    const main = sets.find((s) => s.key === 'opportunity_case');
    if (!main) return;
    const order: { key: string }[] = await queryRunner.query(
      `SELECT c."key" FROM "product_hub_criteria" c
         JOIN "product_hub_criteria_sets" s ON s."id" = c."criteriaSetId"
         JOIN "product_hub_pieces" p ON p."id" = s."pieceId"
        WHERE s."id" = ANY($1::uuid[]) ORDER BY p."position", p."key", c."position", c."key"`,
      [sets.map((s) => s.criteriaSetId)],
    );
    const [notes]: { id: string }[] = await queryRunner.query(
      `INSERT INTO "product_hub_criteria_sets" ("pieceId", "version", "isCurrent", "forNotes")
       SELECT $1, MAX("version") + 1, false, true FROM "product_hub_criteria_sets" WHERE "pieceId" = $1
       RETURNING "id"`,
      [main.pieceId],
    );
    await queryRunner.query(
      `INSERT INTO "product_hub_criteria"
         ("criteriaSetId", "key", "label", "check", "answeredBy", "expertiseTagId", "evidenceRule",
          "required", "position")
       SELECT $1, "key", "label", "check", "answeredBy", "expertiseTagId", "evidenceRule",
              "required", "position"
         FROM "product_hub_criteria" WHERE "criteriaSetId" = $2`,
      [notes.id, main.criteriaSetId],
    );
    const [settings] = await queryRunner.query(
      `SELECT "hubAgent" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const agent = (settings?.hubAgent ?? {}) as Record<string, unknown>;
    await queryRunner.query(
      `INSERT INTO "product_hub_decision_rules"
         ("version", "isCurrent", "manualSets", "manualOrder", "notesSetId", "limits")
       VALUES (1, true, $1::jsonb, $2::jsonb, $3, $4::jsonb)`,
      [
        JSON.stringify(
          sets.map(({ pieceId, criteriaSetId }) => ({
            pieceId,
            criteriaSetId,
          })),
        ),
        JSON.stringify(order.map((c) => c.key)),
        notes.id,
        JSON.stringify({
          evidenceMinSignals: agent.evidenceMinSignals ?? 2,
          evidenceMinPersonNotes: agent.evidenceMinPersonNotes ?? 0,
          queueMax: agent.queueMax ?? 5,
          candidateCards: agent.candidateCards ?? true,
        }),
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_decision_rules"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_criteria_sets" DROP COLUMN IF EXISTS "forNotes"`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_hub_criteria" DROP COLUMN IF EXISTS "who"`,
    );
  }
}
