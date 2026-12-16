import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { TenantAnalyticsRepository } from '../tenant-analytics.repository';
import { TenantDepthRepository } from '../tenant-depth.repository';
import { TenantScopeSummaryRepository } from '../tenant-scope-summary.repository';

/**
 * Who can take a course and who has started it (`course-audience.sql.ts`),
 * against a migrated database, through every card that reads it. One
 * organisation of learners covers each rule: cohort limits (a cohort, the
 * "Unassigned" row), enrolled outside a limit, an archived course, enrolled
 * but nothing opened, suspended, staff, another organisation, no name.
 * Everything runs in a transaction that is rolled back.
 */
describePg('Course audience: raw SQL (Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(async () => {
    await closeTestDataSource(dataSource);
  });

  const T = '00000000-0000-4000-8000-0000000000a1';
  const OTHER = '00000000-0000-4000-8000-0000000000a2';
  const COHORT_A = '00000000-0000-4000-8000-0000000000c1';
  const COHORT_B = '00000000-0000-4000-8000-0000000000c2';
  const OPEN = '00000000-0000-4000-8000-0000000000e1';
  const ONLY_A = '00000000-0000-4000-8000-0000000000e2';
  const ONLY_UNASSIGNED = '00000000-0000-4000-8000-0000000000e3';
  const ARCHIVED = '00000000-0000-4000-8000-0000000000e4';
  const NOT_SHARED = '00000000-0000-4000-8000-0000000000e5';

  type Db = { query: (sql: string, p?: unknown[]) => Promise<any> };

  const inRollback = async (fn: (db: Db) => Promise<void>) => {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await fn({ query: (sql, p) => runner.query(sql, p) });
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  };

  /** Ids of the seeded people, by role in the story. */
  interface Seed {
    noCohort: number;
    inA: number;
    inB: number;
    suspended: number;
    otherOrg: number;
    staff: number;
    noName: number;
  }

  const seed = async (db: Db): Promise<Seed> => {
    const [learnerGroup] = await db.query(
      `INSERT INTO groups (name) VALUES ('LEARNER') RETURNING id`,
    );
    const [staffGroup] = await db.query(
      `INSERT INTO groups (name) VALUES ('COUNSELOR_TEST') RETURNING id`,
    );
    const person = async (
      key: string,
      opts: {
        name?: string;
        tenant?: string;
        status?: string;
        group?: number;
      } = {},
    ): Promise<number> => {
      const [u] = await db.query(
        `INSERT INTO users (email, name, status, username, tenant_id)
         VALUES ($1, $2, $3, $1, $4) RETURNING id`,
        [
          `${key}@audience.test`,
          opts.name ?? key,
          opts.status ?? 'ACTIVE',
          opts.tenant ?? T,
        ],
      );
      await db.query(
        `INSERT INTO user_groups ("userId", "groupId") VALUES ($1, $2)`,
        [u.id, opts.group ?? learnerGroup.id],
      );
      return Number(u.id);
    };
    const s: Seed = {
      noCohort: await person('nocohort'),
      inA: await person('ina'),
      inB: await person('inb'),
      suspended: await person('suspended', { status: 'SUSPENDED' }),
      otherOrg: await person('other', { tenant: OTHER }),
      staff: await person('staff', { group: staffGroup.id }),
      noName: await person('noname', { name: '' }),
    };

    await db.query(
      `INSERT INTO tenant_cohorts (id, "tenantId", name) VALUES ($1, $3, 'A'), ($2, $3, 'B')`,
      [COHORT_A, COHORT_B, T],
    );
    await db.query(
      `INSERT INTO tenant_cohort_members ("cohortId", "userId", "tenantId")
       VALUES ($1, $3, $5), ($2, $4, $5)`,
      [COHORT_A, COHORT_B, s.inA, s.inB, T],
    );

    const course = async (id: string, status: string, shared = true) => {
      await db.query(
        `INSERT INTO tracks (id, title, status, "totalItems") VALUES ($1, $2, $3, 2)`,
        [id, `Course ${id.slice(-2)}`, status],
      );
      if (shared) {
        await db.query(
          `INSERT INTO track_tenants ("trackId", "tenantId") VALUES ($1, $2)`,
          [id, T],
        );
      }
    };
    await course(OPEN, 'ACTIVE');
    await course(ONLY_A, 'ACTIVE');
    await course(ONLY_UNASSIGNED, 'ACTIVE');
    await course(ARCHIVED, 'ARCHIVED');
    await course(NOT_SHARED, 'ACTIVE', false);
    await db.query(
      `INSERT INTO track_cohort_restrictions ("trackId", "tenantId", "cohortId")
       VALUES ($1, $3, $4), ($2, $3, NULL)`,
      [ONLY_A, ONLY_UNASSIGNED, T, COHORT_A],
    );

    const [section] = await db.query(
      `INSERT INTO track_sections ("trackId", title, "order") VALUES ($1, 'Module 1', 1) RETURNING id`,
      [OPEN],
    );
    const [item] = await db.query(
      `INSERT INTO track_items ("trackId", "trackSectionId", type, "order", title)
       VALUES ($1, $2, 'QUIZ', 1, 'Item 1') RETURNING id`,
      [OPEN, section.id],
    );

    const enrol = async (
      trackId: string,
      userId: number,
      opts: { completedItems?: number; completedAt?: string } = {},
    ) => {
      // Enrolling stamps startedAt and lastActivityAt, as the app does.
      const [e] = await db.query(
        `INSERT INTO track_enrollments ("trackId", "userId", "tenantId", "startedAt",
                                        "lastActivityAt", "completedItems", "completedAt")
         VALUES ($1, $2, $3, now() - interval '1 day', now() - interval '1 day', $4, $5)
         RETURNING id`,
        [
          trackId,
          userId,
          T,
          opts.completedItems ?? 0,
          opts.completedAt ?? null,
        ],
      );
      return e.id as string;
    };
    // OPEN: pressed Start only; opened an item; finished; suspended enrolled.
    await enrol(OPEN, s.noCohort);
    const opened = await enrol(OPEN, s.inA);
    await db.query(
      `INSERT INTO track_item_progress ("trackEnrollmentId", "trackItemId", "userId", status, "startedAt")
       VALUES ($1, $2, $3, 'IN_PROGRESS', now())`,
      [opened, item.id, s.inA],
    );
    await enrol(OPEN, s.noName, {
      completedItems: 2,
      completedAt: new Date().toISOString(),
    });
    await enrol(OPEN, s.suspended);
    // Outside ONLY_A's cohort, but enrolled: can still take it.
    await enrol(ONLY_A, s.inB);
    // Archived: only those already on it.
    await enrol(ARCHIVED, s.inB);
    return s;
  };

  const byName = (rows: Array<{ name: string; status: string }>) =>
    Object.fromEntries(rows.map((r) => [r.name, r.status]));

  it('lists everyone who can take a course, with who has started it', async () => {
    await inRollback(async (db) => {
      await seed(db);
      const depth = new TenantDepthRepository(db as never);

      const open = await depth.getCourseLearners(T, 'code', OPEN);
      expect(byName(open.rows)).toEqual({
        nocohort: 'notStarted', // pressed Start, opened nothing
        ina: 'inProgress',
        inb: 'notStarted', // never pressed Start
        'noname@audience.test': 'completed', // no name: the email
      });
      expect(open.rows.find((r) => r.name === 'nocohort')?.enrolled).toBe(true);
      expect(open.rows.find((r) => r.name === 'inb')?.enrolled).toBe(false);

      // Limited to cohort A: its member, and B's member who is already on it.
      const onlyA = await depth.getCourseLearners(T, 'code', ONLY_A);
      expect(byName(onlyA.rows)).toEqual({
        ina: 'notStarted',
        inb: 'notStarted',
      });

      // Limited to "Unassigned": only learners in no cohort.
      const unassigned = await depth.getCourseLearners(
        T,
        'code',
        ONLY_UNASSIGNED,
      );
      expect(Object.keys(byName(unassigned.rows)).sort()).toEqual([
        'nocohort',
        'noname@audience.test',
      ]);

      // Archived: nobody new can take it.
      const archived = await depth.getCourseLearners(T, 'code', ARCHIVED);
      expect(Object.keys(byName(archived.rows))).toEqual(['inb']);

      // Not shared with the organisation: nobody.
      const notShared = await depth.getCourseLearners(T, 'code', NOT_SHARED);
      expect(notShared.rows).toEqual([]);
    });
  });

  it('counts the same learners on the course facts, course table and participation', async () => {
    await inRollback(async (db) => {
      await seed(db);
      const summary = new TenantScopeSummaryRepository(db as never);
      const facts = await summary.getCourseFacts(T, 'code', OPEN);
      const value = (key: string) =>
        facts.measures.find((m) => m.key === key)?.value;
      expect({
        canTake: value('canTake'),
        started: value('started'),
        notStarted: value('notStarted'),
        completed: value('completed'),
        completedShare: value('completedShare'),
      }).toEqual({
        canTake: 4,
        started: 2,
        notStarted: 2,
        completed: 1,
        completedShare: 25,
      });

      const analytics = new TenantAnalyticsRepository(db as never);
      const table = await analytics.getCourseUsageRows(T, {
        limit: 50,
        offset: 0,
      } as never);
      const openRow = table.rows.find((r) => r.id === OPEN);
      expect(openRow).toMatchObject({
        learnersAssigned: 4,
        learnersStarted: 2,
        learnersCompleted100: 1,
      });
      expect(table.rows.map((r) => r.id)).not.toContain(NOT_SHARED);

      // One bucket each, by the furthest point on any course.
      const participation = await summary.getCourseParticipation(T, 'code');
      expect(
        Object.fromEntries(participation.measures.map((m) => [m.key, m.value])),
      ).toEqual({
        learnersWithCourses: 4,
        finishedACourse: 1,
        partWay: 1,
        notStartedAny: 2,
      });
    });
  });

  it('shows a learner every course they can take, opened or not', async () => {
    await inRollback(async (db) => {
      const s = await seed(db);
      const summary = new TenantScopeSummaryRepository(db as never);
      const courses = await summary.getLearnerCourses(T, 'code', s.inA);
      expect(
        Object.fromEntries(courses.map((c) => [c.courseId, c.status])),
      ).toEqual({ [OPEN]: 'inProgress', [ONLY_A]: 'notStarted' });
    });
  });

  it('narrows the learner table to who has not started a course', async () => {
    await inRollback(async (db) => {
      await seed(db);
      const analytics = new TenantAnalyticsRepository(db as never);
      const start = new Date(Date.now() - 90 * 86_400_000);
      const end = new Date(Date.now() + 86_400_000);
      const { rows, count } = await analytics.getLearnerUsageRows(
        T,
        start,
        end,
        {
          courseId: OPEN,
          courseStates: ['not_started'],
          limit: 25,
          offset: 0,
        },
      );
      expect(rows.map((r) => r.name).sort()).toEqual(['inb', 'nocohort']);
      expect(count).toBe(2);

      // Pressing Start is not activity: they read as never started.
      const all = await analytics.getLearnerUsageRows(T, start, end, {
        limit: 25,
        offset: 0,
      });
      expect(all.rows.find((r) => r.name === 'nocohort')?.status).toBe(
        'never_started',
      );
      expect(all.rows.map((r) => r.name)).not.toContain('staff');
      expect(all.rows.map((r) => r.name)).not.toContain('suspended');
    });
  });
});
