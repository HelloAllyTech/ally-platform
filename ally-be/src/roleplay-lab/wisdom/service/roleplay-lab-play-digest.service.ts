import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { RoleplayLabFailure } from '../../entity/roleplay-lab-failure.entity';
import { RoleplayLabRun } from '../../entity/roleplay-lab-run.entity';

export interface PlayRow {
  code: string;
  audience: string;
  runs: number;
  ended: number;
  avgDurationS: number | null;
  lastPlayedAt: string | null;
}

export interface PlayDigestEntry {
  code: string;
  counselorRuns: number;
  staffRuns: number;
  /** Share of counselor runs that ended (not abandoned), null with no counselor runs. */
  counselorEndedShare: number | null;
  counselorAvgDurationS: number | null;
  lastPlayedAt: string | null;
  endReasons: Record<string, number>;
  failures: Record<string, number>;
  failureTotal: number;
}

/**
 * Where play is going wrong, per roleplay, without reading a word of any conversation: counts and
 * shares from runs and the failure records. The learning agent reads this first to decide which
 * roleplays' real play to read (reads of conversations are audited). Pure so it is testable.
 */
export function buildDigest(
  rows: PlayRow[],
  reasons: Array<{ code: string; reason: string; n: number }>,
  failures: Array<{ code: string | null; kind: string }>,
): PlayDigestEntry[] {
  const codes = new Set<string>([
    ...rows.map((r) => r.code),
    ...failures.flatMap((f) => (f.code ? [f.code] : [])),
  ]);
  return [...codes]
    .sort()
    .map((code) => {
      const mine = rows.filter((r) => r.code === code);
      const counselor = mine.find((r) => r.audience === 'counselor');
      const staff = mine.find((r) => r.audience === 'staff');
      const counts: Record<string, number> = {};
      for (const f of failures)
        if (f.code === code) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
      const endReasons: Record<string, number> = {};
      for (const r of reasons) if (r.code === code) endReasons[r.reason] = r.n;
      const last = mine
        .map((r) => r.lastPlayedAt)
        .filter((x): x is string => !!x)
        .sort()
        .pop();
      return {
        code,
        counselorRuns: counselor?.runs ?? 0,
        staffRuns: staff?.runs ?? 0,
        counselorEndedShare: counselor?.runs
          ? counselor.ended / counselor.runs
          : null,
        counselorAvgDurationS: counselor?.avgDurationS ?? null,
        lastPlayedAt: last ?? null,
        endReasons,
        failures: counts,
        failureTotal: Object.values(counts).reduce((a, b) => a + b, 0),
      };
    })
    .sort(
      (a, b) =>
        b.failureTotal - a.failureTotal || b.counselorRuns - a.counselorRuns,
    );
}

@Injectable()
export class RoleplayLabPlayDigestService {
  constructor(
    @InjectRepository(RoleplayLabRun)
    private readonly runs: Repository<RoleplayLabRun>,
    @InjectRepository(RoleplayLabFailure)
    private readonly failures: Repository<RoleplayLabFailure>,
  ) {}

  async digest(opts: { sinceDays?: number; code?: string }) {
    const days = Math.min(Math.max(opts.sinceDays ?? 30, 1), 365);
    const since = new Date(Date.now() - days * 24 * 3600 * 1000);
    const base = () => {
      const q = this.runs
        .createQueryBuilder('r')
        .where('r.roleplay_code IS NOT NULL')
        .andWhere('r.started_at >= :since', { since });
      return opts.code
        ? q.andWhere('r.roleplay_code = :c', { c: opts.code })
        : q;
    };
    const rawRows: Array<Record<string, unknown>> = await base()
      .select('r.roleplay_code', 'code')
      .addSelect('r.audience', 'audience')
      .addSelect('COUNT(*)', 'runs')
      .addSelect('COUNT(r.ended_at)', 'ended')
      .addSelect('AVG(r.duration_s)', 'avg_duration')
      .addSelect('MAX(r.started_at)', 'last_played')
      .groupBy('r.roleplay_code')
      .addGroupBy('r.audience')
      .getRawMany();
    const rawReasons: Array<Record<string, unknown>> = await base()
      .andWhere("r.audience = 'counselor'")
      .select('r.roleplay_code', 'code')
      .addSelect("COALESCE(r.end_reason, 'none')", 'reason')
      .addSelect('COUNT(*)', 'n')
      .groupBy('r.roleplay_code')
      .addGroupBy("COALESCE(r.end_reason, 'none')")
      .getRawMany();
    const fails = await this.failures.find({
      where: {
        createdAt: MoreThanOrEqual(since),
        ...(opts.code ? { roleplayCode: opts.code } : {}),
      },
      select: ['roleplayCode', 'kind'],
      take: 5000,
    });
    const entries = buildDigest(
      rawRows.map((r) => ({
        code: String(r.code),
        audience: String(r.audience),
        runs: Number(r.runs),
        ended: Number(r.ended),
        avgDurationS: r.avg_duration == null ? null : Number(r.avg_duration),
        lastPlayedAt: r.last_played
          ? new Date(r.last_played as string).toISOString()
          : null,
      })),
      rawReasons.map((r) => ({
        code: String(r.code),
        reason: String(r.reason),
        n: Number(r.n),
      })),
      fails.map((f) => ({ code: f.roleplayCode, kind: f.kind })),
    );
    return { sinceDays: days, roleplays: entries };
  }
}
