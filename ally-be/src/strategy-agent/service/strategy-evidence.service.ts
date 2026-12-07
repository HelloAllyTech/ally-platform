import { onlyUuids } from '../util/strategy-ids.util';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { StrategyEvidence } from '../entity/strategy-evidence.entity';
import { fenceScrub } from '../util/strategy-fence.util';

export interface StrategyEvidenceInput {
  sourceType: string;
  sourceRef?: string;
  claim: string;
  excerpt?: string;
  confidence?: number;
  staleAfterDays?: number;
}

const SOURCE_TYPES = new Set([
  'manual',
  'code',
  'analytics',
  'ux',
  'roadmap',
  'interviews',
  'business',
  'context_library',
  'roleplay_themes',
  'web',
  'owner',
]);

/** The evidence ledger (spec §5): scrubbed claims with citations and freshness. */
@Injectable()
export class StrategyEvidenceService {
  constructor(
    @InjectRepository(StrategyEvidence)
    private readonly repo: Repository<StrategyEvidence>,
  ) {}

  async add(
    items: StrategyEvidenceInput[],
    runId?: string | null,
  ): Promise<StrategyEvidence[]> {
    const rows = items
      .map((item) => ({
        sourceType: SOURCE_TYPES.has(item.sourceType) ? item.sourceType : 'web',
        sourceRef: fenceScrub(String(item.sourceRef ?? '')).slice(0, 500),
        claim: fenceScrub(String(item.claim ?? '').trim()).slice(0, 1500),
        excerpt: fenceScrub(String(item.excerpt ?? '').trim()).slice(0, 2000),
        confidence: String(
          Math.min(
            1,
            Math.max(
              0,
              Number.isFinite(Number(item.confidence))
                ? Number(item.confidence)
                : 0.6,
            ),
          ).toFixed(2),
        ),
        staleAfter: new Date(
          Date.now() +
            (Number(item.staleAfterDays) > 0
              ? Number(item.staleAfterDays)
              : 60) *
              86_400_000,
        ),
        runId: runId ?? null,
      }))
      .filter((row) => row.claim.length > 0);
    if (!rows.length) return [];
    return this.repo.save(rows.map((row) => this.repo.create(row)));
  }

  async byIds(ids: string[]): Promise<StrategyEvidence[]> {
    const clean = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (!clean.length) return [];
    return this.repo.find({ where: { id: In(clean) } });
  }

  async get(id: string): Promise<StrategyEvidence | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    return this.repo.findOne({ where: { id } });
  }

  /** Full-text search over current evidence, newest first among equals. */
  async search(query: string, limit = 8): Promise<StrategyEvidence[]> {
    const q = query.trim();
    if (!q) return this.recent(limit);
    return this.repo
      .createQueryBuilder('e')
      .where('e.supersededAt IS NULL')
      .andWhere(
        `to_tsvector('english', e.claim || ' ' || e.excerpt) @@ websearch_to_tsquery('english', :q)`,
        { q },
      )
      .orderBy(
        `ts_rank_cd(to_tsvector('english', e.claim || ' ' || e.excerpt), websearch_to_tsquery('english', :q))`,
        'DESC',
      )
      .addOrderBy('e.observedAt', 'DESC')
      .limit(limit)
      .getMany();
  }

  async recent(limit = 40): Promise<StrategyEvidence[]> {
    return this.repo.find({
      where: { supersededAt: IsNull() },
      order: { observedAt: 'DESC' },
      take: limit,
    });
  }

  async stale(now = new Date(), limit = 20): Promise<StrategyEvidence[]> {
    return this.repo
      .createQueryBuilder('e')
      .where('e.supersededAt IS NULL')
      .andWhere('e.staleAfter IS NOT NULL AND e.staleAfter <= :now', { now })
      .orderBy('e.staleAfter', 'ASC')
      .limit(limit)
      .getMany();
  }

  async supersede(ids: string[]): Promise<void> {
    const valid = onlyUuids(ids);
    if (!valid.length) return;
    await this.repo.update({ id: In(valid) }, { supersededAt: new Date() });
  }

  async count(): Promise<number> {
    return this.repo.count({ where: { supersededAt: IsNull() } });
  }
}
