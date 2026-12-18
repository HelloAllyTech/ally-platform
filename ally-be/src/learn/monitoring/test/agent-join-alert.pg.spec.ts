import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { AGENT_JOIN_STATS_SQL } from '../agent-join-alert.service';

/**
 * The agent-join alert's one query against a migrated database: who counts as dispatched in the
 * window, who as failed, and the first/last failed dispatch. Everything runs in a transaction that
 * is rolled back.
 */
describePg('Agent-join alert: stats query (Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(async () => {
    await closeTestDataSource(dataSource);
  });

  const NOW = Date.parse('2026-12-17T10:50:00Z');
  const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000);
  const sid = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

  it('counts failed and dispatched sessions in [now-10min, now-90s]', async () => {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const events: Array<[number, string, Date]> = [
        // joined
        [1, 'AGENT_DISPATCHED', at(8)],
        [1, 'AGENT_JOINED', at(7.9)],
        // failed, first in window
        [2, 'AGENT_DISPATCHED', at(9)],
        // failed, dispatched twice: counted once, from the first dispatch
        [3, 'AGENT_DISPATCHED', at(6)],
        [3, 'AGENT_DISPATCHED', at(5)],
        // failed, last in window
        [4, 'AGENT_DISPATCHED', at(2)],
        // too recent: still inside the grace period
        [5, 'AGENT_DISPATCHED', at(1)],
        // too old: before the window
        [6, 'AGENT_DISPATCHED', at(11)],
        // not a dispatch
        [7, 'ROOM_CREATED', at(4)],
      ];
      for (const [n, type, when] of events) {
        await runner.query(
          `INSERT INTO scenario_session_lifecycle_events ("scenarioSessionId", "type", "occurredAt")
           VALUES ($1, $2, $3)`,
          [sid(n), type, when],
        );
      }
      const [row] = await runner.query(AGENT_JOIN_STATS_SQL, [
        at(10),
        new Date(NOW - 90_000),
      ]);
      expect(row.dispatched).toBe(4);
      expect(row.failed).toBe(3);
      expect(new Date(row.first_failed_at)).toEqual(at(9));
      expect(new Date(row.last_failed_at)).toEqual(at(2));
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('returns zeros on an empty window', async () => {
    const [row] = await dataSource.query(AGENT_JOIN_STATS_SQL, [
      new Date('2000-01-01T00:00:00Z'),
      new Date('2000-01-01T00:10:00Z'),
    ]);
    expect(row.dispatched).toBe(0);
    expect(row.failed).toBe(0);
    expect(row.first_failed_at).toBeNull();
  });
});
