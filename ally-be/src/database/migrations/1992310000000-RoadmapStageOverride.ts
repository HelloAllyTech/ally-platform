import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roadmap: a person can set an idea's stage by hand from its card. `stageOverride` holds the stage
 * they chose (drafted | planning | planned | building | released | not_pursuing) and wins over the
 * stage worked out from the idea's facts; NULL means "Auto", the worked-out stage, which is every
 * existing row. `stageOverrideBy` / `stageOverrideAt` say who set it and when. All nullable, so
 * nothing changes for an existing idea until someone picks a stage.
 */
export class RoadmapStageOverride1992310000000 implements MigrationInterface {
  name = 'RoadmapStageOverride1992310000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" ADD COLUMN IF NOT EXISTS "stageOverride" varchar(20)`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" ADD COLUMN IF NOT EXISTS "stageOverrideBy" int`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" ADD COLUMN IF NOT EXISTS "stageOverrideAt" timestamptz`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP COLUMN IF EXISTS "stageOverrideAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP COLUMN IF EXISTS "stageOverrideBy"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP COLUMN IF EXISTS "stageOverride"`,
    );
  }
}
