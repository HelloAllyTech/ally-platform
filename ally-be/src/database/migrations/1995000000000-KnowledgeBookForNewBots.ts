import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Good Bots plan, phase 1 (cuts): every good bot has the knowledge book; "Knowledge book on or
 * off" is no longer a choice. A bot made from now on starts on the book, so each document it is
 * given is filed into chapters as it is read (`KbChapteringService.bookOwnerFor`).
 *
 * Existing bots are not changed here: moving one onto the book rebuilds its passages, which is the
 * job of the book migration (`POST v1/support/knowledge-book-migration/run`, with `all` and
 * `includeLive`), run by staff after this deploys. The 59 bots of 30 Nov were moved then.
 */
export class KnowledgeBookForNewBots1995000000000 implements MigrationInterface {
  name = 'KnowledgeBookForNewBots1995000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbots" ALTER COLUMN "knowledge_book" SET DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chatbots" ALTER COLUMN "knowledge_book" SET DEFAULT false`,
    );
  }
}
