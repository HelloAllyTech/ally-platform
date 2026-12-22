import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { LearnerDataAnalyticsRepository } from '../learner-data-analytics.repository';

/**
 * The learner-data reads against a migrated database. One story covers each rule: a learner in the
 * organisation, one in another organisation, one in a test organisation, a staff account that is
 * not a learner; soft-deleted submissions, a locked item and a preview roleplay that must not
 * count; a chatbot in the organisation, one in a test organisation and one with no chats.
 * Everything runs in a transaction that is rolled back.
 */
describePg('Learner data analytics: raw SQL (Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(async () => {
    await closeTestDataSource(dataSource);
  });

  const ORG = '00000000-0000-4000-8000-0000000000b1';
  const OTHER = '00000000-0000-4000-8000-0000000000b2';
  const TEST_ORG = '00000000-0000-4000-8000-0000000000b3';
  const COURSE = '00000000-0000-4000-8000-0000000000d1';
  const EMPTY_COURSE = '00000000-0000-4000-8000-0000000000d2';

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

  const repo = (db: Db) =>
    new LearnerDataAnalyticsRepository(db as unknown as DataSource);

  interface Seed {
    bots: string[];
    alice: number;
    bob: number;
    carol: number;
    tester: number;
    staff: number;
    quizItem: string;
    journalItem: string;
    annotationItem: string;
    lockedItem: string;
    bot: string;
    testBot: string;
  }

  const seed = async (db: Db): Promise<Seed> => {
    await db.query(
      `INSERT INTO tenants (id, name, code, "isTestOrganization") VALUES
         ($1, 'Org', 'org-ld', false), ($2, 'Other', 'other-ld', false),
         ($3, 'Test', 'test-ld', true)`,
      [ORG, OTHER, TEST_ORG],
    );
    const [learner] = await db.query(
      `INSERT INTO groups (name) VALUES ('LEARNER') RETURNING id`,
    );
    const [staffGroup] = await db.query(
      `INSERT INTO groups (name) VALUES ('COUNSELOR_TEST') RETURNING id`,
    );
    const person = async (
      key: string,
      tenant: string,
      group = learner.id,
      lastActive: string | null = null,
    ): Promise<number> => {
      const [u] = await db.query(
        // An explicit id past the largest one: rows left by other specs can sit ahead of the sequence.
        `INSERT INTO users (id, email, name, status, username, tenant_id, "lastActiveAt")
         VALUES ((SELECT COALESCE(MAX(id), 0) + 1 FROM users), $1, $2, 'ACTIVE', $1, $3, $4)
         RETURNING id`,
        [`${key}@learner-data.test`, key, tenant, lastActive],
      );
      await db.query(
        `INSERT INTO user_groups ("userId", "groupId") VALUES ($1, $2)`,
        [u.id, group],
      );
      return Number(u.id);
    };
    const alice = await person('alice', ORG, learner.id, '2026-12-10');
    const bob = await person('bob', ORG, learner.id, '2026-12-01');
    const carol = await person('carol', OTHER);
    const tester = await person('tester', TEST_ORG);
    const staff = await person('staff', ORG, staffGroup.id);

    await db.query(
      `INSERT INTO tracks (id, title, status, "totalItems") VALUES
         ($1, 'Listening basics', 'ACTIVE', 4), ($2, 'Empty course', 'ACTIVE', 0)`,
      [COURSE, EMPTY_COURSE],
    );
    const [section] = await db.query(
      `INSERT INTO track_sections ("trackId", title, "order") VALUES ($1, 'Module 1', 1) RETURNING id`,
      [COURSE],
    );
    const item = async (type: string, order: number, title: string) => {
      const [i] = await db.query(
        `INSERT INTO track_items ("trackId", "trackSectionId", type, "order", title)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [COURSE, section.id, type, order, title],
      );
      return i.id as string;
    };
    const quizItem = await item('QUIZ', 1, 'Quiz');
    const journalItem = await item('JOURNAL', 2, 'Journal');
    const annotationItem = await item('ANNOTATED_ARTIFACT', 3, 'Annotate');
    const lockedItem = await item('ARTICLE', 4, 'Locked article');

    const enrol = async (
      userId: number,
      tenant: string,
      completedItems: number,
      completedAt: string | null,
    ) => {
      const [e] = await db.query(
        `INSERT INTO track_enrollments ("trackId", "userId", "tenantId", "startedAt",
                                        "lastActivityAt", "completedItems", "completedAt")
         VALUES ($1, $2, $3, '2026-12-02', '2026-12-09', $4, $5) RETURNING id`,
        [COURSE, userId, tenant, completedItems, completedAt],
      );
      return e.id as string;
    };
    const progress = async (
      enrollment: string,
      itemId: string,
      userId: number,
      status: string,
      score: number | null,
    ) => {
      const [p] = await db.query(
        `INSERT INTO track_item_progress ("trackEnrollmentId", "trackItemId", "userId", status,
                                          "startedAt", "completedAt", score, "attemptCount")
         VALUES ($1, $2, $3, $4, '2026-12-03', $5, $6, 1) RETURNING id`,
        [
          enrollment,
          itemId,
          userId,
          status,
          status === 'COMPLETED' ? '2026-12-04' : null,
          score,
        ],
      );
      return p.id as string;
    };
    const quiz = (
      progressId: string,
      itemId: string,
      userId: number,
      attempt: number,
      pct: number,
      at: string,
      deleted = false,
    ) =>
      db.query(
        `INSERT INTO track_quiz_attempts ("trackItemProgressId", "trackItemId", "userId",
                                          "attemptNumber", answers, grading, "scorePct", passed,
                                          status, "submittedAt", "deletedAt")
         VALUES ($1, $2, $3, $4, '[{"q":1,"a":"x"}]', '[{"feedback":"Good"}]', $5, $6,
                 'GRADED', $7, $8)`,
        [
          progressId,
          itemId,
          userId,
          attempt,
          pct,
          pct >= 80,
          at,
          deleted ? '2026-12-20' : null,
        ],
      );

    const aliceEnrol = await enrol(alice, ORG, 3, '2026-12-08');
    const aliceQuiz = await progress(
      aliceEnrol,
      quizItem,
      alice,
      'COMPLETED',
      90,
    );
    const aliceJournal = await progress(
      aliceEnrol,
      journalItem,
      alice,
      'COMPLETED',
      null,
    );
    const aliceAnnot = await progress(
      aliceEnrol,
      annotationItem,
      alice,
      'UNLOCKED',
      null,
    );
    await progress(aliceEnrol, lockedItem, alice, 'LOCKED', null);
    await quiz(aliceQuiz, quizItem, alice, 1, 60, '2026-12-03 10:00');
    await quiz(aliceQuiz, quizItem, alice, 2, 90, '2026-12-04 10:00');
    await quiz(aliceQuiz, quizItem, alice, 3, 100, '2026-12-05 10:00', true);
    await db.query(
      `INSERT INTO track_journal_entries ("trackItemProgressId", "trackItemId", "userId",
                                          "promptId", response, "submittedAt")
       VALUES ($1, $2, $3, 'p1', 'I noticed I rushed to fix things.', '2026-12-06 10:00')`,
      [aliceJournal, journalItem, alice],
    );
    await db.query(
      `INSERT INTO track_annotation_attempts ("trackItemProgressId", "trackItemId", "userId",
                                              "attemptNumber", marks, grading, "scorePct",
                                              passed, "submittedAt")
       VALUES ($1, $2, $3, 1, '[{"unitId":"u1","labelId":"l1"}]', '{"misses":[]}', 75, false,
               '2026-12-07 10:00')`,
      [aliceAnnot, annotationItem, alice],
    );

    const bobEnrol = await enrol(bob, ORG, 1, null);
    const bobQuiz = await progress(bobEnrol, quizItem, bob, 'COMPLETED', 50);
    await quiz(bobQuiz, quizItem, bob, 1, 50, '2026-12-08 10:00');

    const carolEnrol = await enrol(carol, OTHER, 0, null);
    const carolQuiz = await progress(
      carolEnrol,
      quizItem,
      carol,
      'UNLOCKED',
      null,
    );
    await quiz(carolQuiz, quizItem, carol, 1, 70, '2026-12-09 10:00');

    const testerEnrol = await enrol(tester, TEST_ORG, 0, null);
    const testerQuiz = await progress(
      testerEnrol,
      quizItem,
      tester,
      'UNLOCKED',
      null,
    );
    await quiz(testerQuiz, quizItem, tester, 1, 10, '2026-12-09 11:00');

    // Alice's roleplays: one completed (score 80), one unfinished, one preview that never counts.
    await db.query(
      `INSERT INTO scenario_sessions ("roomId", "scenarioId", "counselorId", status, "eventStatus",
                                      tenant_id, "startedAt", score)
       VALUES ('room-1', 1, $1, 'ENDED', 'COMPLETED', $2, '2026-12-05', 80),
              ('room-2', 1, $1, 'ACTIVE', 'IN_PROGRESS', $2, '2026-12-06', NULL),
              ('preview-3', 1, $1, 'ENDED', 'COMPLETED', $2, '2026-12-07', 10)`,
      [alice, ORG],
    );

    const bot = async (name: string, creator: number, status = 'live') => {
      const [b] = await db.query(
        `INSERT INTO chatbots (name, created_by, status) VALUES ($1, $2, $3) RETURNING id`,
        [name, creator, status],
      );
      return b.id as string;
    };
    const stats = (
      botId: string,
      day: string,
      conversations: number,
      answers: number,
      p50: number | null,
    ) =>
      db.query(
        `INSERT INTO chatbot_daily_stats (chatbot_id, day, conversations, people, answers,
                                          answered_with_source, declined, handed_over, crisis,
                                          thumbs_up, thumbs_down, reply_ms_p50, reply_ms_p90)
         VALUES ($1, $2, $3, $3, $4, $4, 1, 1, 0, 2, 1, $5, 900)`,
        [botId, day, conversations, answers, p50],
      );
    const botId = await bot('Helpline bot', alice);
    const testBot = await bot('Test org bot', tester);
    const quiet = await bot('Quiet bot', alice);
    await stats(botId, '2026-12-10', 4, 8, 1000);
    await stats(botId, '2026-12-11', 6, 2, 2000);
    await stats(botId, '2026-11-01', 50, 50, 100); // outside the window
    await stats(testBot, '2026-12-10', 9, 9, 500);
    await stats(quiet, '2026-12-10', 0, 0, null);
    const otherBot = await bot('Other org bot', carol);
    await stats(otherBot, '2026-12-10', 3, 3, 300);

    return {
      alice,
      bob,
      carol,
      tester,
      staff,
      quizItem,
      journalItem,
      annotationItem,
      lockedItem,
      bot: botId,
      testBot,
      bots: [botId, testBot, quiet, otherBot],
    };
  };

  describe('learner export', () => {
    it('counts learners only: not staff, not a test organisation', async () => {
      await inRollback(async (db) => {
        // The database may already hold learners from other specs: count what this story adds.
        const before = await repo(db).countLearners({});
        const percentBefore = await repo(db).countLearners({ search: '%' });
        await seed(db);
        expect((await repo(db).countLearners({})) - before).toBe(3);
        expect(await repo(db).countLearners({ tenantId: ORG })).toBe(2);
        expect(await repo(db).countLearners({ tenantId: 'other-ld' })).toBe(1);
        expect(
          await repo(db).countLearners({ search: 'learner-data.test' }),
        ).toBe(3);
        expect(await repo(db).countLearners({ search: 'ALICE@LEARNER' })).toBe(
          1,
        );
        // `%` is a literal in a search, never a wildcard: it matches nothing this story added.
        expect(await repo(db).countLearners({ search: '%' })).toBe(
          percentBefore,
        );
      });
    });

    it('pages most recently active first, with counts', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        const page = await repo(db).getLearnerPage({
          tenantId: ORG,
          limit: 10,
          offset: 0,
        });
        expect(page.map((r) => r.userId)).toEqual([s.alice, s.bob]);
        const alice = page[0];
        expect(alice).toMatchObject({
          email: 'alice@learner-data.test',
          organisation: 'Org',
          coursesEnrolled: 1,
          coursesCompleted: 1,
          courseItemsCompleted: 3,
          quizAttempts: 2, // the soft-deleted attempt is not counted
          journalEntries: 1,
          roleplaySessionsStarted: 2, // the preview room is not counted
          roleplaySessionsCompleted: 1,
          roleplayMeanScore: 80,
        });
        expect(page[1]).toMatchObject({
          coursesCompleted: 0,
          quizAttempts: 1,
          roleplaySessionsStarted: 0,
          roleplayMeanScore: null,
        });
        const second = await repo(db).getLearnerPage({
          tenantId: ORG,
          limit: 1,
          offset: 1,
        });
        expect(second.map((r) => r.userId)).toEqual([s.bob]);
      });
    });
  });

  describe('one learner', () => {
    it('finds a learner, and not a test-org learner or one outside the tenant', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        expect((await repo(db).getLearner(s.alice))?.organisation).toBe('Org');
        expect(await repo(db).getLearner(s.tester)).toBeNull();
        expect(await repo(db).getLearner(s.carol, ORG)).toBeNull();
        expect(await repo(db).getLearner(s.carol, OTHER)).not.toBeNull();
        expect(await repo(db).getLearner(999999)).toBeNull();
      });
    });

    it('lists enrolments and reached items, never a locked one', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        const enrolments = await repo(db).getEnrollments(s.alice, {
          limit: 50,
        });
        expect(enrolments).toHaveLength(1);
        expect(enrolments[0]).toMatchObject({
          courseTitle: 'Listening basics',
          completedItems: 3,
        });
        const progress = await repo(db).getItemProgress(s.alice, { limit: 50 });
        expect(progress.map((p) => p.itemId).sort()).toEqual(
          [s.quizItem, s.journalItem, s.annotationItem].sort(),
        );
        expect(progress.find((p) => p.itemId === s.quizItem)).toMatchObject({
          status: 'COMPLETED',
          score: 90,
          itemType: 'QUIZ',
        });
        const filtered = await repo(db).getItemProgress(s.alice, {
          trackId: EMPTY_COURSE,
          limit: 50,
        });
        expect(filtered).toEqual([]);
      });
    });

    it('returns every kind of submission, newest first, with what was written', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        const rows = await repo(db).getLearnerSubmissions(s.alice, {
          limit: 50,
        });
        expect(rows.map((r) => r.kind)).toEqual([
          'annotation',
          'journal',
          'quiz',
          'quiz',
        ]);
        const journal = rows.find((r) => r.kind === 'journal');
        expect(journal?.response).toBe('I noticed I rushed to fix things.');
        expect(journal?.promptId).toBe('p1');
        const latestQuiz = rows.filter((r) => r.kind === 'quiz')[0];
        expect(latestQuiz).toMatchObject({
          attemptNumber: 2,
          scorePct: 90,
          passed: true,
          status: 'GRADED',
          response: [{ q: 1, a: 'x' }],
          grading: [{ feedback: 'Good' }],
        });
        const limited = await repo(db).getLearnerSubmissions(s.alice, {
          limit: 2,
        });
        expect(limited).toHaveLength(2);
      });
    });
  });

  describe('one course', () => {
    it('counts and pages submissions, leaving out the test organisation', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        // alice 2 quiz + 1 annotation + 1 journal, bob 1, carol 1; the tester's is excluded.
        expect(await repo(db).countCourseSubmissions(COURSE, {})).toBe(6);
        expect(
          await repo(db).countCourseSubmissions(COURSE, { tenantId: ORG }),
        ).toBe(5);
        expect(
          await repo(db).countCourseSubmissions(COURSE, {
            tenantId: 'other-ld',
          }),
        ).toBe(1);
        expect(
          await repo(db).countCourseSubmissions(COURSE, { kind: 'quiz' }),
        ).toBe(4);
        expect(
          await repo(db).countCourseSubmissions(COURSE, {
            itemId: s.journalItem,
          }),
        ).toBe(1);
        expect(
          await repo(db).countCourseSubmissions(COURSE, {
            since: '2026-12-08',
          }),
        ).toBe(2);
        expect(await repo(db).countCourseSubmissions(EMPTY_COURSE, {})).toBe(0);

        const page = await repo(db).getCourseSubmissions(COURSE, {
          limit: 2,
          offset: 0,
        });
        expect(page.map((r) => r.learnerName)).toEqual(['carol', 'bob']);
        expect(page[0]).toMatchObject({
          learnerEmail: 'carol@learner-data.test',
          itemTitle: 'Quiz',
          courseTitle: 'Listening basics',
          kind: 'quiz',
        });
        const next = await repo(db).getCourseSubmissions(COURSE, {
          limit: 2,
          offset: 2,
        });
        expect(next.map((r) => r.kind)).toEqual(['annotation', 'journal']);
      });
    });

    it('finds a course title, and not a missing one', async () => {
      await inRollback(async (db) => {
        await seed(db);
        expect(await repo(db).getCourseTitle(COURSE)).toBe('Listening basics');
        expect(
          await repo(db).getCourseTitle('00000000-0000-4000-8000-0000000000ff'),
        ).toBeNull();
      });
    });
  });

  describe('one item and its answers', () => {
    const CONTENT = JSON.stringify({
      settings: { passScore: 0 },
      questions: [{ id: 'q1', type: 'mcq_single', prompt: 'Recommend?' }],
    });
    const setAnswers = (
      db: Db,
      userId: number,
      attempt: number,
      optionId: string,
    ) =>
      db.query(
        `UPDATE track_quiz_attempts SET answers = $3::jsonb
          WHERE "userId" = $1 AND "attemptNumber" = $2`,
        [
          userId,
          attempt,
          JSON.stringify([{ questionId: 'q1', selectedOptionIds: [optionId] }]),
        ],
      );

    it('reads one item with its content and section, and only within its course', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        await db.query(
          `UPDATE track_items SET content = $2::jsonb WHERE id = $1`,
          [s.quizItem, CONTENT],
        );
        const found = await repo(db).getCourseItem(COURSE, s.quizItem);
        expect(found).toMatchObject({
          itemId: s.quizItem,
          courseTitle: 'Listening basics',
          itemType: 'QUIZ',
          itemTitle: 'Quiz',
          sectionTitle: 'Module 1',
          sectionOrder: 1,
        });
        expect((found?.content as any).questions[0].prompt).toBe('Recommend?');
        expect(
          await repo(db).getCourseItem(EMPTY_COURSE, s.quizItem),
        ).toBeNull();
        expect(
          await repo(db).getCourseItem(
            COURSE,
            '00000000-0000-4000-8000-0000000000ff',
          ),
        ).toBeNull();
      });
    });

    it('takes one attempt per learner, leaving out deleted attempts and test organisations', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        await setAnswers(db, s.alice, 1, 'n');
        await setAnswers(db, s.alice, 2, 'y');
        await setAnswers(db, s.bob, 1, 'n');
        await setAnswers(db, s.carol, 1, 'y');

        const latest = await repo(db).getQuizItemRespondents(
          COURSE,
          s.quizItem,
          {
            attempt: 'latest',
            limit: 100,
          },
        );
        // Newest submission first; alice's third attempt is soft-deleted and the tester is excluded.
        expect(
          latest.map((r) => [r.userId, r.attemptNumber, r.attempts]),
        ).toEqual([
          [s.carol, 1, 1],
          [s.bob, 1, 1],
          [s.alice, 2, 2],
        ]);
        expect(latest[0]).toMatchObject({
          organisation: 'Other',
          tenantId: OTHER,
        });
        expect(latest[2].answers).toEqual([
          { questionId: 'q1', selectedOptionIds: ['y'] },
        ]);
        expect(latest[0]).not.toHaveProperty('email');

        const first = await repo(db).getQuizItemRespondents(
          COURSE,
          s.quizItem,
          {
            attempt: 'first',
            limit: 100,
          },
        );
        expect(first.find((r) => r.userId === s.alice)).toMatchObject({
          attemptNumber: 1,
          attempts: 2,
        });
      });
    });

    it('narrows to an organisation and a window, and cuts at the limit plus one', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        const ids = async (o: object) =>
          (
            await repo(db).getQuizItemRespondents(COURSE, s.quizItem, {
              attempt: 'latest',
              limit: 100,
              ...o,
            })
          ).map((r) => r.userId);

        expect(await ids({ tenantId: ORG })).toEqual([s.bob, s.alice]);
        expect(await ids({ tenantId: 'other-ld' })).toEqual([s.carol]);
        expect(await ids({ since: '2026-12-08' })).toEqual([s.carol, s.bob]);
        expect(await ids({ limit: 2 })).toHaveLength(3);
        expect(
          await repo(db).getQuizItemRespondents(COURSE, s.journalItem, {
            attempt: 'latest',
            limit: 100,
          }),
        ).toEqual([]);
      });
    });
  });

  describe('chatbot usage', () => {
    it('sums the window per bot, busiest first, without test orgs or silent bots', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        // Other specs may leave daily stats behind: look only at the bots this story made.
        const rows = (
          await repo(db).getChatbotUsage({
            from: '2026-12-01',
            to: '2026-12-31',
          })
        ).filter((r) => s.bots.includes(r.chatbotId));
        expect(rows.map((r) => r.name)).toEqual([
          'Helpline bot',
          'Other org bot',
        ]);
        expect(rows[0]).toMatchObject({
          chatbotId: s.bot,
          organisation: 'Org',
          status: 'live',
          conversations: 10,
          people: 10,
          answers: 10,
          declined: 2,
          handedOver: 2,
          thumbsUp: 4,
          thumbsDown: 2,
          // (1000 * 8 + 2000 * 2) / 10: weighted by answers.
          replyMsP50: 1200,
          replyMsP90Max: 900,
          lastActiveDay: '2026-12-11',
        });
        expect(rows.some((r) => r.chatbotId === s.testBot)).toBe(false);
      });
    });

    it('narrows to an organisation and to the window', async () => {
      await inRollback(async (db) => {
        const s = await seed(db);
        const org = await repo(db).getChatbotUsage({
          from: '2026-12-01',
          to: '2026-12-31',
          tenantId: ORG,
        });
        expect(org.map((r) => r.name)).toEqual(['Helpline bot']);
        const november = (
          await repo(db).getChatbotUsage({
            from: '2026-11-01',
            to: '2026-11-30',
          })
        ).filter((r) => s.bots.includes(r.chatbotId));
        expect(november.map((r) => [r.name, r.conversations])).toEqual([
          ['Helpline bot', 50],
        ]);
      });
    });
  });
});
