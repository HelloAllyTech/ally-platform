import { HttpException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TrackItemType } from 'src/track/type/track.type';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { CourseChatMessage } from '../entity/course-chat-message.entity';
import { CourseChatThread } from '../entity/course-chat-thread.entity';
import {
  COURSE_CHAT_DAILY_MESSAGES,
  CourseChatService,
} from '../service/course-chat.service';

/**
 * The chat course's own tables against a migrated database: one thread per
 * learner and course, the place kept as jsonb, and the daily limit's count,
 * whose join and quoted camelCase columns a mocked repository cannot check.
 * Only this suite's two organisations are touched, and they are removed after.
 */
describePg('Chat course: threads and the daily limit (Postgres)', () => {
  const ORG = '00000000-0000-4000-8000-00000000cc01';
  const OTHER_ORG = '00000000-0000-4000-8000-00000000cc02';
  const TRACK = '00000000-0000-4000-8000-00000000cc10';
  const OTHER_TRACK = '00000000-0000-4000-8000-00000000cc11';
  const ITEM = '00000000-0000-4000-8000-00000000cc20';
  const LEARNER = { id: 990_001, tenantId: ORG };

  let dataSource: DataSource;
  let service: CourseChatService;
  const llm = { complete: jest.fn(async () => ({ text: 'An answer.' })) };

  const clean = () =>
    dataSource.query(
      `DELETE FROM course_chat_threads WHERE "tenantId" IN ($1, $2)`,
      [ORG, OTHER_ORG],
    );

  beforeAll(async () => {
    dataSource = await openTestDataSource([
      CourseChatThread,
      CourseChatMessage,
    ]);
    service = new CourseChatService(
      { isAvailable: async () => true } as never,
      {
        getTrackAccess: async () => ({ hasAccess: true }),
        getPermittedItemProgress: async () => ({
          item: {
            id: ITEM,
            trackId: TRACK,
            type: TrackItemType.ARTICLE,
            title: 'Welcome',
            description: null,
            content: { html: '<p>Reflect first.</p>' },
          },
          languageCode: 'en',
        }),
      } as never,
      { getPromptByCode: async () => '{{item_text}}' } as never,
      llm as never,
      dataSource.getRepository(CourseChatThread),
      dataSource.getRepository(CourseChatMessage),
      { findOne: async () => ({ id: TRACK, title: 'A course' }) } as never,
    );
  });
  beforeEach(async () => {
    llm.complete.mockClear();
    await clean();
  });
  afterAll(async () => {
    if (dataSource) await clean();
    await closeTestDataSource(dataSource);
  });

  /** `count` learner questions (and Ally's replies) in a thread, `hoursAgo` old. */
  const seedQuestions = async (
    count: number,
    opts: { userId?: number; tenantId?: string; hoursAgo?: number } = {},
  ) => {
    const [thread] = await dataSource.query(
      `INSERT INTO course_chat_threads ("userId", "tenantId", "trackId")
       VALUES ($1, $2, $3)
       ON CONFLICT ("userId", "tenantId", "trackId") DO UPDATE SET "updatedAt" = now()
       RETURNING id`,
      [opts.userId ?? LEARNER.id, opts.tenantId ?? ORG, OTHER_TRACK],
    );
    await dataSource.query(
      `INSERT INTO course_chat_messages ("threadId", "trackItemId", role, text, "createdAt")
       SELECT $1, $2, r.role, 'x', now() - ($3 || ' hours')::interval
       FROM generate_series(1, $4) n, (VALUES ('learner'), ('ally')) AS r(role)`,
      [thread.id, ITEM, String(opts.hoursAgo ?? 1), count],
    );
  };

  it('opens one thread per learner and course, and keeps the place', async () => {
    const first = await service.thread(TRACK, LEARNER as never);
    const again = await service.thread(TRACK, LEARNER as never);
    expect(again.id).toBe(first.id);
    expect(first.place).toBeNull();

    await service.savePlace(TRACK, { itemId: ITEM, step: 3 }, LEARNER as never);
    expect((await service.thread(TRACK, LEARNER as never)).place).toEqual({
      itemId: ITEM,
      step: 3,
    });

    const other = await service.thread(TRACK, {
      id: LEARNER.id,
      tenantId: OTHER_ORG,
    } as never);
    expect(other.id).not.toBe(first.id);
    const [{ count }] = await dataSource.query(
      `SELECT count(*)::int AS count FROM course_chat_threads WHERE "tenantId" IN ($1, $2)`,
      [ORG, OTHER_ORG],
    );
    expect(count).toBe(2);
  });

  it('saves the question and the answer, in order', async () => {
    await service.ask(
      TRACK,
      { itemId: ITEM, text: 'What comes first?', step: 2 },
      LEARNER as never,
    );
    const { messages } = await service.thread(TRACK, LEARNER as never);
    expect(messages.map((m) => [m.role, m.text, m.step])).toEqual([
      ['learner', 'What comes first?', 2],
      ['ally', 'An answer.', 2],
    ]);
  });

  it('refuses at the daily limit, counting the learner’s questions across courses', async () => {
    await seedQuestions(COURSE_CHAT_DAILY_MESSAGES);
    const refused = await service
      .ask(
        TRACK,
        { itemId: ITEM, text: 'One more?', step: 0 },
        LEARNER as never,
      )
      .catch((e) => e);
    expect(refused).toBeInstanceOf(HttpException);
    expect((refused as HttpException).getStatus()).toBe(429);
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('does not count old questions, Ally’s replies, or anyone else’s', async () => {
    // One short of the limit today; everything else must be ignored.
    await seedQuestions(COURSE_CHAT_DAILY_MESSAGES - 1);
    await seedQuestions(40, { hoursAgo: 30 });
    await seedQuestions(COURSE_CHAT_DAILY_MESSAGES, { userId: 990_002 });
    await seedQuestions(COURSE_CHAT_DAILY_MESSAGES, { tenantId: OTHER_ORG });

    await expect(
      service.ask(
        TRACK,
        { itemId: ITEM, text: 'Still allowed?', step: 0 },
        LEARNER as never,
      ),
    ).resolves.toMatchObject({ answer: { text: 'An answer.' } });
    await expect(
      service.ask(
        TRACK,
        { itemId: ITEM, text: 'And now?', step: 0 },
        LEARNER as never,
      ),
    ).rejects.toMatchObject({ status: 429 });
  });
});
