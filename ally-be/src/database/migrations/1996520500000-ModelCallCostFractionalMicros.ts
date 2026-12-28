import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FX21 TA-29: `model_calls.cost_micros` keeps fractions of a micro-dollar, as `usage_events` does
 * (numeric(20,3)). An embedding of a short search costs a fraction of a micro (8 tokens of
 * text-embedding-3-small = 0.16 micros), so a bigint rounded it to 0: rows with tokens but $0.
 * Widening only: every existing whole number stays the same value, and readers that sum, cast
 * or average the column read it as before. Down rounds back to whole micros.
 */
export class ModelCallCostFractionalMicros1996520500000 implements MigrationInterface {
  name = 'ModelCallCostFractionalMicros1996520500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "model_calls" ALTER COLUMN "cost_micros" TYPE numeric(20,3) USING "cost_micros"::numeric(20,3)`,
    );
    // Rows already written as 0 with tokens whose ledger row kept the fraction take it back.
    await queryRunner.query(
      `UPDATE "model_calls" m SET "cost_micros" = e."costMicros"
         FROM "usage_events" e
        WHERE e."modelCallId" = m.id AND m."cost_source" = 'ledger'
          AND m."cost_micros" = 0 AND e."costMicros" > 0`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "model_calls" ALTER COLUMN "cost_micros" TYPE bigint USING round("cost_micros")::bigint`,
    );
  }
}
