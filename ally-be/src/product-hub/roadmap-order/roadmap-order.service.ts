import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { goalSpecOf } from '../generator/generator.rules';
import { HubGeneratorService } from '../generator/generator.service';
import {
  STRATEGY_LINK,
  type StrategyLinkPort,
} from '../interview/strategy-link.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import {
  currentOrder,
  moveTo,
  OPEN_STAGES,
  orderDue,
  orderFingerprint,
  placeOrder,
  readOrder,
  ROADMAP_ORDER as R,
  type OrderItem,
  type OrderRow,
} from './roadmap-order.rules';
import {
  ROADMAP_ORDER_STORE,
  type RoadmapOrderStorePort,
} from './roadmap-order.store';
import {
  ROADMAP_ORDER_WRITER,
  type RoadmapOrderWriterPort,
} from './roadmap-order.writer';

export const ROADMAP_ORDER_TICK = {
  interval: '15min',
  task: 'product_hub_roadmap_order',
} as const;

const NOT_OPEN = 'Only an open Opportunity has a place in the order.';
const NO_RIGHTS = 'Only a product owner can change the order of the Roadmap.';

/**
 * Keeps the Roadmap in order (12-23, owner). An agent orders every open Opportunity, best next
 * first, with a one-line reason each: when one lands, moves stage, or changes leader, goal, month
 * or size, and once a day besides. Code keeps an answer only when it places every one exactly once
 * (one retry, else the order stays as it was). A product owner can put one somewhere: it stays
 * there and the agent orders the rest around it until they hand it back. It never changes a stage,
 * a leader or a date. Runs only with the Hub agent on and a product owner who holds the Hub.
 */
