import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  STRATEGY_LINK,
  type StrategyLinkPort,
} from '../interview/strategy-link.service';
import { ProductHubSettingsService } from '../service/product-hub-settings.service';
import {
  GENERATOR_LIMITS as L,
  type HubAgentSettings,
} from './generator.constants';
import { QUESTION_RANK } from '../question-budget/question-budget.rules';
import { QuestionBudgetService } from '../question-budget/question-budget.service';
import { goalSpecOf } from './generator.rules';
import { HubGeneratorService } from './generator.service';
import {
  LEARNING,
  learningProposals,
  promotions,
  silentLanes,
} from './learning.rules';
import {
  LEARNING_STORE,
  type AgentProposalRow,
  type LearningStorePort,
} from './learning.store';

const day = 24 * 60 * 60_000;
const GONE = 'That suggestion is no longer waiting for you.';

export const LEARNING_TICK = {
  interval: 'daily',
  task: 'product_hub_agent_learning',
} as const;

/** What a product owner can say to each kind of proposal. */
export const PROPOSAL_CHOICES = {
  bar: ['apply', 'dismiss'],
  source_weight: ['apply', 'dismiss'],
  theme_bucket: ['apply', 'dismiss'],
  strategy: ['make_bet', 'not_strategy', 'not_yet'],
} as const;
type Choice = 'apply' | 'dismiss' | 'make_bet' | 'not_strategy' | 'not_yet';

/**
 * Piece 10 (design, 12-18): the Hub agent learns, and a product owner decides. Once a day, with
 * the Hub agent and its candidate cards on:
 * - monthly, once 30 decisions came in since the last time, code proposes a new evidence bar, a
 *   source's ranking weight, or leaving out a theme turned down as off strategy (never the
 *   weekly mix);
 * - an emerging theme with enough accepted Opportunities from enough kinds of source gets a
 *   "Could this be a strategy?" card: Make it a bet files a card for the Strategy Agent's owner
 *   and counts the theme as a lane meanwhile; Not strategy; Not yet asks again later;
 * - a lane with nothing accepted for Settings' weeks is reported to the Strategy Agent's owner.
 * Cards reach only people who hold the Hub (CONTEXT rule 9). No model call.
 */
