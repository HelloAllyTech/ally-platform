import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Drops `roadmap_user_preferences`: it held one setting, the opt-in for the weekly "Your ideas
 * this week" email, and that email is gone (the Monday job, the opt-in endpoints and their toggle).
 * Every row is an opt-in nobody can use any more, so nothing is kept. `down()` recreates the empty
 * table (as CreateRoadmapUserPreferences1983400000100 made it); it cannot bring the opt-ins back.
 */
export class DropRoadmapUserPreferences1993000000000 implements MigrationInterface {
  name = 'DropRoadmapUserPreferences1993000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "roadmap_user_preferences"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roadmap_user_preferences" (
        "userId" integer NOT NULL,
        "weeklyDigest" boolean NOT NULL DEFAULT false,
        "lastDigestAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_roadmap_user_preferences" PRIMARY KEY ("userId"),
        CONSTRAINT "FK_roadmap_user_preferences_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
  }
}
