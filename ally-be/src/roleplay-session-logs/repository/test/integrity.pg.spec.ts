import { DataSource } from 'typeorm';
import { ScenarioSessionService } from 'src/learn/service/scenario-session.service';
import { LearnIntegrityReportData } from 'src/learn/interface/learn-message.interface';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { RoleplaySessionIntegrityLevel } from '../../dto/roleplay-session-logs.dto';
import { RoleplaySessionLogsRepository } from '../roleplay-session-logs.repository';

/**
 * The integrity monitor's storage on real Postgres: the seq-guarded upsert, the detail
 * lookup, and the list's LEFT JOIN + level filter + count. All raw SQL / column names
 * a mocked repository cannot check (ally-be CLAUDE.md: "Raw SQL needs a Postgres spec").
 */
describePg('Learner-integrity reports (Postgres)', () => {
  let dataSource: DataSource;
  let service: ScenarioSessionService;
  let repo: RoleplaySessionLogsRepository;

  const TENANT = 'integ-pg-tenant';
  const ROOM = 'integ-pg-';

  async function seedSession(suffix: string): Promise<string> {
    const [row] = await dataSource.query(
      `INSERT INTO scenario_sessions ("tenant_id", "roomId", "scenarioId", "counselorId")
       VALUES ($1, $2, 1, 1) RETURNING id`,
      [TENANT, `${ROOM}${suffix}`],
    );
    return row.id;
  }

  const report = (
    over: Partial<LearnIntegrityReportData> = {},
  ): LearnIntegrityReportData => ({
    level: 'flagged',
    score: 79.44,
    signals: [
      {
        name: 'reply_latency_regular',
        strength: 1,
        points: 70,
        detail: 'Steady 3.7s after the client finished.',
      },
    ],
    learner_turns: 22,
    long_replies: 14,
    latency_samples: 12,
    latency_median_s: 3.7,
    latency_cv: 0.16,
    final: false,
    seq: 1,
    language: 'en-IN',
    env: 'test',
    ...over,
  });

  const store = (sessionId: string, r: LearnIntegrityReportData) =>
    service.addIntegrityReport({ id: sessionId, tenantId: TENANT } as never, r);

  const rowFor = async (sessionId: string) =>
    (
      await dataSource.query(
        `SELECT * FROM scenario_session_integrity WHERE "scenarioSessionId" = $1`,
        [sessionId],
      )
    )[0];

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    // The service method only needs the connection; the rest of its graph is irrelevant.
    service = Object.create(ScenarioSessionService.prototype);
    (service as any).dataSource = dataSource;
    repo = new RoleplaySessionLogsRepository(dataSource);
  });

  afterEach(async () => {
    await dataSource.query(
      `DELETE FROM scenario_session_integrity WHERE "tenant_id" = $1`,
      [TENANT],
    );
    await dataSource.query(
      `DELETE FROM scenario_sessions WHERE "tenant_id" = $1`,
      [TENANT],
    );
  });

  afterAll(() => closeTestDataSource(dataSource));

  describe('addIntegrityReport', () => {
    it('inserts one row per session with numeric columns rounded to their scale', async () => {
      const id = await seedSession('a');
      await store(id, report());
      const row = await rowFor(id);
      expect(row.level).toBe('flagged');
      expect(row.score).toBe('79.4'); // numeric(5,1)
      expect(row.final).toBe(false);
      expect(row.signals[0].name).toBe('reply_latency_regular');
      expect(row.learnerTurns).toBe(22);
      expect(row.tenant_id).toBe(TENANT);
    });

    it('lets a newer report supersede the older one', async () => {
      const id = await seedSession('b');
      await store(id, report({ seq: 1, final: false }));
      await store(
        id,
        report({ seq: 2, final: true, level: 'watch', score: 40 }),
      );
      const row = await rowFor(id);
      expect(row.seq).toBe(2);
      expect(row.final).toBe(true);
      expect(row.level).toBe('watch');
      const count = await dataSource.query(
        `SELECT count(*)::int AS n FROM scenario_session_integrity
          WHERE "scenarioSessionId" = $1`,
        [id],
      );
      expect(count[0].n).toBe(1); // still one row, not an append-only log
    });

    it('ignores a late older report and an SQS redelivery of the same one', async () => {
      const id = await seedSession('c');
      await store(id, report({ seq: 2, final: true, score: 80 }));
      await store(id, report({ seq: 1, final: false, score: 10 })); // arrives late
      await store(id, report({ seq: 2, final: true, score: 11 })); // redelivered
      const row = await rowFor(id);
      expect(row.seq).toBe(2);
      expect(row.score).toBe('80.0');
    });

    it('stores a report with no timing measured (nulls, empty signals)', async () => {
      const id = await seedSession('d');
      await store(
        id,
        report({
          level: 'clear',
          score: 0,
          signals: [],
          latency_median_s: null,
          latency_cv: null,
          final: true,
        }),
      );
      const row = await rowFor(id);
      expect(row.latencyMedianS).toBeNull();
      expect(row.latencyCv).toBeNull();
      expect(row.signals).toEqual([]);
    });
  });

  describe('findIntegrity', () => {
    it('returns the stored report, and null when the session was not monitored', async () => {
      const monitored = await seedSession('e');
      const unmonitored = await seedSession('f');
      await store(monitored, report({ final: true }));

      const found = await repo.findIntegrity(monitored);
      expect(found).toMatchObject({
        level: 'flagged',
        score: '79.4',
        learnerTurns: 22,
        longReplies: 14,
        latencySamples: 12,
        latencyMedianS: '3.70',
        latencyCv: '0.160',
        final: true,
        language: 'en-IN',
      });
      expect(found?.updatedAt).toBeInstanceOf(Date);
      expect(await repo.findIntegrity(unmonitored)).toBeNull();
    });
  });

  describe('list', () => {
    it('selects the rating per row, null where not monitored', async () => {
      const flagged = await seedSession('g');
      const unmonitored = await seedSession('h');
      await store(flagged, report({ final: true }));

      const { rows } = await repo.list({ limit: 200 } as never);
      const byId = new Map(rows.map((r) => [r.id, r]));
      expect(byId.get(flagged)?.integrityLevel).toBe('flagged');
      expect(Number(byId.get(flagged)?.integrityScore)).toBe(79.4);
      expect(byId.get(unmonitored)?.integrityLevel).toBeNull();
      expect(byId.get(unmonitored)?.integrityScore).toBeNull();
    });

    it('filters by level, and the total counts only the matches', async () => {
      const flagged = await seedSession('i');
      const watch = await seedSession('j');
      const clear = await seedSession('k');
      await seedSession('l'); // unmonitored: must never match a level filter
      await store(flagged, report({ final: true }));
      await store(watch, report({ level: 'watch', score: 40, final: true }));
      await store(clear, report({ level: 'clear', score: 0, final: true }));

      const only = await repo.list({
        limit: 200,
        tenantId: undefined,
        integrityLevel: RoleplaySessionIntegrityLevel.FLAGGED,
      } as never);
      const ours = only.rows.filter((r) => r.tenantId === TENANT);
      expect(ours.map((r) => r.id)).toEqual([flagged]);
      // The count query must carry the same join, or it would ignore the filter.
      const baseline = await repo.list({ limit: 1 } as never);
      expect(only.total).toBeLessThan(baseline.total);
      expect(only.total).toBe(
        only.rows.length, // every flagged row in the scratch database fits the page
      );
    });

    it('does not duplicate a session in the list (one report row at most)', async () => {
      const id = await seedSession('m');
      await store(id, report({ seq: 1 }));
      await store(id, report({ seq: 2, final: true }));
      const { rows } = await repo.list({ limit: 200 } as never);
      expect(rows.filter((r) => r.id === id)).toHaveLength(1);
    });
  });
});
