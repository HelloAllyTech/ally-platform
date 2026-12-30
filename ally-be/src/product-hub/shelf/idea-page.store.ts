import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IDEA_LOCK_NAMESPACE } from '../pieces/pieces.constants';
import type { MiniPrd } from '../generator/mini-prd.rules';
import type { OnePage } from './one-page.rules';
import { IDEA_PAGE } from './shelf.constants';

export interface IdeaPageCheck {
  key: 'believable' | 'objection_answered' | 'not_built' | 'checkable';
  /** Empty: the critic did not say. */
  answer: 'yes' | 'fix' | 'no' | '';
  evidence: string;
}

export interface IdeaPageRow {
  id: string;
  ideaId: string;
  prdVersion: number;
  editedBy: number | null;
  onePage: OnePage | null;
  miniPrd: MiniPrd | null;
  status: 'working' | 'done' | 'failed';
  passed: boolean;
  fault: string | null;
  against: string | null;
  checks: IdeaPageCheck[];
  createdAt: Date;
}

export type IdeaPageStart = Pick<
  IdeaPageRow,
  'ideaId' | 'prdVersion' | 'editedBy' | 'onePage' | 'miniPrd'
> & { capUsd: number };

export type IdeaPageResult = Pick<
  IdeaPageRow,
  'onePage' | 'miniPrd' | 'passed' | 'fault' | 'against' | 'checks'
> & { status: 'done' | 'failed'; costUsd: number };

export interface IdeaPageStorePort {
  latest(ideaId: string): Promise<IdeaPageRow | null>;
  one(id: string): Promise<IdeaPageRow | null>;
  /**
   * One at a time per idea, and none while a product owner has it. `day_done`: checked enough since
   * `since`.
   */
  start(
    row: IdeaPageStart,
    since: Date,
  ): Promise<{ id: string } | 'busy' | 'sent' | 'day_done'>;
  finish(id: string, r: IdeaPageResult): Promise<void>;
}

export const IDEA_PAGE_STORE = Symbol('IDEA_PAGE_STORE');

/** One cut off by a deploy or a crash reads as failed, so it can be tried again. */
const COLUMNS = `"id", "ideaId", "prdVersion", "editedBy", "onePage", "miniPrd", "passed", "fault", "against",
  "checks", "createdAt",
  CASE WHEN "status" = 'working' AND "createdAt" < now() - interval '${IDEA_PAGE.STALE_MINUTES} minutes'
       THEN 'failed' ELSE "status" END AS "status"`;

const json = (v: unknown) => (v == null ? null : JSON.stringify(v));

@Injectable()
export class IdeaPageStore implements IdeaPageStorePort {
  constructor(private readonly db: DataSource) {}

  async latest(ideaId: string): Promise<IdeaPageRow | null> {
    const [row] = await this.db.query(
      `SELECT ${COLUMNS} FROM "product_hub_idea_pages"
        WHERE "ideaId" = $1 ORDER BY "createdAt" DESC, "id" LIMIT 1`,
      [ideaId],
    );
    return row ?? null;
  }

  async one(id: string): Promise<IdeaPageRow | null> {
    const [row] = await this.db.query(
      `SELECT ${COLUMNS} FROM "product_hub_idea_pages" WHERE "id" = $1`,
      [id],
    );
    return row ?? null;
  }

  async start(row: IdeaPageStart, since: Date) {
    return this.db.transaction(async (m) => {
      // The lock a send takes too, so a page never changes under one being sent.
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
        IDEA_LOCK_NAMESPACE,
        row.ideaId,
      ]);
      const [n] = await m.query(
        `SELECT count(*) FILTER (WHERE "createdAt" >= $2)::int AS "today",
                count(*) FILTER (WHERE "status" = 'working' AND "createdAt" >=
                  now() - interval '${IDEA_PAGE.STALE_MINUTES} minutes')::int AS "working",
                EXISTS (SELECT 1 FROM "product_hub_owner_decisions" d
                         WHERE d."ideaId" = $1 AND d."status" = 'waiting') AS "sent"
           FROM "product_hub_idea_pages" WHERE "ideaId" = $1`,
        [row.ideaId, since],
      );
      if (n.sent) return 'sent' as const;
      if (n.working) return 'busy' as const;
      if (n.today >= IDEA_PAGE.CHECKS_PER_DAY) return 'day_done' as const;
      const [out] = await m.query(
        `INSERT INTO "product_hub_idea_pages"
           ("ideaId", "prdVersion", "editedBy", "onePage", "miniPrd", "capUsd", "createdAt")
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, clock_timestamp()) RETURNING "id"`,
        [
          row.ideaId,
          row.prdVersion,
          row.editedBy,
          json(row.onePage),
          json(row.miniPrd),
          row.capUsd,
        ],
      );
      return { id: out.id as string };
    });
  }

  async finish(id: string, r: IdeaPageResult) {
    await this.db.query(
      `UPDATE "product_hub_idea_pages"
          SET "status" = $2, "onePage" = $3::jsonb, "miniPrd" = $4::jsonb, "passed" = $5, "fault" = $6,
              "against" = $7, "checks" = $8::jsonb, "costUsd" = $9, "finishedAt" = now()
        WHERE "id" = $1 AND "status" = 'working'`,
      [
        id,
        r.status,
        json(r.onePage),
        json(r.miniPrd),
        r.passed,
        r.fault,
        r.against,
        JSON.stringify(r.checks),
        r.costUsd,
      ],
    );
  }
}
