import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Voting tab: the daily pairs, on demand.
 *
 * Roadmap → Voting shows one pair at a time to everyone who can vote, always. It starts from the
 * pairs the product-updates email carries that day, then makes more as they are answered. That
 * needs two things the email alone did not:
 *
 *  - `skippedAt` — "I can't choose": the person passed on this pair. A skipped pair counts for
 *    nothing in the scores (only picks do), is never offered again that day, and is not shown to
 *    the same person again while unseen pairs remain. Picking later (from the email, say) clears
 *    it; a pair is never both skipped and picked (CHECK).
 *  - `origin` — which pairs belong to the email. `email` is the daily three (slots 1–3, the only
 *    ones the email lists and counts); `voting` pairs are made when the tab asks for one past
 *    those. Existing rows are all `email`.
 */
export class RoadmapPairVoting1992900000000 implements MigrationInterface {
  name = 'RoadmapPairVoting1992900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "roadmap_pair_picks"
        ADD COLUMN "skippedAt" TIMESTAMPTZ,
        ADD COLUMN "origin" character varying(10) NOT NULL DEFAULT 'email',
        ADD CONSTRAINT "CHK_roadmap_pair_picks_origin" CHECK ("origin" IN ('email', 'voting')),
        ADD CONSTRAINT "CHK_roadmap_pair_picks_skipped" CHECK (
          "skippedAt" IS NULL OR "chosenOpportunityId" IS NULL)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Voting-made pairs have no place in the email-only shape, so they go with the column.
    await queryRunner.query(
      `DELETE FROM "roadmap_pair_picks" WHERE "origin" = 'voting'`,
    );
    await queryRunner.query(`
      ALTER TABLE "roadmap_pair_picks"
        DROP CONSTRAINT "CHK_roadmap_pair_picks_skipped",
        DROP CONSTRAINT "CHK_roadmap_pair_picks_origin",
        DROP COLUMN "origin",
        DROP COLUMN "skippedAt"
    `);
  }
}
