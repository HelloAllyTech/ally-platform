import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { TokenUser } from 'src/auth/type/auth.types';
import { RoleplayLabRoleplay } from '../../type/roleplay-lab.types';
import {
  ROLEPLAY_LAB_ROOM_EMPTY_TIMEOUT_S,
  ROLEPLAY_LAB_USER_ROOM_TTL_S,
  RoleplayLabService,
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

const build = () => {
  const ai = {
    listRoleplayLabRoleplays: jest
      .fn()
      .mockResolvedValue({ roleplays: [priya] }),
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
      await expect(service.catalogWithStats()).resolves.toEqual([
        { ...priya, runCount: 5, feedbackCount: 3, commentCount: 4 },
      ]);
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
});
