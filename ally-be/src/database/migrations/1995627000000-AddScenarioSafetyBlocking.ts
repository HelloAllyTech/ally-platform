import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roleplay Pilot publish gate, held on the server: the safety reviewer's blocking problems for a
 * roleplay. Null on every existing roleplay (none is blocked). `down` drops only what `up` added.
 */
export class AddScenarioSafetyBlocking1995627000000 implements MigrationInterface {
  name = 'AddScenarioSafetyBlocking1995627000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "scenarios" ADD COLUMN IF NOT EXISTS "safetyBlocking" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "scenarios" DROP COLUMN IF EXISTS "safetyBlocking"`,
    );
  }
}
