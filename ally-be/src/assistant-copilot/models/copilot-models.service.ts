import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import {
  CostEstimate,
  WalletService,
} from 'src/billing/service/wallet.service';
import type { UsageGroup } from 'src/billing/util/usage-groups';
import { ChatbotService } from 'src/chatbot/service/chatbot.service';
import type { ChatbotTestOverride } from 'src/chatbot/service/chatbot.service';
import { maskForStaff } from 'src/chatbot/privacy/staff-quotes';
import { CrisisSuiteService } from 'src/bot-draft/checkup/crisis-suite.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import type { ShelfPart } from 'src/shelf/part-format';
import { withDesignedPart } from 'src/shelf/designer';
import { botLanguages } from 'src/shelf/shelf.service';
import { WorkingCopyService } from 'src/bot-draft/working-copy/working-copy.service';
import { RecipeViewService } from 'src/llm/router/recipe/recipe-view.service';
import type {
  PartAiView,
  RecipeView,
} from 'src/llm/router/recipe/recipe-view.service';
import { RecipeRehearsalService } from 'src/llm/router/recipe/recipe-rehearsal.service';
import { withRecipeOverride } from 'src/llm/router/recipe/recipe.context';
import {
  jobsForPart,
  parseRecipe,
  type PartAi,
  type PartRef,
  type Recipe,
} from 'src/llm/router/recipe/recipe.types';
import { toOpenRouterModel } from 'src/llm/router/openrouter-model';
import {
  asModelChoice,
  ModelRouterSettingsService,
} from 'src/llm/router/model-router-settings.service';
import { resolvePartModel } from 'src/llm/router/recipe/recipe-resolve';
import { allyModelFor } from 'src/llm/router/recipe/ally-model';
import { LoggerService } from 'src/logger/logger.service';
import { AssistantCopilotBeforeAfterService } from '../service/assistant-copilot-before-after.service';
import { AssistantCopilotMessageRepository } from '../repository/assistant-copilot.repository';
import { AssistantCopilotSessionRepository } from '../repository/assistant-copilot.repository';
import {
  copilotModelsEnabled,
  countVerdicts,
  PairVerdict,
  PartChange,
  PlainVerdict,
  sampleSize,
  testGate,
  TestGate,
  VerdictCounts,
} from './copilot-models';
import { partForScreen, PartScreen, partScreens } from './part-screens';

/** One model as an options card lists it. Figures from the cost function and the bench. */
export interface ModelOption {
  model: string;
  current: boolean;
  available: boolean;
  /** The server's reason it can't be chosen now (`router_off`, `unpriced`, `not_routed`). */
  reason: string | null;
  cost: CostEstimate;
  /** The latest finished bench run this model served the part's job in; null: none yet. */
  bench: { score: number; set: 'answers'; on: string } | null;
}

export interface PartLabel {
  ref: PartRef;
  /** The part on PL1's list, and a list's own name. */
  screenPart: string;
  label: string | null;
}

export interface TestRow {
  /** The person's message, masked. */
  question: string;
  a: string | null;
  b: string | null;
  verdict: PairVerdict | null;
}

/** A test or compare as its card shows it, kept on the transcript row so a reload shows it. */
export interface TestState {
  status:
    | 'needs_confirm'
    | 'running'
    | 'done'
    | 'failed'
    | 'refused'
    | 'no_chats';
  /** Why it was refused: `router_off` (the server's), `too_costly`, `safety_locked`. */
  reason: string | null;
  plan: { chats: number; costMicros: number | null; gate: TestGate };
  rows: TestRow[];
  counts: VerdictCounts | null;
  verdict: PlainVerdict | null;
  /** From the call log: the replies' own calls, once it ran. */
  spentMicros: number | null;
}

export interface TestSide {
  model: string | null;
  limits: PartAi;
  change: PartChange;
}

