import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { FirstPracticeReminderService } from '../first-practice-reminder.service';
import {
  ENGAGEMENT_REMINDER_TYPE,
  FIRST_PRACTICE_REMINDER_KIND,
} from '../../constant/engagement-reminder.constant';

/**
 * Who gets the first-practice reminder (OPP-0987), on real Postgres: the column names and casts
 * in the one query that decides it (users.tenant_id is varchar, tenants.id is uuid).
 */
describePg('First-practice reminder candidates (Postgres)', () => {
  let dataSource: DataSource;
  let service: FirstPracticeReminderService;
  const tenant = '6d1f8d1e-0000-4000-8000-00000000f987';
  const off = '6d1f8d1e-0000-4000-8000-00000000f988';
  let learnerGroup: number;
  let nextUser = 909870;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    service = new FirstPracticeReminderService(
      dataSource,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  });

  afterAll(async () => {
    await cleanup();
    await closeTestDataSource(dataSource);
  });

  async function cleanup(): Promise<void> {
    const range = `"userId" >= 909870 AND "userId" < 909970`;
    await dataSource.query(`DELETE FROM in_app_notifications WHERE ${range}`);
    await dataSource.query(
      `DELETE FROM scenario_sessions WHERE "counselorId" >= 909870 AND "counselorId" < 909970`,
    );
    await dataSource.query(`DELETE FROM user_groups WHERE ${range}`);
    await dataSource.query(
      `DELETE FROM users WHERE id >= 909870 AND id < 909970`,
    );
    await dataSource.query(`DELETE FROM tenants WHERE id IN ($1, $2)`, [
      tenant,
      off,
    ]);
  }

  beforeEach(async () => {
    await cleanup();
    const groups = await dataSource.query(
      `SELECT id FROM groups WHERE name = 'LEARNER' LIMIT 1`,
    );
    learnerGroup = groups.length
      ? groups[0].id
      : (
          await dataSource.query(
            `INSERT INTO groups (name) VALUES ('LEARNER') RETURNING id`,
          )
        )[0].id;
    await dataSource.query(
      `INSERT INTO tenants (id, name, code, settings) VALUES
         ($1, 'On', 'fp-on', '{"engagementReminder":{"remindersEnabled":true}}'),
         ($2, 'Off', 'fp-off', '{}')`,
      [tenant, off],
    );
  });

  async function learner(
    opts: {
      hoursAgo?: number;
      tenantId?: string;
      group?: boolean;
      status?: string;
    } = {},
  ): Promise<number> {
    const id = nextUser++;
    await dataSource.query(
      `INSERT INTO users (id, name, email, username, status, tenant_id, "createdAt")
       VALUES ($1, $2, $3, $3, $4, $5, now() - make_interval(hours => $6))`,
      [
        id,
        `Learner ${id}`,
        `l${id}@example.com`,
        opts.status ?? 'ACTIVE',
        opts.tenantId ?? tenant,
        opts.hoursAgo ?? 72,
      ],
    );
    if (opts.group !== false) {
      await dataSource.query(
        `INSERT INTO user_groups ("userId", "groupId") VALUES ($1, $2)`,
        [id, learnerGroup],
      );
    }
    return id;
  }

  const ids = async () =>
    (await service.candidates())
      .filter((c) => c.userId >= 909870 && c.userId < 909970)
      .map((c) => c.userId);

  it('a learner who signed up three days ago and never practised is due one', async () => {
    const u = await learner();
    const [c] = (await service.candidates()).filter((x) => x.userId === u);
    expect(c).toMatchObject({ tenantId: tenant, email: `l${u}@example.com` });
  });

  it('not before 48 hours, not after 7 days', async () => {
    await learner({ hoursAgo: 20 });
    await learner({ hoursAgo: 24 * 8 });
    expect(await ids()).toEqual([]);
  });

  it('skips opted-out tenants, suspended accounts and staff', async () => {
    await learner({ tenantId: off });
    await learner({ status: 'SUSPENDED' });
    await learner({ group: false });
    expect(await ids()).toEqual([]);
  });

  it('skips a learner who finished a roleplay, but not one who only left one unfinished', async () => {
    const finished = await learner();
    const abandoned = await learner();
    for (const [u, status] of [
      [finished, 'ENDED'],
      [abandoned, 'ABANDONED'],
    ] as const) {
      await dataSource.query(
        `INSERT INTO scenario_sessions ("roomId", "scenarioId", "counselorId", status, tenant_id) VALUES ($1, 1, $2, $3, $4)`,
        [`room-${u}`, u, status, tenant],
      );
    }
    expect(await ids()).toEqual([abandoned]);
  });

  it('only once: an earlier first-practice nudge rules it out, a plain reminder does not', async () => {
    const u = await learner();
    const note = (kind: string | null) =>
      dataSource.query(
        `INSERT INTO in_app_notifications ("userId", tenant_id, type, title, body, data) VALUES ($1, $2, $3, 't', 'b', $4)`,
        [u, tenant, ENGAGEMENT_REMINDER_TYPE, kind ? { kind } : null],
      );
    await note(null);
    expect(await ids()).toEqual([u]);
    await note(FIRST_PRACTICE_REMINDER_KIND);
    expect(await ids()).toEqual([]);
  });
});
