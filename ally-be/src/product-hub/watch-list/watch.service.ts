import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AgentsBudgetService } from 'src/llm-agent/service/agents-budget.service';
import { LoggerService } from 'src/logger/logger.service';
import type { HubAgentSettings } from '../generator/generator.constants';
import {
  hubAgentSettings,
  monthLimitUsd,
  monthSpentUsd,
} from '../generator/generator.rules';
import {
  GENERATOR_STORE,
  type GeneratorStorePort,
} from '../generator/generator.store';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import {
  changesOf,
  changesQuestion,
  cleanDive,
  cleanWatchItem,
  DEFAULT_DIVE,
  diveQuestion,
  FIRST_PLACES,
  lookFrom,
  nameKey,
  suggestionsOf,
  suggestQuestion,
  bigQuestion,
  WATCH,
  WatchRuleError,
  type WatchInput,
} from './watch.rules';
import { sourcesOf, WATCH_SEARCH, type WatchSearchPort } from './watch-search';
import {
  WATCH_STORE,
  type WatchItemRow,
  type WatchStorePort,
} from './watch.store';

const GONE = 'That is no longer on the list.';
const BACKGROUND_SHARE = 0.8;

/**
 * 12-30 (owner): the outside world. The agent keeps a list of organisations and places, looks at
 * each once a week and keeps only what changed; what it finds is material for PRDs, never evidence
 * that someone has a problem (`CONTEXT_SOURCES`). People can add, take off, and ask for a closer
 * look. Off with the "Watch list" source, or the agent.
 */
@Injectable()
export class HubWatchListService {
  private readonly logger = LoggerService.getInstance(HubWatchListService.name);

  constructor(
    @Inject(WATCH_STORE) private readonly store: WatchStorePort,
    @Inject(WATCH_SEARCH) private readonly search: WatchSearchPort,
    @Inject(GENERATOR_STORE)
    private readonly generator: Pick<
      GeneratorStorePort,
      'settingsRaw' | 'spentSince'
    >,
    private readonly access: ProductHubAccessService,
    @Optional() private readonly agents?: AgentsBudgetService,
  ) {}

  // ── The page ───────────────────────────────────────────────────────────────

  async list(userId: number) {
    const [canEdit, s, items, findings] = await Promise.all([
      this.access.looksAfterSettings(userId),
      this.settings(),
      this.store.items(),
      this.store.findings(),
    ]);
    return {
      canEdit,
      /** Whether the weekly checks run. */
      on: this.on(s),
      items: items.map((i) => ({
        ...i,
        changes: findings.filter(
          (f) => f.itemId === i.id && f.kind === 'change',
        ),
        dives: findings.filter((f) => f.itemId === i.id && f.kind === 'dive'),
      })),
    };
  }

  async add(userId: number, input: WatchInput) {
    await this.assertEdit(userId);
    const item = this.checked(() => cleanWatchItem(input));
    if ((await this.store.items()).length >= WATCH.ITEMS_MAX)
      throw new ConflictException('The list is full. Take one off first.');
    if (!(await this.store.add(item, userId)))
      throw new ConflictException('That is on the list already.');
    return this.list(userId);
  }

  /** Kept, with what was found: the agent never adds it again. */
  async remove(userId: number, id: string) {
    await this.assertEdit(userId);
    if (!(await this.store.remove(id))) throw new NotFoundException(GONE);
    return this.list(userId);
  }

  /** A closer look now. The answer comes in a minute or so. */
  async look(userId: number, id: string, question?: string) {
    await this.assertEdit(userId);
    const item = (await this.store.items()).find((i) => i.id === id);
    if (!item) throw new NotFoundException(GONE);
    if ((await this.leftUsd(await this.settings(), 1)) < WATCH.MIN_LEFT_USD)
      throw new ConflictException("This month's budget is spent.");
    const asked =
      question?.replace(/\s+/g, ' ').trim().slice(0, WATCH.QUESTION_MAX) ||
      DEFAULT_DIVE;
    const dive = await this.store.askDive(id, asked, userId);
    if (!dive)
      throw new ConflictException(
        'The agent is already looking into this one.',
      );
    void this.dive(new Date(), dive).catch((e) => this.warn('look', e));
    return this.list(userId);
  }