@Injectable()
export class HubAgentLearningService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    HubAgentLearningService.name,
  );

  constructor(
    @Inject(LEARNING_STORE) private readonly store: LearningStorePort,
    private readonly generator: HubGeneratorService,
    private readonly settingsService: ProductHubSettingsService,
    @Optional()
    @Inject(STRATEGY_LINK)
    private readonly strategy?: StrategyLinkPort,
    /** 12-29: the day's questions for whoever decides (absent in older specs: no limit). */
    @Optional() private readonly budget?: QuestionBudgetService,
  ) {}

  onModuleInit(): void {
    this.budget?.registerSource('hub-learning', async (userId) =>
      (await this.openProposals(userId)).map((p) => ({
        kind: 'proposal' as const,
        id: p.id,
        rank: QUESTION_RANK.low,
        since: p.since,
      })),
    );
    scheduledTaskRegistry.register(
      LEARNING_TICK.interval,
      LEARNING_TICK.task,
      async () => {
        await this.pass();
      },
    );
  }

  /** The daily pass. Each part fails alone. */
  async pass(now = new Date()) {
    const s = await this.generator.settings();
    const out = { skipped: true, proposed: 0, strategy: 0, silent: 0 };
    if (!s.enabled || !s.candidateCards) return out;
    if (!(await this.generator.ownersWithHub()).length) return out;
    out.skipped = false;
    const part = async (name: string, fn: () => Promise<number>) => {
      try {
        return await fn();
      } catch (e) {
        this.logger.warn(
          `[PRODUCT_HUB_LEARNING] ${name} failed: ${(e as Error)?.message}`,
        );
        return 0;
      }
    };
    out.proposed = await part('tuning', () => this.tune(s, now));
    out.strategy = await part('promotion', () => this.promote(s));
    out.silent = await part('quiet lanes', () => this.reportSilent(s, now));
    if (out.proposed || out.strategy || out.silent)
      this.logger.info(
        `[PRODUCT_HUB_LEARNING] proposed=${out.proposed} strategy=${out.strategy} silent=${out.silent}`,
      );
    return out;
  }

  /** Monthly, after 30 decisions: the bar, a source's weight, a theme to leave out. */
  async tune(s: HubAgentSettings, now: Date): Promise<number> {
    const last = await this.store.lastOf('learning');
    if (
      last &&
      now.getTime() - new Date(last.createdAt).getTime() <
        LEARNING.TUNING_EVERY_DAYS * day
    )
      return 0;
    const since = last ? new Date(last.createdAt) : new Date(0);
    const decisions = await this.store.decisionsSince(since);
    if (decisions < L.LEARNING_MIN_DECISIONS) return 0;
    const items = await this.store.decided(new Date(now.getTime() - 180 * day));
    let n = 0;
    for (const p of learningProposals(items, s)) {
      const open = await this.store.lastOf(p.kind, p.subject);
      if (open?.status === 'proposed') continue;
      await this.store.insert(p);
      n += 1;
    }
    await this.store.insert({
      kind: 'learning',
      subject: 'monthly',
      payload: { decisions, judged: items.length, proposals: n },
      status: 'applied',
    });
    return n;
  }

  /** "Could this be a strategy?": once per theme (Not yet asks again when it is due). */
  async promote(s: HubAgentSettings): Promise<number> {
    let n = 0;
    for (const p of promotions(await this.store.accepted(), s)) {
      if (await this.store.lastOf('strategy', p.themeKey)) continue;
      await this.store.insert({
        kind: 'strategy',
        subject: p.themeKey,
        payload: {
          accepts: p.accepts,
          sources: p.sources,
          titles: p.titles.slice(0, 5),
        },
      });
      n += 1;
    }
    return n;
  }

  /** A lane with nothing accepted in the window, once a window, to the Strategy Agent's owner. */
  async reportSilent(s: HubAgentSettings, now: Date): Promise<number> {
    if (!this.strategy?.fileNote) return 0;
    const cutoff = new Date(now.getTime() - s.laneSilentWeeks * 7 * day);
    const { lanes } = goalSpecOf(
      (await this.strategy.statements()).statements,
      s,
    );
    const silent = silentLanes(
      lanes,
      await this.store.acceptedLaneIds(cutoff),
      await this.store.firstCandidatesAt(),
      cutoff,
    );
    if (!silent.length) return 0;
    const owner = await this.strategy.owner();
    // Rule 9: only someone who holds the Hub hears from it.
    if (!owner || !(await this.generator.hasHub(owner.userId))) return 0;
    let n = 0;
    for (const lane of silent) {
      const last = await this.store.lastOf('lane_silent', lane.id);
      if (last && new Date(last.createdAt) > cutoff) continue;
      const id = await this.store.insert({
        kind: 'lane_silent',
        subject: lane.id,
        payload: { statement: lane.statement, weeks: s.laneSilentWeeks },
        status: 'applied',
      });
      const cardId = await this.strategy.fileNote({
        text: `Nothing serving "${lane.statement.slice(0, 200)}" has been accepted in the Product Hub for ${s.laneSilentWeeks} weeks. Is it still a lane?`,
        why: 'The Hub agent proposes work in each strategy lane every week; nobody has taken any up for this one. The Hub keeps proposing it until the strategy changes.',
        refId: id,
        affects: [lane.id],
        options: [
          {
            id: 'keep',
            label: 'Keep it: the work just hasn’t come yet',
            consequence: 'The lane stays as it is.',
          },
          {
            id: 'rethink',
            label: 'Look at this again',
            consequence: 'The statement needs another look.',
          },
        ],
      });
      await this.store.decide(id, ['applied'], 'applied', owner.userId, {
        strategyCardId: cardId,
      });
      n += 1;
    }
    return n;
  }

  // ── The product owners ─────────────────────────────────────────────────────

  private async assertOwner(userId: number) {
    if (!(await this.generator.hasHub(userId)))
      throw new ForbiddenException(
        'The Product Hub is not available for your account.',
      );
    if (!(await this.generator.ownersWithHub()).includes(userId))
      throw new ForbiddenException(
        'Only the product owners decide on the Hub agent’s suggestions.',
      );
  }

  /** What waits on me as a product owner: tuning suggestions and strategy questions. */
  async proposalsFor(userId: number, now = new Date()) {
    const open = await this.openProposals(userId, now);
    return this.budget
      ? this.budget.only(userId, 'proposal', open, (p) => p.id)
      : open;
  }

  /** Every one of them, whatever the day's limit. */
  private async openProposals(userId: number, now = new Date()) {
    if (!(await this.generator.hasHub(userId))) return [];
    if (!(await this.generator.ownersWithHub()).includes(userId)) return [];
    return (await this.store.open(now)).map((p) => this.view(p));
  }

  private view(p: AgentProposalRow) {
    return {
      id: p.id,
      kind: p.kind as keyof typeof PROPOSAL_CHOICES,
      subject: p.subject,
      payload: p.payload,
      choices: [
        ...(PROPOSAL_CHOICES[p.kind as keyof typeof PROPOSAL_CHOICES] ?? []),
      ],
      since: p.createdAt,
    };
  }

  async decide(userId: number, id: string, choice: unknown) {
    await this.assertOwner(userId);
    const p = await this.store.proposal(id);
    if (!p) throw new NotFoundException(GONE);
    const allowed = PROPOSAL_CHOICES[
      p.kind as keyof typeof PROPOSAL_CHOICES
    ] as readonly string[] | undefined;
    if (!allowed?.includes(String(choice)))
      throw new BadRequestException('That choice is not offered here.');
    const due =
      p.status === 'not_yet' &&
      p.askAgainAt &&
      new Date(p.askAgainAt) <= new Date();
    if (p.status !== 'proposed' && !due) throw new ConflictException(GONE);
    const from = [p.status];
    const c = choice as Choice;
    if (c === 'dismiss' || c === 'not_strategy')
      return this.moved(
        await this.store.decide(
          id,
          from,
          c === 'dismiss' ? 'dismissed' : 'not_strategy',
          userId,
        ),
      );
    const s = await this.generator.settings();
    if (c === 'not_yet')
      return this.moved(
        await this.store.decide(id, from, 'not_yet', userId, {
          askAgainAt: new Date(Date.now() + s.strategyAskAgainWeeks * 7 * day),
        }),
      );
    if (c === 'apply') {
      // Through Settings, so the change is audited and checked like any edit.
      await this.settingsService.updateHubAgent(this.patchOf(p, s), userId);
      return this.moved(await this.store.decide(id, from, 'applied', userId));
    }
    // make_bet: the theme counts as a lane now; the Strategy Agent's owner decides the bet.
    await this.settingsService.updateHubAgent(
      { themeBuckets: { ...s.themeBuckets, [p.subject]: 'lane' } },
      userId,
    );
    let cardId: string | null = null;
    const owner = this.strategy?.fileNote ? await this.strategy.owner() : null;
    if (owner && (await this.generator.hasHub(owner.userId))) {
      const titles = (p.payload.titles as string[] | undefined) ?? [];
      cardId = await this.strategy!.fileNote!({
        text: `The Product Hub keeps accepting work on "${p.subject.replace(/[-_]+/g, ' ')}" (${titles
          .slice(0, 3)
          .map((t) => `"${t}"`)
          .join(', ')}), outside every current bet. Should it be a bet?`,
        why: `${p.payload.accepts ?? 0} Opportunities accepted from ${((p.payload.sources as string[]) ?? []).length} kinds of evidence. A product owner asked for this; the Hub treats it as a lane until you decide.`,
        refId: p.id,
        affects: [],
        options: [
          {
            id: 'add_bet',
            label: 'Make it a bet',
            consequence: 'Add a bet for it in the strategy.',
          },
          {
            id: 'not_now',
            label: 'Not a bet for now',
            consequence: 'The strategy stays as it is.',
          },
        ],
      });
    }
    const row = this.moved(
      await this.store.decide(id, from, 'made_bet', userId, {
        strategyCardId: cardId,
      }),
    );
    return { ...row, filed: !!cardId };
  }

  private patchOf(p: AgentProposalRow, s: HubAgentSettings) {
    const proposed = p.payload.proposed;
    if (p.kind === 'bar') return { evidenceMinSignals: proposed };
    if (p.kind === 'source_weight')
      return { sourceWeights: { [p.subject]: proposed } };
    return { themeBuckets: { ...s.themeBuckets, [p.subject]: proposed } };
  }

  private moved(row: AgentProposalRow | null) {
    if (!row) throw new ConflictException(GONE);
    return { id: row.id, status: row.status };
  }
}
