import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AiUpstreamError } from 'src/ai/exception/ai-upstream.exception';
import { TokenUser } from 'src/auth/type/auth.types';
import { ErrorCode } from 'src/exception/error-code.enum';
import { ROLEPLAY_LAB_LIMITS } from '../../constants/roleplay-lab.constants';
import { RoleplayLabRoleplay } from '../../type/roleplay-lab.types';
import {
  ROLEPLAY_LAB_ROOM_EMPTY_TIMEOUT_S,
  ROLEPLAY_LAB_USER_ROOM_TTL_S,
  RoleplayLabService,
  cleanPracticePlayers,
  startOfUtcDay,
} from '../roleplay-lab.service';

const priya: RoleplayLabRoleplay = {
  id: 'priya-exam-anxiety',
  code: 'LAB-001',
  version: '0.1.0',
  title: 'Priya, the night before a mock test',
  summary: 'Priya calls a helpline.',
  trains: ['validation'],
  languages: ['en', 'hi'],
  cast: [{ name: 'Actor', role: 'Speaks as Priya.', lane: 'hot' }],
  budgets: { first_audio_p95_s: 2.5, model_calls_per_learner_turn: 3 },
};

const user = { id: 42, tenantId: 't1' } as TokenUser;
const RUN_ID = '0b8c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';

const PLAYERS = [
  { key: 'listener', name: 'The listener', style: 'Asks open questions.' },
  { key: 'warms-up', name: 'Warms up slowly', style: 'Guarded, then warm.' },
  { key: 'fixer', name: 'The fixer', style: 'Jumps to advice.' },
  { key: 'rusher', name: 'The rusher', style: 'Hurries on.' },
  { key: 'judge', name: 'The judge', style: 'Judges.' },
];

