import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { TrackEnrollmentService } from '../track-enrollment.service';

/**
 * The trainer's "moved on without passing" list (OPP-1050), on real Postgres:
 * the jsonb reads on track_item_progress.meta and the camelCase columns.
 */
describePg('Moved-on roleplays for trainers (Postgres)', () => {
  let dataSource: DataSource;
  let service: TrackEnrollmentService;
  const trackId = '6d1f8d1e-0000-4000-8000-0000000010a0';
  const sectionId = '6d1f8d1e-0000-4000-8000-0000000010a1';
  const itemA = '6d1f8d1e-0000-4000-8000-0000000010b1';
  const itemB = '6d1f8d1e-0000-4000-8000-0000000010b2';
  const itemC = '6d1f8d1e-0000-4000-8000-0000000010b3';
  const enrollment = '6d1f8d1e-0000-4000-8000-0000000010c1';
  const otherEnrollment = '6d1f8d1e-0000-4000-8000-0000000010c2';

  const cleanup = async () => {
    await dataSource.query(
      `DELETE FROM track_item_progress WHERE "trackEnrollmentId" IN ($1, $2)`,
      [enrollment, otherEnrollment],
    );
    await dataSource.query(`DELETE FROM track_items WHERE "trackId" = $1`, [
      trackId,
    ]);
  };

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    service = Object.create(TrackEnrollmentService.prototype);
    (service as unknown as { dataSource: DataSource }).dataSource = dataSource;
    await cleanup();
    for (const [id, order, title] of [
      [itemA, 1, 'Talking with Sneha'],
      [itemB, 2, 'Talking with Rohan'],
      [itemC, 3, 'Quiz'],
    ] as const) {
      await dataSource.query(
        `INSERT INTO track_items (id, "trackId", "trackSectionId", type, "order", title)
         VALUES ($1, $2, $3, 'ROLEPLAY', $4, $5)`,
        [id, trackId, sectionId, order, title],
      );
    }
    const insert = (
      enrollmentId: string,
      itemId: string,
      status: string,
      meta: object | null,
      completedAt: string | null = null,
    ) =>
      dataSource.query(
        `INSERT INTO track_item_progress ("trackEnrollmentId", "trackItemId", "userId", status, meta, "completedAt")
         VALUES ($1, $2, 905700, $3, $4, $5)`,
        [enrollmentId, itemId, status, meta, completedAt],
      );
    // Moved on, still open.
    await insert(enrollment, itemA, 'UNLOCKED', {
      movedOnAt: '2026-12-20T10:00:00.000Z',
      countedFailedAttempts: 3,
    });
    // Moved on, then passed later.
    await insert(
      enrollment,
      itemB,
      'COMPLETED',
      { movedOnAt: '2026-12-21T10:00:00.000Z', countedFailedAttempts: 4 },
      '2026-12-22T10:00:00',
    );
    // Never moved on.
    await insert(enrollment, itemC, 'UNLOCKED', { countedFailedAttempts: 1 });
    // Another enrolment's row is not mixed in.
    await insert(otherEnrollment, itemA, 'UNLOCKED', {
      movedOnAt: '2026-12-23T10:00:00.000Z',
    });
  });

  afterAll(async () => {
    await cleanup();
    await closeTestDataSource(dataSource);
  });

  const read = (ids: string[]) =>
    (
      service as unknown as {
        movedOnItemsByEnrollment: (
          ids: string[],
        ) => Promise<Map<string, Array<Record<string, unknown>>>>;
      }
    ).movedOnItemsByEnrollment(ids);

  it('lists moved-on roleplays per enrolment, open and passed later', async () => {
    const byEnrollment = await read([enrollment]);
    const rows = byEnrollment.get(enrollment) ?? [];
    expect(rows.map((r) => r.title)).toEqual([
      'Talking with Sneha',
      'Talking with Rohan',
    ]);
    expect(rows[0]).toMatchObject({
      trackItemId: itemA,
      movedOnAt: '2026-12-20T10:00:00.000Z',
      countedFailedAttempts: 3,
      passedAt: null,
    });
    expect(rows[1].passedAt).toBeInstanceOf(Date);
    expect(byEnrollment.has(otherEnrollment)).toBe(false);
  });

  it('returns an empty map for no enrolments', async () => {
    expect((await read([])).size).toBe(0);
  });
});
