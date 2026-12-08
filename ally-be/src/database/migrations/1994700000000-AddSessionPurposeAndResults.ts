import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Chunk SS1 (guided single sessions). Every change only widens what is allowed or adds a table, so
 * no existing assistant changes:
 *
 * - `chatbots.purpose` may also be `session`, the fifth purpose (accepted only with
 *   `ASSISTANT_SESSIONS_ENABLED` on).
 * - `wa_outbound_sends.purpose` may also be `check_in`, the one message a person asked for at the
 *   end of a session (S10, behind `ASSISTANT_SESSION_CHECKIN_ENABLED`).
 * - `chatbot_session_results`: anonymous counts per assistant, session, day, metric and bucket
 *   (S9, behind `ASSISTANT_SESSION_RESULTS_ENABLED`). It holds no conversation, contact or message
 *   id, so no count can be traced to a person.
 */
export class AddSessionPurposeAndResults1994700000000 implements MigrationInterface {
  name = 'AddSessionPurposeAndResults1994700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP CONSTRAINT IF EXISTS "CHK_chatbots_purpose"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD CONSTRAINT "CHK_chatbots_purpose" CHECK ("purpose" IS NULL OR "purpose" IN ('answer', 'enquiries', 'training', 'guide', 'custom', 'session'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "wa_outbound_sends" DROP CONSTRAINT IF EXISTS "chk_wa_outbound_sends_purpose"`,
    );
    await queryRunner.query(
      `ALTER TABLE "wa_outbound_sends" ADD CONSTRAINT "chk_wa_outbound_sends_purpose" CHECK (purpose IN ('reminder', 'confirmation', 'follow_up', 'campaign', 'check_in'))`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "chatbot_session_results" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "session_key" character varying(64) NOT NULL,
        "day" date NOT NULL,
        "metric" character varying(24) NOT NULL,
        "bucket" character varying(64) NOT NULL DEFAULT '',
        "count" integer NOT NULL DEFAULT 0,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chatbot_session_results" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_chatbot_session_results_cell" UNIQUE ("chatbot_id", "session_key", "day", "metric", "bucket"),
        CONSTRAINT "CHK_chatbot_session_results_metric" CHECK ("metric" IN ('started', 'reached', 'finished', 'stopped', 'rating_before', 'rating_after', 'rating_change', 'asked_help')),
        CONSTRAINT "FK_chatbot_session_results_chatbot" FOREIGN KEY ("chatbot_id") REFERENCES "chatbots"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_chatbot_session_results_chatbot_day" ON "chatbot_session_results" ("chatbot_id", "day")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "chatbot_session_results"`);
    await queryRunner.query(
      `ALTER TABLE "wa_outbound_sends" DROP CONSTRAINT IF EXISTS "chk_wa_outbound_sends_purpose"`,
    );
    await queryRunner.query(
      `ALTER TABLE "wa_outbound_sends" ADD CONSTRAINT "chk_wa_outbound_sends_purpose" CHECK (purpose IN ('reminder', 'confirmation', 'follow_up', 'campaign'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" DROP CONSTRAINT IF EXISTS "CHK_chatbots_purpose"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chatbots" ADD CONSTRAINT "CHK_chatbots_purpose" CHECK ("purpose" IS NULL OR "purpose" IN ('answer', 'enquiries', 'training', 'guide', 'custom'))`,
    );
  }
}
