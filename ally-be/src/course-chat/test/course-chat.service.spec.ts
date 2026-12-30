import { TrackItemType } from 'src/track/type/track.type';
import {
  COURSE_CHAT_DAILY_MESSAGES,
  COURSE_CHAT_MESSAGE_MAX,
  CourseChatService,
} from '../service/course-chat.service';

const USER = { id: 5, tenantId: 'org-1' };
const TRACK = 'track-1';
const ITEM = 'item-1';

const build = (
  over: {
    available?: boolean;
    access?: boolean;
    sent?: number;
    reply?: string;
    itemTrack?: string;
  } = {},
) => {
  const saved: any[] = [];
  const settings = { isAvailable: jest.fn(async () => over.available ?? true) };
  const enrollment = {
    getTrackAccess: jest.fn(async () => ({ hasAccess: over.access ?? true })),
    getPermittedItemProgress: jest.fn(async () => ({
      item: {
        id: ITEM,
        trackId: over.itemTrack ?? TRACK,
        type: TrackItemType.ARTICLE,
        title: 'Welcome',
        description: null,
        content: {
          html: '<p>Reflect first.</p>',
          questions: [{ prompt: 'HIDDEN' }],
        },
      },
      languageCode: 'hi',
    })),
  };
  const prompts = {
    getPromptByCode: jest.fn(
      async () =>
        'Course {{course_title}} / {{item_title}} / {{item_type}} / {{language}}\n{{item_text}}\n{{conversation}}',
    ),
  };
  const llm = {
    complete: jest.fn(async () => ({ text: over.reply ?? ' An answer. ' })),
  };
  const thread = {
    id: 'thread-1',
    place: null,
    userId: USER.id,
    tenantId: USER.tenantId,
    trackId: TRACK,
  };
  const threads = {
    findOne: jest.fn(async () => thread),
    update: jest.fn(async () => undefined),
    createQueryBuilder: jest.fn(),
  };
  const count = {
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getCount: jest.fn(async () => over.sent ?? 0),
  };
  const messages = {
    find: jest.fn(async () => []),
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => {
      const stored = {
        ...row,
        id: `m${saved.length + 1}`,
        createdAt: new Date(0),
      };
      saved.push(stored);
      return stored;
    }),
    createQueryBuilder: jest.fn(() => count),
  };
  const tracks = {
    findOne: jest.fn(async () => ({ id: TRACK, title: 'Foundations' })),
  };
  const service = new CourseChatService(
    settings as never,
    enrollment as never,
    prompts as never,
    llm as never,
    threads as never,
    messages as never,
    tracks as never,
  );
  return { service, settings, enrollment, llm, threads, messages, saved };
};

const ask = (service: CourseChatService, text = 'Why reflect first?') =>
  service.ask(TRACK, { itemId: ITEM, text, step: 2 }, USER as never);

describe('CourseChatService', () => {
  it('refuses a course that is not a chat course for the organisation', async () => {
    const { service, enrollment } = build({ available: false });
    await expect(service.thread(TRACK, USER as never)).rejects.toMatchObject({
      status: 403,
    });
    await expect(ask(service)).rejects.toMatchObject({ status: 403 });
    expect(enrollment.getTrackAccess).not.toHaveBeenCalled();
  });

  it('hides a course the learner cannot open', async () => {
    const { service } = build({ access: false });
    await expect(service.thread(TRACK, USER as never)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('checks access with the learner own organisation', async () => {
    const { service, settings } = build();
    await service.thread(TRACK, USER as never);
    expect(settings.isAvailable).toHaveBeenCalledWith(TRACK, 'org-1');
  });

  it('saves the place on the learner thread only', async () => {
    const { service, threads } = build();
    await service.savePlace(TRACK, { itemId: ITEM, step: 3 }, USER as never);
    expect(threads.update).toHaveBeenCalledWith('thread-1', {
      place: { itemId: ITEM, step: 3 },
    });
  });

  it('answers from the item text, in the course language, and saves both messages', async () => {
    const { service, llm, saved } = build();
    const result = await ask(service);
    const call = (llm.complete.mock.calls as any[][])[0][0];
    expect(call.taskId).toBe('course-chat-answer');
    expect(call.system).toContain('Reflect first.');
    expect(call.system).toContain('Hindi');
    expect(call.system).not.toContain('HIDDEN');
    expect(call.prompt).toBe('Why reflect first?');
    expect(saved.map((m) => [m.role, m.text, m.step])).toEqual([
      ['learner', 'Why reflect first?', 2],
      ['ally', 'An answer.', 2],
    ]);
    expect(result.answer.itemId).toBe(ITEM);
  });

  it('saves nothing when there is no answer', async () => {
    const { service, saved } = build({ reply: '   ' });
    await expect(ask(service)).rejects.toMatchObject({ status: 502 });
    expect(saved).toEqual([]);
  });

  it('refuses an empty or over-long message before calling the model', async () => {
    const { service, llm } = build();
    await expect(ask(service, '   ')).rejects.toMatchObject({ status: 400 });
    await expect(
      ask(service, 'x'.repeat(COURSE_CHAT_MESSAGE_MAX + 1)),
    ).rejects.toMatchObject({ status: 400 });
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('refuses past the daily limit before calling the model', async () => {
    const { service, llm } = build({ sent: COURSE_CHAT_DAILY_MESSAGES });
    await expect(ask(service)).rejects.toMatchObject({ status: 429 });
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('refuses an item from another course', async () => {
    const { service, llm } = build({ itemTrack: 'another-track' });
    await expect(ask(service)).rejects.toMatchObject({ status: 400 });
    expect(llm.complete).not.toHaveBeenCalled();
  });
});
