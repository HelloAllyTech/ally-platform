import type { DraftPart } from '../pieces/agent-written.rules';
import { readDraftParts } from '../pieces/piece-state.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import { LoggerService } from 'src/logger/logger.service';
import { CAPTURE_STORE, type CaptureStorePort } from '../capture/capture.store';
import {
  OPPORTUNITY_HOOK,
  type OpportunityHook,
  type OpportunityOutcome,
} from '../opportunities/opportunity-generator';
import { PrdDocumentService } from '../prd-document/prd-document.service';
import { PIECE_STORE, type PieceStorePort } from '../pieces/pieces.store';
import {
  CHAT_SUGGESTER,
  type ChatSuggesterPort,
} from '../opportunity-chat/opportunity-chat.writer';
import { OPPORTUNITY_CHAT_LIMITS } from '../opportunity-chat/opportunity-chat.rules';
import { PASS_LIMITS } from '../needs-you/needs-you.constants';
import { byStrength, putOff } from '../ranking/ranking.rules';
import {
  HubIdeaPageService,
  type IdeaPageEdit,
  type TurnedDown,
} from '../shelf/idea-page.service';
import { LEFT_SHELF, SHELF } from '../shelf/shelf.constants';
import { HubRankingService } from '../ranking/ranking.service';
import {
  OWNER_DECISION_LIMITS,
  OWNER_REJECT_REASONS,
} from './owner-decisions.constants';
import {
  GENERATED_DRAFT_DECISIONS,
  type GeneratedDraftDecisionPort,
  type OwnerDecisionHook,
} from './owner-decisions.hook';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionListRow,
  type OwnerDecisionStorePort,
  type RejectionFeedbackRow,
} from './owner-decisions.store';

const NOT_FOUND = "We couldn't find that.";
const OFF = 'The Product Hub is not on for you.';

/** The last word on it, when that was a no. */
const turnedDown = (
  r: OwnerDecisionListRow | null | undefined,
): TurnedDown | null =>
  r?.status === 'rejected' && r.decidedAt
    ? { at: r.decidedAt, feedback: r.feedback ?? null }
    : null;

const placed = (r: OwnerDecisionListRow) => ({
  rank: r.rank ?? null,
  notNowAt: r.notNowAt ?? null,
  supportedAt: r.supportedAt ?? null,
  submittedAt: r.submittedAt,
});

/**
 * 12-15 (plan.md HP11): a manual Opportunity ends in the product owner's decision.
 * - When an idea's interview is settled (every needed piece locked, no Opportunity yet), it is
 *   sent to the product owners by itself, the first time. After a rejection the creator reopens,
 *   refines and sends it again (a new round).
 * - Any listed product owner who holds PRODUCT_HUB may decide; the first decision settles it, under
 *   the idea's lock, in the same transaction that makes the Opportunity or closes the idea.
 * - Accept needs a person (they lead it, Accepted for building, a card in their Decisions) or
 *   Builder (the decider leads it; the page then opens Send to Builder). Reject needs feedback,
 *   kept for the weekly agent; the idea is Closed.
 * - A row is `manual` (a person's idea) or `agent` (a draft the weekly generator wrote, which
 *   registers GENERATED_DRAFT_DECISIONS). Accept and Reject assume no creator on an `agent` row:
 *   nobody is told, nothing reopens, and the generator's port writes the Opportunity.
 * Every rule here is code (rule 3); nobody without PRODUCT_HUB is told anything (rule 9).
 */
@Injectable()
export class OwnerDecisionsService implements OwnerDecisionHook {
  private readonly logger = LoggerService.getInstance(
    OwnerDecisionsService.name,
  );

  /** In flight, so a test (or shutdown) can wait for them. */
  readonly running = new Set<Promise<void>>();

  constructor(
    @Inject(OWNER_DECISION_STORE)
    private readonly store: OwnerDecisionStorePort,
    @Inject(PIECE_STORE) private readonly pieces: PieceStorePort,
    @Inject(OPPORTUNITY_HOOK) private readonly generator: OpportunityHook,
    @Inject(CAPTURE_STORE) private readonly captures: CaptureStorePort,
    private readonly prd: PrdDocumentService,
    private readonly toggles: FeatureToggleService,
    private readonly access: ProductHubAccessService,
    @Optional()
    @Inject(CHAT_SUGGESTER)
    private readonly suggester?: ChatSuggesterPort,
    @Optional()
    @Inject(GENERATED_DRAFT_DECISIONS)
    private readonly generated?: GeneratedDraftDecisionPort,
    /** 12-28: judges what still waits again after each decision (absent in older specs). */
    @Optional() private readonly ranking?: HubRankingService,
    /** 12-29: a person's PRD passes the checks before it is sent (absent in older specs). */
    @Optional() private readonly pages?: HubIdeaPageService,
  ) {}