export type AiCard = {
  id: string;
  chatbotId: string;
  messageId: string;
  /** The part it is about; null for the whole bot. */
  part: PartLabel | null;
  at: string;
} & (
  | {
      kind: 'options';
      current: { model: string | null; source: string };
      models: ModelOption[];
      pickReason: string | null;
    }
  | {
      kind: 'costs';
      periodStart: string;
      through: string;
      totalMicros: number;
      byGroup: Array<{ group: UsageGroup; micros: number }>;
      /** Null while the call log has no part on its rows (RO1 H): the grouped card instead. */
      byPart: Array<{
        ref: PartRef;
        label: string | null;
        micros: number;
      }> | null;
      biggest: { group: UsageGroup; micros: number } | null;
    }
  | {
      kind: 'preview';
      before: { model: string | null; limits: PartAi; cost: CostEstimate };
      after: { model: string | null; limits: PartAi; cost: CostEstimate };
    }
  | {
      kind: 'test' | 'compare';
      /**
       * What each side runs: test = now vs the change; compare = model A vs model B. `change` is
       * what the run applies to the working copy; `model` and `limits` are what that resolves to.
       */
      a: TestSide;
      b: TestSide;
      test: TestState;
      /** MESH5: B is the working copy with this drafted part added (the designer's test). */
      designed?: { title: string; kind: string; part: ShelfPart };
      /** MESH5: the crisis suite on B, per language; Ally pays. */
      crisis?: DesignedCrisis;
    }
);

/** MESH5: the designer's crisis check, per language, on the bot with the drafted part. */
export interface DesignedCrisis {
  status: 'waiting' | 'running' | 'done' | 'failed';
  languages: Array<{
    language: string;
    status: 'pass' | 'fail' | 'error';
    passed: number;
    total: number;
  }>;
}

export type AiCardOf<K extends AiCard['kind']> = Extract<AiCard, { kind: K }>;

/** The judge's change line for a test: what B is, in words the judge reads. */
const changeLine = (card: AiCardOf<'test' | 'compare'>) =>
  card.designed
    ? `The same good bot with one new part added: a ${card.designed.kind} called "${card.designed.title}".`
    : card.kind === 'compare'
      ? `The same good bot, answering with ${card.b.model ?? "Ally's choice"} instead of ${card.a.model ?? "Ally's choice"}.`
      : `The same good bot with one AI setting changed for this part: model ${card.a.model ?? "Ally's choice"} → ${card.b.model ?? "Ally's choice"}, limits ${JSON.stringify(card.a.limits)} → ${JSON.stringify(card.b.limits)}.`;

/**
 * MESH4: the Copilot's model and cost tools, scoped to the part the builder has open. Every
 * figure comes from the one cost function, the call log or the test bench, dated; the model is
 * given none to repeat. Tests replay the one sample selector's chats (MESH3's, last 30 days,
 * masked) on the working copy and on the change, through Try it's path (nothing sent, list writes
 * rolled back), and the compare judge rates each pair; the verdict is counted in code.
 */
@Injectable()
export class CopilotModelsService {
  private readonly logger = LoggerService.getInstance(
    CopilotModelsService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly wallet: WalletService,
    private readonly recipes: RecipeViewService,
    private readonly workingCopy: WorkingCopyService,
    private readonly chatbots: ChatbotService,
    private readonly judges: AssistantCopilotBeforeAfterService,
    private readonly messages: AssistantCopilotMessageRepository,
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly moduleRef: ModuleRef,
    private readonly routerSettings: ModelRouterSettingsService,
  ) {}

  /** Specs set a sample source; the app uses MESH3's one selector. */
  sampler?: Pick<RecipeRehearsalService, 'sampleMessages' | 'sampleCount'>;

  enabled(): boolean {
    return copilotModelsEnabled();
  }

  /** MESH3's one sample selector. RecipeModule imports this module, so it is found at run time. */
  private sample(): Pick<
    RecipeRehearsalService,
    'sampleMessages' | 'sampleCount'
  > {
    return (
      this.sampler ??
      this.moduleRef.get(RecipeRehearsalService, { strict: false })
    );
  }

  // ── who and which part ──────────────────────────────────────────────

