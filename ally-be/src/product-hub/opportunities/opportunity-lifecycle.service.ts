import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { RoadmapOpportunityEffort } from 'src/product-roadmap/enum/roadmap-opportunity.enum';
import {
  OUTCOME_LIMITS,
  STOP_REASONS,
  type StopReason,
} from '../outcomes/outcomes.constants';
import { STOP_REASON_LABEL } from '../outcomes/outcomes.rules';
import {
  OPPORTUNITY_LIMITS,
  type OpportunityEventKind,
} from './opportunities.constants';
import { OpportunitiesService } from './opportunities.service';
import {
  OPPORTUNITY_STORE,
  type LifecycleColumns,
  type OpportunityFacts,
  type OpportunityStorePort,
} from './opportunities.store';
import {
  bornStage,
  validMonth,
  type HubManualStage,
} from './opportunity-stage.rules';

const SIZES = Object.values(RoadmapOpportunityEffort) as string[];
const NO_RIGHTS =
  "Only this Opportunity's owner, its leader or the person who chooses leaders can change it.";
const RACE = 'Someone changed this Opportunity just now. Look again and retry.';

const stopReasonOf = (raw: unknown): StopReason | null => {
  if (raw == null) return null;
  const found = STOP_REASONS.find((r) => r === raw);
  if (!found) throw new BadRequestException('Choose a reason from the list.');
  return found;
};

export interface DetailsPatch {
  title?: unknown;
  goalId?: unknown;
  plannedMonth?: unknown;
  size?: unknown;
}

/**
 * A Hub-born Opportunity's lifecycle, details, leader hand-over and comments (chunk 10d). The
 * rules follow the old Roadmap's (the same stages, sizes, month format and reason cap; Mark
 * released is only ever a person's click). An imported Opportunity is refused everywhere here:
 * its old Roadmap item owns those fields and the page changes them through the old routes.
 */
@Injectable()
export class OpportunityLifecycleService {
  private readonly logger = LoggerService.getInstance(
    OpportunityLifecycleService.name,
  );

  constructor(
    private readonly opportunities: OpportunitiesService,
    @Inject(OPPORTUNITY_STORE) private readonly store: OpportunityStorePort,
  ) {}

  // ── Details ──────────────────────────────────────────────────────────────────

  async patch(userId: number, code: string, body: DetailsPatch) {
    const facts = await this.mayChange(userId, code);
    const patch: LifecycleColumns = {};
    const changed: string[] = [];
    let title: string | undefined;
    if (body.title !== undefined) {
      const t = typeof body.title === 'string' ? body.title.trim() : '';
      if (!t) throw new BadRequestException('Give it a title.');
      if (t.length > OPPORTUNITY_LIMITS.TITLE_MAX) {
        throw new BadRequestException(
          `Keep the title to ${OPPORTUNITY_LIMITS.TITLE_MAX} characters.`,
        );
      }
      if (t !== facts.title) {
        title = t;
        changed.push('title');
      }
    }
    if (body.plannedMonth !== undefined) {
      if (body.plannedMonth !== null && !validMonth(body.plannedMonth)) {
        throw new BadRequestException('Choose a month.');
      }
      patch.plannedMonth = body.plannedMonth;
      changed.push('plannedMonth');
    }
    if (body.size !== undefined) {
      if (
        body.size !== null &&
        !(typeof body.size === 'string' && SIZES.includes(body.size))
      ) {
        throw new BadRequestException('Choose a size from S to XXL.');
      }
      patch.size = body.size;
      changed.push('size');
    }
    if (body.goalId !== undefined) {
      if (body.goalId !== null) {
        const goals = await this.store.goals();
        if (!goals.some((g) => g.id === body.goalId)) {
          throw new BadRequestException('Choose one of the product goals.');
        }
      }
      patch.goalId = body.goalId as string | null;
      changed.push('goal');
    }
    if (!changed.length) return this.opportunities.detail(userId, code);
    await this.apply(
      facts,
      userId,
      patch,
      'details_edited',
      {
        fields: changed,
      },
      title,
    );
    return this.opportunities.detail(userId, code);
  }

