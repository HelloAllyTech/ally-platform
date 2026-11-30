import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Assistant book, plan phase P7: `kb_book_migrations`, one row per assistant moved onto the
 * knowledge book by the one-off staff job (story X1, at Ally's cost). It holds the job's plan and
 * progress (each document's old and staged versions, the chapters it created) so the job resumes
 * after a restart and can be rolled back. Additive and idempotent; cascades with the chatbot.
 */
export class CreateKbBookMigrations1990750000000 implements MigrationInterface {
  name = 'CreateKbBookMigrations1990750000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "kb_book_migrations" (
        "chatbot_id" uuid NOT NULL,
        "state" character varying(16) NOT NULL DEFAULT 'queued',
        "documents" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "chapter_ids" uuid[] NOT NULL DEFAULT '{}',
        "sizing" jsonb NULL,
        "skipped" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "notes_seeded" integer NOT NULL DEFAULT 0,
        "error" text NULL,
        "started_by" integer NULL,
        "started_at" timestamptz NULL,
        "heartbeat_at" timestamptz NULL,
        "migrated_at" timestamptz NULL,
        "rolled_back_at" timestamptz NULL,
        "rolled_back_by" integer NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_kb_book_migrations" PRIMARY KEY ("chatbot_id"),
        CONSTRAINT "CHK_kb_book_migrations_state"
          CHECK ("state" IN ('queued', 'running', 'migrated', 'failed', 'rolled_back')),
        CONSTRAINT "FK_kb_book_migrations_chatbot" FOREIGN KEY ("chatbot_id")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "kb_book_migrations"`);
  }
}
