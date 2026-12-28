import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Learner tours (OPP-0508): which tours each learner has seen or skipped, so
 * a tour shows once per learner across web and app.
 */
export class CreateLearnerTourViews1996730000000 implements MigrationInterface {
  name = 'CreateLearnerTourViews1996730000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "learner_tour_views" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "userId" integer NOT NULL,
        "tourKey" varchar(64) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_learner_tour_views" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_learner_tour_views_user_tour" ON "learner_tour_views" ("userId", "tourKey")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "learner_tour_views"`);
  }
}
