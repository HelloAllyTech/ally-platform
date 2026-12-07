import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { DEFAULT_ENABLED_FEATURE_TOGGLE_KEYS } from '../../authorization/constants/admin-feature-toggle.constants';
import { migrateOwnersToAdmins } from './migrate-owners-to-admins';

/** One admin system: Assistant owners move onto organisation-limited Ally admins, on Postgres. */
describePg('migrateOwnersToAdmins (Postgres)', () => {
  let dataSource: DataSource;
  const ids: number[] = [];
  let tenant: string;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    for (const name of ['PLATFORM_ADMIN', 'ASSISTANT_OWNER']) {
      await dataSource.query(
        `INSERT INTO groups (name) SELECT $1::varchar WHERE NOT EXISTS (SELECT 1 FROM groups WHERE name = $1::varchar)`,
        [name],
      );
    }
    [{ id: tenant }] = await dataSource.query(
      `INSERT INTO tenants (name, code) SELECT 'OA test org ' || x, 'oa-' || x FROM (SELECT floor(random() * 1e9)::text AS x) r RETURNING id`,
    );
  });
  afterAll(async () => {
    if (ids.length) {
      for (const table of [
        'admin_tenants',
        'admin_feature_toggles',
        'user_groups',
      ]) {
        await dataSource.query(
          `DELETE FROM ${table} WHERE "userId" = ANY($1)`,
          [ids],
        );
      }
      await dataSource.query(`DELETE FROM users WHERE id = ANY($1)`, [ids]);
    }
    await dataSource.query(`DELETE FROM tenants WHERE id = $1`, [tenant]);
    await closeTestDataSource(dataSource);
  });

  async function owner(
    email: string,
    tenantId: string | null,
  ): Promise<number> {
    const [user] = await dataSource.query(
      `INSERT INTO users (email, name, username, status, tenant_id)
       VALUES ($1, 'Test', $1, 'ACTIVE', $2) RETURNING id`,
      [email, tenantId],
    );
    ids.push(user.id);
    await dataSource.query(
      `INSERT INTO user_groups ("userId", "groupId") SELECT $1, id FROM groups WHERE name = 'ASSISTANT_OWNER'`,
      [user.id],
    );
    await dataSource.query(
      `INSERT INTO admin_feature_toggles ("userId", "featureKey", enabled) VALUES ($1, 'whatsapp_bot', true)`,
      [user.id],
    );
    return user.id;
  }

  const roles = async (id: number) =>
    (
      await dataSource.query(
        `SELECT g.name FROM user_groups ug JOIN groups g ON g.id = ug."groupId" WHERE ug."userId" = $1 ORDER BY 1`,
        [id],
      )
    ).map((r: { name: string }) => r.name);

  it('pins owners to their organisation, switches default-on features off, and skips owners with no organisation', async () => {
    const withOrg = await owner('oa-a@test.local', tenant);
    const noOrg = await owner('oa-b@test.local', null);

    const dry = await migrateOwnersToAdmins(dataSource, { dryRun: true });
    expect(dry.moved.map((m) => m.userId)).toContain(withOrg);
    expect(dry.skipped.map((m) => m.userId)).toContain(noOrg);
    expect(await roles(withOrg)).toEqual(['ASSISTANT_OWNER']);

    await migrateOwnersToAdmins(dataSource, { dryRun: false });

    expect(await roles(withOrg)).toEqual(['PLATFORM_ADMIN']);
    const pinned = await dataSource.query(
      `SELECT "tenantId" FROM admin_tenants WHERE "userId" = $1 AND "deletedAt" IS NULL`,
      [withOrg],
    );
    expect(pinned.map((r: { tenantId: string }) => r.tenantId)).toEqual([
      tenant,
    ]);

    const rows: Array<{ featureKey: string; enabled: boolean }> =
      await dataSource.query(
        `SELECT "featureKey", enabled FROM admin_feature_toggles WHERE "userId" = $1`,
        [withOrg],
      );
    const byKey = new Map(rows.map((r) => [r.featureKey, r.enabled]));
    expect(byKey.get('whatsapp_bot')).toBe(true);
    for (const key of DEFAULT_ENABLED_FEATURE_TOGGLE_KEYS) {
      expect(byKey.get(key)).toBe(false);
    }

    expect(await roles(noOrg)).toEqual(['ASSISTANT_OWNER']);
  });
});
