import { MigrationInterface, QueryRunner } from 'typeorm';
import { seedProductHubDefaults } from '../seed-data/product-hub-defaults';

/**
 * Product Hub chunk 01 (docs/product-hub/chunks/chunk-01.md): the Settings model every later
 * chunk reads, seeded with defaults. Platform-wide (one Hub for all of Ally), so no tenantId.
 * Hand-written SQL, camelCase columns, every enum a varchar with a CHECK whose values are also in
 * src/product-hub/constants/product-hub.constants.ts.
 *
 * - `product_hub_settings`: one row (CHECK id = 1): product owner, "product owner assigns
 *   leaders", reminder delay.
 * - `product_hub_expertise_tags` / `product_hub_person_expertise`: tags and who holds them, in
 *   order (the first person for a tag is its default), optionally scoped to product areas.
 * - `product_hub_pieces` / `product_hub_piece_expertise`: the pieces an idea is built from.
 * - `product_hub_criteria_sets` / `product_hub_criteria`: versioned criteria (plan.md HP5). A
 *   version's rows are never updated; an edit inserts a new version and moves `isCurrent`.
 * - `product_hub_types`, `product_hub_matrix_versions` / `product_hub_matrix_cells`: the
 *   versioned types × pieces matrix. A missing cell means `not_used`.
 * - `product_hub_decisions`: who makes each decision (PRD §7.3), with an optional backup.
 * - `product_hub_settings_audit`: who changed what and when.
 *
 * The seed is idempotent (keyed inserts with ON CONFLICT / NOT EXISTS) and its text is generic
 * process wording: Hub content never goes in the repo (CONTEXT.md rule 1).
 */
