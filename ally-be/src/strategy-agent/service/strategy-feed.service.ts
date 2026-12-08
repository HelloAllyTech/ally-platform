import { onlyUuids } from '../util/strategy-ids.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Not, Repository } from 'typeorm';
import {
  STRATEGY_FEED,
  STRATEGY_INSIGHT,
} from '../constants/strategy-agent.constants';
import { describeChoice, validateChoice } from '../engine/strategy-formats';
import {
  StrategyAnswerKind,
  StrategyQuestionOrigin,
  StrategyQuestionStatus,
} from '../enum/strategy-agent.enum';
import { StrategyAnswer } from '../entity/strategy-answer.entity';
import { StrategyQuestion } from '../entity/strategy-question.entity';
import type {
  StrategyAnswerChoice,
  StrategyQuestionDraft,
  StrategyScoreBreakdown,
} from '../type/strategy-agent.type';
import { StrategyEventsService } from './strategy-events.service';

export interface StrategyAnswerInput {
  kind: StrategyAnswerKind;
  choice?: StrategyAnswerChoice | null;
  freeText?: string | null;
  confidence?: number | null;
}

const STATUS_FOR_KIND: Record<StrategyAnswerKind, StrategyQuestionStatus> = {
  [StrategyAnswerKind.ANSWER]: StrategyQuestionStatus.ANSWERED,
  [StrategyAnswerKind.NOT_SURE]: StrategyQuestionStatus.NOT_SURE,
  [StrategyAnswerKind.SKIP]: StrategyQuestionStatus.SKIPPED,
};

/**
 * The feed (spec §7.5): ten live cards, one per slot, and a ranked bench. Answering a card and
 * refilling its slot from the bench happen in ONE transaction, so the feed never waits on a model
 * and never shows fewer cards than it has bench for. The decision log (strategy_answers) is
 * append-only: this service has no path that updates or deletes an answer's content.
 */