  goals(userId: number) {
    return this.opportunities
      .holdsHub(userId)
      .then((on) => {
        if (!on)
          throw new ForbiddenException('The Product Hub is not on for you.');
        return this.store.goals();
      })
      .then((goals) => ({ goals }));
  }

  // ── Stage ────────────────────────────────────────────────────────────────────

  /**
   * Moves it between To build, Accepted for building and Building by hand (Released is Mark
   * released). "Accept for building" on the Roadmap board is this with `accepted` (revamp R4b).
   */
  async setStage(userId: number, code: string, stage: unknown) {
    if (stage !== 'to_build' && stage !== 'accepted' && stage !== 'building') {
      throw new BadRequestException(
        'Choose Opportunity, To Build or Building.',
      );
    }
    const facts = await this.mayChange(userId, code);
    this.assertOpen(facts);
    const pick = stage as HubManualStage;
    if (bornStage(facts) === pick)
      return this.opportunities.detail(userId, code);
    await this.apply(
      facts,
      userId,
      {
        stageOverride: pick,
        stageOverrideBy: userId,
        stageOverrideAt: new Date(),
        releasedAt: null,
        releasedBy: null,
      },
      'stage_set',
      { from: bornStage(facts), to: pick },
    );
    return this.opportunities.detail(userId, code);
  }

  /**
   * A person's click only: nothing marks an Opportunity released on its own. 12-23 (owner): only
   * its leader's, since they build it (hand it over when they are away).
   */
  async markReleased(userId: number, code: string) {
    const { facts, mayRelease } = await this.opportunities.actor(userId, code);
    if (!mayRelease)
      throw new ForbiddenException(
        facts.leaderUserId
          ? 'Only its leader can mark it released.'
          : 'Choose a leader first: only its leader can mark it released.',
      );
    this.assertOpen(facts);
    if (facts.releasedAt) {
      throw new ConflictException('It is already released.');
    }
    await this.apply(
      facts,
      userId,
      {
        releasedAt: new Date(),
        releasedBy: userId,
        stageOverride: 'released',
        stageOverrideBy: userId,
        stageOverrideAt: new Date(),
      },
      'released',
      { from: bornStage(facts) },
    );
    return this.opportunities.detail(userId, code);
  }

  /** `stopReason` is 12-25's; an older admin sends only the reason. */
  async notPursuing(
    userId: number,
    code: string,
    reason: unknown,
    stopReason?: unknown,
  ) {
    const stop = stopReasonOf(stopReason);
    const text = typeof reason === 'string' ? reason.trim() : '';
    if (!text)
      throw new BadRequestException('Say why it is not being pursued.');
    if (text.length > OPPORTUNITY_LIMITS.REASON_MAX) {
      throw new BadRequestException(
        `Keep the reason to ${OPPORTUNITY_LIMITS.REASON_MAX} characters.`,
      );
    }
    const facts = await this.mayChange(userId, code);
    if (facts.archivedAt) throw new ConflictException('Un-archive it first.');
    if (facts.notPursuingAt) {
      throw new ConflictException('It is already Not pursuing.');
    }
    await this.apply(
      facts,
      userId,
      {
        notPursuingReason: text,
        notPursuingAt: new Date(),
        notPursuingBy: userId,
        stopReason: stop,
        stopNote: null,
      },
      'not_pursuing',
      { from: bornStage(facts), reason: text, stopReason: stop },
    );
    // 12-15: the idea's owner hears that it was set aside, and why.
    if (
      facts.ownerUserId !== userId &&
      (await this.opportunities.holdsHub(facts.ownerUserId).catch(() => false))
    ) {
      await this.store
        .notify({
          userId: facts.ownerUserId,
          kind: 'set_aside',
          ideaId: facts.ideaId,
          questionId: null,
          actorUserId: userId,
          opportunityId: facts.id,
          text: `${facts.code} "${facts.title}" is Not pursuing: ${stop ? `${STOP_REASON_LABEL[stop]}. ` : ''}${text}`.slice(
            0,
            OPPORTUNITY_LIMITS.TEXT_MAX,
          ),
        })
        .catch((e) =>
          this.logger.warn(
            `[PRODUCT_HUB_OPPORTUNITY] set-aside update failed: ${(e as Error)?.message}`,
          ),
        );
    }
    return this.opportunities.detail(userId, code);
  }