export class CreateProductHubSettings1994520000000 implements MigrationInterface {
  name = 'CreateProductHubSettings1994520000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_settings" (
        "id" integer NOT NULL DEFAULT 1,
        "productOwnerUserId" integer,
        "ownerAssignsLeaders" boolean NOT NULL DEFAULT false,
        "reminderWorkingDays" integer NOT NULL DEFAULT 2,
        "updatedBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_settings" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_settings_single" CHECK ("id" = 1),
        CONSTRAINT "CHK_product_hub_settings_reminder" CHECK ("reminderWorkingDays" BETWEEN 1 AND 20),
        CONSTRAINT "FK_product_hub_settings_owner" FOREIGN KEY ("productOwnerUserId")
          REFERENCES "users"("id") ON DELETE SET NULL
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_expertise_tags" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "key" varchar(60) NOT NULL,
        "name" varchar(120) NOT NULL,
        "position" integer NOT NULL DEFAULT 0,
        "archivedAt" TIMESTAMP WITH TIME ZONE,
        "createdBy" integer,
        "updatedBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_expertise_tags" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_expertise_tags_key" UNIQUE ("key")
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_person_expertise" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tagId" uuid NOT NULL,
        "userId" integer NOT NULL,
        "areas" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "position" integer NOT NULL DEFAULT 0,
        "createdBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_person_expertise" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_person_expertise" UNIQUE ("tagId", "userId"),
        CONSTRAINT "FK_product_hub_person_expertise_tag" FOREIGN KEY ("tagId")
          REFERENCES "product_hub_expertise_tags"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_product_hub_person_expertise_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_person_expertise_user" ON "product_hub_person_expertise" ("userId")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_pieces" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "key" varchar(60) NOT NULL,
        "name" varchar(120) NOT NULL,
        "position" integer NOT NULL DEFAULT 0,
        "agent" varchar(20) NOT NULL,
        "ideaOwnerAnswers" boolean NOT NULL DEFAULT false,
        "archivedAt" TIMESTAMP WITH TIME ZONE,
        "createdBy" integer,
        "updatedBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_pieces" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_pieces_key" UNIQUE ("key"),
        CONSTRAINT "CHK_product_hub_pieces_agent" CHECK ("agent" IN ('idea', 'strategy', 'prd', 'design', 'engineering'))
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_piece_expertise" (
        "pieceId" uuid NOT NULL,
        "tagId" uuid NOT NULL,
        "position" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_product_hub_piece_expertise" PRIMARY KEY ("pieceId", "tagId"),
        CONSTRAINT "FK_product_hub_piece_expertise_piece" FOREIGN KEY ("pieceId")
          REFERENCES "product_hub_pieces"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_piece_expertise_tag" FOREIGN KEY ("tagId")
          REFERENCES "product_hub_expertise_tags"("id") ON DELETE RESTRICT
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_criteria_sets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "pieceId" uuid NOT NULL,
        "version" integer NOT NULL,
        "isCurrent" boolean NOT NULL DEFAULT false,
        "createdBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_criteria_sets" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_criteria_sets_version" UNIQUE ("pieceId", "version"),
        CONSTRAINT "CHK_product_hub_criteria_sets_version" CHECK ("version" >= 1),
        CONSTRAINT "FK_product_hub_criteria_sets_piece" FOREIGN KEY ("pieceId")
          REFERENCES "product_hub_pieces"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_criteria_sets_current" ON "product_hub_criteria_sets" ("pieceId") WHERE "isCurrent"`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_criteria" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "criteriaSetId" uuid NOT NULL,
        "key" varchar(60) NOT NULL,
        "label" varchar(200) NOT NULL,
        "check" text NOT NULL,
        "answeredBy" varchar(20) NOT NULL,
        "expertiseTagId" uuid,
        "evidenceRule" varchar(20) NOT NULL,
        "required" boolean NOT NULL DEFAULT true,
        "position" integer NOT NULL DEFAULT 0,
        CONSTRAINT "PK_product_hub_criteria" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_criteria_key" UNIQUE ("criteriaSetId", "key"),
        CONSTRAINT "CHK_product_hub_criteria_answered_by" CHECK ("answeredBy" IN ('idea_owner', 'expertise', 'piece_expertise')),
        CONSTRAINT "CHK_product_hub_criteria_tag" CHECK (("answeredBy" = 'expertise') = ("expertiseTagId" IS NOT NULL)),
        CONSTRAINT "CHK_product_hub_criteria_evidence" CHECK ("evidenceRule" IN ('answer', 'source', 'answer_and_source', 'two_sources')),
        CONSTRAINT "FK_product_hub_criteria_set" FOREIGN KEY ("criteriaSetId")
          REFERENCES "product_hub_criteria_sets"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_criteria_tag" FOREIGN KEY ("expertiseTagId")
          REFERENCES "product_hub_expertise_tags"("id") ON DELETE RESTRICT
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_types" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "key" varchar(60) NOT NULL,
        "name" varchar(120) NOT NULL,
        "position" integer NOT NULL DEFAULT 0,
        "archivedAt" TIMESTAMP WITH TIME ZONE,
        "createdBy" integer,
        "updatedBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_types" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_types_key" UNIQUE ("key")
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_matrix_versions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "version" integer NOT NULL,
        "isCurrent" boolean NOT NULL DEFAULT false,
        "createdBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_matrix_versions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_product_hub_matrix_versions_version" UNIQUE ("version"),
        CONSTRAINT "CHK_product_hub_matrix_versions_version" CHECK ("version" >= 1)
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_matrix_versions_current" ON "product_hub_matrix_versions" ("isCurrent") WHERE "isCurrent"`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_matrix_cells" (
        "matrixVersionId" uuid NOT NULL,
        "typeId" uuid NOT NULL,
        "pieceId" uuid NOT NULL,
        "requirement" varchar(20) NOT NULL,
        CONSTRAINT "PK_product_hub_matrix_cells" PRIMARY KEY ("matrixVersionId", "typeId", "pieceId"),
        CONSTRAINT "CHK_product_hub_matrix_cells_requirement" CHECK ("requirement" IN ('required', 'required_if_ui', 'optional')),
        CONSTRAINT "FK_product_hub_matrix_cells_version" FOREIGN KEY ("matrixVersionId")
          REFERENCES "product_hub_matrix_versions"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_matrix_cells_type" FOREIGN KEY ("typeId")
          REFERENCES "product_hub_types"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_product_hub_matrix_cells_piece" FOREIGN KEY ("pieceId")
          REFERENCES "product_hub_pieces"("id") ON DELETE RESTRICT
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_decisions" (
        "key" varchar(40) NOT NULL,
        "holderKind" varchar(10) NOT NULL,
        "holderRole" varchar(40),
        "holderUserId" integer,
        "backupKind" varchar(10),
        "backupRole" varchar(40),
        "backupUserId" integer,
        "updatedBy" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_decisions" PRIMARY KEY ("key"),
        CONSTRAINT "CHK_product_hub_decisions_key" CHECK ("key" IN ('assign_leader', 'reassign_agent_idea', 'drop_idea', 'reopen_piece', 'merge_duplicates', 'edit_settings')),
        CONSTRAINT "CHK_product_hub_decisions_holder" CHECK (
          ("holderKind" = 'role' AND "holderRole" IS NOT NULL AND "holderUserId" IS NULL)
          OR ("holderKind" = 'person' AND "holderUserId" IS NOT NULL AND "holderRole" IS NULL)),
        CONSTRAINT "CHK_product_hub_decisions_backup" CHECK (
          ("backupKind" IS NULL AND "backupRole" IS NULL AND "backupUserId" IS NULL)
          OR ("backupKind" = 'role' AND "backupRole" IS NOT NULL AND "backupUserId" IS NULL)
          OR ("backupKind" = 'person' AND "backupUserId" IS NOT NULL AND "backupRole" IS NULL)),
        CONSTRAINT "CHK_product_hub_decisions_roles" CHECK (
          ("holderRole" IS NULL OR "holderRole" IN ('idea_owner', 'product_owner', 'idea_owner_or_piece_expertise', 'older_idea_owner'))
          AND ("backupRole" IS NULL OR "backupRole" IN ('idea_owner', 'product_owner', 'idea_owner_or_piece_expertise', 'older_idea_owner')))
      )`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_settings_audit" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "area" varchar(20) NOT NULL,
        "action" varchar(40) NOT NULL,
        "targetId" varchar(60),
        "version" integer,
        "detail" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "actorUserId" integer NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_settings_audit" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_settings_audit_area" CHECK ("area" IN ('general', 'piece', 'criteria', 'type', 'matrix', 'expertise', 'people', 'decision'))
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_settings_audit_created" ON "product_hub_settings_audit" ("createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_settings_audit_target" ON "product_hub_settings_audit" ("area", "targetId")`,
    );

    await seedProductHubDefaults(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'product_hub_settings_audit',
      'product_hub_decisions',
      'product_hub_matrix_cells',
      'product_hub_matrix_versions',
      'product_hub_types',
      'product_hub_criteria',
      'product_hub_criteria_sets',
      'product_hub_piece_expertise',
      'product_hub_pieces',
      'product_hub_person_expertise',
      'product_hub_expertise_tags',
      'product_hub_settings',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
    await queryRunner.query(
      `DELETE FROM "admin_feature_toggles" WHERE "featureKey" IN ('product_hub', 'product_hub_settings')`,
    );
  }
}
