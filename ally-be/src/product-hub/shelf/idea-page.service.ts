import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { istDayStartOf } from '../generator/generator.rules';
import { HubGeneratorService } from '../generator/generator.service';
import { PrdDocumentService } from '../prd-document/prd-document.service';
import {
  IDEA_PAGE_STORE,
  type IdeaPageCheck,
  type IdeaPageRow,
  type IdeaPageStorePort,
} from './idea-page.store';
import { HubMetricsService } from './metrics.service';
import type { HubMetric } from './metrics.rules';
import {
  applyEdit,
  betSentence,
  checkSentence,
  type OnePage,
  parseOnePage,
  readOnePage,
  type ShelfEdit,
} from './one-page.rules';
import { PAGE_CHECK_AI, type PageCheckAiPort } from './page-check-ai.client';
import { IDEA_PAGE } from './shelf.constants';

/** What a person can change on their own page: the metric too, as the bet is theirs. */
export type IdeaPageEdit = Omit<ShelfEdit, 'title' | 'bet'> & {
  bet?: ShelfEdit['bet'] & { metricId?: string };
};

/** The last decision on the idea, when it was a no. */
export interface TurnedDown {
  at: Date;
  feedback: string | null;
}

export interface IdeaPageView {
  /**
   * `preparing`: the interview's PRD is still being written. `failed`: the checks could not run.
   * `no_budget` and `day_done`: they can't run now.
   */
  state:
    | 'preparing'
    | 'working'
    | 'ready'
    | 'failed'
    | 'no_budget'
    | 'day_done';
  id: string | null;
  onePage: OnePage | null;
  miniPrd: IdeaPageRow['miniPrd'];
  passed: boolean;
  fault: string | null;
  against: string | null;
  checks: IdeaPageCheck[];
  /** The metrics the bet may be on. */
  metrics: HubMetric[];
}

const CRITIC_KEY = {
  believable: 'believable',
  objection_answered: 'objectionAnswered',
  not_built: 'notBuilt',
  checkable: 'checkable',
} as const;

const REFUSED = {
  busy: 'It is being checked now. Wait for that, then try again.',
  sent: 'It is with the product owner now, so it can no longer change.',
  day_done: `It was checked ${IDEA_PAGE.CHECKS_PER_DAY} times today. Try again tomorrow.`,
  no_budget:
    "The Hub has spent this month's budget, so it can't check anything until next month. A product owner can raise it in Settings.",
} as const;

/**
 * 12-29 (owner): "The checks run before a person can submit." Once an interview settles and there is
 * a metric to bet on, the Hub writes the PRD's one page and checks it exactly as it checks the
 * agent's own (ally-ai `page_check.py`, the same critic). Its writer changes it until it passes; only
 * a page that passed, for the PRD as it stands, can be sent. With no metric, everything is as before.
 */
@Injectable()
export class HubIdeaPageService {
  private readonly logger = LoggerService.getInstance(HubIdeaPageService.name);

  /** In flight, so a test (or shutdown) can wait for them. */
  readonly running = new Set<Promise<void>>();

  constructor(
    @Inject(IDEA_PAGE_STORE) private readonly store: IdeaPageStorePort,
    @Inject(PAGE_CHECK_AI) private readonly ai: PageCheckAiPort,
    private readonly metrics: HubMetricsService,
    private readonly prd: PrdDocumentService,
    private readonly generator: HubGeneratorService,
  ) {}

  async on(): Promise<boolean> {
    return (await this.metrics.current()).length > 0;
  }

  one(id: string): Promise<IdeaPageRow | null> {
    return this.store.one(id);
  }

  /**
   * Its writer opened a settled idea: the page and its checks. The first is written now, and again
   * when the interview's PRD changed or a product owner turned it down since. A page its writer
   * changed by hand keeps their words and is only checked again.
   */
  async forWriter(
    ideaId: string,
    no: TurnedDown | null,
  ): Promise<IdeaPageView> {
    const metrics = await this.metrics.current();
    const last = await this.store.latest(ideaId);
    if (last?.status === 'working') return this.view(last, metrics);
    const doc = await this.doc(ideaId);
    if (!doc) {
      // Nothing may have started it yet; one that is being written is left alone.
      await this.prd.ensure(ideaId, { firstOpen: true });
      return this.view(null, metrics, 'preparing');
    }
    if (last && !this.old(last, doc.version, no))
      return this.view(last, metrics);
    const mine =
      last?.editedBy && last.onePage && !turnedDownSince(last, no)
        ? last
        : null;
    const out = await this.start(ideaId, doc, no, metrics, mine);
    if (out === 'no_budget' || out === 'day_done')
      return this.view(null, metrics, out);
    return this.view(await this.store.latest(ideaId), metrics);
  }

