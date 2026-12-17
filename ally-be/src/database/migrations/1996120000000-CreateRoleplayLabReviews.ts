import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The Roleplay Lab's review queue (`roleplay_lab_reviews`): a build's roleplay
 * sent for review, its files frozen as they passed the builder's check, and the
 * reviewer's decision (src/roleplay-lab/entity/roleplay-lab-review.entity.ts).
 * Approving publishes it; rejecting sends it back to its build with a reason.
 */
export class CreateRoleplayLabReviews1996120000000 implements MigrationInterface {
  name = 'CreateRoleplayLabReviews1996120000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roleplay_lab_reviews" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "build_id" character varying(16) NOT NULL,
        "roleplay_id" character varying(80) NOT NULL,
        "code" character varying(16) NOT NULL,
        "package" character varying(80) NOT NULL,
        "title" character varying(120) NOT NULL,
        "status" character varying(16) NOT NULL,
        "files" jsonb NOT NULL,
        "sha256" character varying(64) NOT NULL,
        "size_bytes" integer NOT NULL,
        "check_report" text,
        "cost_usd" numeric(10,4) NOT NULL DEFAULT 0,
        "submitted_by_user_id" integer,
        "submitted_by" character varying(255) NOT NULL,
        "submitted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "decided_by_user_id" integer,
        "decided_by" character varying(255),
        "decided_at" TIMESTAMP WITH TIME ZONE,
        "reason" text,
        "failure_kind" character varying(32),
        "bundle_version" integer,
        CONSTRAINT "PK_roleplay_lab_reviews" PRIMARY KEY ("id"),
        CONSTRAINT "FK_roleplay_lab_reviews_build" FOREIGN KEY ("build_id")
          REFERENCES "roleplay_lab_builds" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_roleplay_lab_reviews_submitted_by" FOREIGN KEY ("submitted_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL,
        CONSTRAINT "FK_roleplay_lab_reviews_decided_by" FOREIGN KEY ("decided_by_user_id")
          REFERENCES "users" ("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_roleplay_lab_reviews_status" ON "roleplay_lab_reviews" ("status", "submitted_at")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_roleplay_lab_reviews_waiting" ON "roleplay_lab_reviews" ("build_id") WHERE "status" = 'waiting'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "roleplay_lab_reviews"`);
  }
}
