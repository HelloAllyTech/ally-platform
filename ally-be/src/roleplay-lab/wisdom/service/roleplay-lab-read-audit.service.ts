import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RoleplayLabReadAudit } from '../../entity/roleplay-lab-read-audit.entity';

/** Most run references one audit row keeps. */
const REFS_MAX = 100;

/**
 * The audit of reads of raw play (a run's saved conversation). Called before the conversation
 * is returned, and a failed write fails the read: nothing is read without a record. Append-only.
 */
@Injectable()
export class RoleplayLabReadAuditService {
  constructor(
    @InjectRepository(RoleplayLabReadAudit)
    private readonly audit: Repository<RoleplayLabReadAudit>,
  ) {}

  async log(entry: {
    via: 'mcp' | 'admin';
    userId?: number | null;
    keyId?: string | null;
    tool: string;
    runRefs: string[];
  }): Promise<void> {
    await this.audit.insert({
      via: entry.via,
      userId: entry.userId ?? null,
      keyId: entry.keyId ?? null,
      tool: entry.tool.slice(0, 40),
      runRefs: entry.runRefs
        .slice(0, REFS_MAX)
        .map((r) => String(r).slice(0, 40)),
    });
  }

  /** Newest first: who read what, when. */
  async recent(limit = 50) {
    const rows = await this.audit.find({
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 200),
    });
    return rows.map((r) => ({
      at: r.createdAt.toISOString(),
      via: r.via,
      userId: r.userId,
      keyId: r.keyId,
      tool: r.tool,
      runRefs: r.runRefs,
    }));
  }
}
