import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Chat courses: what a saved message was, beyond a typed question and its
 * answer. NULL is a typed question (every row so far). The other kinds are
 * Ally's small activities around a reading: `simpler`, `example`,
 * `think_first`, `check_in` and `check_answer`.
 */
export class AddCourseChatMessageKind1996800100000 implements MigrationInterface {
  name = 'AddCourseChatMessageKind1996800100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "course_chat_messages" ADD COLUMN IF NOT EXISTS "kind" varchar(16)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "course_chat_messages" DROP COLUMN IF EXISTS "kind"`,
    );
  }
}
