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
  version: '0.1.0',
  title: 'Priya, the night before a mock test',
  summary: 'Priya calls a helpline.',
  trains: ['validation'],
  languages: ['en', 'hi'],
  cast: [{ name: 'Actor', role: 'Speaks as Priya.', lane: 'hot' }],
  budgets: { first_audio_p95_s: 2.5, model_calls_per_learner_turn: 3 },
};

const user = { id: 42, tenantId: 't1' } as TokenUser;

const build = () => {
  const ai = {
    listRoleplayLabRoleplays: jest
      .fn()
      .mockResolvedValue({ roleplays: [priya] }),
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
  const service = new RoleplayLabService(
    ai as never,
    livekit as never,
    redis as never,
    config as never,
  );
  return { service, ai, livekit, redis };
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
      });
      const dispatch = {
        kind: 'roleplay_lab',
        roleplayId: 'priya-exam-anxiety',
        language: 'hi',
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

    it('is a 404 for a roleplay the Lab does not have', async () => {
      const { service, livekit } = build();
      await expect(
        service.startSession(user, { roleplayId: 'nobody' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(livekit.createRoom).not.toHaveBeenCalled();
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