  /** Its writer's changes, checked at once. With none: the Hub writes the page again. */
  async change(
    userId: number,
    ideaId: string,
    no: TurnedDown | null,
    edit: IdeaPageEdit | null,
  ): Promise<void> {
    const metrics = await this.metrics.current();
    const doc = await this.doc(ideaId);
    if (!metrics.length || !doc)
      throw new ConflictException('There is no page to check yet.');
    let mine: IdeaPageRow | null = null;
    if (edit) {
      const last = await this.store.latest(ideaId);
      const now =
        last?.onePage && readOnePage(withMetric(last.onePage, edit), metrics);
      if (!last || !now || typeof now === 'string')
        throw new BadRequestException('Choose the metric it should move.');
      const { bet, ...rest } = edit;
      const out = applyEdit(
        { title: doc.title, onePage: now, miniPrd: last.miniPrd },
        { ...rest, bet },
      );
      if (typeof out === 'string') throw new BadRequestException(out);
      mine = {
        ...last,
        editedBy: userId,
        onePage: { ...out.onePage, critic: null },
        miniPrd: out.miniPrd,
      };
    }
    const out = await this.start(ideaId, doc, no, metrics, mine);
    if (typeof out === 'string') throw new ConflictException(REFUSED[out]);
  }

  /** The page that may be sent. Throws, in words for its writer, when there is none. */
  async toSend(ideaId: string, no: TurnedDown | null): Promise<string> {
    const [last, doc, metrics] = await Promise.all([
      this.store.latest(ideaId),
      this.doc(ideaId),
      this.metrics.current(),
    ]);
    if (last?.status === 'working') throw new ConflictException(REFUSED.busy);
    if (!last || !doc || this.old(last, doc.version, no))
      throw new ConflictException(
        'It changed since it was checked. Look again, then submit it.',
      );
    if (!last.passed || !last.onePage)
      throw new ConflictException(
        'It has not passed every check yet, so it can’t be submitted.',
      );
    // By code once more: a day may have passed, or the metric changed.
    const now = parseOnePage(last.onePage, metrics);
    if (typeof now === 'string')
      throw new ConflictException(
        `It passed the checks, but no longer holds: ${now} Change it, then check it again.`,
      );
    return last.id;
  }