  async reopen(userId: number, code: string) {
    const facts = await this.mayChange(userId, code);
    if (!facts.notPursuingAt) {
      throw new ConflictException('Only a Not pursuing Opportunity reopens.');
    }
    if (facts.archivedAt) throw new ConflictException('Un-archive it first.');
    await this.apply(
      facts,
      userId,
      {
        notPursuingReason: null,
        notPursuingAt: null,
        notPursuingBy: null,
        stopReason: null,
        stopNote: null,
      },
      'reopened',
      {
        reason: facts.notPursuingReason ?? null,
        stopReason: facts.stopReason ?? null,
      },
    );
    return this.opportunities.detail(userId, code);
  }

  /** Archiving a Not pursuing one keeps why it was put aside. */
  async archive(
    userId: number,
    code: string,
    why: { stopReason?: unknown; note?: unknown } = {},
  ) {
    const stop = stopReasonOf(why.stopReason);
    const note = typeof why.note === 'string' ? why.note.trim() : '';
    if (note.length > OUTCOME_LIMITS.NOTE_MAX)
      throw new BadRequestException(
        `Keep the note to ${OUTCOME_LIMITS.NOTE_MAX} characters.`,
      );
    const facts = await this.mayChange(userId, code);
    if (facts.archivedAt)
      throw new ConflictException('It is already archived.');
    await this.apply(
      facts,
      userId,
      {
        archivedAt: new Date(),
        archivedBy: userId,
        ...(facts.notPursuingAt
          ? {}
          : { stopReason: stop, stopNote: note || null }),
      },
      'archived',
      { from: bornStage(facts) },
    );
    return this.opportunities.detail(userId, code);
  }

  async unarchive(userId: number, code: string) {
    const facts = await this.mayChange(userId, code);
    if (!facts.archivedAt) throw new ConflictException('It is not archived.');
    await this.apply(
      facts,
      userId,
      {
        archivedAt: null,
        archivedBy: null,
        ...(facts.notPursuingAt ? {} : { stopReason: null, stopNote: null }),
      },
      'unarchived',
      facts.notPursuingAt
        ? {}
        : {
            stopReason: facts.stopReason ?? null,
            note: facts.stopNote ?? null,
          },
    );
    return this.opportunities.detail(userId, code);
  }

  // ── Leader ───────────────────────────────────────────────────────────────────

  /** Its leader hands it to someone else (or who chooses leaders moves it). Logged; they are told. */
  async handOver(userId: number, code: string, toUserId: unknown) {
    const to = Number(toUserId);
    if (!Number.isInteger(to) || to <= 0) {
      throw new BadRequestException('Choose who takes it over.');
    }
    const { facts, chooses } = await this.opportunities.actor(userId, code);
    if (facts.leaderUserId !== userId && !chooses) {
      throw new ForbiddenException(
        'Only its leader, or the person who chooses leaders, hands it over.',
      );
    }
    if (facts.leaderUserId === to)
      return this.opportunities.detail(userId, code);
    if (!(await this.opportunities.mayLead(to))) {
      throw new BadRequestException(
        "That person can't lead it. Choose someone from the list.",
      );
    }
    await this.apply(
      facts,
      userId,
      { leaderUserId: to },
      'handed_over',
      { from: facts.leaderUserId ?? null, to },
      undefined,
      facts.leaderUserId ?? null,
    );
    if (to !== userId && (await this.opportunities.holdsHub(to))) {
      await this.store.notify({
        userId: to,
        kind: 'leading',
        ideaId: facts.ideaId,
        questionId: null,
        actorUserId: userId,
        opportunityId: facts.id,
        text: `You lead ${facts.code} "${facts.title}". You choose how it's built and own the result.`.slice(
          0,
          OPPORTUNITY_LIMITS.TEXT_MAX,
        ),
      });
    }
    return this.opportunities.detail(userId, code);
  }

