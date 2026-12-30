import { MigrationInterface, QueryRunner } from 'typeorm';
import { CreateHandbook1991100000000 } from './1991100000000-CreateHandbook';
import { CreateHandbookGeneration1991110000000 } from './1991110000000-CreateHandbookGeneration';
import { AddHandbookJobRun1991121000000 } from './1991121000000-AddHandbookJobRun';
import { AddHandbookIncrementalUpdates1991131000000 } from './1991131000000-AddHandbookIncrementalUpdates';
import { CreateHandbookReaderSync1991132000000 } from './1991132000000-CreateHandbookReaderSync';

/**
 * Deletes the retired Handbook's data: the published book, its key points, reader feedback, what
 * signed-in readers saved and wrote, and who held the `handbook` toggle. The product owner asked
 * for all of it to go. PERMANENT: the uploaded documents were deleted once read, so the book cannot
 * be rebuilt.
 *
 * One DROP for all the tables, because two of them reference each other, and no CASCADE, so it
 * stops if anything outside the Handbook has come to depend on them.
 *
 * `down()` recreates the empty tables (and the one seeded book row) by re-running the migrations
 * that made them. It cannot bring any content or toggle holder back.
 */
export class DropHandbook1996755000000 implements MigrationInterface {
  name = 'DropHandbook1996755000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS
        "handbook_reader_notes",
        "handbook_reader_bookmarks",
        "handbook_reader_progress",
        "handbook_reader_state",
        "handbook_feedback",
        "handbook_slug_redirects",
        "handbook_version_nodes",
        "handbook_versions",
        "handbook_chapter_versions",
        "handbook_node_notes",
        "handbook_nodes",
        "handbook_jobs",
        "handbook_runs",
        "handbook_notes",
        "handbook_sources",
        "handbooks"
    `);
    await queryRunner.query(
      `DELETE FROM "admin_feature_toggles" WHERE "featureKey" = 'handbook'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await new CreateHandbook1991100000000().up(queryRunner);
    await new CreateHandbookGeneration1991110000000().up(queryRunner);
    await new AddHandbookJobRun1991121000000().up(queryRunner);
    await new AddHandbookIncrementalUpdates1991131000000().up(queryRunner);
    await new CreateHandbookReaderSync1991132000000().up(queryRunner);
  }
}
