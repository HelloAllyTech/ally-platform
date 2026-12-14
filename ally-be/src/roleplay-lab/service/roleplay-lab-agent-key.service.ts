import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { In, IsNull, Repository } from 'typeorm';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { RedisService } from 'src/redis/service/redis.service';
import { User } from 'src/user/entity/user.entity';
import {
  ROLEPLAY_LAB_KEY_PREFIX,
  ROLEPLAY_LAB_MCP_RATE_PER_MINUTE,
  ROLEPLAY_LAB_MCP_RATE_PREFIX,
} from '../constants/roleplay-lab.constants';
import { RoleplayLabAgentKey } from '../entity/roleplay-lab-agent-key.entity';
import { RoleplayLabAgentKeyRow } from '../type/roleplay-lab.types';

export function hashLabKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

/** Too many requests on one key this minute: a 429, so an agent backs off. */
export class LabKeyRateLimitedException extends HttpException {
  constructor() {
    super(
      'Too many requests this minute; try again shortly.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/**
 * Read-only keys (`rlk_…`) for the Lab's MCP, which Claude Code uses to read
 * runs and feedback. Only the sha256 is stored; the key is shown once. A key
 * works only while its owner still holds the Roleplay Lab toggle, so taking
 * someone's access away also stops their keys. Modelled on the Product
 * Manual's agent keys.
 */
@Injectable()
export class RoleplayLabAgentKeyService {
  constructor(
    @InjectRepository(RoleplayLabAgentKey)
    private readonly keys: Repository<RoleplayLabAgentKey>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly toggles: FeatureToggleService,
    private readonly redis: RedisService,
  ) {}

  async create(
    ownerId: number,
    label?: string,
    scope: 'read' | 'write' = 'read',
  ): Promise<{ id: string; key: string; scope: 'read' | 'write' }> {
    const key = `${ROLEPLAY_LAB_KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
    const row = await this.keys.save(
      this.keys.create({
        ownerId,
        label: (label?.trim() || 'Claude Code').slice(0, 80),
        keyHash: hashLabKey(key),
        keyPrefix: key.slice(0, 10),
        scope: scope === 'write' ? 'write' : 'read',
      }),
    );
    return { id: row.id, key, scope: row.scope ?? 'read' };
  }

  /** Every key, newest first: they are shared team infrastructure. */
  async list(): Promise<RoleplayLabAgentKeyRow[]> {
    const rows = await this.keys.find({
      select: [
        'id',
        'ownerId',
        'label',
        'scope',
        'keyPrefix',
        'lastUsedAt',
        'revokedAt',
        'createdAt',
      ],
      order: { createdAt: 'DESC' },
      take: 200,
    });
    const owners = rows.length
      ? await this.users.find({
          where: { id: In([...new Set(rows.map((r) => r.ownerId))]) },
          select: ['id', 'name'],
        })
      : [];
    const names = new Map(owners.map((u) => [u.id, u.name]));
    return rows.map((r) => ({
      id: r.id,
      label: r.label,
      scope: r.scope ?? 'read',
      keyPrefix: r.keyPrefix,
      lastUsedAt: iso(r.lastUsedAt),
      revokedAt: iso(r.revokedAt),
      createdAt: iso(r.createdAt) as string,
      owner: names.has(r.ownerId)
        ? { id: r.ownerId, name: names.get(r.ownerId) || `User ${r.ownerId}` }
        : null,
    }));
  }

  async revoke(id: string): Promise<void> {
    const row = await this.keys.findOne({ where: { id } });
    if (!row) throw new NotFoundException('No such key.');
    if (row.revokedAt) return;
    await this.keys.update(id, { revokedAt: new Date() });
  }

  /**
   * A bearer header to its live key, or 401: unknown, revoked, or its owner no
   * longer holds the Roleplay Lab toggle. Then the per-key rate limit (429)
   * and `last_used_at`, touched at most once a minute.
   */
  async verify(
    authorization: string | undefined,
  ): Promise<RoleplayLabAgentKey> {
    const key = (authorization ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!key.startsWith(ROLEPLAY_LAB_KEY_PREFIX)) {
      throw new UnauthorizedException(
        'A Roleplay Lab key (rlk_…) is required. Create one in the Roleplay Lab tab → Connect Claude Code.',
      );
    }
    const row = await this.keys.findOne({
      where: { keyHash: hashLabKey(key), revokedAt: IsNull() },
    });
    if (!row) {
      throw new UnauthorizedException(
        'That key is not valid or has been revoked.',
      );
    }
    const allowed = await this.toggles
      .hasToggle(row.ownerId, FeatureToggleKey.ROLEPLAY_LAB)
      .catch(() => false);
    if (!allowed) {
      throw new UnauthorizedException(
        "This key's owner no longer has the Roleplay Lab.",
      );
    }
    const minute = Math.floor(Date.now() / 60_000);
    const { count } = await this.redis
      .incrWithExpiry(`${ROLEPLAY_LAB_MCP_RATE_PREFIX}${row.id}:${minute}`, 70)
      .catch(() => ({ count: 0 }));
    if (count > ROLEPLAY_LAB_MCP_RATE_PER_MINUTE)
      throw new LabKeyRateLimitedException();
    if (
      !row.lastUsedAt ||
      Date.now() - new Date(row.lastUsedAt).getTime() > 60_000
    ) {
      await this.keys
        .update(row.id, { lastUsedAt: new Date() })
        .catch(() => undefined);
    }
    return row;
  }
}
