import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { LessonImpact } from './roleplay-lab-briefing.service';
import { RoleplayLabBriefingService } from './roleplay-lab-briefing.service';
import { RoleplayLabLedgerService } from './roleplay-lab-ledger.service';
import { WisdomWriter } from './lab-run-lookup';

/** The most lessons one run may retire: a bad signal cannot empty the store. */
export const CURATOR_MAX_SHARE = 0.2;
export const CURATOR_MAX_RETIRED = 5;
export const CURATOR_LOCK = [1982000, 11] as const;
/** The curator writes under no person and no key. */
export const CURATOR_WRITER: WisdomWriter = { userId: null, keyId: 'curator' };

export interface CurationLesson {
  ref: string;
  doLine: string;
  confidence: number;
  updatedAt: Date;
}

export interface CurationAction {
  ref: string;
  action: 'retire';
  why: 'hurts' | 'duplicate';
  reason: string;
}

const normal = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * What the curator would do, as a pure function of the lessons and their measured impact:
 *  - retire a lesson measured to hurt (builds with it passed clearly fewer cases than builds
 *    without it, with enough builds on both sides);
 *  - retire all but the best of lessons whose Do line is the same words (the higher confidence
 *    stays; on a tie the newer one).
 * Capped per run (CURATOR_MAX_SHARE of the active lessons, at most CURATOR_MAX_RETIRED), hurtful
 * lessons first, so a bad signal cannot empty the store. A retirement is reversible: saving the
 * lesson as active again with record_lab_lesson restores it.
 */
export function planCuration(
  lessons: CurationLesson[],
  impact: LessonImpact[],
): CurationAction[] {
  const actions: CurationAction[] = [];
  const taken = new Set<string>();
  const byRef = new Map(lessons.map((l) => [l.ref, l]));
  for (const i of impact) {
    if (i.verdict !== 'hurts' || !byRef.has(i.ref)) continue;
    const drop = Math.round(Math.abs(i.delta ?? 0) * 100);
    actions.push({
      ref: i.ref,
      action: 'retire',
      why: 'hurts',
      reason: `Retired by the curator: builds given it passed ${drop} points fewer of their cases than builds without it (${i.with} with, ${i.without} without).`,
    });
    taken.add(i.ref);
  }
  const groups = new Map<string, CurationLesson[]>();
  for (const l of lessons) {
    const key = normal(l.doLine);
    if (key.length < 12 || taken.has(l.ref)) continue;
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort(
      (a, b) =>
        b.confidence - a.confidence ||
        b.updatedAt.getTime() - a.updatedAt.getTime() ||
        a.ref.localeCompare(b.ref),
    );
    for (const dup of group.slice(1)) {
      actions.push({
        ref: dup.ref,
        action: 'retire',
        why: 'duplicate',
        reason: `Retired by the curator: says the same as ${group[0].ref}, which has the higher confidence.`,
      });
    }
  }
  const cap = Math.min(
    CURATOR_MAX_RETIRED,
    Math.max(1, Math.floor(lessons.length * CURATOR_MAX_SHARE)),
  );
  return actions.slice(0, cap);
}

@Injectable()
export class RoleplayLabCuratorService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabCuratorService.name,
  );
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly ledger: RoleplayLabLedgerService,
    private readonly briefings: RoleplayLabBriefingService,
  ) {}

  /** Plan, and unless `dryRun`, apply. */
  async run(dryRun: boolean, writer: WisdomWriter = CURATOR_WRITER) {
    const lessons = await this.ledger.activeLessons();
    const impact = await this.briefings.impact();
    const actions = planCuration(lessons, impact);
    if (!dryRun)
      for (const a of actions)
        await this.ledger.retireLesson(a.ref, a.reason, writer);
    return { dryRun, active: lessons.length, actions };
  }

  /** Daily, 03:15 UTC. No model spend. One replica only (advisory lock). */
  @Cron('15 3 * * *')
  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    const runner = this.dataSource.createQueryRunner();
    try {
      await runner.connect();
      const rows = await runner.query(
        'SELECT pg_try_advisory_lock($1, $2) AS locked',
        [...CURATOR_LOCK],
      );
      if (!rows?.[0]?.locked) return 0;
      try {
        const result = await this.run(false);
        if (result.actions.length)
          this.logger.info(
            `[ROLEPLAY_LAB] Curator retired ${result.actions.length} lesson(s): ${result.actions.map((a) => a.ref).join(', ')}`,
          );
        return result.actions.length;
      } finally {
        await runner.query('SELECT pg_advisory_unlock($1, $2)', [
          ...CURATOR_LOCK,
        ]);
      }
    } catch (error) {
      this.logger.error(
        `[ROLEPLAY_LAB] Curator failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 0;
    } finally {
      this.running = false;
      await runner.release().catch(() => undefined);
    }
  }
}