  async removeLeader(userId: number, code: string) {
    const { facts, chooses } = await this.opportunities.actor(userId, code);
    if (!facts.leaderUserId) return this.opportunities.detail(userId, code);
    if (facts.leaderUserId !== userId && !chooses) {
      throw new ForbiddenException(
        'Only its leader, or the person who chooses leaders, removes the leader.',
      );
    }
    await this.apply(
      facts,
      userId,
      { leaderUserId: null },
      'leader_removed',
      { from: facts.leaderUserId },
      undefined,
      facts.leaderUserId,
    );
    return this.opportunities.detail(userId, code);
  }

  /** Who it can be handed over to, or @mention in a comment (told only once they have the Hub). */
  async people(userId: number, code: string) {
    await this.opportunities.actor(userId, code);
    return { people: await this.opportunities.hubPeople() };
  }

  // ── Comments ─────────────────────────────────────────────────────────────────

  async comments(userId: number, code: string) {
    const { facts } = await this.opportunities.actor(userId, code);
    return { comments: await this.store.comments(facts.id) };
  }

  /** Anyone with the Hub comments; an @mention tells only people who hold the Hub. */
  async comment(
    userId: number,
    code: string,
    body: unknown,
    mentionUserIds: unknown,
  ) {
    const text = typeof body === 'string' ? body.trim() : '';
    if (!text) throw new BadRequestException('Write a comment first.');
    if (text.length > OPPORTUNITY_LIMITS.COMMENT_MAX) {
      throw new BadRequestException(
        `Keep a comment to ${OPPORTUNITY_LIMITS.COMMENT_MAX} characters.`,
      );
    }
    const { facts } = await this.opportunities.actor(userId, code);
    const asked = Array.isArray(mentionUserIds) ? mentionUserIds : [];
    const mentions = [
      ...new Set(
        asked
          .map(Number)
          .filter((id) => Number.isInteger(id) && id > 0 && id !== userId),
      ),
    ].slice(0, OPPORTUNITY_LIMITS.MENTIONS_MAX);
    const saved = await this.store.addComment({
      opportunityId: facts.id,
      userId,
      body: text,
      mentionUserIds: mentions,
    });
    const excerpt = text.replace(/\s+/g, ' ');
    for (const id of mentions) {
      if (!(await this.opportunities.holdsHub(id))) continue;
      await this.store.notify({
        userId: id,
        kind: 'mentioned',
        ideaId: facts.ideaId,
        questionId: null,
        actorUserId: userId,
        opportunityId: facts.id,
        text: `${saved.name ?? 'Someone'} mentioned you on ${facts.code} "${facts.title}": ${excerpt}`.slice(
          0,
          OPPORTUNITY_LIMITS.TEXT_MAX,
        ),
      });
    }
    return { comment: saved };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async mayChange(userId: number, code: string) {
    const { facts, mayAct } = await this.opportunities.actor(userId, code);
    if (!mayAct) throw new ForbiddenException(NO_RIGHTS);
    return facts;
  }

  private assertOpen(facts: OpportunityFacts) {
    if (facts.archivedAt) throw new ConflictException('Un-archive it first.');
    if (facts.notPursuingAt) throw new ConflictException('Reopen it first.');
  }

  private async apply(
    facts: OpportunityFacts,
    by: number,
    patch: LifecycleColumns & { leaderUserId?: number | null },
    kind: OpportunityEventKind,
    detail: Record<string, unknown>,
    title?: string,
    expectedLeader?: number | null,
  ) {
    const applied = await this.store.applyChange({
      opportunityId: facts.id,
      ideaId: facts.ideaId,
      by,
      patch,
      title,
      expectedLeader,
      event: { kind, detail },
    });
    if (!applied) throw new ConflictException(RACE);
    this.logger.info(
      `[PRODUCT_HUB_OPPORTUNITY] code=${facts.code} ${kind} by=${by}`,
    );
  }
}
