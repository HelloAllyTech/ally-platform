import { planView } from '../generator/manage.rules';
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
import { AgentsBudgetService } from 'src/llm-agent/service/agents-budget.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  dailyRunCapUsd,
  hubAgentSettings,
  istDateOf,
  istDayStartOf,
  monthSpentUsd,
  runBudget,
} from '../generator/generator.rules';
import {
  draftPrdSections,
  GENERATOR_STORE,
  type GeneratedDraftRow,
  type GeneratorStorePort,
} from '../generator/generator.store';
import { prdSectionsText } from '../generator/mini-prd.rules';
import {
  GENERATED_DRAFT_DECISIONS,
  type GeneratedDraftDecisionPort,
} from '../owner-decisions/owner-decisions.hook';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionListRow,
  type OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';
import { HubBetResultsService } from '../outcomes/bet-result.service';
import { byStrength } from '../ranking/ranking.rules';
import { IDEA_PAGE_STORE, type IdeaPageStorePort } from './idea-page.store';
import { HubMetricsService } from './metrics.service';
import {
  applyEdit,
  betSentence,
  type ShelfEdit,
  draftVersion,
} from './one-page.rules';
import {
  PAGE_CHANGE_STORE,
  type PageChangeStorePort,
} from './page-changes.store';
import { SHELF } from './shelf.constants';
import { SHELF_ANSWERER, type ShelfAnswererPort } from './shelf-answerer';
import { SHELF_STORE, type ShelfStorePort } from './shelf.store';

const NOT_FOUND = 'That PRD does not exist.';
const DECIDED = 'It is no longer waiting for you.';
/** Why no more can be written now. */
const CANT_WRITE = {
  off: 'The Hub agent is off. Switch it on in Settings › Agent first.',
  budget_spent: "This month's budget is spent.",
  day_done: 'The agent has tried all it can today. Ask again tomorrow.',
};
const DAY_MS = 24 * 60 * 60_000;

/** What fills the next free place. */
export type ShelfNext =
  | 'full'
  | 'off'
  | 'writing'
  | 'looking'
  | 'soon'
  | 'day_done'
  | 'budget_spent';

/**
 * 12-30 (owner): the shelf. Up to ten PRDs wait for the product owner, and more when asked for:
 * people's own first, then the agent's strongest, then those that need work (the critic doubts them,
 * or a question is open). The next are written after each decision. Everyone in the Hub sees it; only a product owner decides, edits, asks or
 * wants more.
 */
@Injectable()
export class HubShelfService {
  private readonly logger = LoggerService.getInstance(HubShelfService.name);

  /** In flight, so a test (or shutdown) can wait for them. */
  readonly running = new Set<Promise<void>>();

  constructor(
    @Inject(SHELF_STORE) private readonly store: ShelfStorePort,
    @Inject(GENERATOR_STORE) private readonly drafts: GeneratorStorePort,
    @Inject(OWNER_DECISION_STORE)
    private readonly decisions: OwnerDecisionStorePort,
    private readonly metrics: HubMetricsService,
    private readonly toggles: FeatureToggleService,
    @Inject(SHELF_ANSWERER) private readonly answerer: ShelfAnswererPort,
    /** People's own pages (absent in older specs). */
    @Optional()
    @Inject(IDEA_PAGE_STORE)
    private readonly pages?: Pick<IdeaPageStorePort, 'one'>,
    /** 12-30: how often PRDs were approved, and paid off (absent in older specs). */
    @Optional() private readonly bets?: HubBetResultsService,
    /** 12-30: changes to approved PRDs that wait (absent in older specs). */
    @Optional()
    @Inject(PAGE_CHANGE_STORE)
    private readonly changes?: Pick<PageChangeStorePort, 'waiting'>,
    /** 12-30: the one budget for every agent (absent in older specs: the Hub's own). */
    @Optional() private readonly agents?: AgentsBudgetService,
    /** More were asked for (absent in older specs). */
    @Optional()
    @Inject(GENERATED_DRAFT_DECISIONS)
    private readonly generated?: Pick<GeneratedDraftDecisionPort, 'placeFree'>,
  ) {}

  /** `on: false`: no metric yet, so the Hub still works the old way. */
  /** 01-01: what the agent works towards now; null before its first plan. */
  async plan() {
    const row = (await this.drafts.planNow?.()) ?? null;
    return { plan: row && planView(row, await this.metrics.current()) };
  }

