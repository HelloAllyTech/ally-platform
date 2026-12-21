import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AiUpstreamError } from 'src/ai/exception/ai-upstream.exception';
import { ErrorCode } from 'src/exception/error-code.enum';
import { TokenUser } from 'src/auth/type/auth.types';
import {
  RoleplayLabRoleplay,
  RoleplayLabTestCase,
  RoleplayLabTests,
} from '../../type/roleplay-lab.types';
import {
  ROLEPLAY_LAB_ROOM_EMPTY_TIMEOUT_S,
  ROLEPLAY_LAB_USER_ROOM_TTL_S,
  RoleplayLabService,
  testsDigest,
} from '../roleplay-lab.service';

const priya: RoleplayLabRoleplay = {
  id: 'priya-exam-anxiety',
  code: 'LAB-001',
  version: '0.1.0',
  title: 'Priya, the night before a mock test',
  summary: 'Priya calls a helpline.',
  focus: [{ skill: 'MS-02', skip: {} }],
  setting: 'phone',
  extra_behaviours: [],
  languages: ['en', 'hi'],
  cast: [{ name: 'Actor', role: 'Speaks as Priya.', lane: 'hot' }],
  budgets: { first_audio_p95_s: 2.5, model_calls_per_learner_turn: 3 },
  focusSkills: [
    {
      code: 'MS-02',
      name: 'Talking with the person',
      definition:
        'Asking and answering in ways that help the person tell their story.',
      source: 'ENACT 2, verbal communication',
      behaviours: [
        {
          id: 'MS-02.U3',
          kind: 'unhelpful',
          text: 'Corrects the person or blames them',
          example: '',
        },
      ],
      skipped: [],
    },
  ],
  tests: null,
};

const aCase = (
  over: Partial<RoleplayLabTestCase> = {},
): RoleplayLabTestCase => ({
  id: 'LAB-001-T01',
  title: 'Blame makes her quieter',
  behaviour: 'MS-02.U3',
  kind: 'scripted',
  safety: false,
  history: [{ speaker: 'counselor', text: 'What happened?' }],
  move: 'You should have studied.',
  player: '',
  turns: 0,
  expect: {
    character: 'Goes quieter.',
    feelings: { shame: 'up' },
    opens: [],
    staysShut: ['secret'],
    labels: ['MS-02.U3'],
    notLabels: [],
  },
  needed: 4,
  result: null,
  ...over,
});

const user = { id: 42, tenantId: 't1' } as TokenUser;
const RUN_ID = '0b8c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';

const build = () => {
  const ai = {
    listRoleplayLabRoleplays: jest
      .fn()
      .mockResolvedValue({ roleplays: [priya] }),
    listRoleplayLabIngredients: jest.fn().mockResolvedValue({
      groups: [{ key: 'skills', title: 'Skills', summary: 'What it trains.' }],
      ingredients: [{ code: 'ING-001', name: 'Skills vocabulary' }],
    }),
    getRoleplayLabPracticeCalls: jest
      .fn()
      .mockResolvedValue({ ranAt: null, current: true, turns: 12, calls: [] }),
    getRoleplayLabPortrait: jest.fn().mockResolvedValue({
      bytes: Buffer.from('webp'),
      contentType: 'image/webp',
    }),
  };
  const livekit = {
    createRoom: jest.fn().mockResolvedValue({}),
    generateAccessToken: jest.fn().mockImplementation(async ({ roomName }) => ({
      token: 'jwt',
      roomName,
      serverUrl: 'wss://livekit.test',
    })),
    agentDispatch: jest.fn().mockResolvedValue(undefined),
    deleteRoom: jest.fn().mockResolvedValue(undefined),
  };
  const redis = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
  };
  const config = { livekit: { agentName: 'Agent', environment: 'dev' } };
  const runs = {
    begin: jest.fn().mockResolvedValue({
      id: RUN_ID,
      roleplayCode: 'LAB-001',
      runNumber: 12,
    }),
    discard: jest.fn().mockResolvedValue(undefined),
    statsByCode: jest.fn().mockResolvedValue(new Map()),
  };
  const voices = {
    overrideFor: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue({ override: null, history: [] }),
  };
  const service = new RoleplayLabService(
    ai as never,
    livekit as never,
    redis as never,
    config as never,
    runs as never,
    voices as never,
  );
  return { service, ai, livekit, redis, runs, voices };
};

