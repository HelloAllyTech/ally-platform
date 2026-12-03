import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource, In, IsNull } from 'typeorm';

import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import dayjs, {
  BUSINESS_TIMEZONE,
  toBusinessDateString,
} from 'src/common/util/date.util';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { UserStatus } from 'src/user/constants/user-status.constants';

import { ROADMAP_PAIRS } from '../constants/product-roadmap.constants';
import {
  PairIdeaDto,
  PairPickOutcome,
  PairPickResponseDto,
  PairSkipResponseDto,
  VotingPairDto,
  VotingPairResponseDto,
} from '../dto/roadmap-pair.dto';
import { RoadmapOpportunity } from '../entity/roadmap-opportunity.entity';
import { RoadmapPairPick } from '../entity/roadmap-pair-pick.entity';
import { RoadmapPreferenceScore } from '../entity/roadmap-preference-score.entity';
import { bodyOf, titleOf } from '../item/roadmap-item-query.util';
import { displayIdeaCode } from '../util/item-release.util';
import {
  choosePairs,
  PairCandidate,
  pairKey,
} from '../util/roadmap-pairs.util';
import {
  fitPreferences,
  PREFERENCE_DEFAULTS,
} from '../util/roadmap-preference.util';
import { voteLockReason } from '../util/roadmap-vote-lock.util';

/** One pair in one person's email. */
export interface DailyPair {
  pickId: string;
  slot: number;
  a: PairIdeaDto;
  b: PairIdeaDto;
}

/** Someone who can take part: holds the roadmap vote permission and has an email. */
export interface PairStaffMember {
  userId: number;
  email: string;
  name: string;
}

