import {
  type AutoHolder,
  HubJobs,
  type HubRole,
  type JobHolder,
} from './hub-roles.rules';

/** A DataSource, or the EntityManager of the transaction a caller is in. */
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<any>;
}

/** The roles and jobs as they stand. Two small reads, one after the other (one client). */
export async function loadHubJobs(q: Queryable): Promise<HubJobs> {
  const roles: { id: string; name: string; userIds: (number | string)[] }[] =
    await q.query(
      `SELECT r."id", r."name",
              COALESCE(array_agg(p."userId" ORDER BY p."position", p."userId")
                FILTER (WHERE p."userId" IS NOT NULL), '{}') AS "userIds"
         FROM "product_hub_roles" r
         LEFT JOIN "product_hub_role_people" p ON p."roleId" = r."id"
        GROUP BY r."id" ORDER BY r."position", r."createdAt", r."id"`,
    );
  const rows: {
    job: string;
    roleId: string | null;
    userId: number | string | null;
    auto: AutoHolder | null;
  }[] = await q.query(
    `SELECT "job", "roleId", "userId", "auto" FROM "product_hub_job_holders"
      ORDER BY "job", "position"`,
  );
  const holders = new Map<string, JobHolder[]>();
  for (const r of rows) {
    const h: JobHolder = r.roleId
      ? { kind: 'role', roleId: r.roleId }
      : r.userId != null
        ? { kind: 'person', userId: Number(r.userId) }
        : { kind: 'auto', auto: r.auto! };
    holders.set(r.job, [...(holders.get(r.job) ?? []), h]);
  }
  return new HubJobs(
    roles.map((r): HubRole => ({ ...r, userIds: r.userIds.map(Number) })),
    holders,
  );
}
