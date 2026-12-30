import { Injectable } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { FEATURE_TOGGLES } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PosthogQueryService } from 'src/ux-signals/service/posthog-query.service';
import { routeTemplate } from '../util/route-template.util';

interface EndpointUse {
  method: string;
  path: string;
  hits: number;
  refused: number;
}

interface ExpressLayer {
  route?: { path?: unknown; methods?: Record<string, boolean> };
}

/** Ids and tokens in a page's address say nothing about the screen and could name a person. */
export const screenOf = (path: string): string =>
  path
    .split('/')
    .map((s) =>
      /^\d+$/.test(s) || /[@%]/.test(s) || s.length > 24 ? ':id' : s,
    )
    .join('/');

/**
 * What production knows about whether code is used, for the code cleanup routine. Read-only and
 * counts only. Each answer says since when it has been measuring, because no record of use is only
 * evidence when something was watching.
 */
@Injectable()
export class CleanupEvidenceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly adapterHost: HttpAdapterHost,
    private readonly posthog: PosthogQueryService,
  ) {}

  /**
   * Routes answered successfully at most `maxHits` times in the window, grouped by their base and
   * written after it, so that all of them fit in one MCP answer.
   */
  async endpoints(days: number, maxHits: number) {
    const [measured] = await this.dataSource.query(
      `SELECT min("day")::text AS "since", count(DISTINCT "day")::int AS "days"
         FROM "endpoint_usage_daily"`,
    );
    const rows: EndpointUse[] = await this.dataSource.query(
      `SELECT "method", "route" AS "path", sum("hits")::int AS "hits",
              sum("refused")::int AS "refused"
         FROM "endpoint_usage_daily"
        WHERE "day" > (now() AT TIME ZONE 'UTC')::date - $1::int
        GROUP BY "method", "route"`,
      [days],
    );
    const used = new Map<string, { hits: number; refused: number }>();
    for (const r of rows)
      for (const key of [`${r.method} ${r.path}`, `ALL ${r.path}`]) {
        const { hits = 0, refused = 0 } = used.get(key) ?? {};
        used.set(key, { hits: hits + r.hits, refused: refused + r.refused });
      }
    const groups = new Map<string, { total: number; quiet: string[] }>();
    const routes = this.routes();
    for (const { method, path } of routes) {
      const base = path.split('/').slice(0, 3).join('/');
      const group = groups.get(base) ?? { total: 0, quiet: [] };
      groups.set(base, group);
      group.total += 1;
      const { hits = 0, refused = 0 } = used.get(`${method} ${path}`) ?? {};
      if (hits - refused > maxHits) continue;
      const calls = hits ? ` (${hits} calls, ${refused} refused)` : '';
      group.quiet.push(`${method} ${path.slice(base.length) || '/'}${calls}`);
    }
    return {
      measuredSince: measured?.since ?? null,
      daysMeasured: measured?.days ?? 0,
      windowDays: days,
      totalRoutes: routes.length,
      groups: [...groups]
        .filter(([, g]) => g.quiet.length)
        .map(([base, g]) => ({ base, ...g }))
        .sort((a, b) => b.quiet.length - a.quiet.length),
    };
  }

  /** Every route the running app serves, so one that was never called still shows. */
  private routes(): Array<{ method: string; path: string }> {
    const app = this.adapterHost.httpAdapter.getInstance<{
      router?: { stack?: ExpressLayer[] };
    }>();
    const seen = new Set<string>();
    for (const { route } of app.router?.stack ?? []) {
      const path = routeTemplate(route?.path);
      if (!path) continue;
      const methods = Object.keys(route?.methods ?? {});
      // `@All()` registers every HTTP method there is; it is one endpoint to us.
      for (const m of methods.length > 5 ? ['all'] : methods)
        seen.add(`${m.toUpperCase()} ${path}`);
    }
    return [...seen].map((key) => {
      const [method, path] = key.split(' ');
      return { method, path };
    });
  }

  /** Tables nothing has written to since Postgres last reset its statistics. Rows are estimates. */
  async tables() {
    const [stats] = await this.dataSource.query(
      `SELECT "stats_reset" AS "since" FROM "pg_stat_database"
        WHERE "datname" = current_database()`,
    );
    const tables = await this.dataSource.query(
      `SELECT "relname" AS "table", "n_live_tup"::int AS "rows",
              ("seq_scan" + coalesce("idx_scan", 0))::bigint::text AS "reads"
         FROM "pg_stat_user_tables"
        WHERE "schemaname" = current_schema()
          AND "n_tup_ins" + "n_tup_upd" + "n_tup_del" = 0
        ORDER BY "relname"`,
    );
    return { measuredSince: stats?.since ?? null, unwritten: tables };
  }

  /** How many people have each admin feature switched on. */
  async toggles() {
    const rows: Array<{ key: string; on: number; off: number }> =
      await this.dataSource.query(
        `SELECT "featureKey" AS "key",
                count(*) FILTER (WHERE "enabled")::int AS "on",
                count(*) FILTER (WHERE NOT "enabled")::int AS "off"
           FROM "admin_feature_toggles" GROUP BY "featureKey"`,
      );
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return FEATURE_TOGGLES.map((t) => ({
      key: t.key,
      label: t.label,
      onByDefault: t.defaultEnabled ?? false,
      peopleOn: byKey.get(t.key)?.on ?? 0,
      peopleOff: byKey.get(t.key)?.off ?? 0,
    }));
  }

  /** Web screens people opened, by PostHog. A screen that is not listed was not seen opened. */
  async screens(days: number) {
    if (!this.posthog.enabled) return { available: false, screens: [] };
    const { results } = await this.posthog.query(
      `SELECT properties.$host, properties.$pathname, count(), max(toDate(timestamp))
         FROM events
        WHERE event = '$pageview' AND timestamp > now() - INTERVAL ${Math.trunc(days)} DAY
        GROUP BY 1, 2 LIMIT 10000`,
    );
    const screens = new Map<
      string,
      { host: string; path: string; views: number; lastOpened: string }
    >();
    for (const [host, path, views, last] of results) {
      const row = {
        host: String(host ?? ''),
        path: screenOf(String(path ?? '')),
        views: Number(views),
        lastOpened: String(last),
      };
      // The anonymous talker page is never looked at, not even as a count.
      if (/^\/talk(\/|$)/.test(row.path)) continue;
      const seen = screens.get(`${row.host} ${row.path}`);
      if (seen) {
        seen.views += row.views;
        if (row.lastOpened > seen.lastOpened) seen.lastOpened = row.lastOpened;
      } else screens.set(`${row.host} ${row.path}`, row);
    }
    return {
      available: true,
      windowDays: days,
      complete: results.length < 10000,
      screens: [...screens.values()].sort((a, b) => a.views - b.views),
    };
  }
}