  async shelf(userId: number, now = new Date()) {
    const canDecide = (await this.decisions.ownerIds()).includes(userId);
    const metrics = await this.metrics.current();
    if (!metrics.length)
      return {
        on: false as const,
        canDecide,
        places: SHELF.PLACES,
        items: [],
        next: null,
        fellOut: [],
      };
    const rows = (await this.decisions.waiting(100)).filter((r) =>
      r.origin === 'manual'
        ? r.ideaState === 'in_interview'
        : !!r.generatedDraftId,
    );
    const place = (r: OwnerDecisionListRow) => ({
      rank: r.rank ?? null,
      notNowAt: r.notNowAt ?? null,
      supportedAt: r.supportedAt ?? null,
      submittedAt: r.submittedAt,
    });
    // Changes to approved PRDs go first, whatever else waits: someone is building it now.
    const changed = (await this.changes?.waiting()) ?? [];
    const shown = (
      await Promise.all(
        rows.map(async (r) => ({
          r,
          d:
            r.origin === 'agent'
              ? await this.drafts.draft(r.generatedDraftId!)
              : null,
        })),
      )
    )
      // One from before the shelf is on its way back through the checks.
      .filter(({ r, d }) => r.origin !== 'agent' || d?.onePage);
    // People's own first, then the strongest, and those that need work last.
    const unanswered = (d: GeneratedDraftRow | null) =>
      (d?.questions ?? []).filter((q) => q.status === 'asked').length;
    const needsWork = (d: GeneratedDraftRow | null) =>
      Number(!!d?.onePage?.critic?.doubted || unanswered(d) > 0);
    shown.sort(
      (a, b) =>
        Number(!!a.d) - Number(!!b.d) ||
        needsWork(a.d) - needsWork(b.d) ||
        byStrength(place(a.r), place(b.r)),
    );
    const back = changed.map((c) => ({
      kind: 'change' as const,
      decisionId: c.id,
      code: c.code,
      title: c.title,
      from: c.askedByName,
      since: c.askedAt,
      why: c.why,
      changed: c.changed,
      before: {
        bet: c.before.bet,
        metric: c.before.metric,
        effort: c.before.effort.size,
      },
      bet: c.page.bet,
      metric: c.page.metric,
      effort: c.page.effort.size,
      check: c.page.check.kind,
    }));
    const items = [];
    for (const { r, d } of shown) {
      if (!d) {
        const page = r.ideaPageId
          ? (await this.pages?.one(r.ideaPageId))?.onePage
          : null;
        items.push({
          kind: 'person' as const,
          decisionId: r.id,
          ideaId: r.ideaId,
          title: r.title,
          summary: r.ideaWords ?? null,
          from: r.ownerName,
          since: r.submittedAt,
          // Absent on one sent before there was a metric.
          ...(page && {
            bet: page.bet,
            metric: page.metric,
            effort: page.effort.size,
            check: page.check.kind,
          }),
        });
        continue;
      }
      const p = d.onePage!;
      items.push({
        kind: 'agent' as const,
        decisionId: r.id,
        draftId: d.id,
        title: d.title,
        summary: d.summary,
        bet: p.bet,
        metric: p.metric,
        effort: p.effort.size,
        check: p.check.kind,
        /** What the critic doubts most, to weigh before opening it. */
        doubt: p.critic?.open[0] ?? null,
        /** False: the critic doubts the bet, or a question about it has no answer yet. */
        ready: !needsWork(d),
        openQuestions: unanswered(d),
        since: r.submittedAt,
        sentBackWith: d.againComment ?? null,
        /** Sent back with an approval, so it covers what was read. */
        version: draftVersion(d),
      });
    }
    const places = await this.store.places(istDateOf(now));
    return {
      on: true as const,
      canDecide,
      places,
      items: [...back, ...items],
      next: await this.next(back.length + items.length, places, now),
      record: (await this.bets?.record(now)) ?? null,
      fellOut: await this.store.fellOut(
        new Date(now.getTime() - SHELF.FELL_OUT_DAYS * DAY_MS),
      ),
    };
  }

  /** 12-30 (owner): more of them today, on top of those already waiting or on their way. */
  async more(userId: number, now = new Date()) {
    await this.assertOwner(userId);
    const s = await this.shelf(userId, now);
    if (!s.on) throw new ConflictException('There is no metric yet.');
    if (s.next === 'off' || s.next === 'budget_spent' || s.next === 'day_done')
      throw new ConflictException(CANT_WRITE[s.next]);
    await this.store.askForPlaces(
      istDateOf(now),
      Math.max(s.places, s.items.length) + SHELF.MORE,
    );
    this.generated?.placeFree?.(true);
    this.logger.info(`[PRODUCT_HUB_SHELF] more asked by=${userId}`);
    return this.shelf(userId, now);
  }

  private async assertOwner(userId: number) {
    if (
      !(await this.decisions.ownerIds()).includes(userId) ||
      !(await this.toggles.hasToggle(userId, FeatureToggleKey.PRODUCT_HUB))
    )
      throw new ForbiddenException('Only the product owner can do this.');
  }

  private async next(
    filled: number,
    places: number,
    now: Date,
  ): Promise<ShelfNext> {
    if (filled >= places) return 'full';
    const s = hubAgentSettings(await this.drafts.settingsRaw());
    if (!s.enabled) return 'off';
    const run = await this.drafts.runningRun();
    if (run) return run.trigger === 'candidate' ? 'writing' : 'looking';
    const spent = await monthSpentUsd(s, this.drafts, this.agents, now, true);
    if ('skip' in runBudget(s, spent, dailyRunCapUsd(s))) return 'budget_spent';
    if (
      (await this.store.writesSince(istDayStartOf(now))) >= SHELF.WRITES_PER_DAY
    )
      return 'day_done';
    return (await this.store.backlog()) ? 'soon' : 'looking';
  }

