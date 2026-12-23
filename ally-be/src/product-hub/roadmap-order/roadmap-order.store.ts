import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { OrderRow } from './roadmap-order.rules';

export interface OrderPassRow {
  status: 'ordered' | 'failed';
  fingerprint: string;
  createdAt: Date;
}

export interface RoadmapOrderStorePort {
  rows(): Promise<OrderRow[]>;
  /**
   * Reads the order again under a lock and writes what `fn` returns, so an agent pass and a
   * person's move never overwrite each other. Rows it leaves out are untouched.
   */
  write(fn: (rows: OrderRow[]) => Omit<OrderRow, 'updatedAt'>[]): Promise<void>;
  lastPass(): Promise<OrderPassRow | null>;
  passesSince(since: Date): Promise<number>;
  addPass(p: {
    status: 'ordered' | 'failed';
    fingerprint: string;
    items: number;
    model: string | null;
    costUsd: number;
    error: string | null;
  }): Promise<void>;
  /** The latest written PRD's summary and what it depends on, by code. */
  prdFacts(
    codes: string[],
  ): Promise<Map<string, { summary: string | null; dependsOn: string | null }>>;
}

export const ROADMAP_ORDER_STORE = Symbol('ROADMAP_ORDER_STORE');

const LOCK = `SELECT pg_advisory_xact_lock(hashtext('product_hub_roadmap_order'))`;

@Injectable()
export class RoadmapOrderStore implements RoadmapOrderStorePort {
  constructor(private readonly db: DataSource) {}

  private read(m: DataSource | EntityManager): Promise<OrderRow[]> {
    return m.query(
      `SELECT "code", "position", "reason", "pinnedBy", "pinnedAt", "updatedAt"
         FROM "product_hub_roadmap_order" ORDER BY "position"`,
    );
  }

  rows() {
    return this.read(this.db);
  }

  async write(fn: (rows: OrderRow[]) => Omit<OrderRow, 'updatedAt'>[]) {
    await this.db.transaction(async (m) => {
      await m.query(LOCK);
      const next = fn(await this.read(m));
      if (!next.length) return;
      await m.query(
        `INSERT INTO "product_hub_roadmap_order" ("code", "position", "reason", "pinnedBy", "pinnedAt")
         SELECT x."code", x."position", x."reason", x."pinnedBy", x."pinnedAt"
           FROM jsonb_to_recordset($1::jsonb)
             AS x("code" varchar, "position" int, "reason" varchar, "pinnedBy" int, "pinnedAt" timestamptz)
         ON CONFLICT ("code") DO UPDATE SET
           "position" = EXCLUDED."position", "reason" = EXCLUDED."reason",
           "pinnedBy" = EXCLUDED."pinnedBy", "pinnedAt" = EXCLUDED."pinnedAt", "updatedAt" = now()`,
        [JSON.stringify(next)],
      );
    });
  }

  async lastPass() {
    const [row] = await this.db.query(
      `SELECT "status", "fingerprint", "createdAt" FROM "product_hub_roadmap_order_passes"
        ORDER BY "createdAt" DESC LIMIT 1`,
    );
    return row ?? null;
  }

  async passesSince(since: Date) {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_roadmap_order_passes" WHERE "createdAt" >= $1`,
      [since],
    );
    return Number(row?.n ?? 0);
  }

  async addPass(p: Parameters<RoadmapOrderStorePort['addPass']>[0]) {
    await this.db.query(
      `INSERT INTO "product_hub_roadmap_order_passes"
         ("status", "fingerprint", "items", "model", "costUsd", "error")
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        p.status,
        p.fingerprint,
        p.items,
        p.model,
        p.costUsd,
        p.error?.slice(0, 300) ?? null,
      ],
    );
  }

  async prdFacts(codes: string[]) {
    const section = (key: string) =>
      `COALESCE(v."body"->'edits'->'${key}'->>'markdown', v."body"->'content'->'${key}'->>'text')`;
    const rows: {
      code: string;
      summary: string | null;
      dependsOn: string | null;
    }[] = await this.db.query(
      `SELECT o."code", ${section('summary')} AS "summary", ${section('dependsOn')} AS "dependsOn"
         FROM "product_hub_opportunities" o
         JOIN LATERAL (
           SELECT p."body" FROM "product_hub_prd_versions" p
            WHERE p."ideaId" = o."ideaId" AND p."status" = 'written' AND p."version" IS NOT NULL
            ORDER BY p."version" DESC LIMIT 1) v ON true
        WHERE o."code" = ANY($1)`,
      [codes],
    );
    return new Map(
      rows.map((r) => [r.code, { summary: r.summary, dependsOn: r.dependsOn }]),
    );
  }
}
