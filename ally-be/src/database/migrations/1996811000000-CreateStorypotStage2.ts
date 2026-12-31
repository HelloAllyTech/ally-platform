import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ally Storypot, stage 2: organisation access, team, credits, ingredients, website reads,
 * the staff access record and platform settings.
 *
 * Also adds the STORYPOT_MEMBER group. It carries no permissions: it only lets a Storypot team
 * member sign in on Storypot's own page. What the person may do is decided by
 * `storypot_members` on every request.
 *
 * Every table except `storypot_settings` (platform-wide, no organisation data) carries
 * `tenant_id` and is deleted with its organisation.
 */
const GROUP = 'STORYPOT_MEMBER';

export class CreateStorypotStage21996811000000 implements MigrationInterface {
  name = 'CreateStorypotStage21996811000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "groups" ("name")
       SELECT $1::varchar
       WHERE NOT EXISTS (SELECT 1 FROM "groups" WHERE name = $1::varchar)`,
      [GROUP],
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_org_settings" (
        "tenant_id" uuid NOT NULL,
        "enabled" boolean NOT NULL DEFAULT false,
        "strict_checks" boolean NOT NULL DEFAULT true,
        "updated_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_org_settings" PRIMARY KEY ("tenant_id"),
        CONSTRAINT "FK_storypot_org_settings_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_members" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "user_id" integer NOT NULL,
        "email" character varying(320) NOT NULL,
        "role" character varying(16) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'invited',
        "invited_by" integer,
        "invited_by_staff" boolean NOT NULL DEFAULT false,
        "joined_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_members" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_members_role"
          CHECK ("role" IN ('owner', 'editor', 'approver', 'viewer')),
        CONSTRAINT "CHK_storypot_members_status"
          CHECK ("status" IN ('invited', 'active', 'removed')),
        CONSTRAINT "FK_storypot_members_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_storypot_members_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_storypot_members_tenant_user"
       ON "storypot_members" ("tenant_id", "user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_credit_accounts" (
        "tenant_id" uuid NOT NULL,
        "balance" integer NOT NULL DEFAULT 0,
        "reserved" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_credit_accounts" PRIMARY KEY ("tenant_id"),
        CONSTRAINT "CHK_storypot_credit_accounts_not_negative"
          CHECK ("balance" >= 0 AND "reserved" >= 0),
        CONSTRAINT "FK_storypot_credit_accounts_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_credit_ledger" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "amount" integer NOT NULL,
        "balance_after" integer NOT NULL,
        "note" character varying(300) NOT NULL,
        "video_id" uuid,
        "actor_user_id" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_credit_ledger" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_credit_ledger_kind"
          CHECK ("kind" IN ('grant', 'reserve', 'release', 'spend', 'ai_cost')),
        CONSTRAINT "FK_storypot_credit_ledger_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_credit_ledger_tenant_created"
       ON "storypot_credit_ledger" ("tenant_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_ingredients" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "title" character varying(160) NOT NULL,
        "text" text,
        "source" character varying(600),
        "content" jsonb,
        "file_key" character varying(400),
        "file_name" character varying(200),
        "file_mime" character varying(100),
        "file_bytes" integer,
        "status" character varying(16) NOT NULL DEFAULT 'ready',
        "hold_reason" character varying(300),
        "released_by" integer,
        "released_at" TIMESTAMP,
        "website_read_id" uuid,
        "created_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_ingredients" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_ingredients_kind"
          CHECK ("kind" IN ('theme', 'knowledge', 'data', 'image', 'script', 'rule')),
        CONSTRAINT "CHK_storypot_ingredients_status"
          CHECK ("status" IN ('ready', 'held')),
        CONSTRAINT "FK_storypot_ingredients_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_ingredients_tenant_kind"
       ON "storypot_ingredients" ("tenant_id", "kind")`,
    );
    // One theme per organisation.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_storypot_ingredients_one_theme"
       ON "storypot_ingredients" ("tenant_id") WHERE "kind" = 'theme'`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_website_reads" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "url" character varying(600) NOT NULL,
        "status" character varying(16) NOT NULL DEFAULT 'reading',
        "found" jsonb,
        "error" character varying(300),
        "created_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_website_reads" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_storypot_website_reads_status"
          CHECK ("status" IN ('reading', 'done', 'failed')),
        CONSTRAINT "FK_storypot_website_reads_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_website_reads_tenant_created"
       ON "storypot_website_reads" ("tenant_id", "created_at")`,
    );

    // No cascade on purpose: the record of staff access outlives a removed organisation.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_staff_access_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "staff_user_id" integer NOT NULL,
        "reason" character varying(500) NOT NULL,
        "opened" character varying(100) NOT NULL,
        "expires_at" TIMESTAMP NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_staff_access_log" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_storypot_staff_access_tenant_created"
       ON "storypot_staff_access_log" ("tenant_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "storypot_settings" (
        "key" character varying(40) NOT NULL,
        "value" jsonb NOT NULL,
        "updated_by" integer,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storypot_settings" PRIMARY KEY ("key")
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'storypot_settings',
      'storypot_staff_access_log',
      'storypot_website_reads',
      'storypot_ingredients',
      'storypot_credit_ledger',
      'storypot_credit_accounts',
      'storypot_members',
      'storypot_org_settings',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
    await queryRunner.query(
      `DELETE FROM "user_groups" WHERE "groupId" IN (SELECT id FROM "groups" WHERE name = $1)`,
      [GROUP],
    );
    await queryRunner.query(`DELETE FROM "groups" WHERE name = $1`, [GROUP]);
  }
}
