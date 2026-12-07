import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MM1: the assistant's media library ("What it can send") and a record of each file it sent.
 *
 * `chatbot_media`: one row per photo, video, recording or PDF. The owner edits the draft columns;
 * `live` is the copy people see, written by Publish changes (or at once while the assistant isn't
 * live). `removed_at` is a removal waiting for Publish. Files are private, in the audio bucket under
 * `assistant-media/<chatbot>/<id>/`.
 *
 * `chatbot_media_sends`: each time a file went with a reply (never Try it). It answers "already
 * sent in this conversation", and `fitted = false` rows are the owner's "may not have fitted" note.
 * Hand-written SQL.
 */
export class CreateChatbotMedia1994561234000 implements MigrationInterface {
  name = 'CreateChatbotMedia1994561234000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "chatbot_media" (
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "tenant_id" uuid,
        "kind" character varying(16) NOT NULL,
        "title" character varying(80) NOT NULL,
        "send_when" character varying(160) NOT NULL DEFAULT '',
        "caption" character varying(1024),
        "alt_text" character varying(250),
        "languages" text[] NOT NULL DEFAULT '{}',
        "active" boolean NOT NULL DEFAULT true,
        "live" jsonb,
        "removed_at" TIMESTAMP WITH TIME ZONE,
        "mismatch_since" TIMESTAMP WITH TIME ZONE,
        "bucket" character varying(100) NOT NULL,
        "keys" jsonb NOT NULL,
        "mime_type" character varying(64) NOT NULL,
        "size_bytes" bigint NOT NULL,
        "main_bytes" bigint NOT NULL,
        "duration_sec" real,
        "width" integer,
        "height" integer,
        "sha256" character varying(64) NOT NULL,
        "file_name" character varying(200) NOT NULL DEFAULT '',
        "source_document_id" uuid,
        "created_by" integer,
        CONSTRAINT "PK_chatbot_media_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_chatbot_media_kind" CHECK ("kind" IN ('image', 'video', 'audio', 'document')),
        CONSTRAINT "FK_chatbot_media_chatbot" FOREIGN KEY ("chatbot_id") REFERENCES "chatbots"("id") ON DELETE CASCADE
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_chatbot_media_chatbot" ON "chatbot_media" ("chatbot_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_chatbot_media_file" ON "chatbot_media" ("chatbot_id", "sha256")`,
    );
    await queryRunner.query(
      `CREATE TABLE "chatbot_media_sends" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chatbot_id" uuid NOT NULL,
        "media_id" uuid NOT NULL,
        "conversation_id" character varying(80) NOT NULL,
        "run_id" character varying(80),
        "channel" character varying(16) NOT NULL,
        "fitted" boolean NOT NULL DEFAULT true,
        "question" character varying(500),
        "reply" character varying(1000),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chatbot_media_sends_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_chatbot_media_sends_channel" CHECK ("channel" IN ('page', 'whatsapp')),
        CONSTRAINT "FK_chatbot_media_sends_media" FOREIGN KEY ("media_id") REFERENCES "chatbot_media"("id") ON DELETE CASCADE
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_chatbot_media_sends_conversation" ON "chatbot_media_sends" ("conversation_id", "media_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_chatbot_media_sends_unfitted" ON "chatbot_media_sends" ("media_id", "created_at") WHERE "fitted" = false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "chatbot_media_sends"`);
    await queryRunner.query(`DROP TABLE "chatbot_media"`);
  }
}
