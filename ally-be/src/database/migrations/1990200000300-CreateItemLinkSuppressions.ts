import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pull requests a builder said are not an idea's work (Roadmap flow fixes US-35, S4-12).
 *
 * Release tracking links any pull request whose title or branch carries the idea's code, which
 * catches unrelated follow-ups too. The assigned builder (or an Owner) can now unlink one: the
 * link and its release rows are deleted, and a row here stops the next pass from linking it
 * again. Linking it by hand removes the row.
 *
 * - One row per idea, repo ("owner/name") and pull request number, like `item_linked_prs`.
 * - `createdBy`: who unlinked it.
 *
 * Additive and idempotent. FK to `roadmap_opportunities` with ON DELETE CASCADE.
 */
export class CreateItemLinkSuppressions1990200000300 implements MigrationInterface {
  name = 'CreateItemLinkSuppressions1990200000300';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "item_link_suppressions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "opportunityId" uuid NOT NULL,
        "repo" character varying(120) NOT NULL,
        "prNumber" integer NOT NULL,
        "createdBy" integer NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_item_link_suppressions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_item_link_suppressions_opportunity" FOREIGN KEY ("opportunityId")
          REFERENCES "roadmap_opportunities"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_item_link_suppressions_opp_repo_pr"
        ON "item_link_suppressions" ("opportunityId", lower("repo"), "prNumber")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "item_link_suppressions"`);
  }
}
