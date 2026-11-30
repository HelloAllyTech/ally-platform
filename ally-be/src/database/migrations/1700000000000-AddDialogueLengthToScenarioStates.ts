import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDialogueLengthToScenarioStates1700000000000 implements MigrationInterface {
  name = 'AddDialogueLengthToScenarioStates1700000000000';

  // Guarded to non-empty arrays: some rows hold a scalar `states` (the
  // v1.139.2 release failed here with "cannot extract elements from a
  // scalar"), and an empty array makes jsonb_agg return NULL, which
  // jsonb_set would write over the whole `metadata` column.
  //
  // Its timestamp sorts it before the migration that creates `scenarios`, so on an empty database
  // there is nothing to update yet (UX2: a fresh database must build from migrations). Skipping
  // is safe: `scenarios` is created later with no rows.
  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('scenarios'))) return;
    await queryRunner.query(`
      UPDATE scenarios
      SET
        metadata = jsonb_set(
          metadata,
          '{states}',
          (
            SELECT
              jsonb_agg(
                state || '{"dialogueLength": null}'::jsonb
              )
            FROM
              jsonb_array_elements(metadata -> 'states') AS state
          )
        )
      WHERE
        jsonb_typeof(metadata -> 'states') = 'array'
        AND metadata -> 'states' <> '[]'::jsonb;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('scenarios'))) return;
    await queryRunner.query(`
      UPDATE scenarios
      SET
        metadata = jsonb_set(
          metadata,
          '{states}',
          (
            SELECT
              jsonb_agg(
                state - 'dialogueLength'
              )
            FROM
              jsonb_array_elements(metadata -> 'states') AS state
          )
        )
      WHERE
        jsonb_typeof(metadata -> 'states') = 'array'
        AND metadata -> 'states' <> '[]'::jsonb;
    `);
  }
}
