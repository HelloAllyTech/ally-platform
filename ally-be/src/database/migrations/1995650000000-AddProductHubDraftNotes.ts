import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub revamp R6: notes in a draft PRD's margin. Someone selects text in an idea's draft and
 * either asks the Hub about it (`kind = 'hub'`: the question, then the Hub's answer) or comments
 * for people (`kind = 'comment'`, which the Hub never answers). A reply is a row whose `parentId`
 * names the note it answers. A thread is resolved on its first note.
 *
 * Additive only: one new Hub table. No data changes, and no old Roadmap table is touched. `down`
 * drops the table.
 */
export class AddProductHubDraftNotes1995650000000 implements MigrationInterface {
  name = 'AddProductHubDraftNotes1995650000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_draft_notes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        "parentId" uuid REFERENCES "product_hub_draft_notes"("id") ON DELETE CASCADE,
        "pieceId" uuid,
        "quote" varchar(1000),
        "kind" varchar(10) NOT NULL,
        "userId" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "body" varchar(4000) NOT NULL,
        "hubStatus" varchar(10),
        "hubAnswer" varchar(4000),
        "hubCitations" jsonb,
        "hubRunId" uuid,
        "resolvedAt" TIMESTAMP WITH TIME ZONE,
        "resolvedBy" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_draft_notes" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_draft_notes_kind" CHECK ("kind" IN ('hub', 'comment')),
        CONSTRAINT "CHK_product_hub_draft_notes_hub_status"
          CHECK ("hubStatus" IS NULL OR "hubStatus" IN ('working', 'answered', 'failed'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_draft_notes_idea" ON "product_hub_draft_notes" ("ideaId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_draft_notes"`);
  }
}
