import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { BUILDER_TURN_LOCK_PREFIX } from 'src/builder/constants/builder.constants';
import { normaliseSuccessMeasure } from 'src/builder/util/builder-success-measure-tool.util';
import { LoggerService } from 'src/logger/logger.service';
import { PlanCeilingService } from 'src/product-planning/service/plan-ceiling.service';
import { PlanSpendService } from 'src/product-planning/service/plan-spend.service';
import type { PlanCheckKind } from 'src/product-planning/util/plan-readiness.util';
import type { PlanSuccessMeasure } from 'src/product-planning/type/plan-record.type';
import { RedisService } from 'src/redis/service/redis.service';
import { RoadmapItemLookupService } from '../item/roadmap-item-lookup.service';
import { RoadmapItemReadService } from '../item/roadmap-item-read.service';
import type { ItemDetail } from '../item/roadmap-item.types';
import { PlanCheckService } from './plan-check.service';
import { PlanCloseReadinessService } from './plan-close-readiness.service';
import { PlanLeadService } from './plan-lead.service';
import {
  PanelCheck,
  panelCheck,
  PlanReadinessView,
  planReadinessView,
} from './plan-panel.util';
import { PlanSession, PlanSessionStore } from './plan-session.store';

const CHECK_KINDS: PlanCheckKind[] = ['safety', 'privacy', 'ai_quality'];
/** A frozen success measure changes only with a reason someone can act on (US-23). */
export const MEASURE_CHANGE_REASON_MIN = 10;

/** What the idea page's plan panel reads (GET items/:code/plan-state). */
export interface PlanPanelState {
  checks: PanelCheck[];
  /** A review is running: the page polls until it is not. */
  checksRunning: boolean;
  successMeasure: PlanSuccessMeasure | null;
  measureFrozen: boolean;
  /** The plan agent holds its turn lock: it is working on a turn now (US-24). */
  agentWorking: boolean;
  /** Absent for anything the read model withholds spend from. */
  spend: {
    spentUsd: number;
    ceilingUsd: number;
    /** What the specialist reviewers' model calls cost (US-24). */
    reviewersUsd: number;
    exceeded: boolean;
  } | null;
  readiness: PlanReadinessView | null;
  can: {
    resolveFindings: boolean;
    runChecks: boolean;
    editMeasure: boolean;
    raiseCeiling: boolean;
  };
}

/**
 * The idea-scoped plan routes (US-22..25): the checks with their findings and Fix or Dismiss,
 * Run reviews in the background, the success measure's own editor, and the agent's working
 * state and spend. Who may do what is the idea's `can` (capabilitiesFor): `workPlan` works the
 * plan, and an Owner (`reopenPlan`) may still correct the measure after the plan is closed.
 */
@Injectable()
export class PlanPanelService {
  private readonly logger = LoggerService.getInstance(PlanPanelService.name);

  constructor(
    private readonly reader: RoadmapItemReadService,
    private readonly lookup: RoadmapItemLookupService,
    private readonly store: PlanSessionStore,
    private readonly leads: PlanLeadService,
    private readonly checks: PlanCheckService,
    private readonly closeReadiness: PlanCloseReadinessService,
    private readonly spend: PlanSpendService,
    private readonly ceiling: PlanCeilingService,
    private readonly redis: RedisService,
  ) {}