/** A person's pairs this month: how many they were sent and how many they answered. */
export interface MonthlyPicks {
  sent: number;
  picked: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The daily pairs: which ideas each person is asked to choose between, recording their taps, and
 * fitting every tap into one preference score per idea.
 *
 * - Pairs are made the first time a person's email for the day is built, and stored, so a resend
 *   or a second pod on the same day shows the same pairs.
 * - Only ideas people can still vote on are paired: the same rule as the vote button
 *   (voteLockReason), and never a bug report.
 * - A tap records the pick for the signed-in person only, on a pair that was sent to them.
 *   Tapping the other card changes the pick.
 * - After each tap, and every night (so the age decay moves), the scores are refitted from all
 *   picks and roadmap_preference_scores is replaced whole.
 */
/**
 * Stages someone can set by hand on a card (`stageOverride`) that take an idea off the table. The
 * vote rule follows the facts, not the hand-set stage, so the pair pool checks these as well:
 * asking "which should we build first?" about an archived or released idea makes no sense.
 */
const PUT_AWAY_STAGES = ['archived', 'released', 'not_pursuing'];

@Injectable()
export class RoadmapPairService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(RoadmapPairService.name);

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register(
      'daily',
      'roadmap-preference-recompute',
      async () => {
        await this.recompute();
      },
    );
  }

  // ── Who takes part ─────────────────────────────────────────────────────────

  /**
   * Everyone the pick endpoint lets through, so nobody is sent a pair they cannot answer: the
   * roadmap vote permission AND Roadmap access. Access is the `product_roadmap` toggle, given per
   * person since the one-role change (no default, no org exception), so it is an enabled row.
   */
  async eligibleStaff(): Promise<PairStaffMember[]> {
    const rows = await this.dataSource.query<
      { userId: number; email: string | null; name: string | null }[]
    >(
      `SELECT DISTINCT u.id AS "userId", u.email, u.name
         FROM user_groups ug
         JOIN group_permissions gp ON gp."groupId" = ug."groupId"
         JOIN permissions p ON p.id = gp."permissionId"
         JOIN users u ON u.id = ug."userId"
        WHERE p.name = $1
          AND u.status = $2
          AND EXISTS (
                SELECT 1 FROM admin_feature_toggles t
                 WHERE t."userId" = u.id AND t."featureKey" = $3 AND t.enabled = true
              )
        ORDER BY u.id`,
      [
        PERMISSIONS.VOTE_PRODUCT_ROADMAP,
        UserStatus.ACTIVE,
        FeatureToggleKey.PRODUCT_ROADMAP,
      ],
    );
    return rows
      .filter((row) => !!row.email)
      .map((row) => ({
        userId: Number(row.userId),
        email: String(row.email).trim().toLowerCase(),
        name: (row.name ?? '').trim(),
      }));
  }

  // ── Today's pairs ──────────────────────────────────────────────────────────

  /**
   * This person's pairs for the business day `now` falls on, made on the first call and reused
   * after. Empty when fewer than two ideas are open.
   */
  async pairsFor(userId: number, now: Date = new Date()): Promise<DailyPair[]> {
    const dayKey = toBusinessDateString(now);
    // Only the email's own pairs: the Voting tab's extra ones never join an email.
    let rows = await this.rowsFor(userId, dayKey, 'email');
    if (rows.length === 0) {
      const pool = await this.openIdeas();
      if (pool.length < 2) return [];
      const seen = await this.seenPairs(userId);
      const chosen = choosePairs({
        candidates: pool,
        count: ROADMAP_PAIRS.PER_DAY,
        seenPairs: seen,
        random: Math.random,
      });
      if (chosen.length === 0) return [];
      await this.dataSource
        .createQueryBuilder()
        .insert()
        .into(RoadmapPairPick)
        .values(
          chosen.map(([a, b], i) => ({
            userId,
            dayKey,
            slot: i + 1,
            opportunityAId: a,
            opportunityBId: b,
          })),
        )
        // Two pods building the same person's email at once: the first one's pairs win.
        .orIgnore()
        .execute();
      rows = await this.rowsFor(userId, dayKey, 'email');
    }

    const ideas = await this.ideasById(
      rows.flatMap((row) => [row.opportunityAId, row.opportunityBId]),
    );
    return rows.flatMap((row) => {
      const a = ideas.get(row.opportunityAId);
      const b = ideas.get(row.opportunityBId);
      return a && b ? [{ pickId: row.id, slot: row.slot, a, b }] : [];
    });
  }

  // ── A tap ──────────────────────────────────────────────────────────────────

  async recordPick(
    userId: number,
    pickId: string,
    opportunityId: string,
    now: Date = new Date(),
  ): Promise<PairPickResponseDto> {
    const repo = this.dataSource.getRepository(RoadmapPairPick);
    const row = await repo.findOne({ where: { id: pickId } });
    if (!row) throw new NotFoundException('This pair no longer exists.');
    if (row.userId !== userId) {
      throw new ForbiddenException(
        "This pair was sent to someone else, so it can't count as your pick.",
      );
    }
    if (
      opportunityId !== row.opportunityAId &&
      opportunityId !== row.opportunityBId
    ) {
      throw new BadRequestException("That idea isn't in this pair.");
    }
    const otherId =
      opportunityId === row.opportunityAId
        ? row.opportunityBId
        : row.opportunityAId;
    const ideas = await this.ideasById([opportunityId, otherId]);
    const chosen = ideas.get(opportunityId);
    const other = ideas.get(otherId);
    if (!chosen || !other) {
      throw new NotFoundException(
        'One of the ideas in this pair has been deleted.',
      );
    }

    let outcome: PairPickOutcome;
    if (this.isExpired(row.dayKey, now)) {
      outcome = 'expired';
    } else if (row.chosenOpportunityId === opportunityId) {
      outcome = 'unchanged';
    } else {
      outcome = row.chosenOpportunityId ? 'changed' : 'recorded';
      // A pick replaces a skip: a pair is never both (CHECK).
      await repo.update(
        { id: row.id },
        { chosenOpportunityId: opportunityId, pickedAt: now, skippedAt: null },
      );
      // The pick is saved whatever happens here; a failed refit is redone tonight.
      try {
        await this.recompute(now);
      } catch (error) {
        this.logger.error(
          `[ROADMAP] Preference refit after a pick failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    // "Pair 2 of 3" counts the email's pairs, not the ones the Voting tab made after them.
    const pairsThatDay = await repo.count({
      where: { userId, dayKey: row.dayKey, origin: 'email' },
    });
    return {
      pickId: row.id,
      outcome,
      slot: row.slot,
      pairsThatDay,
      sentOn: row.dayKey,
      chosen,
      other,
    };
  }

  // ── The Voting tab ─────────────────────────────────────────────────────────

  /**
   * The pair this person answers now on Roadmap → Voting: today's first unanswered pair from the
   * daily email, else a new one made on the spot, so the tab is never empty while two ideas are
   * open for votes. Stable until answered or skipped: a reload shows the same pair.
   */
  async nextPair(
    userId: number,
    now: Date = new Date(),
    count: number = 1,
  ): Promise<VotingPairResponseDto> {
    const dayKey = toBusinessDateString(now);
    const wanted = Math.min(
      ROADMAP_PAIRS.BOARD_MAX,
      Math.max(1, Math.trunc(Number(count)) || 1),
    );
    // Make today's email pairs first (a no-op once they exist), so the tab opens on the very
    // pairs the email carries and the extra ones always come after them.
    await this.pairsFor(userId, now);
    const pool = await this.openIdeas();
    const open = new Set(pool.map((candidate) => candidate.id));

    const first = await this.waitingPairs(userId, dayKey, open);
    const done = first.done;
    let waiting = distinctPairs(first.pairs);
    if (waiting.length < wanted) {
      // Top the board up, one pair at a time, never putting an idea on it twice: the ideas on
      // the pairs already waiting are left out of the pool the new ones are drawn from.
      let fresh = pool.filter(
        (candidate) =>
          !waiting.some(
            (pair) => pair.a.id === candidate.id || pair.b.id === candidate.id,
          ),
      );
      let made = 0;
      for (let i = waiting.length; i < wanted && fresh.length >= 2; i++) {
        const ids = await this.makeVotingPair(userId, dayKey, fresh, done);
        if (!ids) break;
        made++;
        fresh = fresh.filter((candidate) => !ids.includes(candidate.id));
      }
      // Two requests at once make the same slot and the first insert wins; both read it back here.
      if (made > 0) {
        waiting = distinctPairs(
          (await this.waitingPairs(userId, dayKey, open)).pairs,
        );
      }
    }
    const pairs = waiting.slice(0, wanted);
    return {
      pair: pairs[0] ?? null,
      pairs,
      answeredToday: await this.answeredToday(userId, dayKey),
    };
  }

  /**
   * "I can't choose": pass on a pair. Records nothing about the ideas (a skip is not a vote), only
   * that this person has dealt with the pair, so the tab moves on and does not show it again.
   * Only for the person the pair was sent to. A pair already picked or skipped stays as it is.
   */
  async skip(userId: number, pickId: string): Promise<PairSkipResponseDto> {
    const repo = this.dataSource.getRepository(RoadmapPairPick);
    const row = await repo.findOne({ where: { id: pickId } });
    if (!row) throw new NotFoundException('This pair no longer exists.');
    if (row.userId !== userId) {
      throw new ForbiddenException(
        "This pair was sent to someone else, so it can't count as your skip.",
      );
    }
    // Conditional, so a pick that lands between the read and the write is never overwritten (and
    // the pick-or-skip CHECK is never tripped).
    const result = await repo.update(
      { id: row.id, chosenOpportunityId: IsNull(), skippedAt: IsNull() },
      { skippedAt: new Date() },
    );
    return {
      pickId: row.id,
      outcome: (result.affected ?? 0) > 0 ? 'skipped' : 'unchanged',
    };
  }

  /** Today's pairs this person has not answered or skipped and can still vote on, in slot order. */
  private async waitingPairs(
    userId: number,
    dayKey: string,
    open: Set<string>,
  ): Promise<{ pairs: VotingPairDto[]; done: Set<string> }> {
    const rows = await this.rowsFor(userId, dayKey);
    // The pairs already answered or skipped today, so a top-up never brings one back.
    const done = new Set(
      rows
        .filter((row) => row.chosenOpportunityId || row.skippedAt)
        .map((row) => pairKey(row.opportunityAId, row.opportunityBId)),
    );
    const waiting = rows.filter(
      (row) =>
        !row.chosenOpportunityId &&
        !row.skippedAt &&
        open.has(row.opportunityAId) &&
        open.has(row.opportunityBId),
    );
    if (waiting.length === 0) return { pairs: [], done };
    const ideas = await this.ideasById(
      waiting.flatMap((row) => [row.opportunityAId, row.opportunityBId]),
    );
    const pairs: VotingPairDto[] = [];
    for (const row of waiting) {
      const a = ideas.get(row.opportunityAId);
      const b = ideas.get(row.opportunityBId);
      if (a && b) pairs.push({ pickId: row.id, a, b });
    }
    return { pairs, done };
  }

  /**
   * Add one more pair to today for this person, after whatever they already have, by the same
   * rules as the email's (closest ideas, fewest comparisons first, no pair repeated while unseen
   * ones remain). The two idea ids, or null when there is nothing to pair.
   */
  private async makeVotingPair(
    userId: number,
    dayKey: string,
    pool: PairCandidate[],
    done: Set<string>,
  ): Promise<[string, string] | null> {
    if (pool.length < 2) return null;
    const [pair] = choosePairs({
      candidates: pool,
      count: 1,
      seenPairs: await this.seenPairs(userId),
      random: Math.random,
    });
    if (!pair) return null;
    // choosePairs falls back to seen pairs once unseen ones run out. Today's answered or skipped
    // pair must never come back that way ("not shown again"), so a small pool reads "all caught up".
    if (done.has(pairKey(pair[0], pair[1]))) return null;
    const [{ top }] = await this.dataSource.query<{ top: string | number }[]>(
      `SELECT COALESCE(MAX(slot), 0) AS top
         FROM roadmap_pair_picks WHERE "userId" = $1 AND "dayKey" = $2`,
      [userId, dayKey],
    );
    await this.dataSource
      .createQueryBuilder()
      .insert()
      .into(RoadmapPairPick)
      .values({
        userId,
        dayKey,
        slot: Number(top) + 1,
        opportunityAId: pair[0],
        opportunityBId: pair[1],
        origin: 'voting',
      })
      .orIgnore()
      .execute();
    return pair;
  }

  /** Pairs this person has picked or skipped today, wherever they answered (email or tab). */
  private async answeredToday(userId: number, dayKey: string): Promise<number> {
    const [row] = await this.dataSource.query<{ n: string | number }[]>(
      `SELECT COUNT(*) AS n FROM roadmap_pair_picks
        WHERE "userId" = $1 AND "dayKey" = $2
          AND ("chosenOpportunityId" IS NOT NULL OR "skippedAt" IS NOT NULL)`,
      [userId, dayKey],
    );
    return Number(row?.n ?? 0);
  }

  // ── Scores ─────────────────────────────────────────────────────────────────

  /**
   * Refit every idea's preference score from all picks and replace roadmap_preference_scores.
   * Serialised by an advisory lock so two taps at once cannot interleave their rewrites.
   * Returns how many ideas were scored.
   */
  async recompute(now: Date = new Date()): Promise<number> {
    let scored = 0;
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `SELECT pg_advisory_xact_lock(hashtext('roadmap_preference_scores'))`,
      );
      // Read the picks only after the lock is held: a refit that waited for another must see the
      // pick that one just saved, or its write would erase it until the next refit.
      const rows = await manager.query<
        {
          chosen: string;
          a: string;
          b: string;
          pickedAt: Date | string;
        }[]
      >(
        `SELECT "chosenOpportunityId" AS chosen, "opportunityAId" AS a,
                "opportunityBId" AS b, "pickedAt"
           FROM roadmap_pair_picks
          WHERE "chosenOpportunityId" IS NOT NULL`,
      );
      const fits = fitPreferences(
        rows.map((row) => ({
          winner: row.chosen,
          loser: row.chosen === row.a ? row.b : row.a,
          ageDays: (now.getTime() - new Date(row.pickedAt).getTime()) / DAY_MS,
        })),
      );
      await manager.query(`DELETE FROM roadmap_preference_scores`);
      const values = [...fits.values()].map((fit) => ({
        opportunityId: fit.opportunityId,
        score: fit.score.toFixed(2),
        comparisons: fit.comparisons,
        wins: fit.wins,
        computedAt: now,
      }));
      for (let i = 0; i < values.length; i += 500) {
        await manager
          .createQueryBuilder()
          .insert()
          .into(RoadmapPreferenceScore)
          .values(values.slice(i, i + 500))
          .execute();
      }
      scored = fits.size;
    });
    return scored;
  }

  // ── The email's stats ──────────────────────────────────────────────────────

  /**
   * For each person, the pairs sent to them in the business month `now` falls in, and how many
   * of those they answered (whenever they answered).
   */
  async picksThisMonth(
    now: Date = new Date(),
  ): Promise<Map<number, MonthlyPicks>> {
    const month = dayjs(now).tz(BUSINESS_TIMEZONE).format('YYYY-MM');
    const rows = await this.dataSource.query<
      { userId: number; sent: string | number; picked: string | number }[]
    >(
      `SELECT "userId",
              COUNT(*) FILTER (
                WHERE origin = 'email'
                   OR "chosenOpportunityId" IS NOT NULL
                   OR "skippedAt" IS NOT NULL
              ) AS sent,
              COUNT("chosenOpportunityId") AS picked
         FROM roadmap_pair_picks
        WHERE "dayKey" LIKE $1
        GROUP BY "userId"`,
      [`${month}-%`],
    );
    return new Map(
      rows.map((row) => [
        Number(row.userId),
        { sent: Number(row.sent), picked: Number(row.picked) },
      ]),
    );
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  private isExpired(dayKey: string, now: Date): boolean {
    const sent = dayjs.tz(dayKey, BUSINESS_TIMEZONE).startOf('day');
    return (
      now.getTime() - sent.valueOf() > ROADMAP_PAIRS.PICK_WINDOW_DAYS * DAY_MS
    );
  }

  private rowsFor(
    userId: number,
    dayKey: string,
    origin?: RoadmapPairPick['origin'],
  ): Promise<RoadmapPairPick[]> {
    return this.dataSource.getRepository(RoadmapPairPick).find({
      where: { userId, dayKey, ...(origin ? { origin } : {}) },
      order: { slot: 'ASC' },
    });
  }

  private async seenPairs(userId: number): Promise<Set<string>> {
    const rows = await this.dataSource.query<{ a: string; b: string }[]>(
      `SELECT "opportunityAId" AS a, "opportunityBId" AS b
         FROM roadmap_pair_picks WHERE "userId" = $1`,
      [userId],
    );
    return new Set(rows.map((row) => pairKey(row.a, row.b)));
  }

  /**
   * Ideas that can be paired: not a bug, not deleted, and open to votes by the vote button's
   * own rule — so nobody is asked to rank something already being built or turned down.
   */
  private async openIdeas(): Promise<PairCandidate[]> {
    const rows = await this.dataSource.query<
      {
        id: string;
        stage: string;
        reviewState: string | null;
        leadUserId: number | null;
        closed: { pendingConfirmation?: boolean } | null;
        comparisons: number | null;
        score: string | null;
      }[]
    >(
      `SELECT o.id, o.stage, o."reviewState",
              s."leadUserId", s.plan->'closed' AS closed,
              ps.comparisons, ps.score
         FROM roadmap_opportunities o
         LEFT JOIN builder_sessions s ON s.id = o."builderSessionId"
         LEFT JOIN roadmap_preference_scores ps ON ps."opportunityId" = o.id
        WHERE o."deletedAt" IS NULL
          AND o.type <> 'bug'
          AND o.stage IN ('new', 'prioritised')
          AND (o."stageOverride" IS NULL OR o."stageOverride" <> ALL($1::text[]))`,
      [PUT_AWAY_STAGES],
    );
    return rows
      .filter(
        (row) =>
          voteLockReason({
            reviewState: row.reviewState ?? null,
            stage: row.stage,
            notPursuing: !!row.closed && !row.closed.pendingConfirmation,
            hasLead: row.leadUserId != null,
          }) === null,
      )
      .map((row) => ({
        id: row.id,
        comparisons: Number(row.comparisons ?? 0),
        score:
          row.score == null
            ? PREFERENCE_DEFAULTS.NEUTRAL_SCORE
            : Number(row.score),
      }));
  }

  private async ideasById(ids: string[]): Promise<Map<string, PairIdeaDto>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.dataSource.getRepository(RoadmapOpportunity).find({
      where: { id: In(unique) },
      select: {
        id: true,
        code: true,
        description: true,
        effort: true,
        productGoal: true,
        stage: true,
      },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        {
          id: row.id,
          code: row.code,
          displayCode: displayIdeaCode(row.code),
          title: titleOf(row.description) || displayIdeaCode(row.code),
          body: bodyOf(row.description),
          effort: row.effort ?? null,
          productGoal: row.productGoal,
          stage: row.stage,
        },
      ]),
    );
  }
}

/**
 * The pairs in order, minus any that shares an idea with an earlier one kept: no idea sits on two
 * rows of one board. The email's pairs can share ideas when few are open; the dropped one comes
 * back once the earlier one is answered.
 */
const distinctPairs = (pairs: VotingPairDto[]): VotingPairDto[] => {
  const used = new Set<string>();
  const kept: VotingPairDto[] = [];
  for (const pair of pairs) {
    if (used.has(pair.a.id) || used.has(pair.b.id)) continue;
    used.add(pair.a.id);
    used.add(pair.b.id);
    kept.push(pair);
  }
  return kept;
};
