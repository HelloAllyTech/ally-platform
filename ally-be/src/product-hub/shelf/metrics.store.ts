import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  METRIC_LIMITS,
  type HubMetric,
  type MetricInput,
} from './metrics.rules';

export interface MetricMeasurement {
  value: number;
  measuredOn: string;
  byName: string | null;
}

export interface MetricsStorePort {
  /** Every metric that isn't archived, with its newest value, oldest first. */
  current(): Promise<HubMetric[]>;
  values(metricIds: string[]): Promise<Map<string, MetricMeasurement[]>>;
  insert(input: MetricInput, userId: number): Promise<string>;
  /** False when there is no such current metric. */
  update(id: string, input: MetricInput): Promise<boolean>;
  archive(id: string): Promise<boolean>;
  addValue(
    id: string,
    v: { value: number; measuredOn: string },
    userId: number,
  ): Promise<boolean>;
}

export const METRICS_STORE = Symbol('METRICS_STORE');

/** TypeORM gives `[rows, count]` for an UPDATE … RETURNING. */
const rowsOf = (out: unknown): unknown[] =>
  Array.isArray(out) && Array.isArray(out[0]) ? out[0] : (out as unknown[]);

const COLUMNS = ['name', 'unit', 'direction', 'how', 'goalId'] as const;

@Injectable()
export class MetricsStore implements MetricsStorePort {
  constructor(private readonly db: DataSource) {}

  current(): Promise<HubMetric[]> {
    return this.db.query(
      `SELECT m."id", m."name", m."unit", m."direction", m."how", m."goalId",
              v."value", to_char(v."measuredOn", 'YYYY-MM-DD') AS "measuredOn"
         FROM "product_hub_metrics" m
         LEFT JOIN LATERAL (
           SELECT x."value", x."measuredOn" FROM "product_hub_metric_values" x
            WHERE x."metricId" = m."id"
            ORDER BY x."measuredOn" DESC, x."createdAt" DESC LIMIT 1) v ON true
        WHERE m."archivedAt" IS NULL
        ORDER BY m."createdAt", m."id" LIMIT $1`,
      [METRIC_LIMITS.CURRENT_MAX],
    );
  }

  async values(metricIds: string[]) {
    const out = new Map<string, MetricMeasurement[]>();
    if (!metricIds.length) return out;
    // One value a day: a correction is a newer row for the same day.
    const rows: (MetricMeasurement & { metricId: string })[] =
      await this.db.query(
        `SELECT d."metricId", d."value", to_char(d."measuredOn", 'YYYY-MM-DD') AS "measuredOn",
                u."name" AS "byName"
           FROM (SELECT DISTINCT ON (v."metricId", v."measuredOn") v.*
                   FROM "product_hub_metric_values" v WHERE v."metricId" = ANY($1::uuid[])
                  ORDER BY v."metricId", v."measuredOn" DESC, v."createdAt" DESC) d
           LEFT JOIN "users" u ON u."id" = d."createdBy"
          ORDER BY d."measuredOn" DESC`,
        [metricIds],
      );
    for (const { metricId, ...v } of rows) {
      const list = out.get(metricId) ?? [];
      if (list.length < METRIC_LIMITS.VALUES_MAX) list.push(v);
      out.set(metricId, list);
    }
    return out;
  }

  async insert(input: MetricInput, userId: number) {
    const [row] = await this.db.query(
      `INSERT INTO "product_hub_metrics" ("name", "unit", "direction", "how", "goalId", "createdBy")
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING "id"`,
      [
        input.name,
        input.unit ?? '',
        input.direction ?? 'up',
        input.how ?? '',
        input.goalId ?? null,
        userId,
      ],
    );
    return row.id as string;
  }

  async update(id: string, input: MetricInput) {
    const set = COLUMNS.filter((c) => input[c] !== undefined);
    const out = await this.db.query(
      `UPDATE "product_hub_metrics"
          SET ${[...set.map((c, i) => `"${c}" = $${i + 2}`), '"updatedAt" = now()'].join(', ')}
        WHERE "id" = $1 AND "archivedAt" IS NULL RETURNING "id"`,
      [id, ...set.map((c) => input[c])],
    );
    return rowsOf(out).length > 0;
  }

  async archive(id: string) {
    const out = await this.db.query(
      `UPDATE "product_hub_metrics" SET "archivedAt" = now(), "updatedAt" = now()
        WHERE "id" = $1 AND "archivedAt" IS NULL RETURNING "id"`,
      [id],
    );
    return rowsOf(out).length > 0;
  }

  async addValue(
    id: string,
    v: { value: number; measuredOn: string },
    userId: number,
  ) {
    const out = await this.db.query(
      `INSERT INTO "product_hub_metric_values" ("metricId", "value", "measuredOn", "createdBy")
       SELECT m."id", $2::double precision, $3::date, $4::int FROM "product_hub_metrics" m
        WHERE m."id" = $1 AND m."archivedAt" IS NULL RETURNING "id"`,
      [id, v.value, v.measuredOn, userId],
    );
    return rowsOf(out).length > 0;
  }
}
