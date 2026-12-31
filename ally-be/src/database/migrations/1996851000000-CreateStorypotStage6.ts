import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ally Storypot, stage 6: an organisation's connected social accounts and what it shared.
 *
 * Tokens are stored encrypted and are deleted when an account is disconnected. A share is
 * the exact video, captions and accounts an Owner or Approver confirmed; each account is
 * its own post row, so one failing never stops another and nothing is posted twice.
 */
export class CreateStorypotStage61996851000000 implements MigrationInterface {
  name = 'CreateStorypotStage61996851000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_social_accounts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "platform" character varying(16) NOT NULL,
        "external_id" character varying(120) NOT NULL,
        "name" character varying(200) NOT NULL,
        "pretend" boolean NOT NULL DEFAULT false,
        "status" character varying(16) NOT NULL DEFAULT 'active',
        "access_token_enc" text,
        "refresh_token_enc" text,
        "token_expires_at" TIMESTAMP,
        "needs_reconnect" boolean NOT NULL DEFAULT false,
        "scopes" character varying(400) NOT NULL DEFAULT '',
        "connected_by" integer,
        "connected_at" TIMESTAMP NOT NULL DEFAULT now(),
        "disconnected_by" integer,
        "disconnected_at" TIMESTAMP,
        CONSTRAINT "PK_storypot_social_accounts" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_social_accounts_platform"
          CHECK ("platform" IN ('instagram', 'facebook', 'linkedin')),
        CONSTRAINT "CHK_storypot_social_accounts_status"
          CHECK ("status" IN ('active', 'disconnected')),
        CONSTRAINT "FK_storypot_social_accounts_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_storypot_social_accounts_active" ON "storypot_social_accounts" ("tenant_id", "platform", "external_id") WHERE "status" = 'active'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_social_accounts_tenant" ON "storypot_social_accounts" ("tenant_id", "status")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_oauth_states" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "state_hash" character varying(64) NOT NULL,
        "tenant_id" uuid NOT NULL,
        "user_id" integer NOT NULL,
        "platform" character varying(16) NOT NULL,
        "expires_at" TIMESTAMP NOT NULL,
        "used_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_oauth_states" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_storypot_oauth_states_hash" UNIQUE ("state_hash"),
        CONSTRAINT "FK_storypot_oauth_states_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_shares" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "video_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "render_job_id" uuid NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'confirmed',
        "scheduled_for" TIMESTAMP,
        "confirmed_by" integer NOT NULL,
        "confirmed_at" TIMESTAMP NOT NULL DEFAULT now(),
        "cancelled_by" integer,
        "cancelled_at" TIMESTAMP,
        "cancel_reason" character varying(40),
        CONSTRAINT "PK_storypot_shares" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_shares_status"
          CHECK ("status" IN ('confirmed', 'cancelled')),
        CONSTRAINT "FK_storypot_shares_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_shares_video" FOREIGN KEY ("video_id")
          REFERENCES "storypot_videos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_shares_tenant_video" ON "storypot_shares" ("tenant_id", "video_id", "confirmed_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_share_posts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "share_id" uuid NOT NULL,
        "video_id" uuid NOT NULL,
        "account_id" uuid NOT NULL,
        "platform" character varying(16) NOT NULL,
        "caption" text NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'waiting',
        "attempts" integer NOT NULL DEFAULT 0,
        "claimed_at" TIMESTAMP,
        "handle" character varying(300),
        "external_id" character varying(200),
        "permalink" character varying(600),
        "test" boolean NOT NULL DEFAULT true,
        "error_plain" character varying(300),
        "error_technical" text,
        "posted_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_share_posts" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_storypot_share_posts_share_account" UNIQUE ("share_id", "account_id"),
        CONSTRAINT "CHK_storypot_share_posts_status"
          CHECK ("status" IN ('waiting', 'posting', 'posted', 'failed', 'unknown', 'cancelled')),
        CONSTRAINT "FK_storypot_share_posts_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_share_posts_share" FOREIGN KEY ("share_id")
          REFERENCES "storypot_shares"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_share_posts_account" FOREIGN KEY ("account_id")
          REFERENCES "storypot_social_accounts"("id")
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_share_posts_tenant_video" ON "storypot_share_posts" ("tenant_id", "video_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_share_posts_queue" ON "storypot_share_posts" ("status", "created_at")`,
    );
    // One video is never on its way to the same account twice at once.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_storypot_share_posts_one_active" ON "storypot_share_posts" ("video_id", "account_id") WHERE "status" IN ('waiting', 'posting', 'unknown')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_share_posts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_shares"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_oauth_states"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "storypot_social_accounts"`);
  }
}
