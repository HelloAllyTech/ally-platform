import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Product Hub chunk 05 (docs/product-hub/chunks/chunk-05.md): each idea's pieces, pinned to a
 * criteria version (plan.md HP5), the evidence for each criterion, and each piece's history
 * (locks, reopens, version moves, reopening proposals). Additive only: no existing table, column,
 * constraint or grant changes, and nothing is seeded. Foreign keys point at `users` and Hub tables
 * only. Every CHECK's values are also in src/product-hub/pieces/pieces.constants.ts.
 */
export class CreateProductHubPieceState1994590000000 implements MigrationInterface {
  name = 'CreateProductHubPieceState1994590000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_idea_pieces" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL,
        "pieceId" uuid NOT NULL,
        "criteriaSetId" uuid NOT NULL,
        "matrixVersionId" uuid NOT NULL,
        "requirement" varchar(20) NOT NULL,
        "needed" boolean,
        "state" varchar(10) NOT NULL DEFAULT 'open',
        "lockedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_idea_pieces" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_idea_pieces_requirement" CHECK (
          "requirement" IN ('required', 'required_if_ui', 'optional')),
        CONSTRAINT "CHK_product_hub_idea_pieces_needed" CHECK (
          ("requirement" = 'required' AND "needed" IS TRUE)
          OR ("requirement" = 'optional' AND "needed" IS FALSE)
          OR "requirement" = 'required_if_ui'),
        CONSTRAINT "CHK_product_hub_idea_pieces_state" CHECK (
          ("state" = 'open' AND "lockedAt" IS NULL)
          OR ("state" = 'locked' AND "lockedAt" IS NOT NULL)),
        CONSTRAINT "FK_product_hub_idea_pieces_idea" FOREIGN KEY ("ideaId")
          REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_idea_pieces_piece" FOREIGN KEY ("pieceId")
          REFERENCES "product_hub_pieces"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_product_hub_idea_pieces_criteria_set" FOREIGN KEY ("criteriaSetId")
          REFERENCES "product_hub_criteria_sets"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_product_hub_idea_pieces_matrix" FOREIGN KEY ("matrixVersionId")
          REFERENCES "product_hub_matrix_versions"("id") ON DELETE RESTRICT
      )`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_product_hub_idea_pieces"
         ON "product_hub_idea_pieces" ("ideaId", "pieceId")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_idea_pieces_piece"
         ON "product_hub_idea_pieces" ("pieceId")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_criterion_evidence" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL,
        "ideaPieceId" uuid NOT NULL,
        "criterionKey" varchar(60) NOT NULL,
        "criteriaSetId" uuid NOT NULL,
        "kind" varchar(10) NOT NULL,
        "grade" varchar(12) NOT NULL,
        "quote" text,
        "sourceRef" varchar(500),
        "sourceLabel" varchar(200),
        "linkedIdeaId" uuid,
        "recordedBy" varchar(12) NOT NULL,
        "recordedByUserId" integer,
        "recordedByCheck" varchar(60),
        "counts" boolean NOT NULL DEFAULT true,
        "withdrawnAt" TIMESTAMP WITH TIME ZONE,
        "withdrawnBy" integer,
        "withdrawnReason" text,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_criterion_evidence" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_criterion_evidence_kind" CHECK ("kind" IN ('answer', 'source')),
        CONSTRAINT "CHK_product_hub_criterion_evidence_grade" CHECK (
          "grade" IN ('met', 'partly_met', 'missing')),
        CONSTRAINT "CHK_product_hub_criterion_evidence_recorder" CHECK (
          ("recordedBy" = 'person' AND "recordedByUserId" IS NOT NULL)
          OR ("recordedBy" IN ('code_check', 'judge') AND "recordedByCheck" IS NOT NULL)),
        CONSTRAINT "CHK_product_hub_criterion_evidence_what" CHECK (
          "quote" IS NOT NULL OR "sourceRef" IS NOT NULL OR "linkedIdeaId" IS NOT NULL),
        CONSTRAINT "FK_product_hub_criterion_evidence_idea" FOREIGN KEY ("ideaId")
          REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_criterion_evidence_piece" FOREIGN KEY ("ideaPieceId")
          REFERENCES "product_hub_idea_pieces"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_criterion_evidence_set" FOREIGN KEY ("criteriaSetId")
          REFERENCES "product_hub_criteria_sets"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_product_hub_criterion_evidence_linked" FOREIGN KEY ("linkedIdeaId")
          REFERENCES "product_hub_ideas"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_product_hub_criterion_evidence_user" FOREIGN KEY ("recordedByUserId")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_product_hub_criterion_evidence_withdrawn_by" FOREIGN KEY ("withdrawnBy")
          REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_criterion_evidence_idea"
         ON "product_hub_criterion_evidence" ("ideaId", "createdAt")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_piece_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "ideaId" uuid NOT NULL,
        "ideaPieceId" uuid NOT NULL,
        "kind" varchar(20) NOT NULL,
        "actor" varchar(12) NOT NULL,
        "actorUserId" integer,
        "actorCheck" varchar(60),
        "detail" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "status" varchar(10),
        "decidedBy" integer,
        "decidedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_product_hub_piece_events" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_product_hub_piece_events_kind" CHECK (
          "kind" IN ('locked', 'reopened', 'version_moved', 'reopen_proposed')),
        CONSTRAINT "CHK_product_hub_piece_events_actor" CHECK (
          "actor" IN ('person', 'code_check', 'judge', 'agent')),
        CONSTRAINT "CHK_product_hub_piece_events_reopen_by_person" CHECK (
          "kind" <> 'reopened' OR "actor" = 'person'),
        CONSTRAINT "CHK_product_hub_piece_events_status" CHECK (
          ("kind" = 'reopen_proposed' AND "status" IN ('open', 'accepted', 'declined')
            AND "actor" <> 'person')
          OR ("kind" <> 'reopen_proposed' AND "status" IS NULL)),
        CONSTRAINT "FK_product_hub_piece_events_idea" FOREIGN KEY ("ideaId")
          REFERENCES "product_hub_ideas"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_piece_events_piece" FOREIGN KEY ("ideaPieceId")
          REFERENCES "product_hub_idea_pieces"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_product_hub_piece_events_user" FOREIGN KEY ("actorUserId")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_product_hub_piece_events_decided_by" FOREIGN KEY ("decidedBy")
          REFERENCES "users"("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_product_hub_piece_events_idea"
         ON "product_hub_piece_events" ("ideaId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_piece_events"`);
    await queryRunner.query(
      `DROP TABLE IF EXISTS "product_hub_criterion_evidence"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "product_hub_idea_pieces"`);
  }
}
