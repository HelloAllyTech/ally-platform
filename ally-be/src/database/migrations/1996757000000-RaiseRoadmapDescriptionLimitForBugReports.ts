import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A bug report's stored text is composed up to ROADMAP_LIMITS.BUG_DESCRIPTION_MAX (5000), but the
 * column refused anything over 1202, the longest an idea's title and summary can be. So any long
 * bug report failed to save: a long note reported from a Decisions card, or the form with detailed
 * steps. The column now holds both; an idea's 1202 is still enforced where it is written.
 */
export class RaiseRoadmapDescriptionLimitForBugReports1996757000000 implements MigrationInterface {
  name = 'RaiseRoadmapDescriptionLimitForBugReports1996757000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP CONSTRAINT "CHK_roadmap_opps_description", ADD CONSTRAINT "CHK_roadmap_opps_description" CHECK (char_length(trim("description")) > 0 AND char_length("description") <= 5000)`,
    );
  }

  /** NOT VALID: reports longer than 1202 may exist by then, and none is cut or removed. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roadmap_opportunities" DROP CONSTRAINT "CHK_roadmap_opps_description", ADD CONSTRAINT "CHK_roadmap_opps_description" CHECK (char_length(trim("description")) > 0 AND char_length("description") <= 1202) NOT VALID`,
    );
  }
}
