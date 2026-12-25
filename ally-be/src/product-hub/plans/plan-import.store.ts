import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';

export const PLAN_IMPORT_STORE = Symbol('PLAN_IMPORT_STORE');

export interface PlanImportStorePort {
  /** Which of these `sourceRef`s a note already carries (withdrawn ones too: copied once, ever). */
  imported(refs: string[]): Promise<Set<string>>;
  /** Every user with this email, whatever its case, lowest id first. */
  usersByEmail(email: string): Promise<number[]>;
  /**
   * Copies a plan in as its author's note, marked as a plan. False when a note already carries
   * this `sourceRef` (two ticks, or two instances, read the same file).
   */
  insert(row: {
    authorUserId: number;
    body: string;
    sourceRef: string;
  }): Promise<boolean>;
  /** Settings' product owners, in order. */
  ownerIds(): Promise<number[]>;
  /** 12-25: tells someone a plan was left out. The same words never reach anyone twice. */
  tellLeftOut(userId: number, text: string): Promise<boolean>;
}

@Injectable()
export class PlanImportStore implements PlanImportStorePort {
  constructor(private readonly ds: DataSource) {}

  async imported(refs: string[]): Promise<Set<string>> {
    if (!refs.length) return new Set();
    const rows: { sourceRef: string }[] = await this.ds.query(
      `SELECT n."sourceRef" FROM "product_hub_notes" n WHERE n."sourceRef" = ANY($1::text[])`,
      [refs],
    );
    return new Set(rows.map((r) => r.sourceRef));
  }

  async usersByEmail(email: string): Promise<number[]> {
    const rows: { id: number }[] = await this.ds.query(
      `SELECT u."id" FROM "users" u WHERE lower(u."email") = lower($1) ORDER BY u."id" ASC`,
      [email],
    );
    return rows.map((r) => Number(r.id));
  }

  async insert(row: {
    authorUserId: number;
    body: string;
    sourceRef: string;
  }): Promise<boolean> {
    const out: unknown = await this.ds.query(
      `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "input", "sourceRef")
       VALUES ('person', $1, $2, 'plan', $3)
       ON CONFLICT ("sourceRef") WHERE "sourceRef" IS NOT NULL DO NOTHING
       RETURNING "id"`,
      [row.authorUserId, row.body, row.sourceRef],
    );
    return returnedRows(out).length > 0;
  }

  async ownerIds(): Promise<number[]> {
    const [row] = await this.ds.query(
      `SELECT "decisionOwnerUserIds", "productOwnerUserId"
         FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const list = ((row?.decisionOwnerUserIds as number[] | null) ?? []).map(
      Number,
    );
    if (list.length) return list;
    return row?.productOwnerUserId ? [Number(row.productOwnerUserId)] : [];
  }

  async tellLeftOut(userId: number, text: string): Promise<boolean> {
    const out: unknown = await this.ds.query(
      `INSERT INTO "product_hub_notifications" ("userId", "kind", "text")
       SELECT $1::int, 'plan_left_out', $2::varchar
        WHERE NOT EXISTS (SELECT 1 FROM "product_hub_notifications" n
                           WHERE n."kind" = 'plan_left_out' AND n."text" = $2::varchar)
       RETURNING "id"`,
      [userId, text],
    );
    return returnedRows(out).length > 0;
  }
}
