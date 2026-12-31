import { TrackItemType } from 'src/track/type/track.type';
import {
  COURSE_CHAT_DAILY_ALLY_QUESTIONS,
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
    itemType?: TrackItemType;
    html?: string;
    /** A message Ally already saved, as `messages.findOne` would return it. */
    asked?: Record<string, unknown> | null;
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
        type: over.itemType ?? TrackItemType.ARTICLE,
        title: 'Welcome',
        description: null,
        content: {
          html: over.html ?? '<p>Reflect first.</p>',
          questions: [{ prompt: 'HIDDEN' }],
        },
      },
      languageCode: 'hi',
    })),
  };
  const prompts = {
    getPromptByCode: jest.fn(async (code: string) =>
      code === 'course_chat_activity'
        ? 'Task {{mode}} / {{course_title}} / {{item_title}} / {{language}}\n{{item_text}}\nPASSAGE[{{passage}}]\nASKED[{{question}}]'
        : 'Course {{course_title}} / {{item_title}} / {{item_type}} / {{language}}\n{{item_text}}\n{{conversation}}',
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
    findOne: jest.fn(async () => over.asked ?? null),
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
    expect(result.answer?.itemId).toBe(ITEM);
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

  describe("Ally's activities around a reading", () => {
    const LONG = `<p>${'Listen before you answer. '.repeat(40)}</p>`;
    const act = (
      service: CourseChatService,
      input: { kind: any; text?: string; about?: string },
    ) => service.ask(TRACK, { itemId: ITEM, step: 2, ...input }, USER as never);

    it('explains the passage on screen and saves the chip and the reply with their kind', async () => {
      const { service, llm, saved } = build();
      await act(service, {
        kind: 'simpler',
        text: 'Explain it simpler',
        about: 'Reflect first.',
      });
      const call = (llm.complete.mock.calls as any[][])[0][0];
      expect(call.taskId).toBe('course-chat-activity');
      expect(call.system).toContain('Task simpler');
      expect(call.system).toContain('PASSAGE[Reflect first.]');
      expect(call.system).not.toContain('HIDDEN');
      // The chip's label is shown to the learner but tells the model nothing.
      expect(call.prompt).toBe('(simpler)');
      expect(saved.map((m) => [m.role, m.text, m.kind])).toEqual([
        ['learner', 'Explain it simpler', 'simpler'],
        ['ally', 'An answer.', 'simpler'],
      ]);
    });

    it('asks before a reading once: no learner message, and the saved question is reused', async () => {
      const first = build({ html: LONG, reply: 'What would you do?' });
      const made = await act(first.service, { kind: 'think_first' });
      expect(made.question).toBeNull();
      expect(made.answer?.text).toBe('What would you do?');
      expect(first.saved.map((m) => [m.role, m.kind])).toEqual([
        ['ally', 'think_first'],
      ]);

      const again = build({
        html: LONG,
        asked: {
          id: 'm9',
          trackItemId: ITEM,
          role: 'ally',
          text: 'What would you do?',
          step: 0,
          kind: 'think_first',
          createdAt: new Date(0),
        },
      });
      const reused = await act(again.service, { kind: 'think_first' });
      expect(reused.answer?.id).toBe('m9');
      expect(again.llm.complete).not.toHaveBeenCalled();
    });

    it('asks nothing before a short reading', async () => {
      const { service, llm, saved } = build();
      await expect(act(service, { kind: 'think_first' })).resolves.toEqual({
        question: null,
        answer: null,
      });
      expect(llm.complete).not.toHaveBeenCalled();
      expect(saved).toEqual([]);
    });

    it("stops Ally's own questions past their daily cap, apart from the learner's messages", async () => {
      const { service, llm } = build({
        html: LONG,
        sent: COURSE_CHAT_DAILY_ALLY_QUESTIONS,
      });
      await expect(act(service, { kind: 'check_in' })).rejects.toMatchObject({
        status: 429,
      });
      expect(llm.complete).not.toHaveBeenCalled();
    });

    it('answers a check-in with the question Ally asked and the learner own words', async () => {
      const { service, llm, saved } = build({
        asked: { id: 'm1', text: 'Why listen first?', kind: 'check_in' },
      });
      await act(service, { kind: 'check_answer', text: 'So they feel heard.' });
      const call = (llm.complete.mock.calls as any[][])[0][0];
      expect(call.system).toContain('ASKED[Why listen first?]');
      expect(call.prompt).toBe('So they feel heard.');
      expect(saved.map((m) => [m.role, m.kind])).toEqual([
        ['learner', 'check_answer'],
        ['ally', 'check_answer'],
      ]);
    });

    it('refuses a check-in answer when Ally asked nothing, and any activity off a reading', async () => {
      const none = build();
      await expect(
        act(none.service, { kind: 'check_answer', text: 'An answer' }),
      ).rejects.toMatchObject({ status: 400 });
      const quiz = build({ itemType: TrackItemType.QUIZ });
      await expect(
        act(quiz.service, { kind: 'example', text: 'Give me an example' }),
      ).rejects.toMatchObject({ status: 400 });
      expect(none.llm.complete).not.toHaveBeenCalled();
      expect(quiz.llm.complete).not.toHaveBeenCalled();
    });

    it('needs words for the activities the learner starts', async () => {
      const { service, llm } = build();
      await expect(act(service, { kind: 'example' })).rejects.toMatchObject({
        status: 400,
      });
      expect(llm.complete).not.toHaveBeenCalled();
    });
  });
});
