import { UnauthorizedException } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  LabKeyRateLimitedException,
  RoleplayLabAgentKeyService,
  hashLabKey,
} from '../roleplay-lab-agent-key.service';

const build = () => {
  const keys = {
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => ({ id: 'k1', ...row })),
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const users = { find: jest.fn().mockResolvedValue([]) };
  const toggles = { hasToggle: jest.fn().mockResolvedValue(true) };
  const redis = { incrWithExpiry: jest.fn().mockResolvedValue({ count: 1 }) };
  const service = new RoleplayLabAgentKeyService(
    keys as never,
    users as never,
    toggles as never,
    redis as never,
  );
  return { service, keys, users, toggles, redis };
};

describe('RoleplayLabAgentKeyService', () => {
  it('stores only the hash of a new rlk_ key', async () => {
    const { service, keys } = build();
    const { id, key } = await service.create(7, '  ');
    expect(id).toBe('k1');
    expect(key).toMatch(/^rlk_[A-Za-z0-9_-]{32}$/);
    expect(keys.save).toHaveBeenCalledWith({
      ownerId: 7,
      label: 'Claude Code',
      keyHash: hashLabKey(key),
      keyPrefix: key.slice(0, 10),
      scope: 'read',
    });
  });

  it('makes a write-scoped key only when asked, and says so', async () => {
    const { service, keys } = build();
    const made = await service.create(7, 'Ledger', 'write');
    expect(made.scope).toBe('write');
    expect(keys.save).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'write' }),
    );
    const plain = await service.create(7, 'Reader', 'nonsense' as never);
    expect(plain.scope).toBe('read');
  });

  it('lists keys with their owner, never the hash', async () => {
    const { service, keys, users } = build();
    keys.find.mockResolvedValue([
      {
        id: 'k1',
        ownerId: 7,
        label: 'Laptop',
        keyPrefix: 'rlk_abcdef',
        lastUsedAt: null,
        revokedAt: null,
        createdAt: new Date('2026-12-01T00:00:00Z'),
      },
    ]);
    users.find.mockResolvedValue([{ id: 7, name: 'Asha' }]);
    const [row] = await service.list();
    expect(row).toEqual({
      id: 'k1',
      label: 'Laptop',
      scope: 'read',
      keyPrefix: 'rlk_abcdef',
      lastUsedAt: null,
      revokedAt: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      owner: { id: 7, name: 'Asha' },
    });
    expect(keys.find.mock.calls[0][0].select).not.toContain('keyHash');
  });

  describe('verify', () => {
    const live = { id: 'k1', ownerId: 7, lastUsedAt: null };

    it('refuses anything but a Lab key', async () => {
      const { service, keys } = build();
      await expect(service.verify(undefined)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      await expect(service.verify('Bearer pmk_abc')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(keys.findOne).not.toHaveBeenCalled();
    });

    it('refuses an unknown or revoked key', async () => {
      const { service } = build();
      await expect(service.verify('Bearer rlk_nope')).rejects.toThrow(
        'not valid or has been revoked',
      );
    });

    it('refuses a key whose owner lost the Lab', async () => {
      const { service, keys, toggles } = build();
      keys.findOne.mockResolvedValue(live);
      toggles.hasToggle.mockResolvedValue(false);
      await expect(service.verify('Bearer rlk_good')).rejects.toThrow(
        'no longer has the Roleplay Lab',
      );
      expect(toggles.hasToggle).toHaveBeenCalledWith(
        7,
        FeatureToggleKey.ROLEPLAY_LAB,
      );
    });

    it('rate limits each key per minute', async () => {
      const { service, keys, redis } = build();
      keys.findOne.mockResolvedValue(live);
      redis.incrWithExpiry.mockResolvedValue({ count: 61 });
      await expect(service.verify('Bearer rlk_good')).rejects.toBeInstanceOf(
        LabKeyRateLimitedException,
      );
    });

    it('accepts a live key and notes when it was used', async () => {
      const { service, keys } = build();
      keys.findOne.mockResolvedValue(live);
      await expect(service.verify('Bearer rlk_good')).resolves.toBe(live);
      expect(keys.findOne.mock.calls[0][0].where.keyHash).toBe(
        hashLabKey('rlk_good'),
      );
      expect(keys.update).toHaveBeenCalledWith('k1', {
        lastUsedAt: expect.any(Date),
      });
    });
  });

  it('revokes a key once', async () => {
    const { service, keys } = build();
    keys.findOne.mockResolvedValue({ id: 'k1', revokedAt: new Date() });
    await service.revoke('k1');
    expect(keys.update).not.toHaveBeenCalled();
    keys.findOne.mockResolvedValue({ id: 'k1', revokedAt: null });
    await service.revoke('k1');
    expect(keys.update).toHaveBeenCalledWith('k1', {
      revokedAt: expect.any(Date),
    });
  });
});
