import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Partner single sign-on settings, one row per organisation (docs/partner-sso.md).
 *
 *  - `issuer`       the JWT `iss` the partner sends; Ally assigns it, unique.
 *  - `public_keys`  up to two SPKI PEM public keys (rotation); never a private key.
 *  - `enabled`      off by default; a platform admin switches it on in super admin.
 */
export class CreatePartnerSsoConfigs1995710000000 implements MigrationInterface {
  name = 'CreatePartnerSsoConfigs1995710000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "partner_sso_configs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "enabled" boolean NOT NULL DEFAULT false,
        "issuer" varchar(120) NOT NULL,
        "public_keys" jsonb NOT NULL DEFAULT '[]',
        "login_start_url" text,
        "auto_create_users" boolean NOT NULL DEFAULT true,
        "created_by" integer,
        "updated_by" integer,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_partner_sso_configs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_partner_sso_configs_tenant" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_partner_sso_configs_tenant_id" ON "partner_sso_configs" ("tenant_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_partner_sso_configs_issuer" ON "partner_sso_configs" ("issuer")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "partner_sso_configs"`);
  }
}
