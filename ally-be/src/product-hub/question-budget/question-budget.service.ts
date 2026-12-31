import { Inject, Injectable } from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { hubAgentSettings } from '../generator/generator.rules';
import { istDay } from '../needs-you/needs-you.rules';
import {
  bestFirst,
  questionDay,
  questionKey,
  type OpenQuestion,
  type QuestionDay,
  type QuestionKind,
} from './question-budget.rules';
import {
  QUESTION_BUDGET_STORE,
  type QuestionBudgetStorePort,
} from './question-budget.store';

type Load = (userId: number) => Promise<OpenQuestion[]>;

/**
 * 12-29 (owner): one budget for every question put in front of a person who decides, ten a day
 * (Settings › Agent), whichever agent or colleague asks. This is the only place it is applied:
 *
 * - whatever keeps questions registers how to list a person's open ones (`registerSource`);
 * - whatever shows them asks which are in today's (`only`), so every list, count and email agrees.
 *
 * The day is India time. It fills with the best open questions, and a place once used is used, so
 * answering one brings no more than the day's limit. The rest stay open and compete again the
 * next day. 12-30: a few questions that help write better PRDs always wait, over the limit if need
 * be (`PRD_QUESTIONS_KEPT`). Someone who doesn't decide opportunities has no limit.
 */
@Injectable()
export class QuestionBudgetService {
  private readonly logger = LoggerService.getInstance(
    QuestionBudgetService.name,
  );
  private readonly sources = new Map<string, Load>();
  /** Reads going on now, by person: a page asks for its lists at the same moment. */
  private readonly going = new Map<number, Promise<QuestionDay | null>>();

  constructor(
    @Inject(QUESTION_BUDGET_STORE)
    private readonly store: QuestionBudgetStorePort,
  ) {}

  /** `name` is the source's own, so registering twice replaces it. */
  registerSource(name: string, load: Load): void {
    this.sources.set(name, load);
  }

  /** The person's day, filled; null when no limit applies to them. */
  today(userId: number): Promise<QuestionDay | null> {
    const running = this.going.get(userId);
    if (running) return running;
    const next = this.read(userId)
      .catch((e) => {
        // A limit that can't be read never hides what someone waits for.
        this.logger.error(
          `Question budget not read: ${e instanceof Error ? e.message : String(e)}`,
        );
        return null;
      })
      .finally(() => this.going.delete(userId));
    this.going.set(userId, next);
    return next;
  }

  /** The ones of `items` that are in today's questions. */
  async only<T>(
    userId: number,
    kind: QuestionKind,
    items: T[],
    idOf: (item: T) => string,
  ): Promise<T[]> {
    if (!items.length) return items;
    const day = await this.today(userId);
    return day
      ? items.filter((x) => day.shown.has(questionKey({ kind, id: idOf(x) })))
      : items;
  }

  /** They took an answer back: the question is in front of them again, whatever the count. */
  async keep(userId: number, kind: QuestionKind, id: string): Promise<void> {
    try {
      if (!(await this.store.settings()).ownerIds.includes(userId)) return;
      await this.store.keep(userId, istDay(new Date()), {
        kind,
        id,
        rank: 0,
        since: null,
      });
    } catch (e) {
      this.logger.error(
        `Question not kept in today's: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  private async read(userId: number): Promise<QuestionDay | null> {
    const settings = await this.store.settings();
    if (!settings.ownerIds.includes(userId)) return null;
    const open = (
      await Promise.all(
        [...this.sources].map(([name, load]) =>
          load(userId).catch((e) => {
            this.logger.error(
              `Questions of ${name} not read: ${e instanceof Error ? e.message : String(e)}`,
            );
            return [] as OpenQuestion[];
          }),
        ),
      )
    ).flat();
    const limit = hubAgentSettings(settings.hubAgent).questionsPerDay;
    const asked = await this.store.fill(
      userId,
      istDay(new Date()),
      bestFirst(open),
      limit,
    );
    return questionDay(open, asked, limit);
  }
}
