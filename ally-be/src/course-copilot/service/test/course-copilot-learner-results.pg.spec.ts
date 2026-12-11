import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { CourseCopilotLearnerResultsService } from '../course-copilot-learner-results.service';

/**
 * Runs the learner-results SQL against the migrated schema. The mocked spec can't see a column
 * that doesn't exist: `track_enrollments."isReview"` 500'd this endpoint, as it did the sibling
 * metrics service (cc783b6d6).
 */
describePg('CourseCopilotLearnerResultsService (Postgres)', () => {
  let ds: DataSource;

  beforeAll(async () => {
    ds = await openTestDataSource();
  });

  afterAll(async () => {
    await closeTestDataSource(ds);
  });

  it('reads a course with no learners, for every tenant and for one', async () => {
    const service = new CourseCopilotLearnerResultsService(ds);
    await expect(service.forCourse(randomUUID())).resolves.toBeDefined();
    await expect(
      service.forCourse(randomUUID(), randomUUID()),
    ).resolves.toBeDefined();
  });
});
