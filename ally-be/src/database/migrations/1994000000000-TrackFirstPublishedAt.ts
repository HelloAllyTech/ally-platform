import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `tracks.firstPublishedAt`: when a course first went live (DRAFT/ARCHIVED → ACTIVE), stamped by
 * TrackService.updateTrack, the one path every publish takes (the editor and Course Copilot's
 * publish_course). Never cleared: an archive and re-publish keeps the first date.
 *
 * Course Copilot's success metrics read it for time-to-publish; before this, a course published
 * from the editor left no time anywhere. Backfilled only where a time is known: the Copilot
 * publish record (`course_copilot_sessions.metadata.coursePilot.publish.at`). Older live courses
 * stay NULL rather than guess.
 */
export class TrackFirstPublishedAt1994000000000 implements MigrationInterface {
  name = 'TrackFirstPublishedAt1994000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tracks" ADD COLUMN IF NOT EXISTS "firstPublishedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(`
      UPDATE "tracks" t
         SET "firstPublishedAt" = p.at
        FROM (
          SELECT s."trackId", min((s.metadata->'coursePilot'->'publish'->>'at')::timestamptz) AS at
            FROM course_copilot_sessions s
           WHERE s."trackId" IS NOT NULL
             AND s.metadata->'coursePilot'->'publish'->>'published' = 'true'
             AND s.metadata->'coursePilot'->'publish'->>'at' IS NOT NULL
           GROUP BY s."trackId"
        ) p
       WHERE t.id = p."trackId" AND t.status = 'ACTIVE' AND t."firstPublishedAt" IS NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tracks" DROP COLUMN IF EXISTS "firstPublishedAt"`,
    );
  }
}
