import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Close the old Bug Hunter's (v1) findings that were never finished (user, 2026-12-01).
 *
 * v1's engine was removed when v2 went live; its `bug_findings` rows are read-only history the
 * v2 board still shows. Rows left open in Backlog, Needs you, Failed or a stalled In progress can
 * never move again, and v2's Dismiss only acts on its own `bughunter.bugs`, so they sat on the
 * board for good. This marks them `dismissed` with the neutral reason `other` (not `not_a_bug`,
 * which would count against v1's precision) and a note that keeps the old status.
 *
 * Left alone: `pr_opened` (a PR may still be open on GitHub), `releasing` and `release_failed`
 * (the fix is merged), and every already-closed status.
 *
 * `down` reopens exactly the rows this closed, from the note.
 */
const OPEN_STATUSES = [
  'new',
  'approved',
  'blocked',
  'pending_approval',
  'needs_input',
  'failed',
  'queued',
  'fixing',
  'coordinating',
];
const NOTE_PREFIX = 'Closed when Bug Hunter v1 was retired; status was ';

export class DismissRetiredBugHunterV1Findings1990910000000 implements MigrationInterface {
  name = 'DismissRetiredBugHunterV1Findings1990910000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const [table] = await queryRunner.query(
      `SELECT to_regclass('public.bug_findings') IS NOT NULL AS present`,
    );
    if (!table?.present) return;
    await queryRunner.query(
      `UPDATE "bug_findings"
          SET "decision_note" = $2 || "status",
              "status" = 'dismissed',
              "decision_reason" = 'other',
              "decided_at" = now(),
              "updatedAt" = now()
        WHERE "status" = ANY($1)`,
      [OPEN_STATUSES, NOTE_PREFIX],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [table] = await queryRunner.query(
      `SELECT to_regclass('public.bug_findings') IS NOT NULL AS present`,
    );
    if (!table?.present) return;
    await queryRunner.query(
      `UPDATE "bug_findings"
          SET "status" = substr("decision_note", length($1) + 1),
              "decision_reason" = NULL,
              "decision_note" = NULL,
              "decided_at" = NULL,
              "updatedAt" = now()
        WHERE "status" = 'dismissed' AND "decision_note" LIKE $1 || '%'
          AND substr("decision_note", length($1) + 1) = ANY($2)`,
      [NOTE_PREFIX, OPEN_STATUSES],
    );
  }
}