@Injectable()
export class RoadmapOrderService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(RoadmapOrderService.name);

  constructor(
    @Inject(ROADMAP_ORDER_STORE) private readonly store: RoadmapOrderStorePort,
    @Inject(ROADMAP_ORDER_WRITER)
    private readonly writer: RoadmapOrderWriterPort,
    private readonly opportunities: OpportunitiesService,
    private readonly generator: HubGeneratorService,
    private readonly access: ProductHubAccessService,
    @Optional()
    @Inject(STRATEGY_LINK)
    private readonly strategy?: StrategyLinkPort,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register(
      ROADMAP_ORDER_TICK.interval,
      ROADMAP_ORDER_TICK.task,
      async () => {
        await this.pass();
      },
    );
  }

  /** The open Opportunities as the board shows them (an imported one's stage is its old item's). */
  private async open(userId: number): Promise<OrderItem[]> {
    const { items } = await this.opportunities.feed(userId);
    return items
      .filter((x) => OPEN_STAGES.includes(x.stage))
      .map((x) => ({
        code: x.code,
        title: x.title,
        type: x.type,
        stage: x.stage,
        leaderUserId: x.leader?.userId ?? null,
        goalId: x.goalId,
        plannedMonth: x.plannedMonth,
        size: x.size,
        becameAt: x.becameAt,
      }));
  }

  /** One look: orders them when something changed. Never throws. */
  async pass(now = new Date()): Promise<'idle' | 'ordered' | 'failed'> {
    try {
      const s = await this.generator.settings();
      if (!s.enabled) return 'idle';
      const [owner] = await this.generator.ownersWithHub();
      if (owner == null) return 'idle';
      const items = await this.open(owner);
      const [rows, last, passesToday] = await Promise.all([
        this.store.rows(),
        this.store.lastPass(),
        this.store.passesSince(new Date(now.getTime() - 24 * 60 * 60_000)),
      ]);
      if (!orderDue({ items, rows, last, passesToday, now })) return 'idle';
      return await this.order(items, rows, s, now);
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_ROADMAP_ORDER] pass failed: ${(e as Error)?.message}`,
      );
      return 'failed';
    }
  }

  private async order(
    items: OrderItem[],
    rows: OrderRow[],
    s: Parameters<typeof goalSpecOf>[1],
    now: Date,
  ): Promise<'ordered' | 'failed'> {
    const codes = currentOrder(items, rows).slice(0, R.ITEMS_MAX);
    const call = {
      items: await this.itemsText(items, rows, codes, now),
      goals: await this.goalsText(s),
      today: now.toISOString().slice(0, 10),
    };
    let costUsd = 0;
    let model: string | null = null;
    let why = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      let answer: Awaited<ReturnType<RoadmapOrderWriterPort['order']>>;
      try {
        answer = await this.writer.order({
          ...call,
          ...(why ? { feedback: why } : {}),
        });
      } catch (e) {
        why = (e as Error)?.message ?? 'The model call failed.';
        break;
      }
      costUsd += answer.costUsd;
      model = answer.model;
      const read = readOrder(answer.text, codes);
      if (!read.ok) {
        why = read.why;
        continue;
      }
      // Read again under the lock: a person may have moved one while the model was thinking.
      await this.store.write((fresh) => {
        const pins = new Map(
          fresh.filter((r) => r.pinnedBy != null).map((r) => [r.code, r]),
        );
        return placeOrder(
          currentOrder(items, fresh),
          new Set(pins.keys()),
          read.order,
        ).map((code, i) => ({
          code,
          position: i + 1,
          reason: pins.has(code) ? null : (read.reasons.get(code) ?? null),
          pinnedBy: pins.get(code)?.pinnedBy ?? null,
          pinnedAt: pins.get(code)?.pinnedAt ?? null,
        }));
      });
      await this.store.addPass({
        status: 'ordered',
        fingerprint: orderFingerprint(items),
        items: codes.length,
        model,
        costUsd,
        error: null,
      });
      this.logger.info(
        `[PRODUCT_HUB_ROADMAP_ORDER] ordered ${codes.length} (${model}, $${costUsd.toFixed(4)})`,
      );
      return 'ordered';
    }
    await this.store.addPass({
      status: 'failed',
      fingerprint: orderFingerprint(items),
      items: codes.length,
      model,
      costUsd,
      error: why,
    });
    this.logger.warn(`[PRODUCT_HUB_ROADMAP_ORDER] kept the old order: ${why}`);
    return 'failed';
  }

  private async itemsText(
    items: OrderItem[],
    rows: OrderRow[],
    codes: string[],
    now: Date,
  ): Promise<string> {
    const by = new Map(items.map((x) => [x.code, x]));
    const row = new Map(rows.map((r) => [r.code, r]));
    const prd = await this.store.prdFacts(codes);
    // Which ones share a leader, never who that is.
    const leader = (x: OrderItem) => {
      if (x.leaderUserId == null) return 'No leader yet.';
      const same = codes.filter(
        (c) => c !== x.code && by.get(c)!.leaderUserId === x.leaderUserId,
      );
      return same.length
        ? `Has a leader, the same as ${same.join(', ')}.`
        : 'Has a leader.';
    };
    const stage: Record<string, string> = {
      to_build: 'Opportunity, not accepted for building yet',
      accepted: 'Accepted for building',
      building: 'Being built now',
    };
    return codes
      .map((code, i) => {
        const x = by.get(code)!;
        const f = prd.get(code);
        const r = row.get(code);
        const days = Math.floor(
          (now.getTime() - new Date(x.becameAt).getTime()) / 86_400_000,
        );
        return [
          `${code}: ${x.title}`,
          `Stage: ${stage[x.stage]}. ${leader(x)} On the Roadmap for ${days} days.`,
          [
            x.type && `Type: ${x.type}`,
            x.size && `Size: ${x.size.toUpperCase()}`,
            x.plannedMonth && `Planned for ${x.plannedMonth}`,
          ]
            .filter(Boolean)
            .join('. '),
          f?.summary && `About: ${f.summary.slice(0, R.SUMMARY_MAX)}`,
          f?.dependsOn && `Depends on: ${f.dependsOn.slice(0, R.DEPENDS_MAX)}`,
          r?.pinnedBy != null
            ? `Place now: ${i + 1}, put there by a person (it stays there).`
            : r
              ? `Place now: ${i + 1}.${r.reason ? ` Reason then: ${r.reason}` : ''}`
              : 'Place now: none, it is new.',
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n\n');
  }

  private async goalsText(
    s: Parameters<typeof goalSpecOf>[1],
  ): Promise<string> {
    const statements = this.strategy
      ? (await this.strategy.statements().catch(() => ({ statements: [] })))
          .statements
      : [];
    const { lanes, nonGoals } = goalSpecOf(statements, s);
    const lines = [
      ...lanes
        .slice(0, R.GOALS_MAX)
        .map(
          (l) =>
            `- ${l.statement}${l.status === 'decided' ? '' : ' (not decided yet)'}`,
        ),
      ...nonGoals
        .slice(0, R.GOALS_MAX)
        .map((n) => `- We won't do: ${n.statement}`),
    ];
    return lines.join('\n') || 'None written yet.';
  }

  // ── A person's own placement ───────────────────────────────────────────────

  /** Puts one at a place (1 is first), where it stays until it is handed back to the agent. */
  async move(userId: number, code: string, position: number) {
    const { items, item } = await this.editable(userId, code);
    await this.store.write((rows) => {
      const by = new Map(rows.map((r) => [r.code, r]));
      return moveTo(currentOrder(items, rows), item.code, position).map(
        (c, i) => ({
          code: c,
          position: i + 1,
          reason: c === item.code ? null : (by.get(c)?.reason ?? null),
          pinnedBy: c === item.code ? userId : (by.get(c)?.pinnedBy ?? null),
          pinnedAt:
            c === item.code ? new Date() : (by.get(c)?.pinnedAt ?? null),
        }),
      );
    });
    return { ok: true };
  }

  /** Hands one back: the agent places it at its next look (within 15 minutes). */
  async release(userId: number, code: string) {
    const { item } = await this.editable(userId, code);
    await this.store.write((rows) =>
      rows
        .filter((r) => r.code === item.code && r.pinnedBy != null)
        .map((r) => ({ ...r, reason: null, pinnedBy: null, pinnedAt: null })),
    );
    return { ok: true };
  }

  private async editable(userId: number, code: string) {
    const items = await this.open(userId); // checks PRODUCT_HUB
    if (!(await this.mayOrder(userId))) throw new ForbiddenException(NO_RIGHTS);
    const item = items.find((x) => x.code === code.trim().toUpperCase());
    if (!item) throw new NotFoundException(NOT_OPEN);
    return { items, item };
  }

  /** Product owners, and whoever may edit the Hub's Settings. */
  private async mayOrder(userId: number): Promise<boolean> {
    return (
      (await this.access.canEdit(userId)) ||
      (await this.generator.ownersWithHub()).includes(userId)
    );
  }

  /** The Roadmap feed with each open one's place, reason and who put it there. */
  async feed(userId: number) {
    const feed = await this.opportunities.feed(userId);
    const [rows, canOrder] = await Promise.all([
      this.store.rows().catch(() => [] as OrderRow[]),
      this.mayOrder(userId).catch(() => false),
    ]);
    const open = feed.items.filter((x) => OPEN_STAGES.includes(x.stage));
    const at = new Map(currentOrder(open, rows).map((c, i) => [c, i + 1]));
    const by = new Map(rows.map((r) => [r.code, r]));
    const names = await this.opportunities.names(
      rows.map((r) => r.pinnedBy).filter((x): x is number => x != null),
    );
    return {
      ...feed,
      canOrder,
      items: feed.items.map((x) => {
        const position = at.get(x.code);
        const r = by.get(x.code);
        return {
          ...x,
          order: position
            ? {
                position,
                reason: r?.reason ?? null,
                setBy:
                  r?.pinnedBy != null
                    ? {
                        userId: r.pinnedBy,
                        name: names.get(r.pinnedBy) ?? null,
                      }
                    : null,
                at: r ? (r.pinnedAt ?? r.updatedAt) : null,
              }
            : null,
        };
      }),
    };
  }
}
