import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  METRIC_LIMITS,
  type HubMetric,
  type HubMetricReadState,
  type MetricGoalRow,
  type MetricInput,
} from './metrics.rules';

export interface MetricMeasurement {
  value: number;
  measuredOn: string;
  byName: string | null;
  /** Read by Ally itself. */
  auto: boolean;
}

export interface MetricsStorePort {
  /** Every metric that isn't archived, with its newest value, oldest first. */
  current(): Promise<HubMetric[]>;
  values(metricIds: string[]): Promise<Map<string, MetricMeasurement[]>>;
  /** Which metrics read themselves, and how the last try went. */
  readStates(ids: string[]): Promise<Map<string, HubMetricReadState>>;
  /** The Strategy statement behind each linked metric: then, and now. */
  goals(ids: string[]): Promise<Map<string, MetricGoalRow>>;
  insert(input: MetricInput, userId: number): Promise<string>;
  /** False when there is no such current metric. */
  update(id: string, input: MetricInput): Promise<boolean>;
  archive(id: string): Promise<boolean>;
  addValue(
    id: string,
    v: { value: number; measuredOn: string },
    /** Null: Ally read it itself. */
    userId: number | null,
  ): Promise<boolean>;
}

export const METRICS_STORE = Symbol('METRICS_STORE');

/** TypeORM gives `[rows, count]` for an UPDATE … RETURNING. */
const rowsOf = (out: unknown): unknown[] =>
  Array.isArray(out) && Array.isArray(out[0]) ? out[0] : (out as unknown[]);

const COLUMNS = ['name', 'unit', 'direction', 'how', 'goalId'] as const;

/** What a statement says now, from its id. */
const SAID = (id: string) =>
  `(SELECT e."statement" FROM "strategy_elements" e WHERE e."id"::text = ${id})`;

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
                u."name" AS "byName", d."createdBy" IS NULL AS "auto"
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

  async readStates(ids: string[]) {
    const rows: (HubMetricReadState & { id: string })[] = ids.length
      ? await this.db.query(
          `SELECT "id", "reading", "readProblem" FROM "product_hub_metrics" WHERE "id" = ANY($1::uuid[])`,
          [ids],
        )
      : [];
    return new Map(rows.map(({ id, ...state }) => [id, state]));
  }

  async goals(ids: string[]) {
    const rows: (MetricGoalRow & { id: string })[] = ids.length
      ? await this.db.query(
          `SELECT m."id", m."goalStatement" AS "was", e."statement", s."title" AS "section",
                  (e."id" IS NOT NULL AND e."retiredAt" IS NULL AND s."id" IS NOT NULL) AS "inForce"
             FROM "product_hub_metrics" m
             LEFT JOIN "strategy_elements" e ON e."id"::text = m."goalId"
             LEFT JOIN "strategy_sections" s ON s."key" = e."sectionKey" AND s."status" = 'active'
            WHERE m."id" = ANY($1::uuid[]) AND m."goalId" IS NOT NULL`,
          [ids],
        )
      : [];
    return new Map(rows.map(({ id, ...row }) => [id, row]));
  }

  async insert(input: MetricInput, userId: number) {
    const [row] = await this.db.query(
      `INSERT INTO "product_hub_metrics" ("name", "unit", "direction", "how", "goalId", "createdBy", "reading", "goalStatement")
       VALUES ($1, $2, $3, $4, $5::varchar, $6, $7::jsonb, ${SAID('$5::varchar')}) RETURNING "id"`,
      [
        input.name,
        input.unit ?? '',
        input.direction ?? 'up',
        input.how ?? '',
        input.goalId ?? null,
        userId,
        input.reading ? JSON.stringify(input.reading) : null,
      ],
    );
    return row.id as string;
  }

  async update(id: string, input: MetricInput) {
    const set = COLUMNS.filter((c) => input[c] !== undefined);
    const out = await this.db.query(
      `UPDATE "product_hub_metrics"
          SET ${[
            ...set.map(
              (c, i) =>
                `"${c}" = $${i + 2}${c === 'goalId' ? '::varchar' : ''}`,
            ),
            // Picked, or confirmed: this is what the strategy says today.
            ...set.flatMap((c, i) =>
              c === 'goalId'
                ? [`"goalStatement" = ${SAID(`$${i + 2}::varchar`)}`]
                : [],
            ),
            // Read another way from now on: due at once, and the last try no longer counts.
            ...(input.reading === undefined
              ? []
              : [
                  `"reading" = $${set.length + 2}::jsonb`,
                  '"nextReadAt" = NULL',
                  '"readProblem" = NULL',
                ]),
            '"updatedAt" = now()',
          ].join(', ')}
        WHERE "id" = $1 AND "archivedAt" IS NULL RETURNING "id"`,
      [
        id,
        ...set.map((c) => input[c]),
        ...(input.reading === undefined
          ? []
          : [input.reading ? JSON.stringify(input.reading) : null]),
      ],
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
    userId: number | null,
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