  // ── The agent's own work, on its tick ──────────────────────────────────────

  async advance(s: HubAgentSettings, now = new Date()): Promise<void> {
    if (!this.on(s)) return;
    if ((await this.leftUsd(s, BACKGROUND_SHARE, now)) < WATCH.MIN_LEFT_USD)
      return;
    if (await this.store.claimSuggestion(now))
      await this.suggest().catch((e) => this.warn('suggestions', e));
    const due = await this.store.claimDue(now, WATCH.CHECKS_PER_TICK);
    await Promise.all([
      ...due.map((i) => this.check(i, now)),
      this.dive(now).catch((e) => this.warn('look', e)),
    ]);
  }

  private async check(item: WatchItemRow, now: Date): Promise<void> {
    try {
      const from = lookFrom(
        item.checkedAt ? new Date(item.checkedAt) : null,
        now,
      );
      const known = await this.store.known(item.id);
      const { passages } = await this.search.ask(changesQuestion(item, from), {
        deep: false,
      });
      const raw = await this.search.readChanges(
        item.name,
        from,
        now.toISOString().slice(0, 10),
        known,
        passages,
      );
      const changes = changesOf(raw, passages, { from, now, known });
      await this.store.checked(item.id, now, changes);
      this.logger.info(
        `[PRODUCT_HUB_WATCH] checked=${item.id} changes=${changes.length}`,
      );
      const big = changes.find((c) => c.big);
      const weekAgo = new Date(+now - 7 * 86_400_000);
      if (
        big &&
        (await this.store.ownDivesSince(weekAgo)) < WATCH.OWN_DIVES_PER_WEEK
      )
        await this.store.askDive(item.id, bigQuestion(big.text), null);
    } catch (e) {
      this.warn(`check of ${item.id}`, e);
      await this.store.checkFailed(item.id, now);
    }
  }

  private async suggest(): Promise<void> {
    const names = await this.store.names();
    const known = new Set(names.map(nameKey));
    for (const p of FIRST_PLACES)
      if (!known.has(nameKey(p.name))) await this.store.add(p, null, true);
    const room = WATCH.AGENT_ADDS_UNTIL - (await this.store.items()).length;
    if (room <= 0) return;
    const { passages } = await this.search.ask(suggestQuestion(names), {
      deep: true,
    });
    const found = suggestionsOf(
      await this.search.readOrganisations(passages),
      passages,
      [...names, ...FIRST_PLACES.map((p) => p.name)],
      room,
    );
    for (const item of found) await this.store.add(item, null, true);
    this.logger.info(`[PRODUCT_HUB_WATCH] added=${found.length}`);
  }

  private async dive(now: Date, id?: string): Promise<void> {
    const dive = await this.store.claimDive(now, id);
    if (!dive) return;
    try {
      const { text, passages } = await this.search.ask(
        diveQuestion(dive, dive.question),
        { deep: true },
      );
      const said = cleanDive(text);
      // Without a page behind it, it is only what the model remembers.
      await this.store.finishDive(
        dive.id,
        said && passages.length
          ? { text: said, sources: sourcesOf(passages) }
          : null,
      );
    } catch (e) {
      await this.store.finishDive(dive.id, null);
      throw e;
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private async settings(): Promise<HubAgentSettings> {
    return hubAgentSettings(await this.generator.settingsRaw());
  }

  private on(s: HubAgentSettings): boolean {
    return s.enabled && !!s.sources.watch_list;
  }

  /** What is left of the month; its own checks stop at 80%, as all background work does. */
  private async leftUsd(s: HubAgentSettings, share: number, now = new Date()) {
    return (
      monthLimitUsd(s) * share -
      (await monthSpentUsd(s, this.generator, this.agents, now))
    );
  }

  private async assertEdit(userId: number) {
    if (!(await this.access.looksAfterSettings(userId)))
      throw new ForbiddenException(
        'Only people who look after Settings can change the watch list.',
      );
  }

  private checked<T>(fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      if (e instanceof WatchRuleError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  private warn(what: string, e: unknown) {
    this.logger.warn(
      `[PRODUCT_HUB_WATCH] ${what} failed: ${String((e as Error)?.message).slice(0, 300)}`,
    );
  }
}
