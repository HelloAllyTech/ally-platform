import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Daily pairs: the forced-choice way staff rank the roadmap.
 *
 * Every weekday the product-updates email shows each staff member three pairs of open ideas and
 * asks them to tap the one that matters more. This migration adds what that needs:
 *
 *  - `roadmap_pair_picks` — one row per pair shown: who, which day (the IST business date the
 *    email went out), which slot (1–3), the two ideas, and which one they tapped (null until
 *    they do). It is both the "what we sent" log and the answer. A tap on the other card changes
 *    `chosenOpportunityId`, so one pair always holds at most one pick.
 *  - `roadmap_preference_scores` — each idea's 0–100 preference score, fitted from every pick by
 *    RoadmapPairService (Bradley–Terry). Rebuilt WHOLE from `roadmap_pair_picks` on every
 *    recompute, never incremented, so it can always be thrown away and rebuilt from truth (the
 *    property the module asks of anything score-shaped, see RoadmapOpportunity).
 *  - `roadmap_rank_weights.preferenceWeight` — the picks as a sixth ranking factor. Default 3,
 *    level with votes. Every idea with no picks scores a neutral 50, so at launch every idea
 *    gains the same amount and the order does not move until picks arrive.
 */
export class CreateRoadmapPairPicks1992700000000 implements MigrationInterface {
  name = 'CreateRoadmapPairPicks1992700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "roadmap_pair_picks" (
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" integer NOT NULL,
        "dayKey" character varying(10) NOT NULL,
        "slot" smallint NOT NULL,
        "opportunityAId" uuid NOT NULL,
        "opportunityBId" uuid NOT NULL,
        "chosenOpportunityId" uuid,
        "pickedAt" TIMESTAMPTZ,
        CONSTRAINT "PK_roadmap_pair_picks_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_roadmap_pair_picks_user_day_slot" UNIQUE ("userId", "dayKey", "slot"),
        CONSTRAINT "CHK_roadmap_pair_picks_day" CHECK ("dayKey" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
        CONSTRAINT "CHK_roadmap_pair_picks_slot" CHECK ("slot" >= 1),
        CONSTRAINT "CHK_roadmap_pair_picks_distinct" CHECK ("opportunityAId" <> "opportunityBId"),
        CONSTRAINT "CHK_roadmap_pair_picks_chosen" CHECK (
          "chosenOpportunityId" IS NULL
          OR "chosenOpportunityId" = "opportunityAId"
          OR "chosenOpportunityId" = "opportunityBId"),
        CONSTRAINT "CHK_roadmap_pair_picks_picked_at" CHECK (
          ("chosenOpportunityId" IS NULL) = ("pickedAt" IS NULL))
      )
    `);
    // The fit reads every answered pair; most rows age into this set.
    await queryRunner.query(
      `CREATE INDEX "idx_roadmap_pair_picks_picked" ON "roadmap_pair_picks" ("pickedAt") WHERE "chosenOpportunityId" IS NOT NULL`,
    );
    // "Has this person seen this pair before?" when choosing tomorrow's pairs.
    await queryRunner.query(
      `CREATE INDEX "idx_roadmap_pair_picks_user" ON "roadmap_pair_picks" ("userId", "dayKey")`,
    );

    await queryRunner.query(`
      CREATE TABLE "roadmap_preference_scores" (
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "opportunityId" uuid NOT NULL,
        "score" numeric(5,2) NOT NULL,
        "comparisons" integer NOT NULL DEFAULT 0,
        "wins" integer NOT NULL DEFAULT 0,
        "computedAt" TIMESTAMPTZ NOT NULL,
        CONSTRAINT "PK_roadmap_preference_scores_opportunity" PRIMARY KEY ("opportunityId"),
        CONSTRAINT "CHK_roadmap_preference_scores_score" CHECK ("score" >= 0 AND "score" <= 100),
        CONSTRAINT "CHK_roadmap_preference_scores_counts" CHECK ("wins" >= 0 AND "wins" <= "comparisons")
      )
    `);

    await queryRunner.query(
      `ALTER TABLE "roadmap_rank_weights" ` +
        `DROP CONSTRAINT "CHK_roadmap_rank_weights_range", ` +
        `DROP CONSTRAINT "CHK_roadmap_rank_weights_nonzero"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_rank_weights" ADD COLUMN "preferenceWeight" integer NOT NULL DEFAULT 3`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_rank_weights" ` +
        `ADD CONSTRAINT "CHK_roadmap_rank_weights_range" CHECK (` +
        `"votesWeight" BETWEEN 0 AND 10 AND "votersWeight" BETWEEN 0 AND 10 AND ` +
        `"effortWeight" BETWEEN 0 AND 10 AND "goalImpactWeight" BETWEEN 0 AND 10 AND ` +
        `"starWeight" BETWEEN 0 AND 10 AND "preferenceWeight" BETWEEN 0 AND 10), ` +
        `ADD CONSTRAINT "CHK_roadmap_rank_weights_nonzero" CHECK (` +
        `"votesWeight" + "votersWeight" + "effortWeight" + "goalImpactWeight" + "starWeight" + "preferenceWeight" > 0)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "roadmap_rank_weights" ` +
        `DROP CONSTRAINT "CHK_roadmap_rank_weights_range", ` +
        `DROP CONSTRAINT "CHK_roadmap_rank_weights_nonzero"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_rank_weights" DROP COLUMN "preferenceWeight"`,
    );
    await queryRunner.query(
      `ALTER TABLE "roadmap_rank_weights" ` +
        `ADD CONSTRAINT "CHK_roadmap_rank_weights_range" CHECK (` +
        `"votesWeight" BETWEEN 0 AND 10 AND "votersWeight" BETWEEN 0 AND 10 AND ` +
        `"effortWeight" BETWEEN 0 AND 10 AND "goalImpactWeight" BETWEEN 0 AND 10 AND ` +
        `"starWeight" BETWEEN 0 AND 10), ` +
        `ADD CONSTRAINT "CHK_roadmap_rank_weights_nonzero" CHECK (` +
        `"votesWeight" + "votersWeight" + "effortWeight" + "goalImpactWeight" + "starWeight" > 0)`,
    );
    await queryRunner.query(`DROP TABLE "roadmap_preference_scores"`);
    await queryRunner.query(`DROP TABLE "roadmap_pair_picks"`);
  }
}