@Injectable()
export class StrategyFeedService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(StrategyQuestion)
    private readonly questions: Repository<StrategyQuestion>,
    @InjectRepository(StrategyAnswer)
    private readonly answers: Repository<StrategyAnswer>,
    private readonly events: StrategyEventsService,
  ) {}

  async live(): Promise<StrategyQuestion[]> {
    return this.questions.find({
      where: { status: StrategyQuestionStatus.LIVE },
      order: { slot: 'ASC' },
    });
  }

  async bench(limit = 50): Promise<StrategyQuestion[]> {
    return this.questions.find({
      where: { status: StrategyQuestionStatus.BENCH },
      order: { score: 'DESC', createdAt: 'ASC' },
      take: limit,
    });
  }

  async get(id: string): Promise<StrategyQuestion | null> {
    return this.questions.findOne({ where: { id } });
  }

  /**
   * Record an answer, close the card and refill its slot from the bench, atomically. The card is
   * locked first, so a double submit gets a conflict, not two answers (also guarded by the unique
   * index on strategy_answers.questionId).
   */
  async answer(
    questionId: string,
    input: StrategyAnswerInput,
    userId: number,
  ): Promise<{ answer: StrategyAnswer; question: StrategyQuestion }> {
    const freeText = input.freeText?.trim()
      ? input.freeText.trim().slice(0, STRATEGY_FEED.MAX_FREE_TEXT)
      : null;
    const confidence =
      input.confidence === null || input.confidence === undefined
        ? null
        : Math.min(1, Math.max(0, Number(input.confidence)));

    const result = await this.dataSource.transaction(async (manager) => {
      const question = await manager
        .getRepository(StrategyQuestion)
        .createQueryBuilder('q')
        .setLock('pessimistic_write')
        .where('q.id = :id', { id: questionId })
        .getOne();
      if (!question)
        throw new NotFoundException('That question no longer exists.');
      if (question.status !== StrategyQuestionStatus.LIVE) {
        throw new ConflictException(
          'That question was already answered or replaced. The feed has been refreshed.',
        );
      }
      if (input.kind === StrategyAnswerKind.ANSWER) {
        const error = validateChoice(question, input.choice ?? null, freeText);
        if (error) throw new BadRequestException(error);
      }
      const slot = question.slot!;
      const answer = await manager.getRepository(StrategyAnswer).save(
        manager.getRepository(StrategyAnswer).create({
          questionId: question.id,
          kind: input.kind,
          choice:
            input.kind === StrategyAnswerKind.ANSWER
              ? (input.choice ?? null)
              : null,
          freeText,
          confidence: confidence === null ? null : confidence.toFixed(2),
          snapshot: {
            text: question.text,
            why: question.why,
            topic: question.topic,
            format: question.format,
            affects: question.affects,
            originKind: question.originKind,
            originRef: question.originRef ?? null,
            reading:
              input.kind === StrategyAnswerKind.ANSWER
                ? describeChoice(
                    question,
                    input.choice ?? null,
                    freeText,
                    confidence,
                  )
                : input.kind,
          },
          createdBy: userId,
        }),
      );
      await manager.getRepository(StrategyQuestion).update(
        { id: question.id },
        {
          status: STATUS_FOR_KIND[input.kind],
          slot: null,
          closedAt: new Date(),
        },
      );
      await this.fillSlots(manager, [slot]);
      return { answer, question };
    });
    this.events.emit({ type: 'feed.updated' });
    return result;
  }

  /** Fill every empty slot from the top of the bench (after supersedes and deep passes). */
  async refill(): Promise<number> {
    const filled = await this.dataSource.transaction(async (manager) => {
      const live = await manager.getRepository(StrategyQuestion).find({
        where: { status: StrategyQuestionStatus.LIVE },
        select: ['slot'],
      });
      const taken = new Set(live.map((q) => q.slot));
      const empty: number[] = [];
      for (let slot = 1; slot <= STRATEGY_FEED.LIVE; slot++) {
        if (!taken.has(slot)) empty.push(slot);
      }
      return this.fillSlots(manager, empty);
    });
    if (filled) this.events.emit({ type: 'feed.updated' });
    return filled;
  }

  /**
   * Move the best bench cards into the given slots. `SKIP LOCKED` lets two refills run side by
   * side without both promoting the same card; the partial unique index on live slots is the
   * backstop against two cards in one slot.
   */
  private async fillSlots(
    manager: EntityManager,
    slots: number[],
  ): Promise<number> {
    let filled = 0;
    for (const slot of slots.sort((a, b) => a - b)) {
      const [next] = await manager
        .getRepository(StrategyQuestion)
        .createQueryBuilder('q')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where('q.status = :status', { status: StrategyQuestionStatus.BENCH })
        .orderBy('q.score', 'DESC')
        .addOrderBy('q.createdAt', 'ASC')
        .limit(1)
        .getMany();
      if (!next) break;
      await manager
        .getRepository(StrategyQuestion)
        .update(
          { id: next.id },
          { status: StrategyQuestionStatus.LIVE, slot, liveAt: new Date() },
        );
      filled += 1;
    }
    return filled;
  }

  /** Retire cards whose premise changed (fast pass) or that a deep pass replaced. */
  async supersede(ids: string[], reason: string): Promise<number> {
    const valid = onlyUuids(ids);
    if (!valid.length) return 0;
    const result = await this.questions.update(
      {
        id: In(valid),
        status: In([StrategyQuestionStatus.LIVE, StrategyQuestionStatus.BENCH]),
      },
      {
        status: StrategyQuestionStatus.SUPERSEDED,
        slot: null,
        closedAt: new Date(),
        supersededReason: reason.slice(0, 500),
      },
    );
    return result.affected ?? 0;
  }

  /** Store ranked drafts on the bench. */
  async addToBench(
    ranked: Array<{
      draft: StrategyQuestionDraft;
      breakdown: StrategyScoreBreakdown;
    }>,
    runId: string | null,
  ): Promise<StrategyQuestion[]> {
    if (!ranked.length) return [];
    const rows = ranked.map(({ draft, breakdown }) =>
      this.questions.create({
        text: draft.text.trim().slice(0, STRATEGY_FEED.MAX_TEXT),
        why: draft.why.trim().slice(0, 600),
        topic: draft.topic.trim().toLowerCase().slice(0, 80),
        affects: draft.affects.slice(0, 12),
        format: draft.format,
        formatConfig: draft.formatConfig ?? null,
        options: draft.options,
        evidenceIds: draft.evidenceIds.slice(0, 8),
        insight: draft.insight ?? null,
        originKind: draft.origin.kind,
        originRef: draft.origin.refId?.slice(0, 100) ?? null,
        status: StrategyQuestionStatus.BENCH,
        score: breakdown.total.toFixed(4),
        scoreBreakdown: breakdown,
        runId,
      }),
    );
    return this.questions.save(rows);
  }

  /** Replace the whole bench (a deep pass's fresh ranking supersedes the old one). */
  async replaceBench(
    ranked: Array<{
      draft: StrategyQuestionDraft;
      breakdown: StrategyScoreBreakdown;
    }>,
    runId: string,
  ): Promise<void> {
    // A Product Hub conflict card (Hub chunk 09) waits for the owner whatever the ranking says;
    // nothing else files one, so for everyone else this is the whole bench as before.
    const old = await this.questions.find({
      where: {
        status: StrategyQuestionStatus.BENCH,
        originKind: Not(StrategyQuestionOrigin.PRODUCT_HUB),
      },
      select: ['id'],
    });
    await this.supersede(
      old.map((q) => q.id),
      'Replaced by a newer ranking.',
    );
    await this.addToBench(ranked, runId);
  }

  /**
   * The insights of cards live, on the bench or answered recently, newest first, so the drafter
   * teaches something new each time (chunk 19).
   */
  async recentInsights(
    limit: number = STRATEGY_INSIGHT.RECENT_IN_CONTEXT,
  ): Promise<Array<{ kind: string; takeaway: string }>> {
    const rows = await this.questions
      .createQueryBuilder('q')
      .select(['q.id', 'q.insight'])
      .where('q.status IN (:...statuses)', {
        statuses: [
          StrategyQuestionStatus.LIVE,
          StrategyQuestionStatus.BENCH,
          StrategyQuestionStatus.ANSWERED,
        ],
      })
      .andWhere('q.insight IS NOT NULL')
      .orderBy('q.updatedAt', 'DESC')
      .limit(limit)
      .getMany();
    return rows
      .filter((r) => r.insight?.takeaway)
      .map((r) => ({ kind: r.insight!.kind, takeaway: r.insight!.takeaway }));
  }

  /** Texts of every question live, on the bench or answered recently: the de-duplication set. */
  async knownTexts(limit = 300): Promise<string[]> {
    const rows = await this.questions.find({
      where: {
        status: In([
          StrategyQuestionStatus.LIVE,
          StrategyQuestionStatus.BENCH,
          StrategyQuestionStatus.ANSWERED,
        ]),
      },
      select: ['text'],
      order: { updatedAt: 'DESC' },
      take: limit,
    });
    return rows.map((r) => r.text);
  }

  async answersSince(
    since: Date | null,
    limit = 200,
  ): Promise<StrategyAnswer[]> {
    const qb = this.answers
      .createQueryBuilder('a')
      .orderBy('a.createdAt', 'DESC')
      .limit(limit);
    if (since) qb.where('a.createdAt >= :since', { since });
    return qb.getMany();
  }

  async recentAnswers(limit: number): Promise<StrategyAnswer[]> {
    return this.answers.find({ order: { createdAt: 'DESC' }, take: limit });
  }

  async unprocessedAnswers(limit = 20): Promise<StrategyAnswer[]> {
    return this.answers
      .createQueryBuilder('a')
      .where('a.processedAt IS NULL')
      .orderBy('a.createdAt', 'ASC')
      .limit(limit)
      .getMany();
  }

  async getAnswer(id: string): Promise<StrategyAnswer | null> {
    return this.answers.findOne({ where: { id } });
  }

  /** The only write to an answer after insert: when the fast pass has applied it. */
  async markProcessed(answerId: string): Promise<void> {
    await this.answers.update({ id: answerId }, { processedAt: new Date() });
  }

  async answerCount(): Promise<number> {
    return this.answers.count();
  }
}