const build = () => {
  const ai = {
    listRoleplayLabRoleplays: jest
      .fn()
      .mockResolvedValue({ roleplays: [priya], practicePlayers: PLAYERS }),
    startRoleplayLabPracticeRuns: jest
      .fn()
      .mockImplementation(async ({ runs }) => ({ accepted: runs.length })),
    listRoleplayLabIngredients: jest.fn().mockResolvedValue({
      groups: [{ key: 'skills', title: 'Skills', summary: 'What it trains.' }],
      ingredients: [{ code: 'ING-001', name: 'Skills vocabulary' }],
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
    practiceRunsStartedSince: jest.fn().mockResolvedValue(0),
  };
  const service = new RoleplayLabService(
    ai as never,
    livekit as never,
    redis as never,
    config as never,
    runs as never,
  );
  return { service, ai, livekit, redis, runs };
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

  describe('catalogWithStats', () => {
    it("adds each code's run, feedback and comment counts", async () => {
      const { service, runs } = build();
      runs.statsByCode.mockResolvedValue(
        new Map([['LAB-001', { runs: 5, feedback: 3, comments: 4 }]]),
      );
      await expect(service.catalogWithStats()).resolves.toEqual({
        roleplays: [
          { ...priya, runCount: 5, feedbackCount: 3, commentCount: 4 },
        ],
        practicePlayers: PLAYERS,
      });
    });

    it('still lists the roleplays when the counts fail', async () => {
      const { service, runs } = build();
      runs.statsByCode.mockRejectedValue(new Error('db down'));
      await expect(service.catalogWithStats()).resolves.toEqual({
        roleplays: [
          { ...priya, runCount: 0, feedbackCount: 0, commentCount: 0 },
        ],
        practicePlayers: PLAYERS,
      });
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

  describe('the practice players in the catalog', () => {
    it("relays the worker's practice players", async () => {
      const { service } = build();
      const catalog = await service.catalogWithStats();
      expect(catalog.practicePlayers).toEqual(PLAYERS);
    });

    it('is no practice players from an older worker', async () => {
      const { service, ai } = build();
      ai.listRoleplayLabRoleplays.mockResolvedValue({ roleplays: [priya] });
      await expect(service.catalogWithStats()).resolves.toMatchObject({
        practicePlayers: [],
      });
    });

    it('keeps only well-formed players, and only their key, name and style', () => {
      expect(
        cleanPracticePlayers([
          { ...PLAYERS[0], extra: 'x' },
          { key: 'fixer', name: 'The fixer' },
          'judge',
          null,
        ]),
      ).toEqual([PLAYERS[0]]);
      expect(cleanPracticePlayers({ listener: 1 })).toEqual([]);
    });
  });

  describe('startPracticeRuns', () => {
    /** Each run the store records gets the next number, as the sequence would give it. */
    const numbered = (runs: { begin: jest.Mock }) => {
      let n = 13;
      runs.begin.mockImplementation(async ({ roleplay }) => {
        n += 1;
        return { id: `run-${n}`, roleplayCode: roleplay.code, runNumber: n };
      });
    };
    const ask = {
      roleplayId: 'priya-exam-anxiety',
      players: ['listener', 'fixer'],
      runsEach: 2,
    };

    it('records a run per player per runsEach, asks the worker once for all, and says what started', async () => {
      const { service, runs, ai, livekit } = build();
      numbered(runs);
      runs.practiceRunsStartedSince.mockResolvedValue(4);

      const started = await service.startPracticeRuns(user, ask);

      expect(started).toEqual({
        runs: [
          { runId: 'run-14', runRef: 'LAB-001-R14', player: 'listener' },
          { runId: 'run-15', runRef: 'LAB-001-R15', player: 'listener' },
          { runId: 'run-16', runRef: 'LAB-001-R16', player: 'fixer' },
          { runId: 'run-17', runRef: 'LAB-001-R17', player: 'fixer' },
        ],
        usedToday: 8,
        dailyLimit: ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_PER_DAY,
      });
      expect(runs.begin).toHaveBeenCalledTimes(4);
      expect(runs.begin).toHaveBeenCalledWith({
        roleplay: priya,
        userId: 42,
        language: 'en',
        roomName: expect.stringMatching(
          /^practice-priya-exam-anxiety-[0-9a-f]{8}$/,
        ),
        practicePlayer: 'listener',
      });
      expect(ai.startRoleplayLabPracticeRuns).toHaveBeenCalledTimes(1);
      const [{ runs: sent }] = ai.startRoleplayLabPracticeRuns.mock.calls[0];
      expect(sent).toHaveLength(4);
      expect(sent[0]).toEqual({
        runId: 'run-14',
        roomName: runs.begin.mock.calls[0][0].roomName,
        roleplayId: 'priya-exam-anxiety',
        player: 'listener',
        turns: ROLEPLAY_LAB_LIMITS.PRACTICE_TURNS_DEFAULT,
        language: 'en',
      });
      // Every run has its own room name: the log's second lock.
      expect(
        new Set(sent.map((r: { roomName: string }) => r.roomName)).size,
      ).toBe(4);
      // Text only: no room, no token, no dispatch.
      expect(livekit.createRoom).not.toHaveBeenCalled();
      expect(livekit.agentDispatch).not.toHaveBeenCalled();
      expect(runs.discard).not.toHaveBeenCalled();
    });

    it('passes the turns asked for', async () => {
      const { service, runs, ai } = build();
      numbered(runs);
      await service.startPracticeRuns(user, {
        ...ask,
        players: ['judge'],
        runsEach: 1,
        turns: 6,
      });
      expect(
        ai.startRoleplayLabPracticeRuns.mock.calls[0][0].runs[0],
      ).toMatchObject({ player: 'judge', turns: 6 });
    });

    it('counts the runs started since midnight UTC', async () => {
      const { service, runs } = build();
      numbered(runs);
      await service.startPracticeRuns(user, ask);
      const [since] = runs.practiceRunsStartedSince.mock.calls[0];
      expect(since).toEqual(startOfUtcDay(new Date()));
      expect(startOfUtcDay(new Date('2026-12-14T23:59:00+05:30'))).toEqual(
        new Date('2026-12-14T00:00:00Z'),
      );
    });

    it('is a 429 that says how many are left when the day would go past its limit', async () => {
      const { service, runs, ai } = build();
      runs.practiceRunsStartedSince.mockResolvedValue(
        ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_PER_DAY - 3,
      );
      const error = await service
        .startPracticeRuns(user, ask)
        .catch((e: HttpException) => e);
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
      expect((error as HttpException).message).toMatch(
        /Only 3 more practice runs can start today/,
      );
      expect(runs.begin).not.toHaveBeenCalled();
      expect(ai.startRoleplayLabPracticeRuns).not.toHaveBeenCalled();
    });

    it('is a 429 once the day has used them all', async () => {
      const { service, runs } = build();
      runs.practiceRunsStartedSince.mockResolvedValue(
        ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_PER_DAY,
      );
      await expect(
        service.startPracticeRuns(user, {
          ...ask,
          players: ['listener'],
          runsEach: 1,
        }),
      ).rejects.toThrow(/has started its 60 practice runs for today/);
    });

    it('starts the last ones the day allows', async () => {
      const { service, runs } = build();
      numbered(runs);
      runs.practiceRunsStartedSince.mockResolvedValue(
        ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_PER_DAY - 4,
      );
      await expect(service.startPracticeRuns(user, ask)).resolves.toMatchObject(
        { usedToday: ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_PER_DAY },
      );
    });

    it('is a 404 for a roleplay the Lab does not have, recording nothing', async () => {
      const { service, runs, ai } = build();
      await expect(
        service.startPracticeRuns(user, { ...ask, roleplayId: 'nobody' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(runs.begin).not.toHaveBeenCalled();
      expect(ai.startRoleplayLabPracticeRuns).not.toHaveBeenCalled();
    });

    it('is a 400 naming a player the worker does not have, recording nothing', async () => {
      const { service, runs } = build();
      await expect(
        service.startPracticeRuns(user, {
          ...ask,
          players: ['listener', 'coach'],
        }),
      ).rejects.toThrow(
        new BadRequestException(
          "No practice player called 'coach'. The players are listener, warms-up, fixer, rusher, judge.",
        ),
      );
      expect(runs.practiceRunsStartedSince).not.toHaveBeenCalled();
      expect(runs.begin).not.toHaveBeenCalled();
    });

    it('is a 400 when an older worker has no practice players', async () => {
      const { service, ai, runs } = build();
      ai.listRoleplayLabRoleplays.mockResolvedValue({ roleplays: [priya] });
      await expect(service.startPracticeRuns(user, ask)).rejects.toThrow(
        'The roleplay worker has no practice players yet.',
      );
      expect(runs.begin).not.toHaveBeenCalled();
    });

    it('is a 503 when the catalog cannot be read', async () => {
      const { service, ai, runs } = build();
      ai.listRoleplayLabRoleplays.mockRejectedValue(new Error('ECONNREFUSED'));
      await expect(service.startPracticeRuns(user, ask)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(runs.begin).not.toHaveBeenCalled();
    });

    it("discards every run and relays the worker's reason when it refuses", async () => {
      const { service, runs, ai } = build();
      numbered(runs);
      const busy = new AiUpstreamError(
        'Request failed with status code 503',
        ErrorCode.AI_SERVICE_UNAVAILABLE,
        503,
      );
      busy.upstreamDetail =
        'Practice players are busy; try again in a few minutes.';
      ai.startRoleplayLabPracticeRuns.mockRejectedValue(busy);

      const error = await service
        .startPracticeRuns(user, ask)
        .catch((e: HttpException) => e);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as HttpException).message).toBe(
        'Practice players are busy; try again in a few minutes.',
      );
      expect(runs.discard.mock.calls.map(([id]) => id)).toEqual([
        'run-14',
        'run-15',
        'run-16',
        'run-17',
      ]);
    });

    it('discards every run when the worker cannot be reached, or refuses without a reason', async () => {
      const { service, runs, ai } = build();
      numbered(runs);
      ai.startRoleplayLabPracticeRuns.mockRejectedValueOnce(
        new AiUpstreamError(
          'connect ECONNREFUSED',
          ErrorCode.AI_SERVICE_UNAVAILABLE,
        ),
      );
      await expect(service.startPracticeRuns(user, ask)).rejects.toThrow(
        "The roleplay worker isn't reachable right now. Try again in a minute.",
      );
      expect(runs.discard).toHaveBeenCalledTimes(4);

      ai.startRoleplayLabPracticeRuns.mockRejectedValueOnce(
        new AiUpstreamError(
          'Request failed with status code 422',
          ErrorCode.AI_REQUEST_REJECTED,
          422,
        ),
      );
      await expect(service.startPracticeRuns(user, ask)).rejects.toThrow(
        "The roleplay worker didn't start the practice runs. Try again in a minute.",
      );
      expect(runs.discard).toHaveBeenCalledTimes(8);
    });

    it('discards the runs already recorded when recording one fails', async () => {
      const { service, runs, ai } = build();
      runs.begin
        .mockResolvedValueOnce({
          id: 'run-14',
          roleplayCode: 'LAB-001',
          runNumber: 14,
        })
        .mockRejectedValueOnce(new Error('db down'));
      await expect(service.startPracticeRuns(user, ask)).rejects.toThrow(
        'db down',
      );
      expect(runs.discard).toHaveBeenCalledWith('run-14');
      expect(ai.startRoleplayLabPracticeRuns).not.toHaveBeenCalled();
    });
  });
});
