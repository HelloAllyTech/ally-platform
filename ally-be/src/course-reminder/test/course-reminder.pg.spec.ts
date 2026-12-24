import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { CreateCourseReminders1996580000000 } from '../../database/migrations/1996580000000-CreateCourseReminders';
import { CourseReminderEvaluatorService } from '../service/course-reminder-evaluator.service';
import { COURSE_REMINDER_TYPE } from '../constant/course-reminder.constant';

/**
 * Who gets a course reminder (OPP-1055), on real Postgres: the column names and casts in the
 * one query that decides it (users.tenant_id is varchar, the settings' tenantId is uuid).
 */
describePg('Course reminder candidates (Postgres)', () => {
  let dataSource: DataSource;
  let evaluator: CourseReminderEvaluatorService;
  const tenant = '6d1f8d1e-0000-4000-8000-00000000c055';
  const other = '6d1f8d1e-0000-4000-8000-00000000c056';
  const trackA = '6d1f8d1e-0000-4000-8000-0000000000a1';
  const trackB = '6d1f8d1e-0000-4000-8000-0000000000b1';
  let learnerGroup: number;
  let nextUser = 905500;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    await new CreateCourseReminders1996580000000().up(
      dataSource.createQueryRunner(),
    );
    evaluator = new CourseReminderEvaluatorService(
      dataSource,
      {} as never,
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
    await dataSource.query(
      `DELETE FROM course_reminder_settings WHERE "tenantId" IN ($1, $2)`,
      [tenant, other],
    );
    await dataSource.query(
      `DELETE FROM course_reminder_opt_outs WHERE "trackId" IN ($1, $2)`,
      [trackA, trackB],
    );
    await dataSource.query(
      `DELETE FROM in_app_notifications WHERE "userId" >= 905500 AND "userId" < 905600`,
    );
    await dataSource.query(
      `DELETE FROM track_enrollments WHERE "trackId" IN ($1, $2)`,
      [trackA, trackB],
    );
    await dataSource.query(
      `DELETE FROM track_tenants WHERE "trackId" IN ($1, $2)`,
      [trackA, trackB],
    );
    await dataSource.query(`DELETE FROM tracks WHERE id IN ($1, $2)`, [
      trackA,
      trackB,
    ]);
    await dataSource.query(
      `DELETE FROM user_groups WHERE "userId" >= 905500 AND "userId" < 905600`,
    );
    await dataSource.query(
      `DELETE FROM users WHERE id >= 905500 AND id < 905600`,
    );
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
    for (const [id, title] of [
      [trackA, 'Course A'],
      [trackB, 'Course B'],
    ]) {
      await dataSource.query(
        `INSERT INTO tracks (id, title, status, "totalItems") VALUES ($1, $2, 'ACTIVE', 6)`,
        [id, title],
      );
      await dataSource.query(
        `INSERT INTO track_tenants ("trackId", "tenantId") VALUES ($1, $2)`,
        [id, tenant],
      );
    }
    await dataSource.query(
      `INSERT INTO course_reminder_settings ("tenantId", "trackId", enabled, "dueAt") VALUES ($1, $2, true, now() + interval '10 days'), ($1, $3, true, NULL)`,
      [tenant, trackA, trackB],
    );
  });

  async function learner(
    opts: { tenantId?: string; group?: boolean; status?: string } = {},
  ): Promise<number> {
    const id = nextUser++;
    await dataSource.query(
      `INSERT INTO users (id, name, email, username, status, tenant_id) VALUES ($1, $2, $3, $3, $4, $5)`,
      [
        id,
        `Learner ${id}`,
        `l${id}@example.com`,
        opts.status ?? 'ACTIVE',
        opts.tenantId ?? tenant,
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

  async function enrol(
    userId: number,
    trackId: string,
    opts: { idleDays?: number; done?: boolean } = {},
  ): Promise<void> {
    await dataSource.query(
      `INSERT INTO track_enrollments ("trackId", "userId", "startedAt", "lastActivityAt", "completedAt", "completedItems")
       VALUES ($1, $2, now() - interval '20 days', now() - make_interval(days => $3), $4, 2)`,
      [trackId, userId, opts.idleDays ?? 5, opts.done ? new Date() : null],
    );
  }

  const ids = async () =>
    (await evaluator.candidates())
      .filter((c) => c.userId >= 905500)
      .map((c) => c.userId);

  it('a learner idle on a started course is due one, with its details', async () => {
    const u = await learner();
    await enrol(u, trackA);
    const [c] = (await evaluator.candidates()).filter((x) => x.userId === u);
    expect(c).toMatchObject({
      tenantId: tenant,
      trackId: trackA,
      courseTitle: 'Course A',
      totalItems: 6,
      completedItems: 2,
      email: `l${u}@example.com`,
    });
    expect(c.dueAt).toBeInstanceOf(Date);
  });

  it('one per learner: the course with a due date first', async () => {
    const u = await learner();
    await enrol(u, trackB, { idleDays: 9 });
    await enrol(u, trackA, { idleDays: 3 });
    const mine = (await evaluator.candidates()).filter((x) => x.userId === u);
    expect(mine).toHaveLength(1);
    expect(mine[0].trackId).toBe(trackA);
  });

  it('skips finished, recently active, opted-out, suspended, non-learner and other-org learners', async () => {
    const done = await learner();
    await enrol(done, trackA, { done: true });
    const active = await learner();
    await enrol(active, trackA, { idleDays: 1 });
    const optedOut = await learner();
    await enrol(optedOut, trackA);
    await dataSource.query(
      `INSERT INTO course_reminder_opt_outs ("userId", "trackId") VALUES ($1, $2)`,
      [optedOut, trackA],
    );
    const suspended = await learner({ status: 'SUSPENDED' });
    await enrol(suspended, trackA);
    const staff = await learner({ group: false });
    await enrol(staff, trackA);
    const elsewhere = await learner({ tenantId: other });
    await enrol(elsewhere, trackA);
    expect(await ids()).toEqual([]);
  });

  it('nothing for a course whose reminders are off, or that is no longer assigned', async () => {
    const u = await learner();
    await enrol(u, trackA);
    await dataSource.query(
      `UPDATE course_reminder_settings SET enabled = false WHERE "trackId" = $1`,
      [trackA],
    );
    expect(await ids()).toEqual([]);
    await dataSource.query(
      `UPDATE course_reminder_settings SET enabled = true WHERE "trackId" = $1`,
      [trackA],
    );
    await dataSource.query(
      `UPDATE track_tenants SET "deletedAt" = now() WHERE "trackId" = $1`,
      [trackA],
    );
    expect(await ids()).toEqual([]);
  });

  it('waits two days after any course reminder, Guide nudge or engagement reminder', async () => {
    const u = await learner();
    await enrol(u, trackA);
    const note = (type: string, daysAgo: number) =>
      dataSource.query(
        `INSERT INTO in_app_notifications ("userId", tenant_id, type, title, body, "createdAt") VALUES ($1, $2, $3, 't', 'b', now() - make_interval(days => $4))`,
        [u, tenant, type, daysAgo],
      );
    await note(COURSE_REMINDER_TYPE, 1);
    expect(await ids()).toEqual([]);
    await dataSource.query(
      `DELETE FROM in_app_notifications WHERE "userId" = $1`,
      [u],
    );
    await note('ALLY_GUIDE_OUTREACH', 1);
    expect(await ids()).toEqual([]);
    await dataSource.query(
      `DELETE FROM in_app_notifications WHERE "userId" = $1`,
      [u],
    );
    await note(COURSE_REMINDER_TYPE, 3);
    expect(await ids()).toEqual([u]);
  });
});