  /** Accepted: its PRD keeps the bet and how it is checked, as an agent's does. Never throws. */
  async keepBet(ideaId: string, pageId: string, by: number): Promise<void> {
    try {
      const page = (await this.store.one(pageId))?.onePage;
      const doc = page && (await this.prd.ideaSections(ideaId));
      if (!page || !doc || !doc.version) return;
      const saved = await this.prd.editIdeaFromChat({
        ideaId,
        userId: by,
        key: 'success',
        markdown: [
          betSentence(page),
          checkSentence(page),
          doc.sections.find((s) => s.key === 'success')?.markdown,
        ]
          .filter(Boolean)
          .join('\n\n'),
        baseVersion: doc.version,
        summary: 'The bet it was approved on',
      });
      if (!saved) throw new Error('the PRD changed meanwhile');
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_IDEA_PAGE] bet not kept idea=${ideaId} page=${pageId}: ${(e as Error)?.message}`,
      );
    }
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private async doc(ideaId: string) {
    const doc = await this.prd.ideaSections(ideaId);
    return doc?.version && !doc.writing
      ? {
          title: doc.title,
          version: doc.version,
          text: doc.sections
            .map((s) => `## ${s.heading}\n\n${s.markdown}`)
            .join('\n\n'),
        }
      : null;
  }

  /** Not about the PRD as it stands, or from before a product owner said no. */
  private old(row: IdeaPageRow, version: number, no: TurnedDown | null) {
    return row.prdVersion !== version || turnedDownSince(row, no);
  }

  private async start(
    ideaId: string,
    doc: { title: string; version: number; text: string },
    no: TurnedDown | null,
    metrics: HubMetric[],
    mine: IdeaPageRow | null,
  ) {
    const now = new Date();
    const context = await this.generator.pageContext(now);
    if (!context) return 'no_budget' as const;
    const { budgetUsd, ...rest } = context;
    const started = await this.store.start(
      {
        ideaId,
        prdVersion: doc.version,
        editedBy: mine?.editedBy ?? null,
        onePage: mine?.onePage ?? null,
        miniPrd: mine?.miniPrd ?? null,
        capUsd: budgetUsd,
      },
      istDayStartOf(now),
    );
    if (typeof started === 'string') return started;
    const run = this.run(started.id, mine, {
      runId: started.id,
      title: doc.title,
      prd: [
        doc.text,
        no?.feedback &&
          `## What the product owner said when they turned an earlier version down\n\n${no.feedback}`,
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 40_000),
      metrics,
      ...rest,
      ...(mine
        ? {
            onePage: mine.onePage!,
            miniPrd: mine.miniPrd,
            askedFor: mine.checks
              .filter((c) => c.answer !== 'yes' && c.evidence)
              .map((c) => c.evidence),
          }
        : {}),
      budgetUsd,
    });
    this.running.add(run);
    void run.finally(() => this.running.delete(run));
    return started;
  }

  private async run(
    id: string,
    mine: IdeaPageRow | null,
    ask: Parameters<PageCheckAiPort['check']>[0],
  ): Promise<void> {
    const kept = {
      onePage: mine?.onePage ?? null,
      miniPrd: mine?.miniPrd ?? null,
    };
    try {
      const a = await this.ai.check(ask);
      const said = Object.fromEntries(
        (a.checks ?? []).map((c) => [CRITIC_KEY[c.key], c.evidence]),
      );
      const critic = a.checks?.length
        ? {
            ...said,
            model: a.criticModel ?? '',
            open: a.checks
              .filter((c) => c.answer !== 'yes')
              .map((c) => c.evidence),
          }
        : null;
      // A person's page stays in their own words, not as the model read it.
      const page = readOnePage(
        { ...(kept.onePage ?? a.onePage ?? {}), critic },
        ask.metrics,
      );
      const read = typeof page === 'string' ? null : page;
      // ally-ai's yes, and code's own.
      const wrong =
        a.fault ??
        (a.passed && typeof page === 'string'
          ? page
          : a.passed && typeof parseOnePage(read, ask.metrics) === 'string'
            ? (parseOnePage(read, ask.metrics) as string)
            : null);
      await this.store.finish(id, {
        status: a.status === 'ok' ? 'done' : 'failed',
        onePage: read,
        miniPrd: kept.miniPrd ?? a.miniPrd,
        passed: a.status === 'ok' && a.passed && !wrong && !!read,
        fault: wrong,
        against: a.against,
        checks: a.checks ?? [],
        costUsd: a.costUsd ?? 0,
      });
      this.logger.info(
        `[PRODUCT_HUB_IDEA_PAGE] checked page=${id} status=${a.status} passed=${a.passed} usd=${a.costUsd}`,
      );
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_IDEA_PAGE] check failed page=${id}: ${(e as Error)?.message}`,
      );
      await this.store
        .finish(id, {
          status: 'failed',
          ...kept,
          passed: false,
          fault: null,
          against: null,
          checks: [],
          // Cut off while it worked: it may have been spent.
          costUsd:
            (e as { code?: string })?.code === 'ECONNABORTED'
              ? ask.budgetUsd
              : 0,
        })
        .catch(() => undefined);
    }
  }

  private view(
    row: IdeaPageRow | null,
    metrics: HubMetric[],
    state?: IdeaPageView['state'],
  ): IdeaPageView {
    return {
      state:
        state ??
        (!row
          ? 'preparing'
          : row.status === 'done'
            ? 'ready'
            : row.status === 'failed'
              ? 'failed'
              : 'working'),
      id: row?.id ?? null,
      onePage: row?.onePage ?? null,
      miniPrd: row?.miniPrd ?? null,
      passed: !!row?.passed,
      fault: row?.fault ?? null,
      against: row?.against ?? null,
      checks: row?.checks ?? [],
      metrics,
    };
  }
}

const turnedDownSince = (row: IdeaPageRow, no: TurnedDown | null) =>
  !!no && new Date(row.createdAt) <= new Date(no.at);

const withMetric = (page: OnePage, edit: IdeaPageEdit) =>
  edit.bet?.metricId
    ? { ...page, bet: { ...page.bet, metricId: edit.bet.metricId } }
    : page;