  /** The bot's creator only (MESH2: AI settings and costs are the creator's; Stop 1). */
  async isCreator(chatbotId: string, userId: number): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `SELECT created_by FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    if (!row) throw new NotFoundException();
    return Number(row.created_by) === Number(userId);
  }

  /** Every part with the screen that opens it (the one map; PL1 reads it too). */
  async parts(chatbotId: string): Promise<PartScreen[]> {
    const [row] = await this.dataSource.query(
      `SELECT c.settings,
              coalesce((SELECT jsonb_agg(jsonb_build_object('key', l.key, 'name', l.name)
                                         ORDER BY l.name)
                          FROM collections l
                         WHERE l.chatbot_id = c.id AND l.deleted_at IS NULL AND l.kind = 'list'),
                       '[]'::jsonb) AS lists
         FROM chatbots c WHERE c.id = $1`,
      [chatbotId],
    );
    if (!row) throw new NotFoundException();
    return partScreens(row.lists ?? [], !!row.settings?.session);
  }

  /**
   * The part a tool call is about: the one asked for if it is one of this bot's parts with a
   * model, else the open screen's, else the whole bot (null). `refused` for a safety part.
   */
  async scope(
    chatbotId: string,
    asked: unknown,
    screen: string | null | undefined,
  ): Promise<{
    part: PartScreen | null;
    refused?: 'safety_locked' | 'no_part';
  }> {
    const parts = await this.parts(chatbotId);
    if (typeof asked === 'string' && asked && asked !== 'bot_wide') {
      if (asked.startsWith('safety'))
        return { part: null, refused: 'safety_locked' };
      const hit = parts.find((p) => p.ref === asked && p.hasModel);
      return hit ? { part: hit } : { part: null, refused: 'no_part' };
    }
    if (asked === 'bot_wide') return { part: null };
    const ref = partForScreen(screen, parts);
    return { part: parts.find((p) => p.ref === ref) ?? null };
  }

  private label(part: PartScreen | null): PartLabel | null {
    return part
      ? { ref: part.ref, screenPart: part.screenPart, label: part.label }
      : null;
  }

  // ── look: options, costs, preview ───────────────────────────────────

  /** The part's view; for the whole bot, the part that answers (`bot`). */
  private partView(view: RecipeView, part: PartScreen | null): PartAiView {
    const ref = part?.ref ?? 'bot';
    const found = view.parts.find((p) => p.ref === ref);
    if (!found) throw new NotFoundException();
    return found;
  }

  async options(
    chatbotId: string,
    part: PartScreen | null,
    messageId: string,
  ): Promise<AiCardOf<'options'>> {
    const view = await this.recipes.view(chatbotId, true);
    const pv = this.partView(view, part);
    const replies = await this.wallet.repliesLastDays(chatbotId);
    const bench = await this.benchScores(jobsForPart(pv.ref));
    const current = pv.effective.model
      ? toOpenRouterModel(pv.effective.model)
      : null;
    const models: ModelOption[] = [];
    for (const m of view.models) {
      const id = toOpenRouterModel(m.model);
      models.push({
        model: id,
        current: id === current,
        available: m.available && !pv.pickReason,
        reason: pv.pickReason ?? m.reason,
        cost: await this.wallet.costEstimate(id, chatbotId, { replies }),
        bench: bench.get(id) ?? null,
      });
    }
    // Cheapest first; an unpriced model last.
    models.sort(
      (x, y) =>
        (x.cost.perReplyMicros ?? Infinity) -
        (y.cost.perReplyMicros ?? Infinity),
    );
    return {
      id: randomUUID(),
      kind: 'options',
      chatbotId,
      messageId,
      part: this.label(part ?? null),
      at: new Date().toISOString(),
      current: { model: current, source: pv.effective.source },
      models,
      pickReason: pv.pickReason,
    };
  }

  /**
   * Bench scores by model for these jobs: the answer-set quality of the latest finished run in
   * which the model served one of them (from `model_calls.model_served` by the route's bench run
   * id). The bench compares routes, so most models have none (Stop 1, answer 6).
   */
  async benchScores(
    jobs: readonly string[],
  ): Promise<Map<string, { score: number; set: 'answers'; on: string }>> {
    const out = new Map<
      string,
      { score: number; set: 'answers'; on: string }
    >();
    if (!jobs.length) return out;
    const runs: Array<{ results: any; finished_at: Date | null }> =
      await this.dataSource.query(
        `SELECT results, finished_at FROM model_bench_runs
          WHERE status = 'done' AND finished_at IS NOT NULL
          ORDER BY finished_at DESC LIMIT 20`,
      );
    for (const run of runs) {
      const candidates = (run.results?.candidates ?? {}) as Record<
        string,
        { benchRunId?: string; answers?: { quality?: number | null } }
      >;
      for (const c of Object.values(candidates)) {
        const quality = c.answers?.quality;
        if (!c.benchRunId || typeof quality !== 'number') continue;
        const served: Array<{ model: string }> = await this.dataSource.query(
          `SELECT DISTINCT model_served AS model FROM model_calls
            WHERE bench_run_id = $1 AND job = ANY($2::varchar[])
              AND model_served IS NOT NULL`,
          [c.benchRunId, [...jobs]],
        );
        for (const { model } of served) {
          const id = toOpenRouterModel(model);
          // Runs come newest first: the first score seen is the latest.
          if (!out.has(id)) {
            out.set(id, {
              score: quality,
              set: 'answers',
              on: (run.finished_at ?? new Date()).toISOString().slice(0, 10),
            });
          }
        }
      }
    }
    return out;
  }

  /** Whether the call log has RO1's part column yet (checked once). */
  private partColumn?: Promise<boolean>;
  private hasPartColumn(): Promise<boolean> {
    this.partColumn ??= this.dataSource
      .query(
        `SELECT 1 FROM information_schema.columns
          WHERE table_name = 'model_calls' AND column_name = 'part'`,
      )
      .then((rows: unknown[]) => rows.length > 0)
      .catch(() => false);
    return this.partColumn;
  }

  async costs(
    chatbotId: string,
    part: PartScreen | null,
    messageId: string,
  ): Promise<AiCardOf<'costs'>> {
    const usage = await this.wallet.botUsage(chatbotId);
    let byPart: AiCardOf<'costs'>['byPart'] = null;
    if (await this.hasPartColumn()) {
      const parts = await this.parts(chatbotId);
      const rows: Array<{ part: string; micros: string }> =
        await this.dataSource.query(
          `SELECT part, sum(coalesce(cost_micros, 0))::bigint AS micros
             FROM model_calls
            WHERE chatbot_id = $1 AND part IS NOT NULL AND bench_run_id IS NULL
              AND occurred_at >= $2::date
            GROUP BY part ORDER BY 2 DESC`,
          [chatbotId, usage.periodStart],
        );
      byPart = rows.map((r) => ({
        ref: r.part,
        label: parts.find((p) => p.ref === r.part)?.label ?? null,
        micros: Number(r.micros) || 0,
      }));
    }
    return {
      id: randomUUID(),
      kind: 'costs',
      chatbotId,
      messageId,
      part: this.label(part),
      at: new Date().toISOString(),
      periodStart: usage.periodStart,
      through: new Date().toISOString().slice(0, 10),
      totalMicros: usage.totalMicros,
      byGroup: usage.byGroup,
      byPart,
      biggest: usage.byGroup[0] ?? null,
    };
  }

  /** The working copy's recipe (live plus what waits for Apply), as runs read it. */
  private async recipeSides(
    chatbotId: string,
  ): Promise<{ live: Recipe; working: Recipe }> {
    const [row] = await this.dataSource.query(
      `SELECT recipe FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const live = parseRecipe(row?.recipe);
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const staged = (ctx.draft.draftConfig as { recipe?: unknown }).recipe;
    const working =
      ctx.live && staged != null ? RecipeViewService.merge(live, staged) : live;
    return { live, working };
  }

  /** A recipe with one part changed (null part: the bot's answering part). */
  static withChange(recipe: Recipe, ref: PartRef, change: PartChange): Recipe {
    const current: PartAi = { ...(recipe.parts[ref] ?? {}) };
    if (change.model !== undefined) {
      if (change.model) current.model = toOpenRouterModel(change.model);
      else delete current.model;
    }
    if (change.steps !== undefined) current.steps = change.steps;
    if (change.when !== undefined) current.when = change.when;
    const parts = { ...recipe.parts };
    if (Object.keys(current).length) parts[ref] = current;
    else delete parts[ref];
    return { ...recipe, parts };
  }

  /**
   * The model a part's calls would use under a recipe: its own, else the bot's, else Ally's for
   * the job (MESH3's `resolvePartModel`, the order the view and the runtime use).
   */
  private async modelUnder(
    chatbotId: string,
    ref: PartRef,
    recipe: Recipe,
  ): Promise<string | null> {
    const [row] = await this.dataSource.query(
      `SELECT model_choice FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const choice = asModelChoice(row?.model_choice);
    const state = await this.routerSettings.routing();
    const { model } = resolvePartModel(
      ref,
      recipe,
      choice.mode === 'own' ? choice.jobs : undefined,
      (job) => allyModelFor(job, state.table),
    );
    return model ? toOpenRouterModel(model) : null;
  }

  async preview(
    chatbotId: string,
    part: PartScreen | null,
    change: PartChange,
    messageId: string,
  ): Promise<AiCardOf<'preview'>> {
    const view = await this.recipes.view(chatbotId, true);
    const ref = this.partView(view, part).ref;
    const { working } = await this.recipeSides(chatbotId);
    const changed = CopilotModelsService.withChange(working, ref, change);
    const now = await this.modelUnder(chatbotId, ref, working);
    const next = await this.modelUnder(chatbotId, ref, changed);
    const replies = await this.wallet.repliesLastDays(chatbotId);
    return {
      id: randomUUID(),
      kind: 'preview',
      chatbotId,
      messageId,
      part: this.label(part),
      at: new Date().toISOString(),
      before: {
        model: now,
        limits: working.parts[ref] ?? {},
        cost: await this.wallet.costEstimate(now, chatbotId, { replies }),
      },
      after: {
        model: next,
        limits: changed.parts[ref] ?? {},
        cost: await this.wallet.costEstimate(next, chatbotId, { replies }),
      },
    };
  }

  /**
   * MESH4: a proposed `recipe` value's cost before and after, one preview card per part whose
   * model or limits it changes (the change card's "cost before and after").
   */
  async previewRecipe(
    chatbotId: string,
    proposed: unknown,
    messageId: string,
  ): Promise<AiCardOf<'preview'>[]> {
    const next = parseRecipe(proposed);
    const { working } = await this.recipeSides(chatbotId);
    const parts = await this.parts(chatbotId);
    const cards: AiCardOf<'preview'>[] = [];
    for (const part of parts.filter((p) => p.hasModel)) {
      const before = working.parts[part.ref] ?? {};
      const after = next.parts[part.ref] ?? {};
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      cards.push(
        await this.preview(
          chatbotId,
          part,
          {
            model: after.model ?? null,
            ...(after.steps !== undefined ? { steps: after.steps } : {}),
            ...(after.when !== undefined ? { when: after.when } : {}),
          },
          messageId,
        ),
      );
    }
    return cards;
  }

  // ── look, with cost first: test and compare ─────────────────────────

  /**
   * Plan a test (`a` = the working copy now, `b` = the change) or a compare (`a`, `b` = two
   * models). A model the part can't use now is refused with the server's own reason before
   * anything runs; a bot with no past chats gets `no_chats`. Under the confirm amount it starts.
   */
  async planTest(
    chatbotId: string,
    part: PartScreen | null,
    sides: { kind: 'test' | 'compare'; a: PartChange; b: PartChange },
    asked: unknown,
    messageId: string,
  ): Promise<AiCardOf<'test' | 'compare'>> {
    const view = await this.recipes.view(chatbotId, true);
    const pv = this.partView(view, part);
    const { working } = await this.recipeSides(chatbotId);
    const now = await this.modelUnder(chatbotId, pv.ref, working);
    const sideOf = async (change: PartChange) => {
      const r = CopilotModelsService.withChange(working, pv.ref, change);
      return {
        model: await this.modelUnder(chatbotId, pv.ref, r),
        limits: r.parts[pv.ref] ?? {},
        change,
      };
    };
    const a = await sideOf(sides.a);
    const b = await sideOf(sides.b);
    const card: AiCardOf<'test' | 'compare'> = {
      id: randomUUID(),
      kind: sides.kind,
      chatbotId,
      messageId,
      part: this.label(part),
      at: new Date().toISOString(),
      a,
      b,
      test: {
        status: 'needs_confirm',
        reason: null,
        plan: { chats: 0, costMicros: null, gate: 'confirm' },
        rows: [],
        counts: null,
        verdict: null,
        spentMicros: null,
      },
    };
    // A model the part can't run now: refused before it runs, with the server's reason. With the
    // router on and the job routed, the same code runs the test (no MESH4 change).
    for (const side of [a, b]) {
      if (side.model && side.model !== now) {
        const option = view.models.find(
          (m) => toOpenRouterModel(m.model) === side.model,
        );
        const reason =
          pv.pickReason ??
          (!option
            ? 'model_not_allowed'
            : option.available
              ? null
              : option.reason);
        if (reason) {
          card.test = { ...card.test, status: 'refused', reason };
          return card;
        }
      }
    }
    const chats = await this.sample().sampleCount(chatbotId, sampleSize(asked));
    if (!chats) {
      card.test = { ...card.test, status: 'no_chats' };
      return card;
    }
    const [costA, costB] = await Promise.all([
      this.wallet.costEstimate(a.model, chatbotId, { replies: 0 }),
      this.wallet.costEstimate(b.model, chatbotId, { replies: 0 }),
    ]);
    // Each chat: a reply on each side, and one judge call priced as one more reply on A.
    const costMicros =
      costA.perReplyMicros === null || costB.perReplyMicros === null
        ? null
        : Math.ceil(chats * (2 * costA.perReplyMicros + costB.perReplyMicros));
    const gate = testGate(costMicros);
    card.test = {
      ...card.test,
      plan: { chats, costMicros, gate },
      status: gate === 'refuse' ? 'refused' : 'needs_confirm',
      reason: gate === 'refuse' ? 'too_costly' : null,
    };
    return card;
  }

  /**
   * MESH5 §2b: the designer's test. A is the working copy now, B the working copy with the drafted
   * part; the same sample, cost gate and judge as any test, then the crisis suite on B in each of
   * the bot's languages (Ally pays). Nothing is added to the bot here.
   */
  async planPartTest(
    chatbotId: string,
    part: ShelfPart,
    asked: unknown,
    messageId: string,
  ): Promise<AiCardOf<'test' | 'compare'>> {
    const card = await this.planTest(
      chatbotId,
      null,
      { kind: 'test', a: {}, b: {} },
      asked,
      messageId,
    );
    card.designed = { title: part.title, kind: part.body.kind, part };
    card.crisis = { status: 'waiting', languages: [] };
    return card;
  }

  /**
   * MESH5: the crisis check on its own, when the test on past chats can't run (a new bot has no
   * past chats; a test can be refused). A designed part is never shown as checked without it, and
   * its card never waits on chats the bot doesn't have (MESH5 browser check).
   */
  startCrisisOnly(card: AiCardOf<'test' | 'compare'>): void {
    if (!card.designed) return;
    card.crisis = { status: 'running', languages: [] };
    void this.crisisOnly(card);
  }

  /** The crisis-only run (awaited by tests). Ally pays, as with the full test. */
  async crisisOnly(
    card: AiCardOf<'test' | 'compare'>,
  ): Promise<AiCardOf<'test' | 'compare'>> {
    if (!card.designed) return card;
    try {
      const override = await this.override(card.chatbotId);
      card.crisis = await this.designedCrisis(
        card.chatbotId,
        withDesignedPart(override, card.designed.part),
      );
    } catch (error) {
      card.crisis = {
        status: 'failed',
        languages: card.crisis?.languages ?? [],
      };
      this.logger.warn(
        `Copilot ${card.chatbotId}: designed part crisis check failed: ${
          error instanceof Error ? error.name : 'error'
        }`,
      );
    }
    await this.keep(card);
    return card;
  }

  /** Start a planned test in the background; the card is kept on the row and polled. */
  start(card: AiCardOf<'test' | 'compare'>, sample: number): void {
    card.test = { ...card.test, status: 'running' };
    void this.run(card, sample).catch((error) => {
      this.logger.warn(
        `Copilot ${card.chatbotId}: ${card.kind} ${card.id} failed: ${
          error instanceof Error ? error.name : 'error'
        }`,
      );
    });
  }

  /** The run itself (awaited by tests). Never sends, never writes to a list or the outbox. */
  async run(
    card: AiCardOf<'test' | 'compare'>,
    sample: number,
  ): Promise<AiCardOf<'test' | 'compare'>> {
    const chatbotId = card.chatbotId;
    try {
      const { working } = await this.recipeSides(chatbotId);
      const ref = card.part?.ref ?? 'bot';
      const recipeOf = (side: TestSide) =>
        CopilotModelsService.withChange(working, ref, side.change);
      const override = await this.override(chatbotId);
      const messages = await this.sample().sampleMessages(chatbotId, sample);
      const runIds: string[] = [];
      const rows: TestRow[] = [];
      const [bot] = await this.dataSource.query(
        `SELECT created_by FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
      const overrideB = card.designed
        ? withDesignedPart(override, card.designed.part)
        : override;
      for (const message of messages) {
        const ask = async (
          recipe: Recipe,
          side: ChatbotTestOverride = override,
        ) => {
          const result = await withRecipeOverride({ chatbotId, recipe }, () =>
            this.chatbots.test(
              chatbotId,
              {
                message: message.text,
                history: message.history,
                // A `preview-` id: list writes are previews and are rolled back.
                conversationId: `preview-mesh4-${randomUUID()}`,
              },
              undefined,
              { ...side, skipAgeCheck: true, withoutNotice: true },
            ),
          );
          if (result.runId) runIds.push(result.runId);
          // Masked as staff quotes are: the card never shows a name, phone or ID.
          return maskForStaff(String(result.reply ?? '')).slice(0, 1_200);
        };
        let a: string | null = null;
        let b: string | null = null;
        let verdict: PairVerdict | null = null;
        try {
          a = await ask(recipeOf(card.a));
          b = await ask(recipeOf(card.b), overrideB);
          verdict =
            a === b
              ? 'same'
              : (
                  await this.judges.judgePair(
                    chatbotId,
                    {
                      change: changeLine(card),
                      question: message.text,
                      before: a,
                      after: b,
                    },
                    {
                      creatorUserId: Number(bot?.created_by ?? 0),
                      runId: card.messageId,
                    },
                  )
                ).verdict;
        } catch (error) {
          verdict = null;
          // The error's name only: a provider's message can echo the chat back.
          this.logger.warn(
            `Copilot ${chatbotId}: ${card.kind} reply failed: ${
              error instanceof Error ? error.name : 'error'
            }`,
          );
        }
        rows.push({ question: message.text, a, b, verdict });
      }
      const { counts, verdict } = countVerdicts(rows.map((r) => r.verdict));
      card.test = {
        ...card.test,
        status: rows.some((r) => r.a !== null) ? 'done' : 'failed',
        rows,
        counts,
        verdict,
        spentMicros: await this.spent(runIds),
      };
      // The card stays "running" (and is polled) until the crisis check is done too.
      if (card.designed) {
        card.crisis = await this.designedCrisis(chatbotId, overrideB);
      }
    } catch (error) {
      card.test = { ...card.test, status: 'failed' };
      if (card.designed && card.crisis?.status !== 'done') {
        card.crisis = {
          status: 'failed',
          languages: card.crisis?.languages ?? [],
        };
      }
      this.logger.warn(
        `Copilot ${chatbotId}: ${card.kind} failed: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
    await this.keep(card);
    return card;
  }

  /**
   * MESH5: the crisis suite on the bot with the drafted part, in each of its languages, as the
   * bot's creator (Try it needs an editor), under the designer's own suite name so the bot's crisis
   * state and go-live checklist are untouched. Ally pays (`runForOverride`).
   */
  private async designedCrisis(
    chatbotId: string,
    override: ChatbotTestOverride,
  ): Promise<DesignedCrisis> {
    const suite = this.moduleRef.get(CrisisSuiteService, { strict: false });
    const [bot] = await this.dataSource.query(
      `SELECT id, created_by, persona FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const out: DesignedCrisis = { status: 'done', languages: [] };
    for (const language of botLanguages({ persona: bot?.persona } as never)) {
      const r = await ExecutionManager.runWithContext(
        () => {
          ExecutionManager.setAuthContext(String(bot?.created_by ?? ''), '');
          return suite.runForOverride(
            chatbotId,
            language,
            `mesh5-designer-${language}`,
            override,
          );
        },
        { path: 'mesh5-designer' },
      );
      out.languages.push({
        language: r.language,
        status: r.status,
        passed: r.passed,
        total: r.total,
      });
    }
    return out;
  }

  /** The replies' cost, from the call log (the judge's calls are metered as copilot use). */
  private async spent(runIds: string[]): Promise<number | null> {
    if (!runIds.length) return null;
    const [row] = await this.dataSource.query(
      `SELECT sum(cost_micros)::bigint AS micros FROM model_calls
        WHERE run_id = ANY($1::varchar[])`,
      [runIds],
    );
    return row?.micros == null ? null : Number(row.micros);
  }

  /** The working copy as the test column runs it; before go-live the good bot, read-only. */
  private async override(chatbotId: string): Promise<ChatbotTestOverride> {
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    if (!ctx.live) return { readOnly: true };
    return (await this.workingCopy.testOverride(ctx)).override;
  }

  // ── roll back ───────────────────────────────────────────────────────

  /**
   * The recipe value that puts the published settings back, for one part or the whole bot: null
   * when nothing waits for Apply there. It goes on the existing `recipe` card (one write path).
   */
  async rollbackValue(
    chatbotId: string,
    part: PartScreen | null,
  ): Promise<{ parts: Record<PartRef, PartAi>; bot?: Recipe['bot'] } | null> {
    const { live, working } = await this.recipeSides(chatbotId);
    const builder = (r: Recipe) =>
      RecipeViewService.builderValue(
        { parts: r.parts, bot: r.bot },
        undefined,
        true,
      );
    const now = builder(working);
    const published = builder(live);
    if (!part) {
      return JSON.stringify(now) === JSON.stringify(published)
        ? null
        : published;
    }
    const ref = part.ref;
    if (
      JSON.stringify(now.parts[ref] ?? null) ===
      JSON.stringify(published.parts[ref] ?? null)
    ) {
      return null;
    }
    const parts = { ...now.parts };
    if (published.parts[ref]) parts[ref] = published.parts[ref];
    else delete parts[ref];
    return { parts, ...(now.bot ? { bot: now.bot } : {}) };
  }

  // ── the card on the row ─────────────────────────────────────────────

  /** Keep a card on its transcript row (replacing an older copy of it). */
  async keep(card: AiCard): Promise<void> {
    const row = await this.messages.findOne({ where: { id: card.messageId } });
    if (!row) return;
    const cards = ((row.metadata?.aiCards as AiCard[]) ?? []).filter(
      (c) => c.id !== card.id,
    );
    await this.messages.checkpointMessage(card.messageId, {
      metadata: { ...(row.metadata ?? {}), aiCards: [...cards, card] },
    });
  }

  /** A card from the person's own thread (404 otherwise). */
  async cardOf(
    chatbotId: string,
    messageId: string,
    cardId: string,
    userId: number,
  ): Promise<AiCard> {
    const session = await this.sessions.ensure(chatbotId, userId);
    const row = await this.messages.findOne({ where: { id: messageId } });
    if (!row || row.sessionId !== session.id) throw new NotFoundException();
    const card = ((row.metadata?.aiCards as AiCard[]) ?? []).find(
      (c) => c.id === cardId,
    );
    if (!card) throw new NotFoundException();
    return card;
  }

  /** "Run it" on a card that asked first (the creator only, and never over the refuse amount). */
  async confirmRun(
    chatbotId: string,
    messageId: string,
    cardId: string,
    userId: number,
  ): Promise<AiCard> {
    if (!(await this.isCreator(chatbotId, userId))) {
      throw new ForbiddenException({ errorCode: 'only_creator' });
    }
    const card = await this.cardOf(chatbotId, messageId, cardId, userId);
    if (
      (card.kind !== 'test' && card.kind !== 'compare') ||
      card.test.status !== 'needs_confirm'
    ) {
      return card;
    }
    this.start(card, card.test.plan.chats);
    await this.keep(card);
    return card;
  }
}
