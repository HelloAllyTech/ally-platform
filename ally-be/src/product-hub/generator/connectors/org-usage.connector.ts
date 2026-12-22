import { Injectable } from '@nestjs/common';
import { countableSessionPredicate } from 'src/analytics/util/session-eligibility.util';
import { excludeTestTenants } from 'src/analytics/util/test-tenant.util';
import { DataSource } from 'typeorm';
import { isoWeek, PackedSignal, SignalConnector } from '../signal-connectors';

const DAY = 86_400_000;
/** An organisation is sent only with this many completed roleplays in one of the two weeks. */
const MIN_SESSIONS = 10;
/** ...and only when its week moved by at least this share. A steady org is not a signal. */
const MIN_CHANGE = 0.3;

/**
 * Usage by organisation (piece 7): completed roleplays per partner organisation, the last 7 days
 * against the 7 before, the same count the Org Health page uses (test organisations left out).
 * Only organisations whose use moved sharply are sent, largest move first. Organisation names
 * are partner names, never a person's.
 */
@Injectable()
export class OrgUsageConnector implements SignalConnector {
  readonly source = 'org_usage' as const;

  constructor(private readonly db: DataSource) {}

  async read(
    _since: Date,
    limit: number,
    now = new Date(),
  ): Promise<PackedSignal[]> {
    const weekStart = new Date(now.getTime() - 7 * DAY);
    const prevStart = new Date(now.getTime() - 14 * DAY);
    const rows: { id: string; name: string; week: number; prev: number }[] =
      await this.db.query(
        `SELECT o.id::text AS "id", o.name AS "name",
                COUNT(*) FILTER (WHERE COALESCE(s."endedAt", s."createdAt") >= $2)::int AS "week",
                COUNT(*) FILTER (WHERE COALESCE(s."endedAt", s."createdAt") < $2)::int AS "prev"
           FROM tenants o
           JOIN scenario_sessions s
             ON (s."tenant_id" = o.id::text OR s."tenant_id" = o.code)
          WHERE o."deletedAt" IS NULL
            AND ${excludeTestTenants('o.id')}
            AND s."eventStatus" = 'COMPLETED'
            AND COALESCE(s."endedAt", s."createdAt") >= $1
            AND COALESCE(s."endedAt", s."createdAt") < $3
            AND ${countableSessionPredicate('s')}
          GROUP BY o.id, o.name`,
        [prevStart, weekStart, now],
      );
    const week = isoWeek(now);
    return rows
      .map((r) => ({ ...r, change: (r.week - r.prev) / Math.max(r.prev, 1) }))
      .filter(
        (r) =>
          Math.max(r.week, r.prev) >= MIN_SESSIONS &&
          Math.abs(r.change) >= MIN_CHANGE,
      )
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
      .slice(0, limit)
      .map((r) => ({
        source: this.source,
        sourceRef: `org_usage:${r.id}:${week}`,
        area: 'Roleplays',
        observed:
          `Usage by organisation: ${r.name} completed ${r.week} roleplays in the last 7 days, ` +
          `against ${r.prev} the week before (${r.change > 0 ? '+' : ''}${Math.round(r.change * 100)}%)`,
        count: r.week,
        rate: r.change,
        seenAt: now.toISOString(),
      }));
  }
}
