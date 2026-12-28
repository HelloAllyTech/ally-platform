import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { SessionEngagementRepository } from '../../progress/repository/session-engagement.repository';
import { RoleplaySessionLogsRepository } from '../../roleplay-session-logs/repository/roleplay-session-logs.repository';
import { RoleplayLabCounselorService } from '../service/roleplay-lab-counselor.service';
import { RoleplayLabReleaseService } from '../service/roleplay-lab-release.service';
import { TrackProgressDashboardRepository } from '../../track/repository/track-progress-dashboard.repository';

/**
 * A Lab roleplay used like any roleplay (in a course, a case, a pathway), against a migrated
 * database: the raw SQL that lets it in, counts its turns for XP, shows it in Roleplay Logs and
 * guards its withdrawal. Mocked specs cannot catch a wrong column name (`"trackItemId"` vs
 * `scenario_session_id`). Everything runs in a transaction that is rolled back.
 */
describePg('Lab roleplays everywhere: raw SQL (Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(async () => {
    await closeTestDataSource(dataSource);
  });

  const TENANT = '00000000-0000-4000-8000-0000000000e1';
  const LEARNER = 990_001;
  const OTHER_LEARNER = 990_002;
  const SCENARIO = 990_042;
  const OTHER_SCENARIO = 990_043;

  type Db = {
    query: (sql: string, p?: unknown[]) => Promise<any>;
    createQueryBuilder: () => any;
  };

  const inRollback = async (fn: (db: Db) => Promise<void>) => {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await fn({
        query: (sql, p) => runner.query(sql, p),
        createQueryBuilder: () => runner.manager.createQueryBuilder(),
      });
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  };

  const one = async (db: Db, sql: string, p: unknown[] = []) =>
    (await db.query(sql, p))[0];

  /** A course holding the roleplay, with the learner's progress row on its item. */
  const course = async (db: Db, scenarioId: number, title: string) => {
    const track = await one(
      db,
      `INSERT INTO tracks (title) VALUES ($1) RETURNING id`,
      [title],
    );
    const section = await one(
      db,
      `INSERT INTO track_sections ("trackId", title, "order") VALUES ($1, 'One', 1) RETURNING id`,
      [track.id],
    );
    const item = await one(
      db,
      `INSERT INTO track_items ("trackId", "trackSectionId", type, title, "order", "scenarioId")
       VALUES ($1, $2, 'ROLEPLAY', 'Call', 1, $3) RETURNING id`,
      [track.id, section.id, scenarioId],
    );
    const enrollment = await one(
      db,
      `INSERT INTO track_enrollments ("trackId", "userId") VALUES ($1, $2) RETURNING id`,
      [track.id, LEARNER],
    );
    const progress = await one(
      db,
      `INSERT INTO track_item_progress ("trackItemId", "trackEnrollmentId", "userId")
       VALUES ($1, $2, $3) RETURNING id`,
      [item.id, enrollment.id, LEARNER],
    );
    return {
      trackId: track.id,
      itemId: item.id,
      progressId: progress.id,
      enrollmentId: enrollment.id,
    };
  };

  const caseWith = async (db: Db, scenarioId: number, title: string) => {
    const c = await one(
      db,
      `INSERT INTO cases (title) VALUES ($1) RETURNING id`,
      [title],
    );
    const item = await one(
      db,
      `INSERT INTO case_items ("caseId", "scenarioId", "order") VALUES ($1, $2, 1) RETURNING id`,
      [c.id, scenarioId],
    );
    const sessionItem = await one(
      db,
      `INSERT INTO case_session_items ("caseSessionId", "caseItemId", "userId")
       VALUES (gen_random_uuid(), $1, $2) RETURNING id`,
      [item.id, LEARNER],
    );
    return { caseId: c.id, sessionItemId: sessionItem.id };
  };

  const pathWith = async (db: Db, scenarioId: number, title: string) => {
    const p = await one(
      db,
      `INSERT INTO scenario_paths (title) VALUES ($1) RETURNING id`,
      [title],
    );
    const item = await one(
      db,
      `INSERT INTO scenario_path_items ("scenarioPathId", "scenarioId", "order") VALUES ($1, $2, 1) RETURNING id`,
      [p.id, scenarioId],
    );
    const sessionItem = await one(
      db,
      `INSERT INTO scenario_path_session_items ("scenarioPathSessionId", "scenarioPathItemId", "userId")
       VALUES (gen_random_uuid(), $1, $2) RETURNING id`,
      [item.id, LEARNER],
    );
    return { pathId: p.id, sessionItemId: sessionItem.id };
  };

  const labSession = async (db: Db, learnerTurns: number | null) =>
    one(
      db,
      `INSERT INTO scenario_sessions (tenant_id, "roomId", "scenarioId", "counselorId", status, "learnerTurns", metadata)
       VALUES ($1, 'lab-test-room', $2, $3, 'ENDED', $4, $5::jsonb) RETURNING id`,
      [
        TENANT,
        SCENARIO,
        LEARNER,
        learnerTurns,
        JSON.stringify({
          labRoleplay: { roleplayId: 'exam_stress', version: '1.0.0' },
          labResult: { runId: 'run-1', score: 70 },
        }),
      ],
    );

  const holds = (
    db: Db,
    userId: number,
    scenarioId: number,
    container: object,
  ) =>
    (RoleplayLabCounselorService.prototype as any).containerHolds.call(
      { scenarioSessions: db },
      userId,
      scenarioId,
      container,
    ) as Promise<boolean>;

  it("lets a learner's own course, case or pathway item open the roleplay, and nothing else", async () => {
    await inRollback(async (db) => {
      const { progressId } = await course(db, SCENARIO, 'Grief support');
      const { sessionItemId: caseItem } = await caseWith(
        db,
        SCENARIO,
        'Case A',
      );
      const { sessionItemId: pathItem } = await pathWith(
        db,
        SCENARIO,
        'Path A',
      );

      await expect(
        holds(db, LEARNER, SCENARIO, { trackItemProgressId: progressId }),
      ).resolves.toBe(true);
      await expect(
        holds(db, LEARNER, SCENARIO, { caseSessionItemId: caseItem }),
      ).resolves.toBe(true);
      await expect(
        holds(db, LEARNER, SCENARIO, { scenarioPathSessionItemId: pathItem }),
      ).resolves.toBe(true);

      // Someone else's item, or an item holding another roleplay.
      await expect(
        holds(db, OTHER_LEARNER, SCENARIO, { trackItemProgressId: progressId }),
      ).resolves.toBe(false);
      await expect(
        holds(db, LEARNER, OTHER_SCENARIO, { caseSessionItemId: caseItem }),
      ).resolves.toBe(false);
      await expect(
        holds(db, LEARNER, OTHER_SCENARIO, {
          scenarioPathSessionItemId: pathItem,
        }),
      ).resolves.toBe(false);

      // A deleted course item no longer admits it.
      await db.query(
        `UPDATE track_items SET "deletedAt" = now() WHERE "scenarioId" = $1`,
        [SCENARIO],
      );
      await expect(
        holds(db, LEARNER, SCENARIO, { trackItemProgressId: progressId }),
      ).resolves.toBe(false);
    });
  });

  it('counts a Lab call’s turns for XP from the session, and a Simulation’s from its messages', async () => {
    await inRollback(async (db) => {
      const repo = new SessionEngagementRepository(db as any);
      const lab = await labSession(db, 4);
      expect(await repo.countLearnerTurns(lab.id)).toBe(4);

      const sim = await one(
        db,
        `INSERT INTO scenario_sessions (tenant_id, "roomId", "scenarioId", "counselorId", status, "learnerTurns")
         VALUES ($1, 'sim-room', $2, $3, 'ENDED', 9) RETURNING id`,
        [TENANT, OTHER_SCENARIO, LEARNER],
      );
      for (const sender of [LEARNER, -1, LEARNER]) {
        await db.query(
          `INSERT INTO scenario_session_messages (tenant_id, "scenarioSessionId", "senderId", "messageType", content)
           VALUES ($1, $2, $3, 'TEXT', 'hello')`,
          [TENANT, sim.id, sender],
        );
      }
      // A Simulation never reads the stamped column: only its messages count.
      expect(await repo.countLearnerTurns(sim.id)).toBe(2);
    });
  });

  it('shows a finished Lab call in Roleplay Logs as completed, with its transcript', async () => {
    await inRollback(async (db) => {
      const session = await labSession(db, 2);
      await db.query(
        `INSERT INTO roleplay_lab_runs (roleplay_id, roleplay_version, roleplay_title, language, room_name,
                                        audience, tenant_id, scenario_session_id, transcript)
         VALUES ('exam_stress', '1.0.0', 'Exam stress', 'en', 'lab-test-room', 'counselor', $1, $2, $3::jsonb)`,
        [
          TENANT,
          session.id,
          JSON.stringify([
            {
              seq: 1,
              t: 0.5,
              speaker: 'character',
              text: 'Hello?',
              interrupted: false,
            },
            {
              seq: 2,
              t: 2.1,
              speaker: 'player',
              text: 'Hi, I am here.',
              interrupted: false,
            },
            { seq: 3, t: 3.0, speaker: 'player', text: '', interrupted: true },
          ]),
        ],
      );
      const repo = new RoleplaySessionLogsRepository(dataSource);
      // The repository reads through its own data source; run its SQL inside this transaction.
      (repo as any).dataSource = db;
      const transcript = await repo.findTranscript(session.id);
      expect(transcript.map((l) => [l.senderId, l.content])).toEqual([
        [-1, 'Hello?'],
        [LEARNER, 'Hi, I am here.'],
      ]);
      expect(Number(transcript[1].startSeconds)).toBeCloseTo(2.1);

      const outcome = (RoleplaySessionLogsRepository as any).OUTCOME_EXPR;
      const row = await one(
        db,
        `SELECT ${outcome} AS outcome FROM scenario_sessions ss WHERE ss.id = $1`,
        [session.id],
      );
      expect(row.outcome).toBe('COMPLETED');
    });
  });

  it('names the courses, cases and pathways that hold a roleplay before it is withdrawn', async () => {
    await inRollback(async (db) => {
      const usedIn = (scenarioId: number) =>
        RoleplayLabReleaseService.prototype.usedIn.call(
          { dataSource: db } as never,
          scenarioId,
        );
      expect(await usedIn(SCENARIO)).toEqual([]);
      await course(db, SCENARIO, 'Grief support');
      await caseWith(db, SCENARIO, 'Case A');
      await pathWith(db, SCENARIO, 'Path A');
      await course(db, OTHER_SCENARIO, 'Unrelated course');
      const gone = await course(db, SCENARIO, 'Deleted course');
      await db.query(`UPDATE tracks SET "deletedAt" = now() WHERE id = $1`, [
        gone.trackId,
      ]);
      expect(await usedIn(SCENARIO)).toEqual([
        'Case A',
        'Grief support',
        'Path A',
      ]);
    });
  });

  it('lists a finished Lab call on the course progress page with its skill levels, without either where results are hidden', async () => {
    await inRollback(async (db) => {
      const shown = await course(db, SCENARIO, 'Practice course');
      const session = await labSession(db, 4);
      await db.query(
        `UPDATE scenario_sessions
            SET "eventStatus" = 'COMPLETED', score = 75, "trackItemProgressId" = $1
          WHERE id = $2`,
        [shown.progressId, session.id],
      );
      // A Simulation attempt in the same item: never a Lab row.
      await db.query(
        `INSERT INTO scenario_sessions (tenant_id, "roomId", "scenarioId", "counselorId", status, "eventStatus", score, "trackItemProgressId")
         VALUES ($1, 'sim-room', $2, $3, 'ENDED', 'COMPLETED', 50, $4)`,
        [TENANT, SCENARIO, LEARNER, shown.progressId],
      );
      // The run it was scored from: its report names the skills.
      const run = await one(
        db,
        `INSERT INTO roleplay_lab_runs (roleplay_id, roleplay_version, roleplay_title, language, room_name,
                                        audience, tenant_id, scenario_session_id, report)
         VALUES ('exam_stress', '1.0.0', 'Exam stress', 'en', 'lab-test-room', 'counselor', $1, $2, $3::jsonb)
         RETURNING id`,
        [
          TENANT,
          session.id,
          JSON.stringify({
            focus: [
              {
                skill: 'MS-12',
                name: 'Realistic hope',
                level: 3,
                levelName: 'All basic skills',
              },
            ],
          }),
        ],
      );
      await db.query(
        `UPDATE scenario_sessions SET metadata = jsonb_set(metadata, '{labResult}', $1::jsonb)
          WHERE id = $2`,
        [
          JSON.stringify({
            runId: run.id,
            score: 75,
            levels: [
              { skill: 'MS-12', level: 3 },
              { skill: 'MS-02', level: 2 },
            ],
          }),
          session.id,
        ],
      );
      const repo = new TrackProgressDashboardRepository(db as never);

      const rows = await repo.getLabRoleplayFeedback(shown.enrollmentId);
      expect(rows).toEqual([
        expect.objectContaining({
          scenarioSessionId: session.id,
          trackItemTitle: 'Call',
          sessionScore: 75,
          isLabRoleplay: true,
          skillCoverage: null,
          // The session's levels, named from the run's report where it names them.
          labSkills: [
            {
              skill: 'MS-12',
              name: 'Realistic hope',
              level: 3,
              levelName: 'All basic skills',
            },
            { skill: 'MS-02', name: null, level: 2, levelName: null },
          ],
        }),
      ]);

      await db.query(
        `UPDATE track_items SET "completionCriteria" = '{"assessmentMode":true,"showResultsToLearner":false}'::jsonb
          WHERE id = $1`,
        [shown.itemId],
      );
      const [hidden] = await repo.getLabRoleplayFeedback(shown.enrollmentId);
      expect(hidden.sessionScore).toBeNull();
      expect(hidden.labSkills).toBeNull();
    });
  });
});
