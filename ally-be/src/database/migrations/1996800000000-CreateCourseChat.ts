import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Chat courses: a course taken as a conversation. One thread per learner and
 * course (where in the current item the chat had got to) and the questions
 * the learner asked with Ally's answers. Progress stays in the course's own
 * tables. The `course_chat` settings row is seeded OFF with no organisations.
 */
export class CreateCourseChat1996800000000 implements MigrationInterface {
  name = 'CreateCourseChat1996800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "course_chat_threads" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "userId" integer NOT NULL,
        "tenantId" uuid NOT NULL,
        "trackId" uuid NOT NULL,
        "place" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_course_chat_threads" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_course_chat_threads_learner_course" ON "course_chat_threads" ("userId", "tenantId", "trackId")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "course_chat_messages" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "threadId" uuid NOT NULL,
        "trackItemId" uuid NOT NULL,
        "role" varchar(8) NOT NULL,
        "text" text NOT NULL,
        "step" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_course_chat_messages" PRIMARY KEY ("id"),
        CONSTRAINT "FK_course_chat_messages_thread" FOREIGN KEY ("threadId")
          REFERENCES "course_chat_threads" ("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_course_chat_messages_role" CHECK ("role" IN ('learner', 'ally'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_course_chat_messages_thread" ON "course_chat_messages" ("threadId", "createdAt")`,
    );
    await queryRunner.query(
      `INSERT INTO "global_settings" ("name", "value", "createdBy", "updatedBy")
       SELECT 'course_chat', '{"enabled": false, "organisations": []}'::jsonb, 0, 0
       WHERE NOT EXISTS (SELECT 1 FROM "global_settings" WHERE "name" = 'course_chat')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "global_settings" WHERE "name" = 'course_chat'`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "course_chat_messages"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "course_chat_threads"`);
  }
}