  // ── Sending ─────────────────────────────────────────────────────────────────

  /** After a piece write commits: a settled idea never sent before goes to the product owners. */
  afterPieceWrite(ideaId: string): void {
    const run = this.autoSubmit(ideaId)
      .then(() => undefined)
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_OWNER_DECISION] auto-send failed idea=${ideaId}: ${(e as Error)?.message}`,
        ),
      );
    this.running.add(run);
    void run.finally(() => this.running.delete(run));
  }

  /**
   * The automatic send, by code: never sent, or its last round was withdrawn (closed while it
   * waited, then reopened). Null when not settled, already with the owners or decided, or its
   * owner lacks the Hub.
   */
  async autoSubmit(ideaId: string) {
    const idea = await this.captures.find(ideaId);
    if (!idea || idea.state !== 'in_interview') return null;
    if (!(await this.hasHub(idea.ownerUserId))) return null;
    // 12-29: with a metric to bet on, its writer reads the checks and submits it themselves.
    if (await this.pages?.on()) return null;
    if (!(await this.settled(ideaId))) return null;
    // 12-22: the agent wrote part of it, so its creator reads it and sends it themselves.
    if ((await this.parts(ideaId)).length) return null;
    const row = await this.store.submit(ideaId, idea.ownerUserId, {
      firstOnly: true,
    });
    if (row)
      this.logger.info(
        `[PRODUCT_HUB_OWNER_DECISION] sent idea=${ideaId} round=${row.round} decision=${row.id}`,
      );
    return row;
  }

  /**
   * The creator sends it: the first time when the agent wrote part of it (12-22), and again after a
   * rejection, once the reopened interview is settled.
   */
  async sendAgain(userId: number, ideaId: string) {
    await this.assertHub(userId);
    const idea = await this.captures.find(ideaId);
    if (!idea) throw new NotFoundException(NOT_FOUND);
    if (idea.ownerUserId !== userId)
      throw new ForbiddenException('Only the person who wrote it can send it.');
    if (idea.state !== 'in_interview')
      throw new ConflictException(
        idea.state === 'closed'
          ? 'Reopen it first.'
          : 'It is not being interviewed, so there is nothing to send.',
      );
    const rows = await this.store.forIdea(ideaId);
    if (rows.some((r) => r.status === 'waiting'))
      return this.forIdea(userId, ideaId);
    if (!(await this.settled(ideaId)))
      throw new ConflictException(
        'Some of it is still being settled. Send it once every section is settled.',
      );
    const pageId = (await this.pages?.on())
      ? await this.pages!.toSend(ideaId, turnedDown(rows[0]))
      : undefined;
    const sent = await this.store.submit(ideaId, userId, {
      firstOnly: false,
      pageId,
    });
    if (!sent && pageId)
      throw new ConflictException(
        'It changed since it was checked. Look again, then submit it.',
      );
    this.logger.info(`[PRODUCT_HUB_OWNER_DECISION] sent again idea=${ideaId}`);
    return this.forIdea(userId, ideaId);
  }

  /** 12-29: its writer changes the one page and has it checked again; with no edit it is written anew. */
  async checkPage(userId: number, ideaId: string, edit: IdeaPageEdit | null) {
    await this.assertHub(userId);
    const idea = await this.captures.find(ideaId);
    if (!idea) throw new NotFoundException(NOT_FOUND);
    if (idea.ownerUserId !== userId)
      throw new ForbiddenException(
        'Only the person who wrote it can change it.',
      );
    if (
      !this.pages ||
      idea.state !== 'in_interview' ||
      !(await this.settled(ideaId))
    )
      throw new ConflictException('There is no page to check yet.');
    const [latest] = await this.store.forIdea(ideaId);
    await this.pages.change(userId, ideaId, turnedDown(latest), edit);
    return this.forIdea(userId, ideaId);
  }

  /** After a rejection, Reopen picks the interview up where it was (not back to Not started). */
  async resumeAfterReject(userId: number, ideaId: string): Promise<boolean> {
    const idea = await this.captures.find(ideaId);
    if (!idea || idea.ownerUserId !== userId || idea.state !== 'not_started')
      return false;
    const [latest] = await this.store.forIdea(ideaId);
    if (latest?.status !== 'rejected') return false;
    await this.captures.update(ideaId, { state: 'in_interview' }, userId);
    return true;
  }

  /** The latest decision sent it back and none waits: its creator may send it again. */
  async readyToSendAgain(ideaId: string): Promise<boolean> {
    const [latest] = await this.store.forIdea(ideaId);
    return latest?.status === 'rejected';
  }

  /** The creator closed the idea while it waited: it leaves the owners' Decisions. */
  async withdraw(ideaId: string) {
    const n = await this.store.withdrawWaiting(ideaId);
    if (n)
      this.logger.info(`[PRODUCT_HUB_OWNER_DECISION] withdrawn idea=${ideaId}`);
  }

  // ── Reads ───────────────────────────────────────────────────────────────────

  /** The decision state the creator's chat shows (and an owner's page). */
  async forIdea(userId: number, ideaId: string) {
    await this.assertHub(userId);
    const idea = await this.captures.find(ideaId);
    if (!idea) throw new NotFoundException(NOT_FOUND);
    const owners = await this.owners();
    const isOwner = owners.includes(userId);
    if (idea.ownerUserId !== userId && !isOwner)
      throw new NotFoundException(NOT_FOUND);
    let rows = await this.store.forIdea(ideaId);
    const settled =
      idea.state === 'in_interview' ? await this.settled(ideaId) : false;
    // A settled idea whose automatic send never landed (it settled by a path that skips the
    // piece hook): the creator's read sends it, so the chat never says "sending" for ever.
    if (
      settled &&
      idea.ownerUserId === userId &&
      (!rows[0] || rows[0].status === 'withdrawn') &&
      (await this.autoSubmit(ideaId))
    )
      rows = await this.store.forIdea(ideaId);
    const latest = rows[0] ?? null;
    const mine = idea.ownerUserId === userId;
    const checked = !!(await this.pages?.on());
    // 12-29: the one page and its checks, for its writer, until it is with the product owner.
    const page =
      checked && mine && settled && latest?.status !== 'waiting'
        ? await this.pages!.forWriter(ideaId, turnedDown(latest))
        : null;
    const ready = !checked || !!page?.passed;
    const parts = await this.parts(ideaId);
    const names = await this.store.names(owners);
    return {
      ideaId,
      latest: latest ? this.view(latest, userId) : null,
      rounds: rows.map((r) => this.view(r, userId)),
      /** After a rejection and a reopen, once settled again: the creator sends it again. */
      canSendAgain:
        mine &&
        idea.state === 'in_interview' &&
        settled &&
        ready &&
        latest?.status === 'rejected',
      /** 12-22: the agent wrote part of it and it was never sent: its creator reads and sends it. */
      canSend:
        mine &&
        idea.state === 'in_interview' &&
        settled &&
        (checked ? ready : parts.length > 0) &&
        (!latest || latest.status === 'withdrawn'),
      /** Every part with who wrote it, conflicts and open questions first (empty: none). */
      parts,
      page,
      owners: owners.map((id) => ({ userId: id, name: names.get(id) ?? null })),
    };
  }

  /** My Decisions: what waits on me as a product owner, and work assigned to me not opened yet. */
  async decisionsFor(userId: number) {
    if (!(await this.hasHub(userId))) return { owner: [], assigned: [] };
    const owners = await this.owners();
    const owner = owners.includes(userId)
      ? await this.store.waiting(OWNER_DECISION_LIMITS.LIST_MAX)
      : [];
    const assigned = await this.store.assignedTo(
      userId,
      OWNER_DECISION_LIMITS.LIST_MAX,
    );
    const earlier = new Map<string, OwnerDecisionListRow | undefined>();
    for (const r of owner.filter((x) => x.ideaId && x.round > 1)) {
      const rows = await this.store.forIdea(r.ideaId!);
      earlier.set(
        r.id,
        rows.find((x) => x.status === 'rejected' && x.round < r.round),
      );
    }
    return {
      // Chunk 13g: `agent` rows (a draft the Hub agent wrote) join, with no creator.
      owner: owner
        .filter(
          (r) =>
            (r.origin === 'manual' && r.ideaState === 'in_interview') ||
            (r.origin === 'agent' && !!r.generatedDraftId),
        )
        // 12-28 (owner): the strongest first, what was put off last.
        .map((r) => ({ r, p: placed(r) }))
        .sort((a, b) => byStrength(a.p, b.p))
        .map(({ r, p }) => ({
          id: r.id,
          origin: r.origin,
          ideaId: r.ideaId,
          generatedDraftId: r.generatedDraftId,
          title: r.title,
          // 12-22: what the draft is about, for its Decisions card.
          summary:
            (r.origin === 'agent' ? r.draftSummary : r.ideaWords) ?? null,
          round: r.round,
          since: r.submittedAt,
          from:
            r.origin === 'agent'
              ? null
              : { userId: r.ownerUserId, name: r.ownerName },
          earlierFeedback: earlier.get(r.id)?.feedback ?? null,
          notNow: putOff(p),
          why: r.rank
            ? {
                people: r.rank.people,
                sources: r.rank.sources,
                lane: r.rank.lane,
                like: r.rank.like,
                newNotes: Number(r.newNotes ?? 0),
              }
            : null,
        })),
      assigned: assigned.map((r) => ({
        id: r.id,
        origin: r.origin,
        ideaId: r.ideaId,
        title: r.title,
        code: r.code,
        since: r.decidedAt,
        by: { userId: r.decidedBy, name: r.decidedByName },
      })),
    };
  }

  /** 12-24: what I accepted or rejected, newest first, for Decisions' "Decided" list. */
  async decidedFor(userId: number) {
    await this.assertHub(userId);
    const rows = await this.store.decidedBy(
      userId,
      OWNER_DECISION_LIMITS.LIST_MAX,
    );
    return rows.map((r) => ({ ...this.view(r, userId), title: r.title }));
  }

  async countFor(userId: number) {
    const d = await this.decisionsFor(userId);
    return { owner: d.owner.length, assigned: d.assigned.length };
  }

  /** One decision, for the product owner's page. */
  async detail(userId: number, id: string) {
    await this.assertHub(userId);
    const row = await this.store.one(id);
    if (!row) throw new NotFoundException(NOT_FOUND);
    const isOwner = (await this.owners()).includes(userId);
    if (!isOwner && row.ownerUserId !== userId)
      throw new NotFoundException(NOT_FOUND);
    if (!row.ideaId)
      // An `agent` row: no creator, no rounds. The generator's page shows its draft.
      return {
        ...this.view(row, userId),
        origin: row.origin,
        generatedDraftId: row.generatedDraftId,
        ideaId: null,
        title: row.title,
        from: null,
        canDecide: isOwner && row.status === 'waiting',
        earlier: [],
      };
    const idea = await this.forIdea(userId, row.ideaId);
    return {
      ...this.view(row, userId),
      origin: row.origin,
      generatedDraftId: null,
      ideaId: row.ideaId,
      title: row.title,
      from: { userId: row.ownerUserId, name: row.ownerName },
      canDecide: isOwner && row.status === 'waiting',
      earlier: idea.rounds.filter((r) => r.round < row.round),
      parts: idea.parts,
      /** 12-29: the one page it was sent with (null: sent before there was a metric). */
      page: row.ideaPageId ? await this.sentPage(row.ideaPageId) : null,
    };
  }

  /** The draft PRD of an idea: its creator, or a product owner once it was sent to them. */
  async draft(userId: number, ideaId: string, version: number | null) {
    // Read-only on the page: a change to the draft is asked for in words (askChange).
    await this.mayChangeDraft(userId, ideaId);
    return this.prd.readIdea(userId, ideaId, version, false);
  }

  // ── Deciding ────────────────────────────────────────────────────────────────

  async accept(
    userId: number,
    id: string,
    body: {
      assignee?: unknown;
      assigneeUserId?: unknown;
      keep?: number[];
      version?: string;
    },
  ) {
    await this.assertHub(userId);
    await this.assertOwner(userId);
    const row = await this.store.one(id);
    if (!row) throw new NotFoundException(NOT_FOUND);
    const assignee =
      body.assignee === 'builder'
        ? 'builder'
        : body.assignee === 'person'
          ? 'person'
          : null;
    if (!assignee)
      throw new BadRequestException(
        'Choose who builds it: a person or Builder.',
      );
    let assigneeUserId: number | null = null;
    if (assignee === 'person') {
      assigneeUserId = Number(body.assigneeUserId);
      if (!Number.isInteger(assigneeUserId) || assigneeUserId <= 0)
        throw new BadRequestException('Choose the person who builds it.');
      if (!(await this.access.isEligiblePerson(assigneeUserId)))
        throw new BadRequestException(
          "That person can't lead it. Choose someone from the list.",
        );
    }
    const leaderUserId = assigneeUserId ?? userId;
    if (row.origin === 'agent')
      return this.acceptGenerated(row, userId, assignee, assigneeUserId, {
        keep: body.keep,
        version: body.version,
      });
    const ideaId = row.ideaId!;
    const decided = await this.store.decide(
      id,
      ideaId,
      { status: 'accepted', decidedBy: userId, assignee, assigneeUserId },
      async (tx, m) => {
        const outcome = (await this.generator.afterWrite(tx, {
          acceptedBy: userId,
          assign: { leaderUserId },
        })) as OpportunityOutcome | null;
        if (!outcome)
          throw new ConflictException(
            'Part of it was reopened since it was sent, so it is not ready to accept. It comes back once it settles.',
          );
        await this.store.setOpportunity(m, id, outcome.opportunityId);
        if (
          assigneeUserId &&
          assigneeUserId !== userId &&
          (await this.hasHub(assigneeUserId))
        ) {
          await tx.opportunity().notify({
            userId: assigneeUserId,
            kind: 'leading',
            ideaId,
            questionId: null,
            actorUserId: userId,
            opportunityId: outcome.opportunityId,
            text: `${outcome.code} "${row.title}" is yours to build. It is in Approved on the Roadmap.`.slice(
              0,
              PASS_LIMITS.TEXT_MAX,
            ),
          });
        }
        return outcome;
      },
    );
    if (!decided) throw await this.alreadyDecided(id);
    if (row.ideaPageId)
      await this.pages?.keepBet(ideaId, row.ideaPageId, userId);
    this.ranking?.soon();
    this.generated?.placeFree?.();
    this.logger.info(
      `[PRODUCT_HUB_OWNER_DECISION] accepted decision=${id} idea=${ideaId} by=${userId} assignee=${assignee}${assigneeUserId ? `:${assigneeUserId}` : ''} code=${decided.out.code}`,
    );
    return {
      code: decided.out.code,
      opportunityId: decided.out.opportunityId,
      assignee,
    };
  }

  async reject(
    userId: number,
    id: string,
    body: { reason?: unknown; feedback?: unknown },
  ) {
    await this.assertHub(userId);
    await this.assertOwner(userId);
    const said = typeof body.feedback === 'string' ? body.feedback.trim() : '';
    // Without a reason it is words alone, as before 12-28.
    const reason =
      body.reason === undefined || body.reason === null
        ? null
        : OWNER_REJECT_REASONS.find((r) => r.key === body.reason);
    if (reason === undefined) throw new BadRequestException('Choose a reason.');
    if (
      (!reason || reason.key === 'other') &&
      said.length < OWNER_DECISION_LIMITS.FEEDBACK_MIN
    )
      throw new BadRequestException(
        'Say why, so they know what to change. The Hub agent learns from it too.',
      );
    if (said.length > OWNER_DECISION_LIMITS.FEEDBACK_MAX)
      throw new BadRequestException(
        `Keep it under ${OWNER_DECISION_LIMITS.FEEDBACK_MAX} characters.`,
      );
    // Kept as words, so everything that reads feedback (its writer, the agent) reads the reason.
    const feedback =
      !reason || reason.key === 'other'
        ? said
        : [`${reason.label}.`, said].filter(Boolean).join(' ');
    const row = await this.store.one(id);
    if (!row) throw new NotFoundException(NOT_FOUND);
    if (row.origin === 'agent')
      return this.rejectGenerated(row, userId, feedback, reason?.key ?? null);
    const ideaId = row.ideaId!;
    const creator = row.ownerUserId;
    const decided = await this.store.decide(
      id,
      ideaId,
      {
        status: 'rejected',
        decidedBy: userId,
        feedback,
        reason: reason?.key ?? null,
      },
      async (tx) => {
        const otx = tx.opportunity();
        await otx.setIdeaState('closed');
        await otx.withdrawOutCards();
        if (creator && creator !== userId && (await this.hasHub(creator))) {
          const name =
            (await this.store.names([userId])).get(userId) ??
            'The product owner';
          await otx.notify({
            userId: creator,
            kind: 'set_aside',
            ideaId,
            questionId: null,
            actorUserId: userId,
            text: `${name} didn't take "${row.title}" on: ${feedback}`.slice(
              0,
              PASS_LIMITS.TEXT_MAX,
            ),
          });
        }
        return true;
      },
    );
    if (!decided) throw await this.alreadyDecided(id);
    this.ranking?.soon();
    this.generated?.placeFree?.();
    this.logger.info(
      `[PRODUCT_HUB_OWNER_DECISION] rejected decision=${id} idea=${ideaId} by=${userId}`,
    );
    return { status: 'rejected' as const };
  }

  /**
   * 12-29 (owner): send a Hub agent's PRD back with a comment. It leaves the shelf, is written again
   * next, and comes back once it passes the checks. Not a rejection: nothing learns "no" from it.
   */
  async sendBack(userId: number, id: string, commentIn: unknown) {
    await this.assertHub(userId);
    await this.assertOwner(userId);
    const comment = typeof commentIn === 'string' ? commentIn.trim() : '';
    if (comment.length < SHELF.COMMENT_MIN)
      throw new BadRequestException('Say what to change.');
    if (comment.length > SHELF.COMMENT_MAX)
      throw new BadRequestException(
        `Keep it under ${SHELF.COMMENT_MAX} characters.`,
      );
    const row = await this.store.one(id);
    if (!row) throw new NotFoundException(NOT_FOUND);
    const port = this.generated;
    if (row.origin !== 'agent' || !port?.sendBack)
      throw new ConflictException(
        "Only a PRD the Hub agent wrote can be written again. Turn a person's down and say what to change.",
      );
    const draftId = row.generatedDraftId!;
    const decided = await this.store.decideGenerated(
      row.id,
      draftId,
      {
        status: 'withdrawn',
        decidedBy: userId,
        feedback: comment,
        reason: LEFT_SHELF.SENT_BACK,
      },
      (m) =>
        port.sendBack!(m, {
          generatedDraftId: draftId,
          decidedBy: userId,
          comment,
        }),
    );
    if (!decided) throw await this.alreadyDecided(row.id);
    port.placeFree?.();
    this.logger.info(
      `[PRODUCT_HUB_OWNER_DECISION] sent back decision=${row.id} draft=${draftId} by=${userId}`,
    );
    return { status: 'sent_back' as const };
  }

  /** 12-28 (owner): "Not now" moves it to the back; it comes up again when something new backs it. */
  async notNow(userId: number, id: string, on: boolean) {
    await this.assertHub(userId);
    await this.assertOwner(userId);
    if (!(await this.store.setNotNow(id, userId, on)))
      throw await this.alreadyDecided(id);
    this.logger.info(
      `[PRODUCT_HUB_OWNER_DECISION] ${on ? 'put off' : 'brought back'} decision=${id} by=${userId}`,
    );
    return { notNow: on };
  }

  /** Accept on an `agent` row: the generator writes the Opportunity; there is no creator. */
  private async acceptGenerated(
    row: OwnerDecisionListRow,
    userId: number,
    assignee: 'person' | 'builder',
    assigneeUserId: number | null,
    read: { keep?: number[]; version?: string } = {},
  ) {
    const port = this.needGenerated();
    const draftId = row.generatedDraftId!;
    const decided = await this.store.decideGenerated(
      row.id,
      draftId,
      { status: 'accepted', decidedBy: userId, assignee, assigneeUserId },
      async (m) => {
        const out = await port.accept(m, {
          decisionId: row.id,
          generatedDraftId: draftId,
          decidedBy: userId,
          leaderUserId: assigneeUserId ?? userId,
          ...(read.keep ? { keep: read.keep } : {}),
          ...(read.version ? { version: read.version } : {}),
        });
        await this.store.setOpportunity(m, row.id, out.opportunityId);
        return out;
      },
    );
    if (!decided) throw await this.alreadyDecided(row.id);
    this.ranking?.soon();
    this.generated?.placeFree?.();
    port.afterAccept?.(decided.out);
    this.logger.info(
      `[PRODUCT_HUB_OWNER_DECISION] accepted decision=${row.id} draft=${draftId} by=${userId} assignee=${assignee}${assigneeUserId ? `:${assigneeUserId}` : ''} code=${decided.out.code}`,
    );
    return {
      code: decided.out.code,
      opportunityId: decided.out.opportunityId,
      assignee,
    };
  }

  /** Reject on an `agent` row: the draft is closed for good; nobody is told, nothing reopens. */
  private async rejectGenerated(
    row: OwnerDecisionListRow,
    userId: number,
    feedback: string,
    reason: string | null,
  ) {
    const port = this.needGenerated();
    const draftId = row.generatedDraftId!;
    const decided = await this.store.decideGenerated(
      row.id,
      draftId,
      { status: 'rejected', decidedBy: userId, feedback, reason },
      (m) =>
        port.reject(m, {
          decisionId: row.id,
          generatedDraftId: draftId,
          decidedBy: userId,
          feedback,
        }),
    );
    if (!decided) throw await this.alreadyDecided(row.id);
    this.ranking?.soon();
    this.generated?.placeFree?.();
    this.logger.info(
      `[PRODUCT_HUB_OWNER_DECISION] rejected decision=${row.id} draft=${draftId} by=${userId}`,
    );
    return { status: 'rejected' as const };
  }

  private needGenerated(): GeneratedDraftDecisionPort {
    if (!this.generated)
      throw new ConflictException(
        'PRDs written by the Hub agent cannot be decided yet.',
      );
    return this.generated;
  }

  /**
   * Rejection feedback decided after `since`, both origins, oldest first: the weekly generator's
   * packer reads it (no user; the caller checks the Hub is on). Page with the last `decidedAt`.
   */
  async rejectionFeedbackSince(
    since: Date,
    limit: number = OWNER_DECISION_LIMITS.FEEDBACK_PAGE_MAX,
  ): Promise<RejectionFeedbackRow[]> {
    return this.store.rejectionFeedbackSince(
      since,
      Math.min(
        Math.max(1, Math.floor(limit)),
        OWNER_DECISION_LIMITS.FEEDBACK_PAGE_MAX,
      ),
    );
  }

  /** The assigned person opened it: their Decisions card goes. */
  async seen(userId: number, id: string) {
    await this.assertHub(userId);
    await this.store.markSeen(id, userId);
    return { ok: true };
  }

  // ── Asking for a change in words ────────────────────────────────────────────

  async changes(userId: number, ideaId: string) {
    await this.mayChangeDraft(userId, ideaId);
    await this.store.reapChanges(
      ideaId,
      new Date(Date.now() - OPPORTUNITY_CHAT_LIMITS.STALE_WORKING_MS),
    );
    const rows = await this.store.changes(
      ideaId,
      OPPORTUNITY_CHAT_LIMITS.LIST_MAX,
    );
    return {
      changes: rows.reverse().map((r) => ({
        id: r.id,
        body: r.body,
        by: { userId: r.userId, name: r.userName },
        mine: r.userId === userId,
        at: r.createdAt,
        status: r.status,
        reply: r.reply,
        heading: r.heading,
      })),
    };
  }

  /**
   * The creator (or a deciding product owner) asks for a change in their own words: one model call
   * picks the section and its new Markdown, and the draft takes it at once as their edit.
   */
  async askChange(userId: number, ideaId: string, bodyIn: unknown) {
    const may = await this.mayChangeDraft(userId, ideaId);
    if (!may.canEdit)
      throw new ForbiddenException(
        'Only its creator or a product owner can change it.',
      );
    const text = typeof bodyIn === 'string' ? bodyIn.trim() : '';
    if (!text) throw new BadRequestException('Write something first.');
    if (text.length > OPPORTUNITY_CHAT_LIMITS.BODY_MAX)
      throw new BadRequestException(
        `Keep it to ${OPPORTUNITY_CHAT_LIMITS.BODY_MAX} characters.`,
      );
    const id = await this.store.insertChange({ ideaId, userId, body: text });
    const run = this.change(id, userId, ideaId, text).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_OWNER_DECISION] change ${id}: ${(e as Error)?.message}`,
      ),
    );
    this.running.add(run);
    void run.finally(() => this.running.delete(run));
    return { id };
  }

  private async change(
    id: string,
    userId: number,
    ideaId: string,
    text: string,
  ) {
    const doc = await this.prd.ideaSections(ideaId);
    if (!doc || doc.version == null || !doc.sections.length) {
      await this.store.finishChange(id, {
        status: 'unchanged',
        reply: 'The PRD is still being written. Ask again once it shows.',
      });
      return;
    }
    const s = this.suggester
      ? await this.suggester
          .suggest({
            ideaId,
            title: doc.title,
            sections: doc.sections,
            message: text,
          })
          .catch(() => null)
      : null;
    if (!s) {
      await this.store.finishChange(id, {
        status: 'unchanged',
        reply:
          "I couldn't tell which part of the PRD to change. Say which section, and how.",
      });
      return;
    }
    const version = await this.prd.editIdeaFromChat({
      ideaId,
      userId,
      key: s.section,
      markdown: s.markdown,
      baseVersion: doc.version,
      summary: text.slice(0, 200),
    });
    const heading =
      doc.sections.find((x) => x.key === s.section)?.heading ?? s.section;
    await this.store.finishChange(id, {
      status: version ? 'applied' : 'failed',
      // Applied at once: the chat says "Updated <section>." The suggester's own reply is written
      // for a suggestion a person still accepts ("here's the edit I'd make"), so it is not shown.
      reply: version ? null : 'The PRD changed while I worked. Ask again.',
      section: s.section,
      heading,
      version,
    });
  }

  private async sentPage(id: string) {
    const p = await this.pages?.one(id);
    return p?.onePage
      ? { onePage: p.onePage, miniPrd: p.miniPrd, checks: p.checks }
      : null;
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  /** Settings' product owners who hold the Hub, in Settings' order. */
  async owners(): Promise<number[]> {
    const ids = await this.store.ownerIds();
    const out: number[] = [];
    for (const id of ids) if (await this.hasHub(id)) out.push(id);
    return out;
  }

  private async mayChangeDraft(userId: number, ideaId: string) {
    await this.assertHub(userId);
    const idea = await this.captures.find(ideaId);
    if (!idea) throw new NotFoundException(NOT_FOUND);
    if (idea.ownerUserId === userId)
      return { canEdit: idea.state === 'in_interview' };
    const owners = await this.owners();
    if (owners.includes(userId)) {
      const rows = await this.store.forIdea(ideaId);
      if (rows.length)
        return {
          canEdit:
            idea.state === 'in_interview' &&
            rows.some((r) => r.status === 'waiting'),
        };
    }
    throw new NotFoundException(NOT_FOUND);
  }

  private async settled(ideaId: string): Promise<boolean> {
    const hook = this.generator;
    if (!hook.pending) return false;
    return this.pieces
      .read(ideaId, (tx) => hook.pending!(tx))
      .catch(() => false);
  }

  private async parts(ideaId: string): Promise<DraftPart[]> {
    // A failed read fails the call: a draft never sends itself because its parts couldn't be read.
    return this.pieces.read(ideaId, readDraftParts);
  }

  private view(r: OwnerDecisionListRow, viewerId: number) {
    return {
      id: r.id,
      round: r.round,
      status: r.status,
      submittedAt: r.submittedAt,
      decidedAt: r.decidedAt,
      decidedBy: r.decidedBy
        ? {
            userId: r.decidedBy,
            name: r.decidedBy === viewerId ? 'You' : r.decidedByName,
          }
        : null,
      assignee: r.assignee,
      assigneeUser: r.assigneeUserId
        ? {
            userId: r.assigneeUserId,
            name: r.assigneeUserId === viewerId ? 'You' : r.assigneeName,
          }
        : null,
      feedback: r.feedback,
      code: r.code,
    };
  }

  private async alreadyDecided(id: string) {
    const now = await this.store.one(id);
    if (!now) return new NotFoundException(NOT_FOUND);
    const who = now.decidedByName ?? 'Another product owner';
    return new ConflictException(
      now.status === 'accepted'
        ? `${who} already accepted it.`
        : now.status === 'rejected'
          ? `${who} already sent it back.`
          : now.origin !== 'agent'
            ? 'It was withdrawn by its creator.'
            : now.reason === LEFT_SHELF.SENT_BACK ||
                now.reason === LEFT_SHELF.RECHECK
              ? 'It was sent back to be written again.'
              : 'It was withdrawn.',
    );
  }

  private async assertOwner(userId: number) {
    if (!(await this.owners()).includes(userId))
      throw new ForbiddenException('Only a product owner can decide this.');
  }

  private hasHub(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  private async assertHub(userId: number) {
    if (!(await this.hasHub(userId))) throw new ForbiddenException(OFF);
  }
}
