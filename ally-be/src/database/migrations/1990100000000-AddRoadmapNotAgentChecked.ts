import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roadmap flow fixes, US-05: an Owner can submit a draft without the idea agent's check when the
 * agent is down. The idea then carries a visible "not agent-checked" flag into review.
 *
 * Additive and idempotent: one boolean, default false, so every existing idea reads as checked
 * exactly as before. Nothing is backfilled.
 */
export class AddRoadmapNotAgentChecked1990100000000 implements MigrationInterface {
  name = 'AddRoadmapNotAgentChecked1990100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities"
         ADD COLUMN IF NOT EXISTS "notAgentChecked" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP COLUMN IF EXISTS "notAgentChecked"`,
    );
  }
}
