import { planAuthorId } from 'src/product-planning/util/plan-author.util';
import {
  ForbiddenException,
  Injectable,
  Optional,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  PlanEventKind,
  RoadmapNotificationKind,
} from 'src/product-planning/enum/product-planning.enum';
import { PlanEventService } from 'src/product-planning/service/plan-event.service';
import { PlanSettingsService } from 'src/product-planning/service/plan-settings.service';
import { RoadmapInboxService } from 'src/product-planning/service/roadmap-inbox.service';
import { RoadmapIdeaNoticeService } from 'src/product-planning/service/roadmap-idea-notice.service';
import { RoadmapNotificationService } from 'src/product-roadmap/service/roadmap-notification.service';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';
import {
  roleAtLeast,
  RoadmapRole,
} from 'src/product-planning/util/roadmap-role.util';
import type { BuilderMessage } from '../entity/builder-message.entity';
import {
  BuilderMessageRole,
  BuilderSessionKind,
  BuilderSessionVisibility,
} from '../enum/builder.enum';
import { BuilderMessageRepository } from '../repository/builder-message.repository';
import { BuilderDecisionService } from './builder-decision.service';
import {
  PlanPost,
  PlanPostAuthor,
  PlanPostMeta,
  planPostsOf,
  PlanQuestionState,
  questionsOf,
  questionStates,
} from '../util/plan-conversation.util';

const UNIQUE_VIOLATION = '23505';
const TEXT_MAX = 4000;

/** A plan session and the idea it belongs to, as the rules read them. */
interface PlanFacts {
  id: string;
  createdBy: number;
  /** Who wrote the idea; null for a PM Agent or Debrief idea (`planAuthorId`). */
  authorId: number | null;
  leadUserId: number | null;
  itemId: string | null;
  code: string | null;
  /** Declined, closed or archived: read-only for everyone (§4.7). */
  readOnly: boolean;
  /** Who holds the plan interview (the claim, or the starter on older plans); null if free. */
  holderId?: number | null;
  /** Planning has started and the plan is not closed: the agent may take a turn (US-26). */
  planning?: boolean;
}

/**
 * What the transcript shows as the answerer's words when an answer starts the agent's next turn
 * (US-26). The answers themselves reach the agent through the turn's batch.
 */
export const ANSWERS_TURN_MESSAGE =
  'New answers are in. Carry on with the plan using them.';

/**
 * US-26: whether an answer starts the agent's next turn. The holder answering always does;
 * anyone else's does once every question from the agent's latest turn has an answer and none
 * of them waits on a choice between answers that differ. Pure.
 */
export function answerStartsTurn(input: {
  answererId: number;
  holderId: number | null | undefined;
  planning: boolean;
  latestQuestionIds: string[];
  states: Pick<
    PlanQuestionState,
    'questionId' | 'answers' | 'conflict' | 'chosenPostId'
  >[];
}): boolean {
  if (!input.planning) return false;
  if (input.holderId && input.holderId === input.answererId) return true;
  if (!input.latestQuestionIds.length) return false;
  const byId = new Map(input.states.map((q) => [q.questionId, q]));
  return input.latestQuestionIds.every((id) => {
    const q = byId.get(id);
    return !!q && q.answers.length > 0 && (!q.conflict || !!q.chosenPostId);
  });
}

export interface QuestionAnswers extends Omit<
  PlanQuestionState,
  'answers' | 'settledBy'
> {
  answers: PlanPost[];
  settler: PlanPostAuthor | null;
  settledBy: PlanPostAuthor | null;
}

/**
 * Roadmap v2's one attributed session (plans/roadmap-builder-merge D13,
 * §4.5a, §5.7a): anyone with Roadmap access answers the agent's questions on
 * a shared plan, comments go to people (and reach the agent as context), and
 * the settler — the lead, or the author before a lead exists, or an Owner —
 * chooses between conflicting answers with "Use this answer", which is
 * recorded as a decision. Posts never start an agent turn; the lead's next
 * turn receives them (BuilderInterviewOrchestratorService + renderPlanBatch).
 *
 * BuilderSessionVisibilityInterceptor has already let the caller in by role;
 * this service applies the per-idea rules. Every route reaching here answers
 * 404 while `roadmap_v2` is off.
 */
