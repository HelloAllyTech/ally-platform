import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import { RedisService } from 'src/redis/service/redis.service';
import {
  ALLY_MCP_ADMIN_KEY_DAYS,
  ALLY_MCP_KEY_PREFIX,
  ALLY_MCP_RATE_PER_MINUTE,
  ALLY_MCP_RATE_PREFIX,
  ALLY_MCP_TOOLSET_GATES,
  ALLY_MCP_TOOLSET_IDS,
  AllyMcpToolset,
} from '../constants/ally-mcp.constants';
import { AllyMcpKey } from '../entity/ally-mcp-key.entity';
import { AllyMcpAccessService } from './ally-mcp-access.service';

export function hashAllyMcpKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export class AllyMcpRateLimitedException extends HttpException {
  constructor() {
    super(
      'Too many requests this minute; try again shortly.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** A key as its owner sees it in the list: never the key or its hash. */
export interface AllyMcpKeyRow {
  id: string;
  label: string;
  keyPrefix: string;
  toolsets: AllyMcpToolset[];
  labWrite: boolean;
  /** With the admin tools: may change things, not only read. */
  adminWrite: boolean;
  /** When the key stops working; null for a key that never expires. */
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

/** Only the tool sets this code knows, in a fixed order: anything else is dropped. */
export function knownToolsets(values: readonly string[]): AllyMcpToolset[] {
  return ALLY_MCP_TOOLSET_IDS.filter((id) => values.includes(id));
}

const toRow = (row: AllyMcpKey): AllyMcpKeyRow => ({
  id: row.id,
  label: row.label,
  keyPrefix: row.keyPrefix,
  toolsets: knownToolsets(row.toolsets ?? []),
  labWrite: row.labWrite,
  adminWrite: row.adminWrite ?? false,
  expiresAt: row.expiresAt ?? null,
  lastUsedAt: row.lastUsedAt ?? null,
  createdAt: row.createdAt,
});

/**
 * Personal keys for the Ally MCP. Each person sees and revokes only their own. A key carries the
 * tool sets its owner chose, and only ones they could use when they made it.
 */
@Injectable()
export class AllyMcpKeyService {
  constructor(
    @InjectRepository(AllyMcpKey)
    private readonly keys: Repository<AllyMcpKey>,
    private readonly redis: RedisService,
    private readonly access: AllyMcpAccessService,
  ) {}

  async create(
    ownerId: number,
    input: {
      label?: string;
      toolsets: string[];
      labWrite?: boolean;
      adminWrite?: boolean;
    },
  ): Promise<AllyMcpKeyRow & { key: string }> {
    const toolsets = knownToolsets(input.toolsets ?? []);
    if (!toolsets.length) {
      throw new BadRequestException('Choose at least one set of tools.');
    }
    const available = await this.access.availableToolsets(ownerId);
    const missing = toolsets.filter((t) => !available.has(t));
    if (missing.length) {
      const names = ALLY_MCP_TOOLSET_GATES.filter((g) =>
        missing.includes(g.id),
      ).map((g) => g.name);
      throw new ForbiddenException(
        `You don't have access to: ${names.join(', ')}.`,
      );
    }
    const labWrite =
      input.labWrite === true && toolsets.includes(AllyMcpToolset.ROLEPLAY_LAB);
    const withAdmin = toolsets.includes(AllyMcpToolset.ADMIN);
    const adminWrite = input.adminWrite === true && withAdmin;
    const expiresAt = withAdmin
      ? new Date(Date.now() + ALLY_MCP_ADMIN_KEY_DAYS * 24 * 60 * 60 * 1000)
      : null;
    const key = `${ALLY_MCP_KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
    const row = await this.keys.save(
      this.keys.create({
        ownerId,
        label: (input.label ?? '').trim().slice(0, 80) || 'My laptop',
        keyHash: hashAllyMcpKey(key),
        keyPrefix: key.slice(0, 10),
        toolsets,
        labWrite,
        adminWrite,
        expiresAt,
      }),
    );
    return { ...toRow(row), key };
  }

  async list(ownerId: number): Promise<AllyMcpKeyRow[]> {
    const rows = await this.keys.find({
      where: { ownerId, revokedAt: IsNull() },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return rows.map(toRow);
  }

  async revoke(ownerId: number, id: string): Promise<void> {
    const row = await this.keys.findOne({
      where: { id, ownerId, revokedAt: IsNull() },
    });
    if (!row) throw new NotFoundException();
    await this.keys.update(row.id, { revokedAt: new Date() });
  }

  /**
   * Resolve a bearer key to its row: a known, unrevoked key within its rate limit. Which of its
   * tool sets still work is the caller's next question (`AllyMcpAccessService`).
   */
  async verify(authorization: string | undefined): Promise<AllyMcpKey> {
    const key = (authorization ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!key.startsWith(ALLY_MCP_KEY_PREFIX)) {
      throw new UnauthorizedException(
        'An Ally MCP key (amk_…) is required. Create one in Ally admin: your profile menu → Connect Claude Code.',
      );
    }
    const row = await this.keys.findOne({
      where: { keyHash: hashAllyMcpKey(key), revokedAt: IsNull() },
    });
    if (!row) {
      throw new UnauthorizedException(
        'That key is not valid or has been revoked.',
      );
    }
    if (row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()) {
      throw new UnauthorizedException(
        'That key has expired. Make a new one in Ally admin: your profile menu → Connect Claude Code.',
      );
    }
    const minute = Math.floor(Date.now() / 60_000);
    const { count } = await this.redis
      .incrWithExpiry(`${ALLY_MCP_RATE_PREFIX}${row.id}:${minute}`, 70)
      .catch(() => ({ count: 0 }));
    if (count > ALLY_MCP_RATE_PER_MINUTE) {
      throw new AllyMcpRateLimitedException();
    }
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
