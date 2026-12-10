import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  PRD_WRITER_LIMITS,
  type PrdTrigger,
  type PrdVersionStatus,
} from './prd-document.constants';
import type { PrdBasis, PrdDocBody } from './prd-document.rules';

export interface PrdVersionRow {
  id: string;
  ideaId: string;
  version: number | null;
  status: PrdVersionStatus;
  trigger: PrdTrigger;
  triggerPieces: string[];
  label: string;
  basis: PrdBasis;
  sectionsWritten: string[];
  body: PrdDocBody | null;
  error: string | null;
  createdAt: Date;
  writtenAt: Date | null;
}

export interface NewPass {
  ideaId: string;
  trigger: PrdTrigger;
  triggerPieces: string[];
  basis: PrdBasis;
  startedByUserId: number | null;
}

export interface PassResult {
  label: string;
  sectionsWritten: string[];
  body: PrdDocBody;
  dropped: string[];
  model: string | null;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** `product_hub_prd_versions`: the only table chunk 10p writes. */
export interface PrdDocumentStorePort {
  /** Every pass of the idea, newest first (versions and failures). */
  passes(ideaId: string): Promise<PrdVersionRow[]>;
  /** Starts a pass, unless one is writing already (then null). Marks a stale one failed first. */
  start(pass: NewPass): Promise<string | null>;
  /** The pass becomes the next version. */
  written(id: string, result: PassResult): Promise<number>;
  failed(id: string, error: string, usage?: Partial<PassResult>): Promise<void>;
  /** Passes started for the idea in the last 24 hours. */
  passesToday(ideaId: string): Promise<number>;
}

export const PRD_DOCUMENT_STORE = Symbol('PRD_DOCUMENT_STORE');

const COLUMNS = `"id", "ideaId", "version", "status", "trigger", "triggerPieces", "label", "basis",
  "sectionsWritten", "body", "error", "createdAt", "writtenAt"`;

@Injectable()
export class PrdDocumentStore implements PrdDocumentStorePort {
  constructor(private readonly db: DataSource) {}

  async passes(ideaId: string): Promise<PrdVersionRow[]> {
    const rows: PrdVersionRow[] = await this.db.query(
      `SELECT ${COLUMNS} FROM "product_hub_prd_versions"
        WHERE "ideaId" = $1 ORDER BY "createdAt" DESC LIMIT 60`,
      [ideaId],
    );
    return rows.map((r) => ({
      ...r,
      version: r.version == null ? null : Number(r.version),
    }));
  }

  async start(pass: NewPass): Promise<string | null> {
    await this.db.query(
      `UPDATE "product_hub_prd_versions"
          SET "status" = 'failed', "error" = 'The pass was cut short.'
        WHERE "ideaId" = $1 AND "status" = 'writing'
          AND "createdAt" < now() - ($2::int * interval '1 millisecond')`,
      [pass.ideaId, PRD_WRITER_LIMITS.STALE_WRITING_MS],
    );
    const rows: { id: string }[] = await this.db.query(
      `INSERT INTO "product_hub_prd_versions"
         ("ideaId", "status", "trigger", "triggerPieces", "basis", "startedByUserId")
       VALUES ($1, 'writing', $2, $3, $4, $5)
       ON CONFLICT DO NOTHING
       RETURNING "id"`,
      [
        pass.ideaId,
        pass.trigger,
        pass.triggerPieces,
        JSON.stringify(pass.basis),
        pass.startedByUserId,
      ],
    );
    return rows[0]?.id ?? null;
  }

  async written(id: string, r: PassResult): Promise<number> {
    const rows: { version: number }[] = await this.db.query(
      `UPDATE "product_hub_prd_versions" v
          SET "status" = 'written', "writtenAt" = now(), "label" = $2,
              "sectionsWritten" = $3, "body" = $4, "dropped" = $5, "model" = $6,
              "calls" = $7, "inputTokens" = $8, "outputTokens" = $9, "costUsd" = $10,
              "version" = (SELECT COALESCE(MAX(o."version"), 0) + 1
                             FROM "product_hub_prd_versions" o WHERE o."ideaId" = v."ideaId")
        WHERE v."id" = $1 AND v."status" = 'writing'
        RETURNING v."version"`,
      [
        id,
        r.label.slice(0, 160),
        r.sectionsWritten,
        JSON.stringify(r.body),
        JSON.stringify(r.dropped.slice(0, 40)),
        r.model,
        r.calls,
        r.inputTokens,
        r.outputTokens,
        r.costUsd,
      ],
    );
    // typeorm returns [rows, count] for an UPDATE … RETURNING on postgres.
    const list = (Array.isArray(rows[0]) ? rows[0] : rows) as {
      version: number;
    }[];
    return Number(list[0]?.version ?? 0);
  }

  async failed(
    id: string,
    error: string,
    usage: Partial<PassResult> = {},
  ): Promise<void> {
    await this.db.query(
      `UPDATE "product_hub_prd_versions"
          SET "status" = 'failed', "error" = $2, "model" = $3, "calls" = $4,
              "inputTokens" = $5, "outputTokens" = $6, "costUsd" = $7, "dropped" = $8
        WHERE "id" = $1 AND "status" = 'writing'`,
      [
        id,
        error.slice(0, 1000),
        usage.model ?? null,
        usage.calls ?? 0,
        usage.inputTokens ?? 0,
        usage.outputTokens ?? 0,
        usage.costUsd ?? 0,
        usage.dropped ? JSON.stringify(usage.dropped.slice(0, 40)) : null,
      ],
    );
  }

  async passesToday(ideaId: string): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COUNT(*)::int AS "n" FROM "product_hub_prd_versions"
        WHERE "ideaId" = $1 AND "createdAt" > now() - interval '24 hours'`,
      [ideaId],
    );
    return Number(row?.n ?? 0);
  }
}
