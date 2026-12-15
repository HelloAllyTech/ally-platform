import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { DebriefContextRepository } from '../service/debrief-context.repository';
import { DebriefSessionInputService } from '../service/debrief-session-input.service';
import {
  DebriefSessionInput,
  learnerTurnsSql,
} from '../util/debrief-session-source.util';

/**
 * The supplied-session SQL against a migrated database: the entry point's
 * insert, the context's tenant join, the transcript read and the learner
 * view's turn count. Mocked specs cannot catch a wrong column name
 * (`"scenarioSessionId"` vs `scenario_session_id`). Everything runs in a
 * transaction that is rolled back.
 */
describePg('Debrief supplied sessions: raw SQL (Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(async () => {
    await closeTestDataSource(dataSource);
  });

  const TENANT = '00000000-0000-4000-8000-0000000000d1';
  const OTHER = '00000000-0000-4000-8000-0000000000d2';
  const input: DebriefSessionInput = {
    source: 'roleplay_lab',
    language: 'en',
    turns: [
      { speaker: 'character', text: 'I cannot sleep.' },
      { speaker: 'learner', text: 'That sounds hard. What keeps you up?' },
    ],
    skills: [{ name: 'Reflecting', good: ['Names a feeling'], poor: [] }],
  };

  const inRollback = async (
    fn: (db: {
      query: (sql: string, p?: unknown[]) => Promise<any>;
    }) => Promise<void>,
  ) => {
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

  it('stores an input once, then the context, transcript and learner view read it', async () => {
    await inRollback(async (db) => {
      const [session] = await db.query(
        `INSERT INTO scenario_sessions (tenant_id, "roomId", "scenarioId", "counselorId", status)
         VALUES ($1, 'lab-test-room', -1, -1, 'ENDED') RETURNING id`,
        [TENANT],
      );
      const svc = new DebriefSessionInputService(db as any);
      await expect(svc.submit(session.id, TENANT, input)).resolves.toEqual({
        stored: true,
        learnerTurns: 1,
      });
      await expect(
        svc.submit(session.id, TENANT, input),
      ).resolves.toMatchObject({
        stored: false,
      });
      await expect(svc.submit(session.id, OTHER, input)).rejects.toThrow(
        'Session not found',
      );

      const repo = new DebriefContextRepository(db as any);
      const ctx = await repo.loadSession(session.id);
      expect(ctx).toMatchObject({
        source: 'supplied',
        suppliedBy: 'roleplay_lab',
        learnerTurns: 1,
        learnerWords: 7,
        competencies: [{ name: 'Reflecting' }],
      });
      expect(await repo.transcript(session.id)).toHaveLength(2);

      const [view] = await db.query(
        `SELECT ${learnerTurnsSql('s')} AS learner_turns FROM scenario_sessions s WHERE s.id = $1`,
        [session.id],
      );
      expect(Number(view.learner_turns)).toBe(1);
    });
  });

  it('never reads another organisation’s input for a session', async () => {
    await inRollback(async (db) => {
      const [session] = await db.query(
        `INSERT INTO scenario_sessions (tenant_id, "roomId", "scenarioId", "counselorId", status)
         VALUES ($1, 'lab-test-room-2', -1, -1, 'ENDED') RETURNING id`,
        [TENANT],
      );
      // A row whose organisation does not match its session's (never written by submit).
      await db.query(
        `INSERT INTO debrief_session_inputs (tenant_id, "scenarioSessionId", source, input, "learnerTurns", "learnerWords")
         VALUES ($1, $2, 'roleplay_lab', $3::jsonb, 1, 7)`,
        [OTHER, session.id, JSON.stringify(input)],
      );
      const repo = new DebriefContextRepository(db as any);
      expect(await repo.suppliedInput(session.id)).toBeNull();
      expect(await repo.loadSession(session.id)).toMatchObject({
        source: 'scenario',
        learnerTurns: 0,
      });
      const [view] = await db.query(
        `SELECT ${learnerTurnsSql('s')} AS learner_turns FROM scenario_sessions s WHERE s.id = $1`,
        [session.id],
      );
      expect(Number(view.learner_turns)).toBe(0);
    });
  });
});
