import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The first release of the integrity review called a rules endpoint the voice service did
 * not yet serve, so sessions gave up as "not checked". Put every review that failed back in
 * the queue; reviews that succeeded (no error) are left alone.
 */
export class RequeueFailedIntegrityReviews1996490000000 implements MigrationInterface {
  name = 'RequeueFailedIntegrityReviews1996490000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "scenario_session_integrity_reviews"
         SET "status" = 'pending', "flag" = NULL, "attempts" = 0, "error" = NULL,
             "updatedAt" = now()
       WHERE "error" IS NOT NULL
    `);
  }

  public async down(): Promise<void> {
    // Data repair only: nothing to restore.
  }
}
