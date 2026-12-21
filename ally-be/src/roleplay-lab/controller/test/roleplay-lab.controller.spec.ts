import { FEATURE_TOGGLE_KEY } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { RoleplayLabController } from '../roleplay-lab.controller';

const featureKeyOf = (handler: keyof RoleplayLabController) =>
  Reflect.getMetadata(
    FEATURE_TOGGLE_KEY,
    RoleplayLabController.prototype[handler],
  )?.featureKey;

const build = () => {
  const lab = {
    catalogWithStats: jest
      .fn()
      .mockResolvedValue([{ id: 'priya-exam-anxiety', code: 'LAB-001' }]),
    startSession: jest.fn().mockResolvedValue({ token: 'jwt' }),
    ingredients: jest
      .fn()
      .mockResolvedValue({ groups: [], ingredients: [{ code: 'ING-001' }] }),
    setVoice: jest.fn().mockResolvedValue({ override: null, history: [] }),
    portrait: jest.fn().mockResolvedValue({
      bytes: Buffer.from('webp'),
      contentType: 'image/webp',
    }),
  };
  const runs = {
    list: jest.fn().mockResolvedValue({ runs: [], nextBefore: null }),
    detail: jest.fn().mockResolvedValue({ ref: 'LAB-001-R12' }),
    addFeedback: jest.fn().mockResolvedValue({ id: 'f1' }),
    addComment: jest.fn().mockResolvedValue({ id: 'c1' }),
  };
  const voices = {
    list: jest.fn().mockResolvedValue([
      {
        id: 'v1',
        name: 'Asha',
        provider: 'google',
        language: 'en-IN',
        gender: 'female',
      },
    ]),
    forRoleplay: jest.fn().mockResolvedValue({ override: null, history: [] }),
    previewAudio: jest.fn().mockResolvedValue(Buffer.from('mp3')),
  };
  const builds = {
    list: jest.fn().mockResolvedValue({ builds: [], builderOn: true }),
    create: jest.fn().mockResolvedValue({ id: 'abcd1234' }),
    read: jest.fn().mockResolvedValue({ id: 'abcd1234', turns: [] }),
    say: jest.fn().mockResolvedValue({ sent: true }),
    abort: jest.fn().mockResolvedValue({ aborted: true }),
    discard: jest.fn().mockResolvedValue({ discarded: true }),
    verify: jest.fn().mockResolvedValue({ status: 'running' }),
  };
  const reviews = {
    list: jest.fn().mockResolvedValue({ waiting: [], decided: [] }),
    get: jest.fn().mockResolvedValue({ id: 'r1' }),
    approve: jest.fn().mockResolvedValue({ version: 1 }),
    reject: jest.fn().mockResolvedValue({ messageSent: true }),
  };
  const briefs = {
    write: jest.fn().mockResolvedValue({ title: 'T', brief: 'B' }),
  };
  const suggestions = {
    forBuild: jest
      .fn()
      .mockResolvedValue({ turn: 'm2', replies: ['Yes, go ahead.'] }),
  };
  const readAudit = { log: jest.fn().mockResolvedValue(undefined) };
  const controller = new RoleplayLabController(
    lab as never,
    runs as never,
    voices as never,
    builds as never,
    reviews as never,
    briefs as never,
    suggestions as never,
    readAudit as never,
  );
  return {
    controller,
    lab,
    runs,
    voices,
    builds,
    reviews,
    briefs,
    suggestions,
    readAudit,
  };
};

