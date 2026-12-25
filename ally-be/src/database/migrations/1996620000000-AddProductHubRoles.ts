import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Settings › People becomes roles first (12-25, owner), additive only: roles with their people in
 * order, and who does each job (a role, a person, or someone the Hub fills in per idea).
 *
 * Today's settings are carried over, so nobody's part changes: the product owner and the people who
 * accept opportunities become the "Product owner" role; whoever picks leaders, reopens pieces and
 * is told about builds stays. Expertise tags hold nobody, so the product owner answers for each
 * piece (they are who its questions already fall back to); a tag that does hold people becomes a
 * role. The old columns stay and are kept in step by the Settings service.
 */
export class AddProductHubRoles1996620000000 implements MigrationInterface {
  name = 'AddProductHubRoles1996620000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_roles" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "name" varchar(60) NOT NULL,
        "position" int NOT NULL DEFAULT 0,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now()
      )`);
    await q.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_product_hub_roles_name"
        ON "product_hub_roles" (lower("name"))`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_role_people" (
        "roleId" uuid NOT NULL REFERENCES "product_hub_roles" ("id") ON DELETE CASCADE,
        "userId" int NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
        "position" int NOT NULL,
        PRIMARY KEY ("roleId", "userId")
      )`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "product_hub_job_holders" (
        "job" varchar(80) NOT NULL,
        "position" int NOT NULL,
        "roleId" uuid REFERENCES "product_hub_roles" ("id"),
        "userId" int REFERENCES "users" ("id") ON DELETE CASCADE,
        "auto" varchar(30),
        PRIMARY KEY ("job", "position"),
        CONSTRAINT "CHK_product_hub_job_holders_one"
          CHECK (num_nonnulls("roleId", "userId", "auto") = 1),
        CONSTRAINT "CHK_product_hub_job_holders_auto"
          CHECK ("auto" IN ('idea_owner', 'opportunity_leader', 'answerers'))
      )`);
    const [{ n }] = await q.query(
      `SELECT COUNT(*)::int AS "n" FROM "product_hub_roles"`,
    );
    if (n) return;

    const [po]: { id: string }[] = await q.query(
      `INSERT INTO "product_hub_roles" ("name", "position") VALUES ('Product owner', 0) RETURNING "id"`,
    );
    const [s] = await q.query(
      `SELECT "productOwnerUserId", "decisionOwnerUserIds", "buildWatcherUserIds",
              "ownerAssignsLeaders"
         FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const known = async (ids: (number | null | undefined)[]) => {
      const unique = [...new Set(ids.filter((x) => x != null).map(Number))];
      const rows: { id: number | string }[] = await q.query(
        `SELECT "id" FROM "users" WHERE "id" = ANY($1::int[])`,
        [unique],
      );
      const found = new Set(rows.map((r) => Number(r.id)));
      return unique.filter((id) => found.has(id));
    };
    // The product owner first: they own the ideas the agent creates.
    const owners = await known([
      s?.productOwnerUserId,
      ...(s?.decisionOwnerUserIds ?? []),
    ]);
    for (const [position, userId] of owners.entries())
      await q.query(
        `INSERT INTO "product_hub_role_people" ("roleId", "userId", "position") VALUES ($1, $2, $3)`,
        [po.id, userId, position],
      );

    type H = { roleId?: string; userId?: number; auto?: string };
    const PO: H = { roleId: po.id };
    const OWNER: H = { auto: 'idea_owner' };
    const job = async (key: string, holders: H[]) => {
      for (const [position, h] of holders.entries())
        await q.query(
          `INSERT INTO "product_hub_job_holders" ("job", "position", "roleId", "userId", "auto")
           VALUES ($1, $2, $3, $4, $5)`,
          [key, position, h.roleId ?? null, h.userId ?? null, h.auto ?? null],
        );
    };
    const decisions: {
      key: string;
      holderKind: string;
      holderRole: string | null;
      holderUserId: number | null;
    }[] = await q.query(
      `SELECT "key", "holderKind", "holderRole", "holderUserId" FROM "product_hub_decisions"
        WHERE "key" IN ('assign_leader', 'reopen_piece')`,
    );
    const held = async (key: string, fallback: H[]): Promise<H[]> => {
      const d = decisions.find((x) => x.key === key);
      if (d?.holderKind === 'person') {
        const [userId] = await known([d.holderUserId]);
        return userId ? [{ userId }] : fallback;
      }
      return d?.holderRole === 'product_owner' ? [PO] : fallback;
    };

    await job('decide_opportunity', [PO]);
    await job(
      'pick_leader',
      s?.ownerAssignsLeaders ? [PO] : await held('assign_leader', [OWNER]),
    );
    await job(
      'reopen_piece',
      await held('reopen_piece', [OWNER, { auto: 'answerers' }]),
    );
    await job('own_agent_ideas', [PO]);
    await job('told_build', [
      OWNER,
      { auto: 'opportunity_leader' },
      ...(await known(s?.buildWatcherUserIds ?? [])).map((userId) => ({
        userId,
      })),
    ]);

    // An expertise tag with people in it becomes a role.
    const tags: { id: string; name: string; userIds: number[] }[] =
      await q.query(
        `SELECT t."id", t."name", array_agg(pe."userId" ORDER BY pe."position") AS "userIds"
           FROM "product_hub_expertise_tags" t
           JOIN "product_hub_person_expertise" pe ON pe."tagId" = t."id"
          WHERE t."archivedAt" IS NULL GROUP BY t."id" ORDER BY t."position"`,
      );
    const roleOf = new Map<string, string>();
    for (const [i, t] of tags.entries()) {
      const [role]: { id: string }[] = await q.query(
        `INSERT INTO "product_hub_roles" ("name", "position") VALUES ($1, $2)
         ON CONFLICT (lower("name")) DO NOTHING RETURNING "id"`,
        [t.name.slice(0, 60), i + 1],
      );
      if (!role) continue;
      roleOf.set(t.id, role.id);
      for (const [position, userId] of t.userIds.entries())
        await q.query(
          `INSERT INTO "product_hub_role_people" ("roleId", "userId", "position")
           VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [role.id, userId, position],
        );
    }
    const pieces: {
      key: string;
      ideaOwnerAnswers: boolean;
      tagIds: string[] | null;
    }[] = await q.query(
      `SELECT p."key", p."ideaOwnerAnswers",
              array_agg(e."tagId" ORDER BY e."position") FILTER (WHERE e."tagId" IS NOT NULL) AS "tagIds"
         FROM "product_hub_pieces" p
         LEFT JOIN "product_hub_piece_expertise" e ON e."pieceId" = p."id"
        GROUP BY p."id" ORDER BY p."position"`,
    );
    for (const p of pieces) {
      const roles = (p.tagIds ?? [])
        .map((id) => roleOf.get(id))
        .filter((id): id is string => !!id)
        .map((roleId) => ({ roleId }));
      await job(`answers_${p.key}`, [
        ...(p.ideaOwnerAnswers ? [OWNER] : []),
        ...(roles.length ? roles : [PO]),
      ]);
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "product_hub_job_holders"`);
    await q.query(`DROP TABLE IF EXISTS "product_hub_role_people"`);
    await q.query(`DROP TABLE IF EXISTS "product_hub_roles"`);
  }
}
