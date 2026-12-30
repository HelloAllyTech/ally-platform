import { Injectable } from '@nestjs/common';
import { countableSessionPredicate } from 'src/analytics/util/session-eligibility.util';
import { excludeTestTenants } from 'src/analytics/util/test-tenant.util';
import { UserRole } from 'src/common/constants/user.constants';
import { DataSource } from 'typeorm';
import {
  READ,
  type MetricReading,
  type ReadProblem,
} from './metric-readings.rules';

const DAY_MS = 86_400_000;
const rowsOf = <T>(out: unknown): T[] =>
  (Array.isArray(out) && Array.isArray(out[0]) ? out[0] : out) as T[];

export interface MetricReadingsStorePort {
  /** Metrics due a read, each taken by one server. */
  claimDue(now: Date): Promise<{ id: string; reading: MetricReading }[]>;
  /** How a read went, and when the next one is due. */
  done(id: string, now: Date, problem: ReadProblem | null): Promise<void>;
  activeOrgs(rule: {
    share: number;
    people: number;
    weeks: number;
    start: Date;
    end: Date;
  }): Promise<number>;
}

export const METRIC_READINGS_STORE = Symbol('METRIC_READINGS_STORE');

@Injectable()
export class MetricReadingsStore implements MetricReadingsStorePort {
  constructor(private readonly db: DataSource) {}

  async claimDue(now: Date) {
    const out = await this.db.query(
      `UPDATE "product_hub_metrics" SET "nextReadAt" = $2
        WHERE "id" IN (
          SELECT "id" FROM "product_hub_metrics"
           WHERE "archivedAt" IS NULL AND "reading" IS NOT NULL
             AND ("nextReadAt" IS NULL OR "nextReadAt" <= $1)
           ORDER BY "nextReadAt" NULLS FIRST LIMIT $3 FOR UPDATE SKIP LOCKED)
        RETURNING "id", "reading"`,
      [now, new Date(+now + READ.CLAIM_HOURS * 3_600_000), READ.PER_TICK],
    );
    return rowsOf<{ id: string; reading: MetricReading }>(out);
  }

  async done(id: string, now: Date, problem: ReadProblem | null) {
    const days = problem === 'failed' ? READ.RETRY_DAYS : READ.EVERY_DAYS;
    await this.db.query(
      `UPDATE "product_hub_metrics" SET "nextReadAt" = $2, "readProblem" = $3 WHERE "id" = $1`,
      [id, new Date(+now + days * DAY_MS), problem],
    );
  }

  /** Learners and practice are counted as the Customer page counts them; test organisations left out. */
  async activeOrgs(rule: {
    share: number;
    people: number;
    weeks: number;
    start: Date;
    end: Date;
  }) {
    const [row] = await this.db.query(
      `WITH learners AS (
         SELECT o.id AS org, u.id AS "userId"
           FROM tenants o
           JOIN users u ON (u."tenant_id" = o.id::text OR u."tenant_id" = o.code)
          WHERE o."deletedAt" IS NULL AND ${excludeTestTenants('o.id')}
            AND EXISTS (SELECT 1 FROM user_groups ug JOIN groups g ON g.id = ug."groupId"
                         WHERE ug."userId" = u.id AND g.name = $1)),
       sizes AS (SELECT org, COUNT(DISTINCT "userId")::int AS size FROM learners GROUP BY org),
       weekly AS (
         SELECT l.org, floor(extract(epoch FROM (COALESCE(s."endedAt", s."createdAt") - $2::timestamptz)) / 604800) AS week,
                COUNT(DISTINCT l."userId")::int AS active
           FROM learners l JOIN scenario_sessions s ON s."counselorId" = l."userId"
          WHERE s."eventStatus" = 'COMPLETED' AND ${countableSessionPredicate('s')}
            AND COALESCE(s."endedAt", s."createdAt") >= $2::timestamptz
            AND COALESCE(s."endedAt", s."createdAt") < $3::timestamptz
          GROUP BY 1, 2)
       SELECT COUNT(*)::int AS n FROM (
         SELECT w.org FROM weekly w JOIN sizes z ON z.org = w.org
          WHERE w.active >= $4::int AND w.active * 100 >= $5::int * z.size
          GROUP BY w.org HAVING COUNT(*) >= $6::int) x`,
      [
        UserRole.LEARNER,
        rule.start,
        rule.end,
        rule.people,
        rule.share,
        rule.weeks,
      ],
    );
    return Number(row.n);
  }
}
