import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { AllyMcpToolset } from '../constants/ally-mcp.constants';
import { AllyMcpAccessService } from '../service/ally-mcp-access.service';
import {
  AllyMcpKeyService,
  AllyMcpRateLimitedException,
  hashAllyMcpKey,
  knownToolsets,
} from '../service/ally-mcp-key.service';

const build = (available: AllyMcpToolset[] = Object.values(AllyMcpToolset)) => {
  const keys = {
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => ({
      id: 'k1',
      createdAt: new Date('2026-12-15'),
      ...row,
    })),
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const redis = { incrWithExpiry: jest.fn().mockResolvedValue({ count: 1 }) };
  const access = {
    availableToolsets: jest.fn().mockResolvedValue(new Set(available)),
  };
  const service = new AllyMcpKeyService(
    keys as never,
    redis as never,
    access as never,
  );
  return { service, keys, redis, access };
};

describe('AllyMcpKeyService', () => {
  it('stores only the hash of a new amk_ key, and its chosen tool sets', async () => {
    const { service, keys } = build();
    const made = await service.create(3, {
      label: '  Cloud  ',
      toolsets: ['blog', 'context_library'],
    });
    expect(made.key).toMatch(/^amk_[A-Za-z0-9_-]{32}$/);
    const saved = keys.save.mock.calls[0][0];
    expect(saved.keyHash).toBe(hashAllyMcpKey(made.key));
    expect(JSON.stringify(saved)).not.toContain(made.key);
    expect(saved).toMatchObject({
      ownerId: 3,
      label: 'Cloud',
      keyPrefix: made.key.slice(0, 10),
      // A fixed order, whatever order they were chosen in.
      toolsets: ['context_library', 'blog'],
      labWrite: false,
    });
  });

  it('refuses a key with no tool sets, or one the maker cannot use', async () => {
    const { service, keys } = build([AllyMcpToolset.CONTEXT_LIBRARY]);
    await expect(
      service.create(3, { toolsets: ['nonsense'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(3, { toolsets: ['context_library', 'blog'] }),
    ).rejects.toThrow(
      new ForbiddenException("You don't have access to: Blog."),
    );
    expect(keys.save).not.toHaveBeenCalled();
  });

  it('gives write access to the Lab only on a key that carries the Lab', async () => {
    const { service, keys } = build();
    await service.create(3, { toolsets: ['blog'], labWrite: true });
    await service.create(3, { toolsets: ['roleplay_lab'], labWrite: true });
    expect(keys.save.mock.calls[0][0].labWrite).toBe(false);
    expect(keys.save.mock.calls[1][0].labWrite).toBe(true);
  });

  it('lets a key change things in Ally admin only when it carries the admin tools, and expires it', async () => {
    const { service, keys } = build();
    const before = Date.now();
    await service.create(3, { toolsets: ['blog'], adminWrite: true });
    const made = await service.create(3, {
      toolsets: ['admin'],
      adminWrite: true,
    });
    const plain = keys.save.mock.calls[0][0];
    const admin = keys.save.mock.calls[1][0];
    expect(plain).toMatchObject({ adminWrite: false, expiresAt: null });
    expect(admin.adminWrite).toBe(true);
    const days = (admin.expiresAt.getTime() - before) / (24 * 60 * 60 * 1000);
    expect(Math.round(days)).toBe(90);
    expect(made).toMatchObject({
      adminWrite: true,
      expiresAt: admin.expiresAt,
    });
  });

  it('refuses the admin tools to someone without the Ally admin in Claude Code toggle', async () => {
    const { service } = build([AllyMcpToolset.BLOG]);
    await expect(service.create(3, { toolsets: ['admin'] })).rejects.toThrow(
      'Ally admin',
    );
  });

  it('lists and revokes only the caller’s own keys', async () => {
    const { service, keys } = build();
    await service.list(3);
    expect(keys.find.mock.calls[0][0].where.ownerId).toBe(3);
    await expect(service.revoke(3, 'k9')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(keys.findOne.mock.calls[0][0].where).toMatchObject({
      id: 'k9',
      ownerId: 3,
    });
  });

  it('turns away a missing, wrong-kind, unknown or revoked key', async () => {
    const { service } = build();
    for (const header of [undefined, 'Bearer clr_abc', 'Bearer amk_unknown']) {
      await expect(service.verify(header)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    }
  });

  it('turns away an expired key, and says how to get a new one', async () => {
    const { service, keys } = build();
    keys.findOne.mockResolvedValue({
      id: 'k1',
      ownerId: 3,
      expiresAt: new Date(Date.now() - 1000),
    });
    await expect(service.verify('Bearer amk_old')).rejects.toThrow(
      'That key has expired',
    );
  });

  it('answers 429 past the per-minute limit', async () => {
    const { service, keys, redis } = build();
    keys.findOne.mockResolvedValue({ id: 'k1', ownerId: 3 });
    redis.incrWithExpiry.mockResolvedValue({ count: 121 });
    await expect(service.verify('Bearer amk_good')).rejects.toBeInstanceOf(
      AllyMcpRateLimitedException,
    );
  });

  it('accepts a good key and notes when it was used', async () => {
    const { service, keys } = build();
    keys.findOne.mockResolvedValue({ id: 'k1', ownerId: 3, lastUsedAt: null });
    await expect(service.verify('Bearer amk_good')).resolves.toMatchObject({
      id: 'k1',
    });
    expect(keys.findOne.mock.calls[0][0].where.keyHash).toBe(
      hashAllyMcpKey('amk_good'),
    );
    expect(keys.update).toHaveBeenCalledWith('k1', {
      lastUsedAt: expect.any(Date),
    });
  });

  it('keeps only tool sets it knows', () => {
    expect(knownToolsets(['blog', 'gone', 'roleplay_lab'])).toEqual([
      'roleplay_lab',
      'blog',
    ]);
  });
});

describe('AllyMcpAccessService', () => {
  const access = (enabled: string[], granted: string[]) =>
    new AllyMcpAccessService(
      { getEnabledKeys: jest.fn().mockResolvedValue(enabled) } as never,
      { getUserPermissions: jest.fn().mockResolvedValue(granted) } as never,
    );

  it('needs each tool set’s toggle and permissions', async () => {
    const sets = await access(
      [
        FeatureToggleKey.CONTEXT_LIBRARY,
        FeatureToggleKey.ROLEPLAY_LAB,
        FeatureToggleKey.BLOG,
      ],
      [PERMISSIONS.SYSTEM_ACCESS, PERMISSIONS.VIEW_CONTEXT_LIBRARY],
    ).availableToolsets(3);
    // Blog lacks edit:blog; the manual lacks the Roadmap Manage toggle.
    expect([...sets]).toEqual(['context_library', 'roleplay_lab']);
  });

  it('gives the admin tools only with their own toggle and system access', async () => {
    const withToggle = await access(
      [FeatureToggleKey.ALLY_MCP_ADMIN],
      [PERMISSIONS.SYSTEM_ACCESS],
    ).availableToolsets(3);
    expect([...withToggle]).toEqual(['admin']);
    const noToggle = await access(
      [],
      [PERMISSIONS.SYSTEM_ACCESS],
    ).availableToolsets(3);
    expect(noToggle.has(AllyMcpToolset.ADMIN)).toBe(false);
    const noAccess = await access(
      [FeatureToggleKey.ALLY_MCP_ADMIN],
      [],
    ).availableToolsets(3);
    expect(noAccess.has(AllyMcpToolset.ADMIN)).toBe(false);
  });

  it('counts a failed lookup as no access', async () => {
    const failing = new AllyMcpAccessService(
      {
        getEnabledKeys: jest.fn().mockRejectedValue(new Error('down')),
      } as never,
      { getUserPermissions: jest.fn().mockResolvedValue([]) } as never,
    );
    expect((await failing.availableToolsets(3)).size).toBe(0);
  });
});
