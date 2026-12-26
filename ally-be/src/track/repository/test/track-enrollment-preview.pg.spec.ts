import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { AllowPreviewEntrySource1996680000000 } from '../../../database/migrations/1996680000000-AllowPreviewEntrySource';
import { TrackEnrollmentRepository } from '../track-enrollment.repository';
import { TrackEnrollment } from '../../entity/track-enrollment.entity';
import { entrySourceOf } from '../../service/track-enrollment.service';
import { TrackEntrySource } from '../../../guide/enum/guide.enum';

/**
 * A course builder's preview (OPP-0818), on real Postgres: it does not count as
 * an enrolment that locks the course, and clearing it removes only previews.
 */
describePg('Track preview enrolments (Postgres)', () => {
  let dataSource: DataSource;
  let repo: TrackEnrollmentRepository;
  const track = '6d1f8d1e-0000-4000-8000-0000000c0818';

  beforeAll(async () => {
    dataSource = await openTestDataSource([TrackEnrollment]);
    await new AllowPreviewEntrySource1996680000000().up(
      dataSource.createQueryRunner(),
    );
    repo = new TrackEnrollmentRepository(dataSource);
  });

  afterAll(async () => {
    await cleanup();
    await closeTestDataSource(dataSource);
  });

  async function cleanup(): Promise<void> {
    await dataSource.query(
      `DELETE FROM track_item_progress WHERE "trackEnrollmentId" IN (SELECT id FROM track_enrollments WHERE "trackId" = $1)`,
      [track],
    );
    await dataSource.query(
      `DELETE FROM track_enrollments WHERE "trackId" = $1`,
      [track],
    );
  }

  beforeEach(cleanup);

  const enrol = async (userId: number, entrySource: string | null) =>
    (
      await dataSource.query(
        `INSERT INTO track_enrollments ("trackId", "userId", "entrySource") VALUES ($1, $2, $3) RETURNING id`,
        [track, userId, entrySource],
      )
    )[0].id as string;

  it('a preview alone does not lock the course; a real learner does', async () => {
    await enrol(908181, 'preview');
    expect(await repo.existsForTrack(track)).toBe(false);
    await enrol(908182, null);
    expect(await repo.existsForTrack(track)).toBe(true);
  });

  it("clears one person's preview, or every preview, and never a real enrolment", async () => {
    await enrol(908181, 'preview');
    await enrol(908183, 'preview');
    await enrol(908182, 'in_app');

    expect(await repo.clearPreviews(track, 908181)).toBe(1);
    expect(await repo.clearPreviews(track)).toBe(1);
    const left = await dataSource.query(
      `SELECT "userId" FROM track_enrollments WHERE "trackId" = $1 AND "deletedAt" IS NULL`,
      [track],
    );
    expect(left.map((r: { userId: number }) => r.userId)).toEqual([908182]);
  });
});

describe('entrySourceOf (OPP-0818)', () => {
  it('never takes "preview" from a request', () => {
    expect(entrySourceOf('preview')).toBe(TrackEntrySource.IN_APP);
    expect(entrySourceOf('guided')).toBe(TrackEntrySource.GUIDED);
  });
});
