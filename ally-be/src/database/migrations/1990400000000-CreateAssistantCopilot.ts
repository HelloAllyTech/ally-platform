import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The assistant copilot (assistant book plan, P4): one saved copilot thread per assistant, shared
 * by its Authors and Editors, with the decision notes it keeps, time-limited support access an
 * Author grants Ally staff, each member's private last visit, and one change-event store that the
 * settings and knowledge changes share (the toast and the History read from it).
 *
 * - `assistant_copilot_sessions`: unique per chatbot (a team shares one thread). Holds the
 *   message counter, the stored catch-up summary and what it was built from, and the Author's
 *   lock on cost-affecting settings.
 * - `assistant_copilot_messages`: the transcript, append-only except for the streaming row and a
 *   deletion by an Author, which blanks the text and keeps the row so the seq stays gapless. The
 *   writer's name is copied in, so it survives their leaving the team.
 * - `assistant_copilot_decision_notes`, `assistant_copilot_access_grants`,
 *   `assistant_copilot_visits`: as named.
 * - `assistant_change_events`: every change to an assistant's settings or knowledge, with before,
 *   after and the inverse. The draft's own history keeps only its latest 200 entries; this keeps
 *   them all, pruned by the retention rule in `assistant-copilot.constants.ts`.
 *
 * Everything cascades with the chatbot, so permanently deleting an assistant deletes its thread,
 * notes and history (story C1).
 */
export class CreateAssistantCopilot1990400000000 implements MigrationInterface {
  name = 'CreateAssistantCopilot1990400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "assistant_copilot_sessions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "chatbotId" uuid NOT NULL,
        "lastMessageSeq" integer NOT NULL DEFAULT 0,
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "catchUpText" text,
        "catchUpBasis" varchar(64),
        "catchUpAt" timestamptz,
        "costLocked" boolean NOT NULL DEFAULT false,
        "createdBy" integer,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_assistant_copilot_sessions" PRIMARY KEY ("id"),
        CONSTRAINT "uq_assistant_copilot_sessions_chatbot" UNIQUE ("chatbotId"),
        CONSTRAINT "fk_assistant_copilot_sessions_chatbot" FOREIGN KEY ("chatbotId")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE "assistant_copilot_messages" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "sessionId" uuid NOT NULL,
        "seq" integer NOT NULL,
        "role" varchar(16) NOT NULL,
        "content" text,
        "toolCalls" jsonb,
        "toolResults" jsonb,
        "metadata" jsonb,
        "createdBy" integer,
        "authorName" varchar(200),
        "deletedAt" timestamptz,
        "deletedBy" integer,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_assistant_copilot_messages" PRIMARY KEY ("id"),
        CONSTRAINT "chk_assistant_copilot_messages_role" CHECK ("role" IN ('user', 'assistant')),
        CONSTRAINT "fk_assistant_copilot_messages_session" FOREIGN KEY ("sessionId")
          REFERENCES "assistant_copilot_sessions"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "idx_assistant_copilot_messages_session_seq"
         ON "assistant_copilot_messages" ("sessionId", "seq")`,
    );

    await queryRunner.query(`
      CREATE TABLE "assistant_copilot_decision_notes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "chatbotId" uuid NOT NULL,
        "text" text NOT NULL,
        "reason" text,
        "source" varchar(16) NOT NULL DEFAULT 'copilot',
        "createdBy" integer,
        "updatedBy" integer,
        "deletedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_assistant_copilot_decision_notes" PRIMARY KEY ("id"),
        CONSTRAINT "chk_assistant_copilot_decision_notes_source"
          CHECK ("source" IN ('copilot', 'person', 'seed')),
        CONSTRAINT "fk_assistant_copilot_decision_notes_chatbot" FOREIGN KEY ("chatbotId")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "idx_assistant_copilot_decision_notes_chatbot"
         ON "assistant_copilot_decision_notes" ("chatbotId") WHERE "deletedAt" IS NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "assistant_copilot_access_grants" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "chatbotId" uuid NOT NULL,
        "staffUserId" integer NOT NULL,
        "grantedBy" integer NOT NULL,
        "reason" text NOT NULL,
        "expiresAt" timestamptz NOT NULL,
        "revokedAt" timestamptz,
        "revokedBy" integer,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_assistant_copilot_access_grants" PRIMARY KEY ("id"),
        CONSTRAINT "chk_assistant_copilot_access_grants_window" CHECK ("expiresAt" > "createdAt"),
        CONSTRAINT "fk_assistant_copilot_access_grants_chatbot" FOREIGN KEY ("chatbotId")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "idx_assistant_copilot_access_grants_lookup"
         ON "assistant_copilot_access_grants" ("chatbotId", "staffUserId")`,
    );

    await queryRunner.query(`
      CREATE TABLE "assistant_copilot_visits" (
        "chatbotId" uuid NOT NULL,
        "userId" integer NOT NULL,
        "lastVisitAt" timestamptz NOT NULL DEFAULT now(),
        "previousVisitAt" timestamptz,
        CONSTRAINT "pk_assistant_copilot_visits" PRIMARY KEY ("chatbotId", "userId"),
        CONSTRAINT "fk_assistant_copilot_visits_chatbot" FOREIGN KEY ("chatbotId")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE "assistant_change_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "chatbotId" uuid NOT NULL,
        "at" timestamptz NOT NULL DEFAULT now(),
        "area" varchar(16) NOT NULL,
        "origin" varchar(16) NOT NULL,
        "actor" varchar(16) NOT NULL,
        "userId" integer,
        "field" varchar(80),
        "label" varchar(200),
        "before" jsonb,
        "after" jsonb,
        "summary" text NOT NULL,
        "reason" text,
        "costNote" text,
        "state" varchar(16) NOT NULL DEFAULT 'live',
        "operationId" uuid,
        "undoes" uuid,
        "undoneBy" uuid,
        "copilotMessageId" uuid,
        "detail" jsonb,
        CONSTRAINT "pk_assistant_change_events" PRIMARY KEY ("id"),
        CONSTRAINT "chk_assistant_change_events_area"
          CHECK ("area" IN ('setting', 'knowledge', 'activity', 'access')),
        CONSTRAINT "chk_assistant_change_events_origin"
          CHECK ("origin" IN ('form', 'copilot', 'upload', 'system')),
        CONSTRAINT "chk_assistant_change_events_actor"
          CHECK ("actor" IN ('person', 'copilot', 'system')),
        CONSTRAINT "chk_assistant_change_events_state"
          CHECK ("state" IN ('live', 'waiting', 'discarded', 'applied')),
        CONSTRAINT "fk_assistant_change_events_chatbot" FOREIGN KEY ("chatbotId")
          REFERENCES "chatbots"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "idx_assistant_change_events_chatbot_at"
         ON "assistant_change_events" ("chatbotId", "at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_assistant_change_events_field"
         ON "assistant_change_events" ("chatbotId", "field", "at" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "assistant_change_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "assistant_copilot_visits"`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "assistant_copilot_access_grants"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "assistant_copilot_decision_notes"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "assistant_copilot_messages"`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "assistant_copilot_sessions"`,
    );
  }
}
