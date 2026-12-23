import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agents v2 AF3-L (live-bot updates), additive only:
 * - `chatbot_releases`: each publish of a live bot as an immutable numbered release (1, 2, …):
 *   the live columns as they were applied, the documents' ids and hashes, and the behaviour diff
 *   it passed. A roll back is a new release (`rollsBackTo`), never an edit; a trigger refuses
 *   any UPDATE.
 * - `chatbot_behaviour_diffs`: one diff of the working copy against the live release (golden
 *   conversations, safety probes, masked recent topics), priced to Ally and capped per builder.
 * - `chatbot_conversations.release_number`: the release a conversation started on, so it finishes
 *   on it. Null for conversations from before releases (they keep reading the live row).
 */
export class CreateChatbotReleases1996580000000 implements MigrationInterface {
  name = 'CreateChatbotReleases1996580000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chatbot_behaviour_diffs" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "chatbotId" uuid NOT NULL REFERENCES "chatbots"("id") ON DELETE CASCADE,
        "draftVersion" int NOT NULL,
        "baseRelease" int,
        "status" varchar(12) NOT NULL DEFAULT 'running' CONSTRAINT "CHK_chatbot_behaviour_diffs_status"
          CHECK ("status" IN ('running', 'done', 'failed')),
        "safetyRegressed" boolean,
        "result" jsonb,
        "costMicros" bigint NOT NULL DEFAULT 0,
        "userId" int NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "finishedAt" timestamptz
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_chatbot_behaviour_diffs_bot"
         ON "chatbot_behaviour_diffs" ("chatbotId", "createdAt" DESC)`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chatbot_releases" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "chatbotId" uuid NOT NULL REFERENCES "chatbots"("id") ON DELETE CASCADE,
        "number" int NOT NULL CHECK ("number" >= 1),
        "config" jsonb NOT NULL,
        "documents" jsonb NOT NULL DEFAULT '[]',
        "contentHash" varchar(64) NOT NULL,
        "diffId" uuid REFERENCES "chatbot_behaviour_diffs"("id") ON DELETE SET NULL,
        "rollsBackTo" int,
        "publishedBy" int,
        "publishedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_chatbot_releases_number" UNIQUE ("chatbotId", "number")
      )`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION chatbot_releases_immutable() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'chatbot_releases are immutable: publish a new release instead';
      END $$ LANGUAGE plpgsql`);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "trg_chatbot_releases_immutable" ON "chatbot_releases"`,
    );
    await queryRunner.query(
      `CREATE TRIGGER "trg_chatbot_releases_immutable" BEFORE UPDATE ON "chatbot_releases"
         FOR EACH ROW EXECUTE FUNCTION chatbot_releases_immutable()`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbot_conversations" ADD COLUMN IF NOT EXISTS "release_number" int`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbot_conversations" DROP COLUMN IF EXISTS "release_number"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_releases"`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS chatbot_releases_immutable()`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_behaviour_diffs"`);
  }
}
