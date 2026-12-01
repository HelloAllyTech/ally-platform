import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Handbook P4, incremental updates (plans/book-ai §7.3, §7.4):
 *
 * - `handbook_chapter_versions.write_kind`: how a chapter version came to be. `write` = written in
 *   full from all its key points, `revise` = the previous text revised with only the added/removed
 *   key points, `retitle` = the previous text under a new title (no model), `restore` = copied by a
 *   restore. Counting `revise` rows since the last `write` is what triggers a compaction (a clean
 *   full rewrite every few revisions).
 * - `handbook_nodes.merged_into_id`: a node tombstoned by a merge points at the node that took its
 *   key points, so its old path redirects there ("merged") instead of to its parent ("removed").
 *
 * Additive and idempotent. Ids and short codes only: no text of any kind.
 */
export class AddHandbookIncrementalUpdates1991131000000 implements MigrationInterface {
  name = 'AddHandbookIncrementalUpdates1991131000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "handbook_chapter_versions"
        ADD COLUMN IF NOT EXISTS "write_kind" character varying(8) NOT NULL DEFAULT 'write'
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_chapter_versions"
        DROP CONSTRAINT IF EXISTS "CHK_handbook_chapter_versions_write_kind"
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_chapter_versions"
        ADD CONSTRAINT "CHK_handbook_chapter_versions_write_kind"
        CHECK ("write_kind" IN ('write', 'revise', 'retitle', 'restore'))
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_nodes" ADD COLUMN IF NOT EXISTS "merged_into_id" uuid NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_nodes" DROP CONSTRAINT IF EXISTS "FK_handbook_nodes_merged_into"
    `);
    await queryRunner.query(`
      ALTER TABLE "handbook_nodes"
        ADD CONSTRAINT "FK_handbook_nodes_merged_into" FOREIGN KEY ("merged_into_id")
        REFERENCES "handbook_nodes"("id") ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "handbook_nodes" DROP CONSTRAINT IF EXISTS "FK_handbook_nodes_merged_into"`,
    );
    await queryRunner.query(
      `ALTER TABLE "handbook_nodes" DROP COLUMN IF EXISTS "merged_into_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "handbook_chapter_versions" DROP CONSTRAINT IF EXISTS "CHK_handbook_chapter_versions_write_kind"`,
    );
    await queryRunner.query(
      `ALTER TABLE "handbook_chapter_versions" DROP COLUMN IF EXISTS "write_kind"`,
    );
  }
}