@Injectable()
export class BuilderPlanConversationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly messages: BuilderMessageRepository,
    private readonly settings: PlanSettingsService,
    private readonly roles: RoadmapRoleService,
    private readonly inbox: RoadmapInboxService,
    private readonly events: PlanEventService,
    private readonly broadcast: RoadmapNotificationService,
    /** Answer and comment notices (idea-to-plan audit recs 8 and 10). Optional for positional specs. */
    @Optional()
    private readonly ideaNotices?: RoadmapIdeaNoticeService,
    /** Starts the agent's turn after answers (US-26). Optional for positional specs. */
    @Optional()
    private readonly decisions?: BuilderDecisionService,
  ) {}

  async list(
    sessionId: string,
    userId: number,
  ): Promise<{ questions: QuestionAnswers[]; comments: PlanPost[] }> {
    await this.settings.assertRoadmapV2();
    const plan = await this.plan(sessionId);
    if ((await this.roles.roleOf(userId)) === 'none') {
      throw new ForbiddenException('You do not have access to the Roadmap.');
    }
    const history = await this.messages.listBySession(sessionId);
    return {
      questions: await this.questions(plan, history),
      comments: planPostsOf(history).filter((p) => p.kind === 'comment'),
    };
  }

  /**
   * An answer to one agent question (§4.5a). Starts the agent's next turn when the holder
   * answers or every question of its latest turn is answered (US-26, answerStartsTurn).
   */
  async answer(
    sessionId: string,
    userId: number,
    input: {
      questionId: string;
      text?: string;
      optionIds?: string[];
      idempotencyKey: string;
    },
  ): Promise<{ post: PlanPost; question: QuestionAnswers }> {
    await this.settings.assertRoadmapV2();
    const plan = await this.writable(sessionId);
    const role = await this.roles.roleOf(userId);
    if (!roleAtLeast(role, 'idea')) {
      throw new ForbiddenException('Answering needs the Idea role.');
    }
    const history = await this.messages.listBySession(sessionId);
    const question = questionsOf(history).get(input.questionId);
    if (!question) throw new NotFoundException('Question not found');

    const optionIds = [...new Set(input.optionIds ?? [])];
    const options = new Map(
      (question.options ?? []).map((o) => [String(o.id), String(o.label)]),
    );
    if (optionIds.some((id) => !options.has(id))) {
      throw new UnprocessableEntityException(
        'That option is not on the question.',
      );
    }
    const typed = (input.text ?? '').trim();
    const text = [
      ...optionIds.map((id) => options.get(id) as string),
      ...(typed ? [typed] : []),
    ]
      .join('; ')
      .slice(0, TEXT_MAX);
    if (!text) throw new UnprocessableEntityException('Write an answer first.');

    const by = await this.author(plan, userId, role);
    const { post, created } = await this.post(
      sessionId,
      userId,
      input.idempotencyKey,
      {
        content: text,
        meta: {
          kind: 'answer',
          questionId: input.questionId,
          ...(optionIds.length ? { optionIds } : {}),
          by,
        },
      },
    );
    if (created) {
      this.changed(plan, 'answers', userId);
      // The planner hears that someone answered (the planner's own answer tells nobody).
      await this.ideaNotices?.questionAnswered({
        sessionId,
        itemId: plan.itemId,
        code: plan.code,
        questionId: input.questionId,
        answererId: userId,
      });
    }
    const after = await this.messages.listBySession(sessionId);
    const states = await this.questions(plan, after);
    const state = states.find(
      (s) => s.questionId === input.questionId,
    ) as QuestionAnswers;
    const wasConflict = questionStates(history).some(
      (s) => s.questionId === input.questionId && s.conflict,
    );
    if (state.conflict && !wasConflict) {
      await this.inbox.deliver({
        kind: RoadmapNotificationKind.ANSWERS_CONFLICT,
        itemId: plan.itemId,
        sessionId,
        actorUserId: userId,
        payload: { code: plan.code, questionId: input.questionId },
      });
    }
    await this.syncConflicts(sessionId, states);
    if (created) this.maybeStartTurn(plan, userId, after, states);
    return { post, question: state };
  }

  /** Fire and forget: a busy turn or a refusal never fails the answer (the turn writes its note). */
  private maybeStartTurn(
    plan: PlanFacts,
    userId: number,
    history: BuilderMessage[],
    states: QuestionAnswers[],
  ): void {
    if (!this.decisions) return;
    const latest = [...history]
      .reverse()
      .find(
        (m) =>
          m.role === BuilderMessageRole.ASSISTANT &&
          Array.isArray(m.metadata?.questions) &&
          m.metadata.questions.length > 0,
      );
    const latestQuestionIds = (
      (latest?.metadata?.questions ?? []) as { id?: string }[]
    )
      .map((q) => String(q?.id ?? ''))
      .filter(Boolean);
    if (
      !answerStartsTurn({
        answererId: userId,
        holderId: plan.holderId,
        planning: !!plan.planning,
        latestQuestionIds,
        states,
      })
    ) {
      return;
    }
    void this.decisions
      .startBackgroundTurn(plan.id, ANSWERS_TURN_MESSAGE, userId)
      .then(() => this.changed(plan, 'answers', userId))
      .catch(() => {
        // A turn already running (409) picks the answers up on the next one.
      });
  }

  /** A comment to people, with @mentions that notify (§4.5a). Context for the agent, never an answer. */
  async comment(
    sessionId: string,
    userId: number,
    input: { text: string; mentionUserIds?: number[]; idempotencyKey: string },
  ): Promise<{ post: PlanPost }> {
    await this.settings.assertRoadmapV2();
    const plan = await this.writable(sessionId);
    const role = await this.roles.roleOf(userId);
    if (role === 'none') {
      throw new ForbiddenException('You do not have access to the Roadmap.');
    }
    const text = (input.text ?? '').trim().slice(0, TEXT_MAX);
    if (!text) throw new UnprocessableEntityException('Write a comment first.');
    const mentions = [...new Set(input.mentionUserIds ?? [])]
      .map(Number)
      .filter((id) => Number.isInteger(id) && id !== userId)
      .slice(0, 20);
    const by = await this.author(plan, userId, role);
    const { post, created } = await this.post(
      sessionId,
      userId,
      input.idempotencyKey,
      {
        content: text,
        meta: {
          kind: 'comment',
          ...(mentions.length ? { mentionUserIds: mentions } : {}),
          by,
        },
      },
    );
    // A retried offline send is the same comment: nobody is told twice.
    if (created) this.changed(plan, 'comments', userId);
    if (mentions.length && created) {
      await this.inbox.deliver({
        kind: RoadmapNotificationKind.MENTION,
        itemId: plan.itemId,
        sessionId,
        actorUserId: userId,
        payload: { code: plan.code, postId: post.id, byUserId: userId },
        directRecipientIds: mentions,
      });
    }
    // Everyone else following the idea: one grouped notice, however busy the thread.
    if (created) {
      await this.ideaNotices?.commented({
        sessionId,
        itemId: plan.itemId,
        code: plan.code,
        actorUserId: userId,
        postId: post.id,
        mentionedIds: mentions,
      });
    }
    return { post };
  }

  /** "Use this answer" (D13): the settler's choice, recorded as a decision. */
  async settle(
    sessionId: string,
    userId: number,
    postId: string,
    idempotencyKey?: string,
  ): Promise<{ question: QuestionAnswers }> {
    await this.settings.assertRoadmapV2();
    const plan = await this.writable(sessionId);
    const role = await this.roles.roleOf(userId);
    const settles =
      role === 'owner' ||
      (plan.leadUserId !== null &&
        plan.leadUserId === userId &&
        roleAtLeast(role, 'builder')) ||
      (plan.leadUserId === null &&
        plan.authorId !== null &&
        plan.authorId === userId &&
        roleAtLeast(role, 'idea'));
    if (!settles) {
      throw new ForbiddenException(
        plan.leadUserId
          ? "Only this idea's builder or an Owner can choose between answers."
          : plan.authorId === null
            ? 'Only an Owner can choose between answers on an idea an agent filed.'
            : 'Only the author or an Owner can choose between answers before there is a builder.',
      );
    }
    const history = await this.messages.listBySession(sessionId);
    const chosen = planPostsOf(history).find(
      (p) => p.id === postId && p.kind === 'answer',
    );
    if (!chosen?.questionId) throw new NotFoundException('Answer not found');

    const by = await this.author(plan, userId, role);
    await this.post(
      sessionId,
      userId,
      idempotencyKey || `settle-${postId}-${Date.now()}`,
      {
        content: chosen.text,
        meta: {
          kind: 'settled',
          questionId: chosen.questionId,
          chosenPostId: chosen.id,
          by,
        },
      },
    );
    await this.events.record({
      sessionId,
      kind: PlanEventKind.ANSWER_SETTLED,
      actorUserId: userId,
      detail: { questionId: chosen.questionId, postId: chosen.id },
    });
    this.changed(plan, 'answers', userId);
    const states = await this.questions(
      plan,
      await this.messages.listBySession(sessionId),
    );
    await this.syncConflicts(sessionId, states);
    return {
      question: states.find(
        (s) => s.questionId === chosen.questionId,
      ) as QuestionAnswers,
    };
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  /**
   * Tells open queues and idea pages (`roadmap:item-changed`) so they refetch
   * instead of polling. Names the field only, never its text.
   */
  private changed(
    plan: PlanFacts,
    field: 'answers' | 'comments',
    actorId: number,
  ): void {
    if (!plan.code) return;
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId,
      code: plan.code,
      fields: [field],
    });
  }

  private async plan(sessionId: string): Promise<PlanFacts> {
    const [row] = await this.dataSource.query(
      `SELECT s.id, s."createdBy", s."leadUserId", s.kind, s.visibility,
              s."archivedAt", s."planStage",
              s.plan->'planClaim' AS "planClaim",
              (COALESCE(s.plan, '{}'::jsonb) ? 'planClaim') AS "planClaimSet",
              s.plan->>'planningStartedBy' AS "planningStartedBy",
              (s.plan->>'planningStarted') = 'true' AS "planningStarted",
              (jsonb_typeof(s.plan->'planClosed') = 'object') AS "planClosed",
              s.plan->'authorUserId' AS "authorUserId",
              (COALESCE(s.plan, '{}'::jsonb) ? 'authorUserId') AS "authorUserIdSet",
              o.id AS "itemId", o.code, o."reviewState", o.source
         FROM "builder_sessions" s
         LEFT JOIN "roadmap_opportunities" o
           ON o."builderSessionId" = s.id AND o."deletedAt" IS NULL
        WHERE s.id = $1 AND s."deletedAt" IS NULL`,
      [sessionId],
    );
    // US-21: an idea's linked Builder interview (`kind = 'build'`) is its plan too.
    const planLike =
      row?.kind === BuilderSessionKind.PLAN ||
      (row?.kind === BuilderSessionKind.BUILD && !!row?.itemId);
    if (
      !row ||
      !planLike ||
      row.visibility !== BuilderSessionVisibility.SHARED
    ) {
      throw new NotFoundException('Plan not found');
    }
    return {
      id: row.id,
      createdBy: Number(row.createdBy),
      authorId: planAuthorId({
        createdBy: Number(row.createdBy),
        plan: row.authorUserIdSet
          ? {
              authorUserId:
                row.authorUserId == null ? null : Number(row.authorUserId),
            }
          : null,
        source: row.source ?? null,
      }),
      leadUserId: row.leadUserId == null ? null : Number(row.leadUserId),
      itemId: row.itemId ?? null,
      code: row.code ?? null,
      readOnly:
        !!row.archivedAt ||
        row.planStage === 'closed' ||
        row.reviewState === 'declined',
      holderId: holderOf(row),
      planning:
        (row.planningStarted === true ||
          // An idea's linked Builder interview past review is being planned (US-21).
          (row.kind === BuilderSessionKind.BUILD &&
            !!row.itemId &&
            row.reviewState !== 'pending')) &&
        row.planClosed !== true &&
        row.reviewState !== 'pending',
    };
  }

  private async writable(sessionId: string): Promise<PlanFacts> {
    const plan = await this.plan(sessionId);
    if (plan.readOnly) {
      throw new ForbiddenException('This idea is read-only now.');
    }
    return plan;
  }

  private async author(
    plan: PlanFacts,
    userId: number,
    role: RoadmapRole,
  ): Promise<PlanPostAuthor> {
    const [user] = await this.dataSource.query(
      `SELECT name FROM "users" WHERE id = $1`,
      [userId],
    );
    const relation: PlanPostAuthor['relation'] =
      plan.leadUserId === userId
        ? 'lead'
        : plan.authorId !== null && plan.authorId === userId
          ? 'author'
          : role === 'none'
            ? 'viewer'
            : role;
    return {
      id: userId,
      name: user?.name || `User ${userId}`,
      role,
      relation,
    };
  }

  /**
   * Store one post. A retried send (same idempotency key) returns the post
   * already stored instead of a second one; the unique index decides a race.
   */
  private async post(
    sessionId: string,
    userId: number,
    idempotencyKey: string,
    body: { content: string; meta: PlanPostMeta },
  ): Promise<{ post: PlanPost; created: boolean }> {
    const key = String(idempotencyKey ?? '').trim();
    if (key.length < 8 || key.length > 80) {
      throw new UnprocessableEntityException(
        'An idempotencyKey of 8 to 80 characters is required.',
      );
    }
    const existing = await this.byKey(sessionId, key);
    if (existing) return { post: existing, created: false };
    let created = true;
    try {
      await this.messages.appendMessage(sessionId, {
        role: BuilderMessageRole.USER,
        content: body.content,
        metadata: { planPost: body.meta, idempotencyKey: key },
        createdBy: userId,
      });
    } catch (error) {
      const code =
        (error as { code?: string })?.code ??
        (error as { driverError?: { code?: string } })?.driverError?.code;
      if (code !== UNIQUE_VIOLATION) throw error;
      created = false;
    }
    const stored = await this.byKey(sessionId, key);
    if (!stored) throw new NotFoundException('Post not found');
    return { post: stored, created };
  }

  private async byKey(
    sessionId: string,
    key: string,
  ): Promise<PlanPost | null> {
    const rows: BuilderMessage[] = await this.dataSource.query(
      `SELECT * FROM "builder_messages"
        WHERE "sessionId" = $1 AND metadata->>'idempotencyKey' = $2 LIMIT 1`,
      [sessionId, key],
    );
    return planPostsOf(rows ?? [])[0] ?? null;
  }

  private async questions(
    plan: PlanFacts,
    history: BuilderMessage[],
  ): Promise<QuestionAnswers[]> {
    const settler = await this.settler(plan);
    return questionStates(history).map((s) => ({ ...s, settler }));
  }

  /** The lead; the author before a lead exists (D13). */
  private async settler(plan: PlanFacts): Promise<PlanPostAuthor | null> {
    const id = plan.leadUserId ?? plan.authorId;
    if (!id) return null;
    return this.author(plan, id, await this.roles.roleOf(id));
  }

  /** The read model's `answersConflict` (settleAnswer capability) reads this count. */
  private async syncConflicts(
    sessionId: string,
    states: QuestionAnswers[],
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE "builder_sessions"
          SET "plan" = COALESCE("plan", '{}'::jsonb) || jsonb_build_object('openConflicts', $2::int)
        WHERE id = $1`,
      [sessionId, states.filter((s) => s.conflict).length],
    );
  }
}

/** The plan interview's holder from the session row (see the read model's planHolderOf). */
function holderOf(row: {
  planClaim?: unknown;
  planClaimSet?: boolean;
  planningStartedBy?: string | null;
}): number | null {
  if (row.planClaimSet) {
    const claim =
      typeof row.planClaim === 'string'
        ? (JSON.parse(row.planClaim) as { userId?: unknown } | null)
        : (row.planClaim as { userId?: unknown } | null);
    const id = Number(claim?.userId);
    return Number.isFinite(id) && id > 0 ? id : null;
  }
  const id = Number(row.planningStartedBy);
  return Number.isFinite(id) && id > 0 ? id : null;
}
