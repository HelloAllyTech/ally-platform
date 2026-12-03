import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Roadmap: hand over or claim a card or a draft (2026-12-02). Every card has one builder
 * (`builder_sessions.leadUserId`) and every draft one author (`builder_sessions.createdBy`).
 * Anyone with the Idea role and up can ask to hand either to someone else, or to take it from its
 * holder; the person asked accepts or declines. One row per request.
 *
 * - `subject` is `card` or `draft`; `code` is the card's or draft's code as stored, and
 *   `opportunityId` / `sessionId` point at what it was when asked (no FKs: a deleted card or a
 *   purged draft keeps its history).
 * - `kind` is `handover` or `claim`; `status` is `pending`, `accepted`, `declined`, `cancelled` or
 *   `superseded` (the holder changed before it was accepted). Validated in code, not by CHECKs.
 * - `fromUserId` is the holder when asked (NULL: a card nobody builds), `toUserId` who would hold
 *   it after, `recipientId` who must accept (NULL when it applied at once: a claim on a card with
 *   no builder).
 * - One pending request per subject: a partial unique index on (subject, code).
 *
 * A new table, so nothing existing changes.
 */
export class CreateRoadmapTransfers1992500000000 implements MigrationInterface {
  name = 'CreateRoadmapTransfers1992500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "roadmap_transfers" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "subject" varchar(8) NOT NULL,
        "opportunityId" uuid,
        "sessionId" uuid,
        "code" varchar(32) NOT NULL,
        "kind" varchar(12) NOT NULL,
        "fromUserId" int,
        "toUserId" int NOT NULL,
        "requestedBy" int NOT NULL,
        "recipientId" int,
        "status" varchar(12) NOT NULL DEFAULT 'pending',
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "decidedAt" timestamptz,
        "decidedBy" int,
        CONSTRAINT "PK_roadmap_transfers" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roadmap_transfers_subject_status"
         ON "roadmap_transfers" ("subject", "code", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roadmap_transfers_recipient_status"
         ON "roadmap_transfers" ("recipientId", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roadmap_transfers_requested_status"
         ON "roadmap_transfers" ("requestedBy", "status")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_roadmap_transfers_one_pending"
         ON "roadmap_transfers" ("subject", "code")
         WHERE "status" = 'pending'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "roadmap_transfers"`);
  }
}
