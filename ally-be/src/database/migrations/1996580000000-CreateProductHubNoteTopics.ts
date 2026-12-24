import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * What happened to a note (12-24, owner), additive only. A Hub agent run groups notes into topics
 * and kept only the counts, so a note's page could not say what became of it. One row per note and
 * topic per run: the topic's name, what came of it, and what the evidence bar still asked for.
 * Written with the run's result; runs before this have none.
 */
export class CreateProductHubNoteTopics1996580000000 implements MigrationInterface {
  name = 'CreateProductHubNoteTopics1996580000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_note_topics" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "runId" uuid NOT NULL REFERENCES "product_hub_generation_runs"("id") ON DELETE CASCADE,
        "noteId" uuid NOT NULL REFERENCES "product_hub_notes"("id") ON DELETE CASCADE,
        "themeKey" varchar(120) NOT NULL,
        "title" varchar(200) NOT NULL,
        "outcome" varchar(12) NOT NULL
          CONSTRAINT "CHK_product_hub_note_topics_outcome"
          CHECK ("outcome" IN ('evidence', 'bug', 'proposed', 'other')),
        "needNotes" int NOT NULL DEFAULT 0,
        "needSignals" int NOT NULL DEFAULT 0,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_product_hub_note_topics" UNIQUE ("runId", "themeKey", "noteId")
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_note_topics_note"
         ON "product_hub_note_topics" ("noteId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_note_topics"`);
  }
}