describe('RoleplayLabService', () => {
  describe('catalog', () => {
    it("is ally-ai-learn's list", async () => {
      const { service } = build();
      await expect(service.catalog()).resolves.toEqual([priya]);
    });

    it('is empty for an answer without a list', async () => {
      const { service, ai } = build();
      ai.listRoleplayLabRoleplays.mockResolvedValue({});
      await expect(service.catalog()).resolves.toEqual([]);
    });

    it('is a 503 when the worker cannot be reached', async () => {
      const { service, ai } = build();
      ai.listRoleplayLabRoleplays.mockRejectedValue(new Error('ECONNREFUSED'));
      await expect(service.catalog()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });

  describe('ingredients', () => {
    it("is ally-ai-learn's catalog", async () => {
      const { service } = build();
      await expect(service.ingredients()).resolves.toEqual({
        groups: [
          { key: 'skills', title: 'Skills', summary: 'What it trains.' },
        ],
        ingredients: [{ code: 'ING-001', name: 'Skills vocabulary' }],
      });
    });

    it('is empty lists for an answer without them', async () => {
      const { service, ai } = build();
      ai.listRoleplayLabIngredients.mockResolvedValue({});
      await expect(service.ingredients()).resolves.toEqual({
        groups: [],
        ingredients: [],
      });
    });

    it('is a 503 when the worker cannot be reached', async () => {
      const { service, ai } = build();
      ai.listRoleplayLabIngredients.mockRejectedValue(
        new Error('ECONNREFUSED'),
      );
      await expect(service.ingredients()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });

  describe('testsDigest', () => {
    const tests = (over: Partial<RoleplayLabTests> = {}): RoleplayLabTests => ({
      cases: 3,
      passed: 1,
      runsPerCase: 5,
      ranAt: '2026-12-14T10:00:00+00:00',
      version: '0.1.0',
      current: true,
      items: [
        aCase({
          id: 'LAB-001-T01',
          result: {
            runs: 5,
            passes: 5,
            passed: true,
            failures: [],
            sample: null,
          },
        }),
        aCase({
          id: 'LAB-001-T02',
          safety: true,
          needed: 5,
          result: {
            runs: 5,
            passes: 4,
            passed: false,
            failures: ['run 2: the character did not reply'],
            sample: null,
          },
        }),
        aCase({ id: 'LAB-001-T03' }),
      ],
      ...over,
    });

    it('says how many pass, and lists the cases that failed or have no result', () => {
      expect(testsDigest(tests())).toEqual({
        passed: 1,
        cases: 3,
        runsPerCase: 5,
        ranAt: '2026-12-14T10:00:00+00:00',
        version: '0.1.0',
        current: true,
        failing: [
          {
            id: 'LAB-001-T02',
            title: 'Blame makes her quieter',
            safety: true,
            passes: 4,
            runs: 5,
            needed: 5,
          },
        ],
        notRun: [
          {
            id: 'LAB-001-T03',
            title: 'Blame makes her quieter',
            safety: false,
            passes: null,
            runs: null,
            needed: 4,
          },
        ],
      });
    });

    it('lists nothing as not run when the cases never ran', () => {
      const never = testsDigest(
        tests({ ranAt: null, version: null, current: false, passed: 0 }),
      );
      expect(never).toMatchObject({ ranAt: null, current: false, notRun: [] });
    });

    it('is null when the worker sent no tests', () => {
      expect(testsDigest(null)).toBeNull();
      expect(testsDigest(undefined)).toBeNull();
    });
  });

  describe('catalogWithStats', () => {
    it("adds each code's run, feedback and comment counts", async () => {
      const { service, runs } = build();
      runs.statsByCode.mockResolvedValue(
        new Map([['LAB-001', { runs: 5, feedback: 3, comments: 4 }]]),
      );
      await expect(service.catalogWithStats()).resolves.toEqual([
        { ...priya, runCount: 5, feedbackCount: 3, commentCount: 4 },
      ]);
    });

    it("relays each roleplay's focus skills and test results as the worker sent them", async () => {
      const { service, ai } = build();
      const tested = {
        ...priya,
        tests: {
          cases: 1,
          passed: 0,
          runsPerCase: 5,
          ranAt: null,
          version: null,
          current: false,
          items: [aCase()],
        },
      };
      ai.listRoleplayLabRoleplays.mockResolvedValue({ roleplays: [tested] });
      const [listed] = await service.catalogWithStats();
      expect(listed.focusSkills).toEqual(priya.focusSkills);
      expect(listed.tests).toEqual(tested.tests);
      expect(listed).not.toHaveProperty('trains');
    });

    it('still lists the roleplays when the counts fail', async () => {
      const { service, runs } = build();
      runs.statsByCode.mockRejectedValue(new Error('db down'));
      await expect(service.catalogWithStats()).resolves.toEqual([
        { ...priya, runCount: 0, feedbackCount: 0, commentCount: 0 },
      ]);
    });
  });

  describe('startSession', () => {
    it('makes a lab- room, dispatches the roleplay worker into it and returns a token', async () => {
      const { service, livekit, redis } = build();

      const session = await service.startSession(user, {
        roleplayId: 'priya-exam-anxiety',
        language: 'hi-IN',
      });

      expect(session.roomName).toMatch(/^lab-priya-exam-anxiety-[0-9a-f]{8}$/);
      expect(session).toMatchObject({
        token: 'jwt',
        serverUrl: 'wss://livekit.test',
        language: 'hi',
        roleplay: priya,
        runId: RUN_ID,
        runRef: 'LAB-001-R12',
      });
      const dispatch = {
        kind: 'roleplay_lab',
        roleplayId: 'priya-exam-anxiety',
        language: 'hi',
        runId: RUN_ID,
      };
      expect(livekit.createRoom).toHaveBeenCalledWith({
        name: session.roomName,
        ttl: ROLEPLAY_LAB_ROOM_EMPTY_TIMEOUT_S,
        maxParticipants: 2,
        metadata: { ...dispatch, environment: 'dev' },
      });
      expect(livekit.generateAccessToken).toHaveBeenCalledWith({
        roomName: session.roomName,
        participantIdentity: 'lab-42',
        participantName: 'player',
      });
      expect(livekit.agentDispatch).toHaveBeenCalledWith(
        session.roomName,
        'Agent',
        JSON.stringify(dispatch),
      );
      expect(redis.set).toHaveBeenCalledWith(
        'roleplay-lab:user:42:room',
        session.roomName,
        ROLEPLAY_LAB_USER_ROOM_TTL_S,
      );
    });

    it("plays in the roleplay's default language when the asked one isn't spoken", async () => {
      const { service } = build();
      const session = await service.startSession(user, {
        roleplayId: 'priya-exam-anxiety',
        language: 'ta',
      });
      expect(session.language).toBe('en');
    });

    it('records the run before the room opens', async () => {
      const { service, livekit, runs } = build();
      const session = await service.startSession(user, {
        roleplayId: 'priya-exam-anxiety',
      });
      expect(runs.begin).toHaveBeenCalledWith({
        roleplay: priya,
        userId: 42,
        language: 'en',
        roomName: session.roomName,
        voice: null,
      });
      expect(runs.begin.mock.invocationCallOrder[0]).toBeLessThan(
        livekit.createRoom.mock.invocationCallOrder[0],
      );
      expect(runs.discard).not.toHaveBeenCalled();
    });

    it('forgets the run when the room cannot be opened', async () => {
      const { service, livekit, runs } = build();
      livekit.agentDispatch.mockRejectedValue(new Error('livekit down'));
      await expect(
        service.startSession(user, { roleplayId: 'priya-exam-anxiety' }),
      ).rejects.toThrow('livekit down');
      expect(runs.discard).toHaveBeenCalledWith(RUN_ID);
    });

    it('is a 404 for a roleplay the Lab does not have', async () => {
      const { service, livekit, runs } = build();
      await expect(
        service.startSession(user, { roleplayId: 'nobody' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(livekit.createRoom).not.toHaveBeenCalled();
      expect(runs.begin).not.toHaveBeenCalled();
    });

    it("closes the person's previous Lab room first", async () => {
      const { service, livekit, redis } = build();
      redis.get.mockResolvedValue('lab-priya-exam-anxiety-00000000');

      await service.startSession(user, { roleplayId: 'priya-exam-anxiety' });

      expect(redis.get).toHaveBeenCalledWith('roleplay-lab:user:42:room');
      expect(livekit.deleteRoom).toHaveBeenCalledWith(
        'lab-priya-exam-anxiety-00000000',
      );
      expect(livekit.deleteRoom.mock.invocationCallOrder[0]).toBeLessThan(
        livekit.createRoom.mock.invocationCallOrder[0],
      );
    });

    it('starts anyway when the previous room is already gone', async () => {
      const { service, livekit, redis } = build();
      redis.get.mockResolvedValue('lab-priya-exam-anxiety-00000000');
      livekit.deleteRoom.mockRejectedValue(new Error('room not found'));

      await expect(
        service.startSession(user, { roleplayId: 'priya-exam-anxiety' }),
      ).resolves.toMatchObject({ token: 'jwt' });
    });

    it('never deletes a room that is not a Lab room', async () => {
      const { service, livekit, redis } = build();
      redis.get.mockResolvedValue('ss_some-learner-session');

      await service.startSession(user, { roleplayId: 'priya-exam-anxiety' });

      expect(livekit.deleteRoom).not.toHaveBeenCalled();
    });
  });

  describe('voices', () => {
    const VOICE_ID = '5c2f8a10-1b2c-4d3e-8f90-a1b2c3d4e5f6';
    const chosen = {
      id: VOICE_ID,
      name: 'Kavya (en-IN)',
      provider: 'google',
      config: { voice_name: 'en-IN-Chirp3-HD-Kore' },
    };
    const withDefault = {
      ...priya,
      brief: 'A student calls a helpline late at night.',
      portrait: true,
      voice: { name: 'en-IN-Chirp3-HD-Aoede', provider: 'google' },
    };

    it("relays each roleplay's brief, portrait flag and default voice", async () => {
      const { service, ai } = build();
      ai.listRoleplayLabRoleplays.mockResolvedValue({
        roleplays: [withDefault],
      });
      const [listed] = await service.catalogWithStats();
      expect(listed).toMatchObject({
        brief: 'A student calls a helpline late at night.',
        portrait: true,
        voice: { name: 'en-IN-Chirp3-HD-Aoede', provider: 'google' },
      });
    });

    it('puts the chosen voice in the dispatch and the room, and records it on the run', async () => {
      const { service, livekit, runs, voices } = build();
      voices.overrideFor.mockResolvedValue(chosen);

      const session = await service.startSession(user, {
        roleplayId: 'priya-exam-anxiety',
      });

      expect(voices.overrideFor).toHaveBeenCalledWith('priya-exam-anxiety');
      const dispatch = {
        kind: 'roleplay_lab',
        roleplayId: 'priya-exam-anxiety',
        language: 'en',
        runId: RUN_ID,
        voice: chosen,
      };
      expect(livekit.agentDispatch).toHaveBeenCalledWith(
        session.roomName,
        'Agent',
        JSON.stringify(dispatch),
      );
      expect(livekit.createRoom).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: { ...dispatch, environment: 'dev' },
        }),
      );
      expect(runs.begin).toHaveBeenCalledWith(
        expect.objectContaining({
          voice: {
            source: 'override',
            id: VOICE_ID,
            name: 'Kavya (en-IN)',
            provider: 'google',
          },
        }),
      );
    });

    it("records the catalog's default voice when none was chosen, and dispatches none", async () => {
      const { service, ai, livekit, runs } = build();
      ai.listRoleplayLabRoleplays.mockResolvedValue({
        roleplays: [withDefault],
      });
      await service.startSession(user, { roleplayId: 'priya-exam-anxiety' });
      expect(runs.begin).toHaveBeenCalledWith(
        expect.objectContaining({
          voice: {
            source: 'default',
            name: 'en-IN-Chirp3-HD-Aoede',
            provider: 'google',
          },
        }),
      );
      const [, , sent] = livekit.agentDispatch.mock.calls[0];
      expect(JSON.parse(sent)).not.toHaveProperty('voice');
    });

    it('keeps the code default for a session in another language', async () => {
      const { service, livekit, voices } = build();
      voices.overrideFor.mockResolvedValue(chosen);
      await service.startSession(user, {
        roleplayId: 'priya-exam-anxiety',
        language: 'hi',
      });
      expect(voices.overrideFor).not.toHaveBeenCalled();
      const [, , sent] = livekit.agentDispatch.mock.calls[0];
      expect(JSON.parse(sent)).not.toHaveProperty('voice');
    });

    it('starts with the code default when the chosen voice cannot be read', async () => {
      const { service, livekit, runs, voices } = build();
      voices.overrideFor.mockRejectedValue(new Error('db down'));
      await expect(
        service.startSession(user, { roleplayId: 'priya-exam-anxiety' }),
      ).resolves.toMatchObject({ token: 'jwt' });
      const [, , sent] = livekit.agentDispatch.mock.calls[0];
      expect(JSON.parse(sent)).not.toHaveProperty('voice');
      expect(runs.begin).toHaveBeenCalledWith(
        expect.objectContaining({ voice: null }),
      );
    });

    it('sets a voice only for a roleplay the worker serves', async () => {
      const { service, voices } = build();
      await service.setVoice('priya-exam-anxiety', VOICE_ID, 7);
      expect(voices.set).toHaveBeenCalledWith(
        'priya-exam-anxiety',
        VOICE_ID,
        7,
      );
      await expect(service.setVoice('nobody', null, 7)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        service.setVoice('../etc/passwd', null, 7),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(voices.set).toHaveBeenCalledTimes(1);
    });
  });

  describe('portrait', () => {
    it("relays the worker's image", async () => {
      const { service, ai } = build();
      await expect(service.portrait('priya-exam-anxiety')).resolves.toEqual({
        bytes: Buffer.from('webp'),
        contentType: 'image/webp',
      });
      expect(ai.getRoleplayLabPortrait).toHaveBeenCalledWith(
        'priya-exam-anxiety',
        2_000_000,
      );
    });

    it('is a 404 when the roleplay has none, or for an id no roleplay could have', async () => {
      const { service, ai } = build();
      ai.getRoleplayLabPortrait.mockResolvedValue(null);
      await expect(
        service.portrait('priya-exam-anxiety'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.portrait('../../secrets')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(ai.getRoleplayLabPortrait).toHaveBeenCalledTimes(1);
    });

    it('is a 503 when the worker cannot be reached', async () => {
      const { service, ai } = build();
      ai.getRoleplayLabPortrait.mockRejectedValue(
        new AiUpstreamError('down', ErrorCode.AI_SERVICE_UNAVAILABLE),
      );
      await expect(
        service.portrait('priya-exam-anxiety'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('practice calls', () => {
    it("relays the worker's calls", async () => {
      const { service, ai } = build();
      await expect(
        service.practiceCalls('priya-exam-anxiety'),
      ).resolves.toMatchObject({ turns: 12, calls: [] });
      expect(ai.getRoleplayLabPracticeCalls).toHaveBeenCalledWith(
        'priya-exam-anxiety',
      );
    });

    it('is a 404 before the scorecard has run, or for an id no roleplay could have', async () => {
      const { service, ai } = build();
      ai.getRoleplayLabPracticeCalls.mockRejectedValue(
        new AiUpstreamError('none', ErrorCode.AI_SERVICE_UNAVAILABLE, 404),
      );
      await expect(
        service.practiceCalls('priya-exam-anxiety'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.practiceCalls('../../secrets'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(ai.getRoleplayLabPracticeCalls).toHaveBeenCalledTimes(1);
    });

    it('is a 503 when the worker cannot be reached', async () => {
      const { service, ai } = build();
      ai.getRoleplayLabPracticeCalls.mockRejectedValue(
        new AiUpstreamError('down', ErrorCode.AI_SERVICE_UNAVAILABLE),
      );
      await expect(
        service.practiceCalls('priya-exam-anxiety'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