  async state(userId: number, code: string): Promise<PlanPanelState> {
    const { item, plan } = await this.load(userId, code);
    const [rows, summary, ceiling, gate, agentWorking] = await Promise.all([
      this.checks.list(plan.id),
      this.spend.summarize(plan.id).catch(() => null),
      this.ceiling.state(plan.id).catch(() => null),
      this.closeReadiness.assess(plan).catch((error: unknown) => {
        this.logger.warn(
          `Plan readiness for ${code} unreadable: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return null;
      }),
      this.agentWorking(plan.id),
    ]);
    const checks = rows.map((row) => panelCheck(row));
    const reviewersUsd = (summary?.bySpecialist ?? [])
      .filter((s) => typeof s.key === 'string' && s.key.endsWith('_reviewer'))
      .reduce((sum, s) => sum + s.costUsd, 0);
    const spent = ceiling
      ? { spentUsd: ceiling.spentUsd, ceilingUsd: ceiling.ceilingUsd }
      : item.spend
        ? { spentUsd: item.spend.spentUsd, ceilingUsd: item.spend.ceilingUsd }
        : null;
    return {
      checks,
      checksRunning: checks.some((c) => c.status === 'running'),
      successMeasure: plan.plan.successMeasure ?? null,
      measureFrozen: !!plan.plan.measureFrozenAt,
      agentWorking,
      spend: spent
        ? {
            ...spent,
            reviewersUsd: Math.round(reviewersUsd * 10000) / 10000,
            exceeded: spent.spentUsd >= spent.ceilingUsd,
          }
        : null,
      readiness: gate
        ? planReadinessView(gate, plan.plan.successMeasure)
        : null,
      can: {
        resolveFindings: !!item.can.workPlan,
        runChecks: !!item.can.workPlan,
        editMeasure: !!item.can.workPlan || !!item.can.reopenPlan,
        raiseCeiling: !!item.can.raiseCeiling,
      },
    };
  }

  /** Run reviews (US-25): returns at once; the checks show progress until none is running. */
  async runChecks(
    userId: number,
    code: string,
    kind?: string,
  ): Promise<{ started: PlanCheckKind[]; checks: PanelCheck[] }> {
    const { item, plan } = await this.load(userId, code);
    if (!item.can.workPlan) throw this.notPlanner();
    const only = CHECK_KINDS.includes(kind as PlanCheckKind)
      ? (kind as PlanCheckKind)
      : undefined;
    const out = await this.leads.startChecks(plan.id, userId, only);
    return {
      started: out.started,
      checks: out.checks.map((row) => panelCheck(row)),
    };
  }

  /** Fix or Dismiss one finding, always with a reason; recorded on the plan (US-22). */
  async resolveFinding(
    userId: number,
    code: string,
    kind: string,
    findingId: string,
    input: { resolution: 'fixed' | 'dismissed'; reason: string },
  ): Promise<{ checks: PanelCheck[] }> {
    const { item, plan } = await this.load(userId, code);
    if (!item.can.workPlan) throw this.notPlanner();
    if (!CHECK_KINDS.includes(kind as PlanCheckKind)) {
      throw new NotFoundException('Check not found');
    }
    if (!String(input.reason ?? '').trim()) {
      throw new BadRequestException(
        input.resolution === 'dismissed'
          ? 'Say why this finding does not apply.'
          : 'Say how it was fixed.',
      );
    }
    const rows = await this.leads.resolveFinding(
      plan.id,
      userId,
      kind as PlanCheckKind,
      findingId,
      { kind: input.resolution, reason: input.reason },
    );
    return { checks: rows.map((row) => panelCheck(row)) };
  }

  /**
   * The success measure's own editor (US-23): six parts. Once frozen (design approved) a change
   * needs a reason, which is recorded with the measure it replaced.
   */
  async setSuccessMeasure(
    userId: number,
    code: string,
    input: Record<string, unknown>,
    reason?: string,
  ): Promise<PlanPanelState> {
    const { item, plan } = await this.load(userId, code);
    if (!item.can.workPlan && !item.can.reopenPlan) throw this.notPlanner();
    const normalised = normaliseSuccessMeasure(input);
    if ('error' in normalised) {
      throw new UnprocessableEntityException(normalised.error);
    }
    const why = String(reason ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (plan.plan.measureFrozenAt && why.length < MEASURE_CHANGE_REASON_MIN) {
      throw new BadRequestException(
        'The success measure is frozen since the design was approved. Say why it has to change.',
      );
    }
    await this.leads.setSuccessMeasure(
      plan.id,
      userId,
      normalised.measure,
      why || undefined,
    );
    return this.state(userId, code);
  }

  private async load(
    userId: number,
    code: string,
  ): Promise<{ item: ItemDetail; plan: PlanSession }> {
    const item = await this.reader.detail(userId, code);
    if (!item.sessionId)
      throw new NotFoundException('This idea has no plan yet.');
    const ref = await this.lookup.get(code);
    const plan = ref.builderSessionId
      ? await this.store.find(ref.builderSessionId)
      : null;
    if (!plan) throw new NotFoundException('This idea has no plan yet.');
    return { item, plan };
  }

  private async agentWorking(sessionId: string): Promise<boolean> {
    try {
      return !!(await this.redis.get(
        `${BUILDER_TURN_LOCK_PREFIX}:${sessionId}`,
      ));
    } catch {
      return false;
    }
  }

  private notPlanner(): ForbiddenException {
    return new ForbiddenException(
      'Only whoever is planning this idea can do that.',
    );
  }
}
