import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  PRD_WRITER_LIMITS,
  type PrdTrigger,
  type PrdVersionStatus,
} from './prd-document.constants';
import type { AcceptedDraft } from './accepted-draft.rules';
import type {
  DocFinding,
  DocStep,
  PrdBasis,
  PrdDocBody,
} from './prd-document.rules';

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
  /** Who wrote the version: the Hub's writer, or a person's edit (with their one line). */
  author: 'hub' | 'person';
  authorUserId: number | null;
  authorName: string | null;
  changeSummary: string | null;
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

/** A person's edit, or their choice between it and the Hub's new text: a version of its own. */
export interface PersonVersion {
  ideaId: string;
  trigger: 'edited' | 'reviewed';
  /** The version it was made from: refused when a newer one exists by now. */
  baseVersion: number;
  label: string;
  basis: PrdBasis;
  sectionsWritten: string[];
  body: PrdDocBody;
  authorUserId: number;
  changeSummary: string | null;
}

/** `product_hub_prd_versions`: the only table chunk 10p writes. */
export interface PrdDocumentStorePort {
  /**
   * Revamp R9: sets one section's Hub proposal on a written version, only while it is the latest
   * (a newer version means the suggestion is out of date). Returns whether it was set.
   */
  propose?(
    ideaId: string,
    version: number,
    key: string,
    proposal: unknown,
  ): Promise<boolean>;
  /** Every pass of the idea, newest first (versions and failures). */
  passes(ideaId: string): Promise<PrdVersionRow[]>;
  /** Starts a pass, unless one is writing already (then null). Marks a stale one failed first. */
  start(pass: NewPass): Promise<string | null>;
  /** The pass becomes the next version. */
  written(id: string, result: PassResult): Promise<number>;
  failed(id: string, error: string, usage?: Partial<PassResult>): Promise<void>;
  /** Passes started for the idea in the last 24 hours. */
  passesToday(ideaId: string): Promise<number>;
  /** A person's version, numbered next; null when `baseVersion` is no longer the latest. */
  addPersonVersion(v: PersonVersion): Promise<number | null>;
  /**
   * Chunk 10t: the idea's research, read only: every run's findings (with when the run started)
   * and its trail of lookups, newest run first. Optional so older fakes keep working.
   */
  research?(ideaId: string): Promise<PrdResearch>;
  /** 12-24: the Hub agent draft the idea's Opportunity was accepted from, with its signals. */
  acceptedDraft?(ideaId: string): Promise<AcceptedDraft | null>;
}

export interface PrdResearch {
  findings: DocFinding[];
  steps: DocStep[];
}

export const PRD_DOCUMENT_STORE = Symbol('PRD_DOCUMENT_STORE');

const COLUMNS = `v."id", v."ideaId", v."version", v."status", v."trigger", v."triggerPieces",
  v."label", v."basis", v."sectionsWritten", v."body", v."error", v."createdAt", v."writtenAt",
  v."author", v."authorUserId", u."name" AS "authorName", v."changeSummary"`;

@Injectable()
export class PrdDocumentStore implements PrdDocumentStorePort {
  constructor(private readonly db: DataSource) {}

