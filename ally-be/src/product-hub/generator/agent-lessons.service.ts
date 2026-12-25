import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import {
  lessonChanges,
  lessonResults,
  resultsByMonth,
  withLessons,
} from './agent-lessons.rules';
import {
  AGENT_LESSONS_STORE,
  type AgentLessonsStorePort,
} from './agent-lessons.store';
import { ASK_LIMITS, DOUBT_CHECKS, type LessonView } from './ask.constants';
import type { LessonCareChange, LessonsPort, NewLesson } from './lessons.port';

/** How many removed lessons a run is told about; `learn` checks them all. */
const REMOVED_TOLD = 50;

/**
 * 12-25: what the Hub agent learned about writing, and how often the product owners went against
 * its doubts, for whoever looks after Settings. The counts are only shown: the agent never reads
 * them and nothing changes by itself.
 */
@Injectable()
export class AgentLessonsService implements LessonsPort {
  private readonly logger = LoggerService.getInstance(AgentLessonsService.name);

  constructor(
    @Inject(AGENT_LESSONS_STORE) private readonly store: AgentLessonsStorePort,
    private readonly access: ProductHubAccessService,
  ) {}

  active(): Promise<LessonView[]> {
    return this.store.active();
  }

  removedTexts(): Promise<string[]> {
    return this.store.removedTexts(REMOVED_TOLD);
  }

  async learn(lessons: NewLesson[]): Promise<number> {
    if (!lessons.length) return 0;
    return this.store.update((active, removed) =>
      withLessons(active, removed, lessons),
    );
  }

  async care(changes: LessonCareChange[], looked: string[], at: Date) {
    if (!changes.length && !looked.length) return 0;
    const saved = await this.store.care(changes, looked, at);
    if (saved) this.logger.info(`[PRODUCT_HUB_LESSONS] changed=${saved}`);
    return saved;
  }

  async list(userId: number) {
    await this.access.assertSettings(userId);
    return this.view();
  }

  private async view() {
    const [lessons, changed] = await Promise.all([
      this.store.active(),
      this.store.changed(ASK_LIMITS.LESSON_CHANGES_DAYS),
    ]);
    const all = lessons.length ? await this.store.results() : [];
    return {
      lessons: lessons.map((l) => ({
        ...l,
        results: lessonResults(l.id, all),
      })),
      changes: lessonChanges(changed),
    };
  }

  /** Undoes a change of the agent's; it leaves what a person put back alone from then on. */
  async restore(userId: number, id: string) {
    await this.access.assertSettings(userId);
    const done = await this.store.restore(id, userId);
    if (done === 'missing')
      throw new NotFoundException('That change was already undone.');
    if (done === 'moved')
      throw new ConflictException('This lesson has changed again since.');
    if (done === 'full')
      throw new ConflictException(
        `The list holds ${ASK_LIMITS.LESSONS_MAX} lessons. Remove one first.`,
      );
    this.logger.info(`[PRODUCT_HUB_LESSONS] restored=${id} by=${userId}`);
    return this.view();
  }

  async remove(userId: number, id: string) {
    await this.access.assertSettings(userId);
    if (!(await this.store.remove(id, userId)))
      throw new NotFoundException('That lesson does not exist.');
    this.logger.info(`[PRODUCT_HUB_LESSONS] removed=${id} by=${userId}`);
    return this.view();
  }

  /** How proposals did, month by month: the whole agent, not its lessons alone. */
  async results(userId: number, now = new Date()) {
    await this.access.assertSettings(userId);
    return resultsByMonth(
      await this.store.results(),
      now,
      ASK_LIMITS.RESULT_MONTHS,
    );
  }

  async overrules(userId: number) {
    await this.access.assertSettings(userId);
    const rows = await this.store.overrules(ASK_LIMITS.OVERRULE_MIN);
    return {
      overrules: DOUBT_CHECKS.flatMap((c) => rows.filter((r) => r.check === c)),
    };
  }
}
