import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { CreateLearnerTourViews1996730000000 } from '../../database/migrations/1996730000000-CreateLearnerTourViews';
import { LearnerTourView } from '../entity/learner-tour-view.entity';
import { LearnerTourService } from '../service/learner-tour.service';

/** Learner tours (OPP-0508) on real Postgres: seen once per user, repeat-safe. */
describePg('Learner tours (Postgres)', () => {
  let dataSource: DataSource;
  let service: LearnerTourService;
  const user = 905081;
  const other = 905082;

  beforeAll(async () => {
    dataSource = await openTestDataSource([LearnerTourView]);
    await new CreateLearnerTourViews1996730000000().up(
      dataSource.createQueryRunner(),
    );
    service = new LearnerTourService(dataSource.getRepository(LearnerTourView));
  });

  const cleanup = () =>
    dataSource.query(
      `DELETE FROM learner_tour_views WHERE "userId" IN ($1, $2)`,
      [user, other],
    );

  beforeEach(cleanup);

  afterAll(async () => {
    await cleanup();
    await closeTestDataSource(dataSource);
  });

  it('marks a tour seen once, however many times it is sent', async () => {
    await service.markSeen(user, 'welcome');
    await service.markSeen(user, 'welcome');
    await service.markSeen(user, 'item:QUIZ');
    expect((await service.seen(user)).seen).toEqual(['item:QUIZ', 'welcome']);
    const [{ count }] = await dataSource.query(
      `SELECT count(*)::int AS count FROM learner_tour_views WHERE "userId" = $1`,
      [user],
    );
    expect(count).toBe(2);
  });

  it("replay clears one learner's tours and nobody else's", async () => {
    await service.markSeen(user, 'welcome');
    await service.markSeen(other, 'welcome');
    await service.reset(user);
    expect((await service.seen(user)).seen).toEqual([]);
    expect((await service.seen(other)).seen).toEqual(['welcome']);
  });
});