  async passes(ideaId: string): Promise<PrdVersionRow[]> {
    const rows: PrdVersionRow[] = await this.db.query(
      `SELECT ${COLUMNS} FROM "product_hub_prd_versions" v
         LEFT JOIN "users" u ON u."id" = v."authorUserId"
        WHERE v."ideaId" = $1 ORDER BY v."createdAt" DESC LIMIT 60`,
      [ideaId],
    );
    return rows.map((r) => ({
      ...r,
      version: r.version == null ? null : Number(r.version),
      author: r.author === 'person' ? 'person' : 'hub',
      authorUserId: r.authorUserId == null ? null : Number(r.authorUserId),
      authorName: (r.authorName ?? '').trim() || null,
      changeSummary: r.changeSummary ?? null,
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

  async addPersonVersion(v: PersonVersion): Promise<number | null> {
    // Numbered next, and only while the version it was made from is still the latest: two
    // people saving at once can't both win (the unique number index backs this up).
    const rows: { version: number }[] = await this.db.query(
      `INSERT INTO "product_hub_prd_versions"
         ("ideaId", "version", "status", "trigger", "label", "basis", "sectionsWritten", "body",
          "dropped", "calls", "author", "authorUserId", "changeSummary", "startedByUserId",
          "writtenAt")
       SELECT $1, m."latest" + 1, 'written', $2, $3, $4, $5, $6, '[]', 0, 'person', $7, $8, $7,
              now()
         FROM (SELECT COALESCE(MAX("version"), 0) AS "latest"
                 FROM "product_hub_prd_versions" WHERE "ideaId" = $1) m
        WHERE m."latest" = $9
       ON CONFLICT DO NOTHING
       RETURNING "version"`,
      [
        v.ideaId,
        v.trigger,
        v.label.slice(0, 160),
        JSON.stringify(v.basis),
        v.sectionsWritten,
        JSON.stringify(v.body),
        v.authorUserId,
        v.changeSummary,
        v.baseVersion,
      ],
    );
    return rows[0]?.version == null ? null : Number(rows[0].version);
  }

  async propose(
    ideaId: string,
    version: number,
    key: string,
    proposal: unknown,
  ): Promise<boolean> {
    const rows: unknown[] = await this.db.query(
      `UPDATE "product_hub_prd_versions" v
          SET "body" = jsonb_set(v."body", '{proposals}',
                COALESCE(v."body" -> 'proposals', '{}'::jsonb) || jsonb_build_object($3::text, $4::jsonb))
        WHERE v."ideaId" = $1 AND v."version" = $2 AND v."status" = 'written' AND v."body" IS NOT NULL
          AND v."version" = (SELECT MAX("version") FROM "product_hub_prd_versions" WHERE "ideaId" = $1)
        RETURNING v."id"`,
      [ideaId, version, key, JSON.stringify(proposal)],
    );
    return rows.length > 0;
  }

  async acceptedDraft(ideaId: string): Promise<AcceptedDraft | null> {
    const [draft]: Omit<AcceptedDraft, 'signals'>[] = await this.db.query(
      `SELECT g."id", g."summary", g."prd", g."miniPrd", g."onePage", g."caseCriteriaSetId", g."claims",
              g."questions", g."reviewer", g."createdAt"
         FROM "product_hub_generated_drafts" g
         JOIN "product_hub_opportunities" o ON o."id" = g."opportunityId"
        WHERE o."ideaId" = $1 AND g."state" = 'accepted'
        ORDER BY g."createdAt" DESC LIMIT 1`,
      [ideaId],
    );
    if (!draft) return null;
    const signals: AcceptedDraft['signals'] = await this.db.query(
      `SELECT s."ref", s."source", s."sourceRef", s."quote", s."noteId", s."seenAt",
              n."body" AS "noteBody", n."authorUserId" AS "noteAuthorUserId",
              u."name" AS "noteAuthorName"
         FROM "product_hub_draft_signals" s
         LEFT JOIN "product_hub_notes" n ON n."id" = s."noteId" AND n."withdrawnAt" IS NULL
         LEFT JOIN "users" u ON u."id" = n."authorUserId"
        WHERE s."draftId" = $1 ORDER BY s."createdAt", s."ref"`,
      [draft.id],
    );
    return { ...draft, signals };
  }

  async research(ideaId: string): Promise<PrdResearch> {
    const rows: {
      research: unknown;
      researchSteps: unknown;
      createdAt: Date;
    }[] = await this.db.query(
      `SELECT "research", "researchSteps", "createdAt" FROM "product_hub_interview_runs"
        WHERE "ideaId" = $1 ORDER BY "createdAt" DESC LIMIT 60`,
      [ideaId],
    );
    const findings: DocFinding[] = [];
    const steps: DocStep[] = [];
    for (const r of rows) {
      for (const f of Array.isArray(r.research) ? r.research : []) {
        const o = (f ?? {}) as Record<string, unknown>;
        if (typeof o.text !== 'string' || typeof o.criterionKey !== 'string')
          continue;
        findings.push({
          criterionKey: o.criterionKey,
          text: o.text,
          sourceLabel: typeof o.sourceLabel === 'string' ? o.sourceLabel : '',
          sourceRef: typeof o.sourceRef === 'string' ? o.sourceRef : null,
          ...(typeof o.confidence === 'number'
            ? { confidence: o.confidence }
            : {}),
          ...(typeof o.ideaPieceId === 'string'
            ? { ideaPieceId: o.ideaPieceId }
            : {}),
          at: r.createdAt,
        });
      }
      for (const s of Array.isArray(r.researchSteps) ? r.researchSteps : []) {
        const o = (s ?? {}) as Record<string, unknown>;
        if (typeof o.tool !== 'string' || typeof o.label !== 'string') continue;
        steps.push({
          tool: o.tool,
          status: typeof o.status === 'string' ? o.status : 'running',
          label: o.label,
          detail: typeof o.detail === 'string' ? o.detail : null,
        });
      }
    }
    return { findings, steps };
  }
}
