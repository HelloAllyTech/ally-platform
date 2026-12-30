import {
  CourseChatSettingsService,
  normaliseCourseChatSettings,
} from '../settings/course-chat-settings.service';

const ORG = 'f9deaabc-bb68-4c3b-8cf9-eeaa172e4de2';
const TRACK = '95667d29-b0ed-4199-b05d-6325a8fa4c43';

const serviceWith = (value: unknown, fail = false) => {
  const repo = {
    findOne: jest.fn(async () => {
      if (fail) throw new Error('db down');
      return value === undefined ? null : { name: 'course_chat', value };
    }),
    save: jest.fn(async (row) => row),
    create: jest.fn((row) => row),
  };
  return { service: new CourseChatSettingsService(repo as never), repo };
};

describe('normaliseCourseChatSettings', () => {
  it('is closed for anything missing or malformed', () => {
    for (const value of [undefined, null, 'on', 7, [], { enabled: 'yes' }]) {
      expect(normaliseCourseChatSettings(value)).toEqual({
        enabled: false,
        organisations: [],
      });
    }
  });

  it('never grants access by omission', () => {
    const { organisations } = normaliseCourseChatSettings({
      enabled: true,
      organisations: [
        { tenantId: ORG },
        { tenantId: 'b', on: 'true', opensFirst: 'CHAT', courses: 'all' },
        { on: true },
        null,
      ],
    });
    expect(organisations).toEqual([
      { tenantId: ORG, on: false, courses: [], opensFirst: 'classic' },
      { tenantId: 'b', on: false, courses: [], opensFirst: 'classic' },
    ]);
  });

  it('keeps one row per organisation (the last) and unique course ids', () => {
    const { organisations } = normaliseCourseChatSettings({
      enabled: true,
      organisations: [
        { tenantId: ORG, on: false },
        {
          tenantId: ORG,
          on: true,
          courses: [TRACK, TRACK, 3],
          opensFirst: 'chat',
        },
      ],
    });
    expect(organisations).toEqual([
      { tenantId: ORG, on: true, courses: [TRACK], opensFirst: 'chat' },
    ]);
  });
});

describe('CourseChatSettingsService', () => {
  const on = {
    enabled: true,
    organisations: [
      { tenantId: ORG, on: true, courses: [], opensFirst: 'chat' },
    ],
  };

  it('is off when there is no settings row', async () => {
    const { service } = serviceWith(undefined);
    expect(await service.accessFor(ORG)).toEqual({
      enabled: false,
      opensFirst: 'classic',
      courses: [],
    });
    expect(await service.isAvailable(TRACK, ORG)).toBe(false);
  });

  it('is off when the settings cannot be read, and retries next time', async () => {
    const { service, repo } = serviceWith(on, true);
    expect(await service.isAvailable(TRACK, ORG)).toBe(false);
    expect(await service.isAvailable(TRACK, ORG)).toBe(false);
    expect(repo.findOne).toHaveBeenCalledTimes(2);
  });

  it('is on only for a listed organisation that is switched on', async () => {
    const { service } = serviceWith(on);
    expect(await service.isAvailable(TRACK, ORG)).toBe(true);
    expect(await service.isAvailable(TRACK, 'another-org')).toBe(false);
    expect(await service.isAvailable(TRACK, null)).toBe(false);
  });

  it('is off for a listed organisation that is switched off', async () => {
    const { service } = serviceWith({
      enabled: true,
      organisations: [{ tenantId: ORG, on: false, opensFirst: 'chat' }],
    });
    expect((await service.accessFor(ORG)).enabled).toBe(false);
  });

  it('the master switch overrides the list', async () => {
    const { service } = serviceWith({ ...on, enabled: false });
    expect(await service.isAvailable(TRACK, ORG)).toBe(false);
  });

  it('limits an organisation to its listed courses', async () => {
    const { service } = serviceWith({
      enabled: true,
      organisations: [{ tenantId: ORG, on: true, courses: [TRACK] }],
    });
    expect(await service.isAvailable(TRACK, ORG)).toBe(true);
    expect(await service.isAvailable('another-course', ORG)).toBe(false);
  });

  it('reads once inside the snapshot window', async () => {
    const { service, repo } = serviceWith(on);
    await service.accessFor(ORG);
    await service.accessFor(ORG);
    expect(repo.findOne).toHaveBeenCalledTimes(1);
  });

  it('a change merges over what is stored and applies at once', async () => {
    const { service, repo } = serviceWith(on);
    const saved = await service.update({ enabled: false }, 2);
    expect(saved).toEqual({ ...on, enabled: false });
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ value: saved, updatedBy: 2 }),
    );
    expect(await service.isAvailable(TRACK, ORG)).toBe(false);
  });

  it('creates the row when there is none', async () => {
    const { service, repo } = serviceWith(undefined);
    await service.update(on as never, 2);
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'course_chat', createdBy: 2 }),
    );
  });
});
