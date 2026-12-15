import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';

/**
 * Email, username and phone are unique within an organisation, not across Ally
 * (migration UsersUniquePerOrganisation1995750000000, docs/multi-org-login.md).
 * Runs only with CHATBOT_STORE_TEST_DB (see shared-store.pg.ts).
 */
describePg('users: unique per organisation (Postgres)', () => {
  let ds: DataSource;

  const add = (
    email: string,
    tenant: string,
    extra: { username?: string; phone?: string | null } = {},
  ) =>
    ds.query(
      `INSERT INTO users (email, name, username, status, tenant_id, phone)
       VALUES ($1, 'x', $2, 'ACTIVE', $3, $4) RETURNING id`,
      [email, extra.username ?? email, tenant, extra.phone ?? null],
    );
  const refusal = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: { code?: string }) => e.code ?? 'unknown',
    );

  beforeAll(async () => {
    ds = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(ds));
  beforeEach(async () => {
    await ds.query(`DELETE FROM users WHERE email LIKE '%@uniq-org.test'`);
  });

  it('lets one email hold an account in two organisations', async () => {
    await add('lee@uniq-org.test', 'tenant-a');
    await add('lee@uniq-org.test', 'tenant-b');
    const rows = await ds.query(
      `SELECT tenant_id FROM users WHERE email = 'lee@uniq-org.test' ORDER BY tenant_id`,
    );
    expect(rows.map((r: { tenant_id: string }) => r.tenant_id)).toEqual([
      'tenant-a',
      'tenant-b',
    ]);
  });

  it('refuses the same email twice in one organisation', async () => {
    await add('lee@uniq-org.test', 'tenant-a');
    expect(
      await refusal(
        add('lee@uniq-org.test', 'tenant-a', {
          username: 'other@uniq-org.test',
        }),
      ),
    ).toBe('23505');
  });

  it('refuses the same username twice in one organisation, allows it in another', async () => {
    await add('a@uniq-org.test', 'tenant-a', {
      username: 'same@uniq-org.test',
    });
    expect(
      await refusal(
        add('b@uniq-org.test', 'tenant-a', { username: 'same@uniq-org.test' }),
      ),
    ).toBe('23505');
    await add('c@uniq-org.test', 'tenant-b', {
      username: 'same@uniq-org.test',
    });
  });

  it('refuses a phone twice in one organisation, allows it in another, and any number of none', async () => {
    await add('a@uniq-org.test', 'tenant-a', { phone: '+910000000001' });
    expect(
      await refusal(
        add('b@uniq-org.test', 'tenant-a', { phone: '+910000000001' }),
      ),
    ).toBe('23505');
    await add('c@uniq-org.test', 'tenant-b', { phone: '+910000000001' });
    await add('d@uniq-org.test', 'tenant-a');
    await add('e@uniq-org.test', 'tenant-a');
  });
});
