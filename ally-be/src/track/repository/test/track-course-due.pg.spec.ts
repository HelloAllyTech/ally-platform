import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { COURSE_DUE_AT_SQL, TrackRepository } from '../track.repository';

/**
 * A course's due date for the learner (OPP-0916), on real Postgres: both raw
 * reads of `course_reminder_settings.dueAt` name the real columns, keep to the
 * learner's own organisation, and return the date whether or not reminders
 * are on. (The Track entity cannot load in these specs, so the list's
 * subquery runs against a stand-in `track` row rather than the whole query.)
 */
describePg('Course due dates for learners (Postgres)', () => {
  let dataSource: DataSource;
  let repo: TrackRepository;
  const track = '6d1f8d1e-0000-4000-8000-0000000c0916';
  const tenantA = '6d1f8d1e-0000-4000-8000-0000000a0916';
  const tenantB = '6d1f8d1e-0000-4000-8000-0000000b0916';
  const due = '2027-01-15T18:29:59.000Z';

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    repo = new TrackRepository(dataSource);
  });

  afterAll(async () => {
    await cleanup();
    await closeTestDataSource(dataSource);
  });

  const cleanup = () =>
    dataSource.query(
      `DELETE FROM course_reminder_settings WHERE "trackId" = $1`,
      [track],
    );

  beforeEach(cleanup);

  const setDue = (tenantId: string, dueAt: string | null, enabled: boolean) =>
    dataSource.query(
      `INSERT INTO course_reminder_settings ("tenantId", "trackId", enabled, "dueAt") VALUES ($1, $2, $3, $4)`,
      [tenantId, track, enabled, dueAt],
    );

  const listSubquery = async (tenantId: string) =>
    (
      await dataSource.query(
        `SELECT ${COURSE_DUE_AT_SQL.replace(':tenantId', '$2')} AS "dueAt"
           FROM (SELECT $1::uuid AS id) track`,
        [track, tenantId],
      )
    )[0].dueAt as Date | null;

  it("gives each organisation's learners their own organisation's date, reminders on or off", async () => {
    await setDue(tenantA, due, false);
    await setDue(tenantB, null, true);

    expect((await listSubquery(tenantA))?.toISOString()).toBe(due);
    expect(await listSubquery(tenantB)).toBeNull();
    expect((await repo.findCourseDueAt(track, tenantA))?.toISOString()).toBe(
      due,
    );
    expect(await repo.findCourseDueAt(track, tenantB)).toBeNull();
  });

  it('is null for an organisation with no setting', async () => {
    const other = '6d1f8d1e-0000-4000-8000-0000000d0916';
    expect(await listSubquery(other)).toBeNull();
    expect(await repo.findCourseDueAt(track, other)).toBeNull();
  });
});