describe('RoleplayLabController', () => {
  it.each([
    'roleplays',
    'ingredients',
    'startSession',
    'listRuns',
    'run',
    'addFeedback',
    'addComment',
    'portrait',
    'voice',
    'setVoice',
    'listVoices',
    'previewVoice',
    'writeBrief',
    'suggestReplies',
  ] as const)('%s is gated by the Roleplay Lab toggle', (handler) => {
    expect(featureKeyOf(handler)).toBe(FeatureToggleKey.ROLEPLAY_LAB);
  });

  it('suggests replies to the build', async () => {
    const { controller, suggestions } = build();
    await expect(controller.suggestReplies('b1')).resolves.toEqual({
      turn: 'm2',
      replies: ['Yes, go ahead.'],
    });
    expect(suggestions.forBuild).toHaveBeenCalledWith('b1');
  });

  it("writes a brief from the trainer's idea", async () => {
    const { controller, briefs } = build();
    await expect(controller.writeBrief({ idea: 'A teacher' })).resolves.toEqual(
      { title: 'T', brief: 'B' },
    );
    expect(briefs.write).toHaveBeenCalledWith('A teacher');
  });

  it('wraps the catalog and passes the caller to the session', async () => {
    const { controller, lab } = build();
    const user = { id: 7 } as never;

    await expect(controller.roleplays()).resolves.toEqual({
      roleplays: [{ id: 'priya-exam-anxiety', code: 'LAB-001' }],
    });
    await controller.startSession({ roleplayId: 'priya-exam-anxiety' }, user);
    expect(lab.startSession).toHaveBeenCalledWith(user, {
      roleplayId: 'priya-exam-anxiety',
    });
  });

  it('relays the ingredients catalog', async () => {
    const { controller } = build();
    await expect(controller.ingredients()).resolves.toEqual({
      groups: [],
      ingredients: [{ code: 'ING-001' }],
    });
  });

  it('shows staff names on runs and feedback in the admin', async () => {
    const { controller, runs, readAudit } = build();
    await controller.listRuns({ code: 'LAB-001', mine: true }, {
      id: 7,
    } as never);
    expect(runs.list).toHaveBeenCalledWith(
      { code: 'LAB-001', mine: true },
      { userId: 7 },
      { names: true },
    );
    await controller.run('LAB-001-R12', { id: 7 } as never);
    expect(runs.detail).toHaveBeenCalledWith('LAB-001-R12', { names: true });
    expect(readAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ via: 'admin', userId: 7, tool: 'run' }),
    );
  });

  it('records feedback as the caller', async () => {
    const { controller, runs } = build();
    await controller.addFeedback('LAB-001-R12', { rating: 4 }, {
      id: 7,
    } as never);
    expect(runs.addFeedback).toHaveBeenCalledWith('LAB-001-R12', 7, {
      rating: 4,
    });
  });

  it('records a comment as the caller', async () => {
    const { controller, runs } = build();
    const dto = {
      startSeq: 2,
      startOffset: 0,
      endSeq: 2,
      endOffset: 5,
      body: 'Nice pause',
    };
    await expect(
      controller.addComment('LAB-001-R12', dto, { id: 7 } as never),
    ).resolves.toEqual({ id: 'c1' });
    expect(runs.addComment).toHaveBeenCalledWith('LAB-001-R12', 7, dto);
  });

  describe('voices and portraits', () => {
    const fakeRes = () => {
      const res = { set: jest.fn(), send: jest.fn() };
      res.set.mockReturnValue(res);
      return res;
    };

    it('wraps the voice list', async () => {
      const { controller } = build();
      await expect(controller.listVoices()).resolves.toEqual({
        voices: [
          {
            id: 'v1',
            name: 'Asha',
            provider: 'google',
            language: 'en-IN',
            gender: 'female',
          },
        ],
      });
    });

    it("reads a roleplay's voice, and sets it as the caller", async () => {
      const { controller, lab, voices } = build();
      await controller.voice('priya-exam-anxiety');
      expect(voices.forRoleplay).toHaveBeenCalledWith('priya-exam-anxiety');
      const voiceId = '0b8c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';
      await controller.setVoice('priya-exam-anxiety', { voiceId }, {
        id: 7,
      } as never);
      expect(lab.setVoice).toHaveBeenCalledWith(
        'priya-exam-anxiety',
        voiceId,
        7,
      );
      await controller.setVoice('priya-exam-anxiety', { voiceId: null }, {
        id: 7,
      } as never);
      expect(lab.setVoice).toHaveBeenLastCalledWith(
        'priya-exam-anxiety',
        null,
        7,
      );
    });

    it('sends a preview as mp3', async () => {
      const { controller, voices } = build();
      const res = fakeRes();
      await controller.previewVoice('v1', { text: 'Hi there' }, res as never);
      expect(voices.previewAudio).toHaveBeenCalledWith('v1', 'Hi there');
      expect(res.set).toHaveBeenCalledWith(
        expect.objectContaining({ 'Content-Type': 'audio/mpeg' }),
      );
      expect(res.send).toHaveBeenCalledWith(Buffer.from('mp3'));
    });

    it('relays a portrait, cached privately for an hour', async () => {
      const { controller, lab } = build();
      const res = fakeRes();
      await controller.portrait('priya-exam-anxiety', res as never);
      expect(lab.portrait).toHaveBeenCalledWith('priya-exam-anxiety');
      expect(res.set).toHaveBeenCalledWith({
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, max-age=3600',
      });
      expect(res.send).toHaveBeenCalledWith(Buffer.from('webp'));
    });
  });
});
