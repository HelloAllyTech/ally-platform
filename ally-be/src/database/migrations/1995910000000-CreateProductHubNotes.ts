import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub notes (12-15, owner; reverses HP10's "ideas only, no notes"): Home's capture control
 * has a Note kind. A note is raw material: saved as it is, never edited (a revised thought is a
 * new note), and later read in batches by the weekly agent that generates Opportunities.
 *
 *  - `product_hub_notes`: who wrote it (`source`: a person, or later the product PM Agent, whose
 *    findings arrive as notes), the author (a person's note always has one), the words, how they
 *    came in (`input`: typed or spoken), when it was posted, and `withdrawnAt` when its author
 *    withdrew it (hidden; its words never change). The weekly Opportunity generator reads notes
 *    posted since a time, oldest first, paged by (createdAt, id); `createdAt` keeps milliseconds
 *    so a cursor read back into JavaScript matches the stored value exactly.
 *
 * Not the pre-HP10 `product_hub_ideas` rows with `kind = 'note'`: those carry an idea's state,
 * interview and editing. Additive only: one new Hub table and two indexes. No `roadmap_*` or
 * other existing table is touched. `down` drops the table.
 */
export class CreateProductHubNotes1995910000000 implements MigrationInterface {
  name = 'CreateProductHubNotes1995910000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_notes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "source" varchar(20) NOT NULL DEFAULT 'person',
        "authorUserId" integer REFERENCES "users"("id") ON DELETE CASCADE,
        "body" text NOT NULL,
        "input" varchar(10) NOT NULL DEFAULT 'typed',
        "createdAt" TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT now(),
        "withdrawnAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_product_hub_notes" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_notes_source" CHECK ("source" IN ('person', 'pm_agent')),
        CONSTRAINT "CHK_product_hub_notes_input" CHECK ("input" IN ('typed', 'spoken')),
        CONSTRAINT "CHK_product_hub_notes_person_author"
          CHECK ("source" <> 'person' OR "authorUserId" IS NOT NULL)
      )`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_product_hub_notes_author"
        ON "product_hub_notes" ("authorUserId", "createdAt")`);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_product_hub_notes_created"
        ON "product_hub_notes" ("createdAt", "id")
        WHERE "withdrawnAt" IS NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_notes"`);
  }
}