  // ── Changing it by hand, and asking about it ───────────────────────────────

  async edit(userId: number, draftId: string, edit: ShelfEdit) {
    // Someone else's change in between is kept: this one is made again on top of it.
    for (let tries = 0; tries < 3; tries++) {
      const d = await this.waiting(userId, draftId);
      const before = {
        title: d.title,
        onePage: d.onePage!,
        miniPrd: d.miniPrd ?? null,
      };
      const out = applyEdit(before, edit);
      if (typeof out === 'string') throw new BadRequestException(out);
      if (!out.changed.length) return { changed: [] };
      if (await this.store.saveEdit(draftId, out, { userId, before })) {
        this.logger.info(
          `[PRODUCT_HUB_SHELF] edited draft=${draftId} by=${userId} parts=${out.changed.length}`,
        );
        return { changed: out.changed };
      }
    }
    throw new ConflictException(
      'Someone else is changing it too. Look again, then save.',
    );
  }

  /** The questions and changes on it, oldest first, for everyone who sees the page. */
  async talk(draftId: string) {
    const d = await this.drafts.draft(draftId);
    if (!d?.onePage) throw new NotFoundException(NOT_FOUND);
    return { talk: await this.store.talk(draftId) };
  }

  async ask(userId: number, draftId: string, questionIn: string) {
    const d = await this.waiting(userId, draftId);
    const question = questionIn.trim();
    if (!question) throw new BadRequestException('Write your question first.');
    const asked = await this.store.ask(
      draftId,
      userId,
      question,
      istDayStartOf(new Date()),
    );
    if (asked === 'busy')
      throw new ConflictException('The last question is still being answered.');
    if (asked === 'day_done')
      throw new ConflictException(
        `That is ${SHELF.ASKS_PER_DAY} questions today. Ask again tomorrow.`,
      );
    const { id } = asked;
    const run = this.reply(id, d, question).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_SHELF] question ${id} not answered: ${(e as Error)?.message}`,
      ),
    );
    this.running.add(run);
    void run.finally(() => this.running.delete(run));
    return { id };
  }

  private async reply(id: string, d: GeneratedDraftRow, question: string) {
    let said: string | null = null;
    try {
      const signals = await this.drafts.signals(d.id);
      const earlier = (await this.store.talk(d.id))
        .filter((t) => t.kind === 'question' && t.reply)
        .slice(-6)
        .map((t) => `Q: ${t.body}\nA: ${t.reply}`)
        .join('\n\n');
      said = await this.answerer.answer({
        draftId: d.id,
        question,
        earlier,
        proposal: proposalText(
          d,
          signals.map((s) => ({
            source: s.source,
            text: s.quote ?? s.noteBody ?? '',
          })),
        ),
      });
    } finally {
      await this.store.answer(id, said);
    }
  }

  /** The draft, when this person may decide it and it still waits. */
  private async waiting(
    userId: number,
    draftId: string,
  ): Promise<GeneratedDraftRow> {
    await this.assertOwner(userId);
    const d = await this.drafts.draft(draftId);
    if (!d?.onePage) throw new NotFoundException(NOT_FOUND);
    if (d.state !== 'with_owner') throw new ConflictException(DECIDED);
    return d;
  }
}

/** The whole proposal as the answerer reads it: the page, then the PRD, then its sources. */
export function proposalText(
  d: GeneratedDraftRow,
  signals: { source: string; text: string }[],
): string {
  const p = d.onePage!;
  return [
    `Title: ${d.title}`,
    `Summary: ${d.summary}`,
    `The bet: ${betSentence(p)}`,
    `The metric: ${p.metric.name}. ${p.metric.how}`,
    `Strongest objection: ${p.objection.text}`,
    `Answer to it: ${p.objection.answer}`,
    `Effort: ${p.effort.size}. ${p.effort.why}`,
    `What people would see: ${p.sees.join(' ')}`,
    `How the result is checked: ${p.check.kind === 'ab_test' ? 'A/B test' : 'before and after'}. ${p.check.how} ${p.check.why}`,
    p.critic
      ? `What the critic said: ${p.critic.believable} ${p.critic.objectionAnswered} ${p.critic.notBuilt} ${p.critic.checkable}`
      : '',
    p.critic?.open?.length
      ? `What the critic still wanted better: ${p.critic.open.join(' ')}`
      : '',
    prdSectionsText(draftPrdSections(d)),
    `Sources:\n${signals
      .filter((s) => s.text.trim())
      .map(
        (s) =>
          `- (${s.source}) ${s.text.replace(/\s+/g, ' ').trim().slice(0, 600)}`,
      )
      .join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
