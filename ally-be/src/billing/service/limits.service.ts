import {
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { UsageContext, usageContext } from '../context/usage-context';
import { UsageChannel, UsageKind } from '../enum/billing.enum';
import { randomUUID } from 'crypto';
import { CREDITS, runEstimateMicros } from '../constants/credits.constants';
import { EndPersonService } from './end-person.service';
import { WHY_BLOCKED_TEXT, whyBlocked } from '../util/why-blocked';
import {
  CreditBlockReason,
  LedgerService,
  PausedJob,
  UserLimits,
} from './ledger.service';
import type { CreditSplitSettings } from './budget-split';

/** Why a run must not start (matches the engine's TurnBlockReason). */
export type LimitVerdict =
  /** A customer's turn the ledger refused (OUT_OF_CREDITS: no payer, budget, share, pool or cap). */
  | 'out_of_credits'
  /** The owner's own testing with no free balance left. */
  | 'owner_credits';

/** Who is messaging: a public/WhatsApp customer, a signed-in invited person, or the owner's team. */
export type Audience = 'customer' | 'seat' | 'owner';

export interface TurnLimitInput {
  chatbotId: string;
  creatorUserId: number | null | undefined;
  /** The conversation (or, without one, the sender). Kept for callers; no longer counted. */
  conversationKey?: string | null | undefined;
  context: UsageContext | undefined;
  /** Who is messaging: their share, or the pool and its per-visitor cap. */
  sender?: {
    phone?: string | null;
    email?: string | null;
    /** An anonymous chat-page visitor's id (CR4: the per-visitor cap counts against it). */
    visitorId?: string | null;
    label?: string | null;
  };
  /** CR4: the assistant's pool % and per-visitor cap (`settings.creditSplit`). */
  creditSplit?: CreditSplitSettings | null;
  /** The assistant's time zone, for the per-visitor cap's day and month. */
  timeZone?: string | null;
}

/** The outcome of a background job's credits gate (site reading, re-indexing). */
export type BackgroundGate =
  | { ok: true; accountId: string | null }
  | { ok: false; paused: boolean; reason: CreditBlockReason };

/** Owner-side work (the estimate a run reserves from the free balance). */
export type OwnerRunKind =
  | 'setup'
  | 'site_reading'
  | 'checkup'
  | 'change_by_chat'
  | 'indexing'
  | 'try_it';

/** CR4: the pool's per-visitor cap as the ledger's per-person period limits. */
export function visitorCapLimits(
  split: CreditSplitSettings | null | undefined,
): UserLimits | null {
  const cap = split?.visitorCapMicros;
  if (cap === null || cap === undefined || !(Number(cap) >= 0)) return null;
  return split?.visitorCapPeriod === 'month'
    ? { monthlyMicros: Number(cap) }
    : { dailyMicros: Number(cap) };
}

/**
 * CR4 (decided 4 Dec): credits are the only limit. Seats, plans, the publish limit, the monthly
 * cost cap, customer allowances and owner-side run counts are gone (their tables stay, unread).
 *
 * Before a run, its money is RESERVED: a customer's turn from the assistant's budget, against the
 * sender's share when they are invited by name, otherwise against the pool and its per-visitor cap;
 * the owner's testing from the free balance. The crisis check is never blocked: the engine runs it
 * on a refused turn, and its reply goes out.
 *
 * Credits fail closed: a missing `assistant_credits` row means ON. Only a row that switches them
 * off lets everything through (nothing is then limited; spend is still recorded).
 */
@Injectable()
export class LimitsService {
  private readonly logger = LoggerService.getInstance(LimitsService.name);
  /** When each chatbot (or builder) last passed the credits gate: the DB-down grace. */
  private readonly lastPassed = new Map<string, number>();

  constructor(
    @Optional() private readonly ledger?: LedgerService,
    @Optional() private readonly persons?: EndPersonService,
  ) {}

  /**
   * FX20 G2: the hold for one customer reply. Estimating never refuses a turn: on any error it
   * holds the old flat estimate.
   */
  private async replyEstimate(
    chatbotId: string,
    kind: UsageKind | null | undefined,
  ): Promise<number> {
    try {
      return await this.ledger!.replyEstimateMicros(chatbotId);
    } catch {
      return runEstimateMicros(kind);
    }
  }

  /** Credit enforcement is on (the kill switch), and the ledger is wired. */
  private async creditsOn(): Promise<boolean> {
    return Boolean(this.ledger && (await this.ledger.switches()).enforcement);
  }

  /** The engine's check for one message, before any model call. Null: answer it. */
  async checkTurn(input: TurnLimitInput): Promise<LimitVerdict | null> {
    // Stage 9: Ally pays for its own safety-pack release suite; nothing is reserved or counted.
    if (input.context?.allyPaidKind) return null;
    if (await this.creditsOn().catch(() => true)) {
      return this.checkCredits(input);
    }
    return null;
  }

  private async checkCredits(
    input: TurnLimitInput,
  ): Promise<LimitVerdict | null> {
    const context = input.context;
    if (!context) return null; // no run: nothing will be called
    const owner = audienceOf(context) === 'owner';
    const blocked: LimitVerdict = owner ? 'owner_credits' : 'out_of_credits';
    const graceKey = input.chatbotId || String(input.creatorUserId ?? '');
    try {
      const ledger = this.ledger!;
      if (await ledger.feedBlocksSpend()) {
        this.logger.warn(
          `Credits: usage feed stopped; refusing a run on ${input.chatbotId} (feed_off)`,
        );
        context.creditBlockReason = 'feed_off';
        return blocked;
      }
      const cap = owner ? null : visitorCapLimits(input.creditSplit);
      let endPersonId: string | null = null;
      if (!owner && this.persons && input.sender) {
        const keys = {
          phone: input.sender.phone ?? null,
          email: input.sender.email ?? null,
          // An anonymous visitor is counted only when there is a cap to count against.
          visitorId: cap ? (input.sender.visitorId ?? null) : null,
        };
        endPersonId = await this.persons.find(input.chatbotId, keys);
        // CR4: an invited person needs their end person to hold their share; a visitor needs one
        // only for the per-visitor cap.
        if (!endPersonId && (keys.phone || keys.email || keys.visitorId)) {
          endPersonId = await this.persons.resolve(input.chatbotId, {
            ...keys,
            display: input.sender.label ?? null,
          });
        }
      }
      const runId = context.runId ?? randomUUID();
      const result = await ledger.reserve({
        runId,
        funding: owner ? 'free' : 'budget',
        // FX20 G2: a customer reply holds the bot's measured cost per reply, not the flat worst case.
        estimateMicros: owner
          ? runEstimateMicros(context.runKind)
          : await this.replyEstimate(input.chatbotId, context.runKind),
        chatbotId: input.chatbotId,
        draftId: context.draftId ?? null,
        creatorUserId: input.creatorUserId ?? null,
        endPersonId,
        userLimits: cap,
        timeZone: input.timeZone ?? null,
        split: !owner,
        conversationId: owner ? null : (context.conversationId ?? null),
      });
      if (!result.ok) {
        this.logger.info(
          `Credits: run on chatbot ${input.chatbotId} refused (${result.reason})`,
        );
        context.creditBlockReason = result.reason;
        context.endPersonId = endPersonId;
        if (result.reason === 'person_share' && endPersonId) {
          void ledger
            .noteShareUsedUp(input.chatbotId, endPersonId)
            .catch(() => undefined);
        }
        return blocked;
      }
      context.runId = runId;
      context.payerAccountId = result.accountId;
      context.endPersonId = endPersonId;
      if (!(await ledger.feedHealthy().catch(() => true))) {
        context.costUnrecorded = true;
      }
      this.lastPassed.set(graceKey, Date.now());
      return null;
    } catch (error) {
      const passed = this.lastPassed.get(graceKey);
      const inGrace =
        passed !== undefined && Date.now() - passed < CREDITS.DB_DOWN_GRACE_MS;
      this.logger.warn(
        `Credits check failed for chatbot ${input.chatbotId} (${inGrace ? 'within grace, answering' : 'failing closed'}): ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      if (!inGrace) context.creditBlockReason = 'ledger_unavailable';
      return inGrace ? null : blocked;
    }
  }

  /**
   * Background AI work for a builder (site reading, re-indexing): may it start? With credits on,
   * only while the paying account has a free balance and the feed records; otherwise the job is
   * PAUSED (kept in `credit_paused_jobs`, resumed by the ledger once credits exist), never failed.
   * With credits off, it may always start (CR4: credits are the only limit).
   */
  async backgroundGate(input: {
    kind: string;
    subjectId: string;
    creatorUserId: number | null | undefined;
    chatbotId?: string | null;
    draftId?: string | null;
    runKey: string;
    ownerRunKind: OwnerRunKind;
    payload: Record<string, unknown>;
  }): Promise<BackgroundGate> {
    // CR4: with credits switched off nothing limits spending (the plan limits are gone).
    if (!(await this.creditsOn().catch(() => true))) {
      return { ok: true, accountId: null };
    }
    const ledger = this.ledger!;
    let accountId: string | null = null;
    let reason: CreditBlockReason | null = null;
    try {
      accountId = await ledger.builderPayer({
        chatbotId: input.chatbotId,
        draftId: input.draftId,
        creatorUserId: input.creatorUserId,
      });
      if (!accountId) reason = 'no_payer';
      else if (await ledger.feedBlocksSpend()) reason = 'feed_off';
      else if (!((await ledger.freeBalanceOf(accountId)) > 0))
        reason = 'free_balance_empty';
    } catch {
      reason = 'ledger_unavailable';
    }
    if (!reason) return { ok: true, accountId };
    await ledger
      .pauseJob({
        kind: input.kind,
        subjectId: input.subjectId,
        accountId,
        ownerUserId: input.creatorUserId ?? null,
        reason,
        payload: input.payload,
      })
      .catch((error) =>
        this.logger.warn(
          `Could not pause ${input.kind} for ${input.subjectId}: ${error instanceof Error ? error.message : ''}`,
        ),
      );
    this.logger.info(
      `Credits: ${input.kind} for ${input.subjectId} paused (${reason})`,
    );
    return { ok: false, paused: true, reason };
  }

  /**
   * Assistant book (K7): may an owner-side lookup that costs a model call run now? A plain
   * yes or no, for work that has a free fallback (search falls back to exact words): nothing is
   * paused or counted. Credits off: yes. A ledger error: no (the fallback is free).
   */
  async ownerCanSpend(input: {
    chatbotId: string;
    creatorUserId: number | null | undefined;
  }): Promise<boolean> {
    if (!(await this.creditsOn().catch(() => true))) return true;
    try {
      const ledger = this.ledger!;
      const accountId = await ledger.builderPayer({
        chatbotId: input.chatbotId,
        draftId: null,
        creatorUserId: input.creatorUserId,
      });
      if (!accountId || (await ledger.feedBlocksSpend())) return false;
      return (await ledger.freeBalanceOf(accountId)) > 0;
    } catch {
      return false;
    }
  }

  /** Resume a paused background job kind once its builder has credits again (the ledger's sweep). */
  onResume(kind: string, handler: (job: PausedJob) => Promise<void>): void {
    this.ledger?.registerResumer(kind, handler);
  }

  /** A resume step for paused work kept outside the ledger's jobs (see `resumeAllPaused`). */
  onSweep(name: string, sweep: () => Promise<number>): void {
    this.ledger?.registerSweeper(name, sweep);
  }

  /**
   * Give a turn's reservation back at once: its reply needed no model (a keyword reply or a
   * refusal). Only a run this gate stamped a payer on holds anything.
   */
  async releaseTurn(context: UsageContext | undefined): Promise<void> {
    if (!this.ledger || !context?.runId || !context.payerAccountId) return;
    await this.ledger.release(context.runId);
  }

  /**
   * Owner-side work outside a chat (setup, site reading, checkups, change by chat, re-indexing):
   * reserved from the builder's free balance; throws 402 with the owner's message before any AI
   * call when it can't be. With credits off, nothing is limited (CR4).
   */
  async assertOwnerRun(
    creatorUserId: number | null | undefined,
    _runKey: string,
    kind: OwnerRunKind,
  ): Promise<void> {
    if (await this.creditsOn().catch(() => true)) {
      return this.assertOwnerCredits(creatorUserId, kind);
    }
  }

  /**
   * Stage 6: owner-side work is paid from the builder's free balance (R2). Refused with
   * `CREDITS_REQUIRED` before any AI call when there is none, no payer, or the feed is stopped.
   */
  private async assertOwnerCredits(
    creatorUserId: number | null | undefined,
    kind: OwnerRunKind,
  ): Promise<void> {
    let reason: CreditBlockReason | null = null;
    const graceKey = `owner:${creatorUserId ?? ''}`;
    try {
      const ledger = this.ledger!;
      const accountId = creatorUserId
        ? await ledger.accountFor(creatorUserId)
        : null;
      if (!accountId) reason = 'no_payer';
      else if (await ledger.feedBlocksSpend()) reason = 'feed_off';
      else {
        // FX2 M4: an owner-side run RESERVES its estimate from the free balance, like Try it,
        // on the request's own run id (so its usage settles against it), and is refused when the
        // reservation is. Before, any balance above $0 let it start, and repeated runs dipped
        // the balance as far below zero as they liked. Outside a request (a background job) the
        // balance check stays as it was.
        const context = usageContext.current();
        if (context) {
          context.runId = context.runId ?? randomUUID();
          const held = await ledger.reserve({
            runId: context.runId,
            funding: 'free',
            estimateMicros: runEstimateMicros(kind as UsageKind),
            chatbotId: context.chatbotId ?? null,
            draftId: context.draftId ?? null,
            creatorUserId: creatorUserId ?? null,
            endPersonId: null,
            userLimits: null,
            timeZone: null,
          });
          if (!held.ok) reason = held.reason as CreditBlockReason;
          else context.payerAccountId = held.accountId;
        } else if (!((await ledger.freeBalanceOf(accountId)) > 0)) {
          reason = 'free_balance_empty';
        }
      }
      if (!reason) this.lastPassed.set(graceKey, Date.now());
    } catch {
      const passed = this.lastPassed.get(graceKey);
      if (
        passed !== undefined &&
        Date.now() - passed < CREDITS.DB_DOWN_GRACE_MS
      )
        return;
      reason = 'ledger_unavailable';
    }
    if (!reason) return;
    this.logger.info(
      `Credits: owner ${kind} refused for user ${creatorUserId} (${reason})`,
    );
    throw new HttpException(
      {
        errorCode: 'credits_required',
        reason,
        // FX17 F4: one "why blocked" for every owner screen; never "out of credits" for a limit.
        why: whyBlocked(reason),
        message: WHY_BLOCKED_TEXT[whyBlocked(reason)],
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}

/** Who a usage context's message is from. */
export function audienceOf(context: UsageContext): Audience {
  if (context.audience) return context.audience;
  return context.channel === UsageChannel.OWNER ? 'owner' : 'customer';
}
