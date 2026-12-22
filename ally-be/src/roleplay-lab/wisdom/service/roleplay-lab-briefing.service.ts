import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RoleplayLabBriefing } from '../../entity/roleplay-lab-briefing.entity';
import { WisdomWriter } from './lab-run-lookup';
import { RoleplayLabLedgerService } from './roleplay-lab-ledger.service';
import { RoleplayLabFailureService } from './roleplay-lab-failure.service';
import { TagQuery } from '../wisdom';

/** Enough briefings with and without a lesson before its impact is called. */
export const IMPACT_MIN_RUNS = 5;
/** A lesson this much worse than builds without it (as a fraction of cases passed) is flagged. */
export const IMPACT_HARM = 0.1;

export interface ImpactRow {
  lessonRefs: string[];
  passed: number;
  total: number;
}

export interface LessonImpact {
  ref: string;
  with: number;
  without: number;
  meanWith: number | null;
  meanWithout: number | null;
  /** meanWith - meanWithout; null until both sides have IMPACT_MIN_RUNS. */
  delta: number | null;
  verdict: 'helps' | 'hurts' | 'no_difference' | 'too_few';
}

const mean = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

/**
 * Per lesson: the mean fraction of cases passed by builds that were given it, against builds that
 * were not. Pure, so the curator and the tests use the same arithmetic. Correlation, not proof:
 * builds differ in brief and difficulty, so a verdict needs both sides to have IMPACT_MIN_RUNS.
 */
export function lessonImpact(rows: ImpactRow[]): LessonImpact[] {
  const scored = rows.filter((r) => r.total > 0);
  const refs = new Set(scored.flatMap((r) => r.lessonRefs));
  return [...refs].sort().map((ref) => {
    const withIt = scored.filter((r) => r.lessonRefs.includes(ref));
    const without = scored.filter((r) => !r.lessonRefs.includes(ref));
    const a = mean(withIt.map((r) => r.passed / r.total));
    const b = mean(without.map((r) => r.passed / r.total));
    const enough =
      withIt.length >= IMPACT_MIN_RUNS && without.length >= IMPACT_MIN_RUNS;
    const delta = enough && a !== null && b !== null ? a - b : null;
    return {
      ref,
      with: withIt.length,
      without: without.length,
      meanWith: a,
      meanWithout: b,
      delta,
      verdict:
        delta === null
          ? 'too_few'
          : delta <= -IMPACT_HARM
            ? 'hurts'
            : delta >= IMPACT_HARM
              ? 'helps'
              : 'no_difference',
    };
  });
}

@Injectable()
export class RoleplayLabBriefingService {
  constructor(
    @InjectRepository(RoleplayLabBriefing)
    private readonly briefings: Repository<RoleplayLabBriefing>,
    private readonly ledger: RoleplayLabLedgerService,
    private readonly failures: RoleplayLabFailureService,
  ) {}

  /**
   * The short, ranked pack a builder reads before building: the best-matching lessons (those
   * measured to hurt are left out), the failure kinds that recur, and a note on what to record.
   * The pack is logged so its lessons' impact can be measured once the build is scored.
   */
  async assemble(
    query: TagQuery & { subject?: string; limit?: number },
    writer: WisdomWriter,
  ) {
    const limit = Math.min(Math.max(query.limit ?? 8, 1), 15);
    const impact = new Map((await this.impact()).map((i) => [i.ref, i]));
    const found = await this.ledger.find({
      ...query,
      kind: 'lesson',
      limit: 40,
    });
    const lessons = found.entries
      .filter((e) => impact.get(e.ref)?.verdict !== 'hurts')
      .slice(0, limit);
    const summary = await this.failures.summary(180);
    const row = await this.briefings.save(
      this.briefings.create({
        subject: query.subject ?? query.roleplay ?? null,
        query: {
          roleplay: query.roleplay,
          ingredient: query.ingredient,
          skill: query.skill,
          feeling: query.feeling,
          failureKind: query.failureKind,
        },
        lessonRefs: lessons.map((l) => l.ref),
        keyId: writer.keyId ?? null,
        userId: writer.userId ?? null,
      }),
    );
    const saved = await this.briefings.findOneOrFail({ where: { id: row.id } });
    return {
      briefing: `BRF-${saved.number}`,
      lessons: lessons.map((l) => ({
        ...l,
        measured: impact.get(l.ref) ?? null,
      })),
      failures: summary,
      next:
        `When the build is scored, call record_briefing_outcome with briefing "BRF-${saved.number}", ` +
        'passed and total (cases), so the lessons you were given are measured. Then record what you learned.',
    };
  }

  async recordOutcome(input: {
    briefing: string;
    passed: number;
    total: number;
    note?: string;
  }) {
    const m = /^BRF-(\d+)$/.exec(String(input.briefing ?? '').trim());
    if (!m) throw new BadRequestException('briefing must look like BRF-7');
    if (
      !Number.isInteger(input.passed) ||
      !Number.isInteger(input.total) ||
      input.total < 1 ||
      input.passed < 0 ||
      input.passed > input.total
    )
      throw new BadRequestException(
        'passed and total must be whole numbers, 0 <= passed <= total, total >= 1',
      );
    const row = await this.briefings.findOne({
      where: { number: Number(m[1]) },
    });
    if (!row) throw new NotFoundException(`No briefing ${input.briefing}`);
    row.passed = input.passed;
    row.total = input.total;
    row.outcomeNote = input.note?.slice(0, 500) ?? null;
    row.outcomeAt = new Date();
    await this.briefings.save(row);
    return {
      briefing: input.briefing,
      passed: input.passed,
      total: input.total,
    };
  }

  async impact(): Promise<LessonImpact[]> {
    const rows = await this.briefings
      .createQueryBuilder('b')
      .where('b.total IS NOT NULL')
      .orderBy('b.created_at', 'DESC')
      .limit(2000)
      .getMany();
    return lessonImpact(
      rows.map((r) => ({
        lessonRefs: r.lessonRefs ?? [],
        passed: r.passed ?? 0,
        total: r.total ?? 0,
      })),
    );
  }
}
