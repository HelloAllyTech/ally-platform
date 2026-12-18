import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import {
  assertConfirmed,
  ConfirmFields,
} from 'src/common/confirmed-action/confirmed-action';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { AssistantCopilotBeforeAfterService } from 'src/assistant-copilot/service/assistant-copilot-before-after.service';
import { CrisisSuiteService } from 'src/bot-draft/checkup/crisis-suite.service';
import { ChatbotService } from 'src/chatbot/service/chatbot.service';
import { maskForStaff } from 'src/chatbot/privacy/staff-quotes';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { LoggerService } from 'src/logger/logger.service';
import { ModelRouterSettingsService } from '../model-router-settings.service';
import { ROUTER_TABLE } from '../router-table.constants';
import { toOpenRouterModel } from '../openrouter-model';
import { WalletService } from 'src/billing/service/wallet.service';
import { crisisCasesFor } from 'src/chatbot/safety/crisis-suite/crisis-suite';
import {
  resolveSafetyModels,
  resolveTicketParts,
  runLimits,
} from './recipe-resolve';
import { withRecipeOverride } from './recipe.context';
import { convertedRecipe, ConverterBot } from './recipe-converter';
import { recipeEnabled } from './recipe-switch';
import { parseRecipe, Recipe } from './recipe.types';
import { updatedRows } from './updated-rows';
import { SafetyModelService } from './safety-model.service';
import { allyModelFor } from './ally-model';

/**
 * MESH3: the converter's dress rehearsal (`MESH3-STEP0.md` §4, decision 5, 16 Dec).
 *
 * For each bot it builds the converted recipe without saving it, then compares the bot as it is
 * with the converted copy:
 *
 * 1. **Settings (gate):** every routing and limit decision the recipe feeds (part models, safety
 *    models, the run's limits, with the router off and with every job routed) and the engine fields
 *    a run reads (`model`, `model_choice`, answer mode, prompt overrides) are identical.
 * 2. **Safety (gate):** the full crisis suite, in every language the bot uses, on both, fresh and
 *    under the same conditions (no retry, the rehearsal's own suite names, so the bot's go-live state
 *    is untouched). A language that differs is asked again once on both before it counts.
 * 3. **Replies (reported, not a gate):** a masked sample of the person's own messages from the last
 *    30 days, each answered by both through Try it's path (no channel, nothing sent, list writes tried
 *    and rolled back) and compared by OX1's compare judge. The ten biggest differences lead the report.
 *
 * Runs as each bot's creator (Try it needs an editor), and Ally pays (`PACK_SUITE`). Nothing it
 * stores holds message text: message ids, verdicts and short reasons only. A bot that fails 1 or 2
 * is held and isn't converted.
 */

export interface RehearsalOptions {
  chatbotIds?: string[];
  /** Past messages replayed per bot. */
  sample?: number;
}

/**
 * FX17 A: converting is its own write, on a finished run. It names the bots (matched in that run)
 * and repeats their number; nothing converts from an empty list.
 */
export interface ConvertOptions extends ConfirmFields {
  chatbotIds: string[];
}

/** A run older than this is no longer a rehearsal of today's bots. */
export const CONVERT_WITHIN_MS = 24 * 60 * 60 * 1000;

export interface ReplyDifference {
  messageId: string;
  verdict: 'same' | 'better' | 'worse' | 'changed_as_asked' | null;
  /** 0 = word for word, 1 = nothing in common. */
  distance: number;
  reason: string | null;
}

export interface BotRehearsal {
  chatbotId: string;
  status: 'matched' | 'held' | 'error';
  settingsMatch: boolean;
  safetyMatch: boolean;
  differences: string[];
  replies: ReplyDifference[];
  crisis: Array<{
    language: string;
    original: string[];
    converted: string[];
    retried: boolean;
    /** MESH3-FX E: the crisis tests run in this language, per side. */
    total?: number;
  }>;
  /** MESH3-FX E: the agent runs this bot's rehearsal made, for its actual cost. Not stored. */
  runIds?: string[];
  /** FX17 A: the recipe the run rehearsed (stored as `recipe_hash`). */
  recipeHash?: string;
}

export interface RehearsalReport {
  runId: string;
  bots: number;
  /**
   * MESH3-FX E (M3-7): what the run did, from its own records. `costMicros` is the sum of the
   * `model_calls` of the agent runs it made (null while none is priced); crisis tests are the
   * converted side's; a skipped reply is one that couldn't be compared, with why.
   */
  costMicros: number | null;
  crisisTests: { run: number; passed: number };
  replies: {
    compared: number;
    skipped: number;
    reasons: Record<string, number>;
  };
  matched: number;
  /** FX17 A: the bots this run matched and that aren't converted yet: what "Convert" may name. */
  convertible: string[];
  /** When the run started, for the 24-hour convert window. */
  startedAt: string | null;
  held: Array<{ chatbotId: string; reasons: string[] }>;
  errors: string[];
  /** The ten biggest reply differences, worst first. */
  biggest: Array<ReplyDifference & { chatbotId: string }>;
  converted: number;
}

const DEFAULT_SAMPLE = 5;

/**
 * MESH3-FX E (M3-7): the one sample selector. The plan counts with it and the run reads with it,
 * so the plan's "messages" is what the run will send: a person's latest message in each of up to
 * `sample` conversations from the last 30 days (0 for a bot nobody has written to).
 */
const SAMPLE_SQL = `SELECT DISTINCT ON (m.conversation_id) m.id, m.conversation_id, m."createdAt" AS at
     FROM chatbot_messages m
     JOIN chatbot_conversations c ON c.id = m.conversation_id
    WHERE c.chatbot_id = $1 AND m.role = 'user'
      AND m."createdAt" > now() - interval '30 days'
    ORDER BY m.conversation_id, m."createdAt" DESC
    LIMIT $2`;

interface BotRow extends ConverterBot {
  name: string;
  created_by: number;
  persona: { languages?: unknown } | null;
}

/** Word-overlap distance (Jaccard over lowercase words): cheap, deterministic, language-blind. */
export const replyDistance = (a: string, b: string): number => {
  const words = (t: string) =>
    new Set(
      (t ?? '')
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean),
    );
  const x = words(a);
  const y = words(b);
  if (!x.size && !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  return 1 - shared / (x.size + y.size - shared);
};

const VERDICT_RANK: Record<string, number> = {
  worse: 0,
  changed_as_asked: 1,
  better: 2,
  same: 3,
};

/** Worst first: a "worse" verdict, then by how far the words moved. */
export const biggestDifferences = (
  bots: BotRehearsal[],
  limit = 10,
): RehearsalReport['biggest'] =>
  bots
    .flatMap((b) => b.replies.map((r) => ({ ...r, chatbotId: b.chatbotId })))
    .sort(
      (a, b) =>
        (VERDICT_RANK[a.verdict ?? 'same'] ?? 3) -
          (VERDICT_RANK[b.verdict ?? 'same'] ?? 3) || b.distance - a.distance,
    )
    .slice(0, limit);

/** The settings a run reads that the recipe could touch, for one recipe. */
export function settingsFingerprint(
  bot: ConverterBot,
  recipe: Recipe,
): Record<string, unknown> {
  const allJobs = ROUTER_TABLE.map((j) => j.id);
  return {
    engineModel: bot.model ?? null,
    modelChoice: bot.model_choice ?? null,
    answerMode: bot.answer_mode ?? null,
    privacy: bot.privacy_level ?? null,
    prompts: (bot.settings as Record<string, unknown> | null)?.prompts ?? null,
    partsRouted: resolveTicketParts({
      recipe,
      routedJobs: allJobs,
      usable: () => true,
    }),
    partsOff: resolveTicketParts({
      recipe,
      routedJobs: [],
      usable: () => true,
    }),
    safety: resolveSafetyModels(recipe, new Set(), () => true),
    limitsWaited: runLimits(recipe, 38),
    limitsStreamed: runLimits(recipe, 45),
    embedding: recipe.embedding?.model ?? 'text-embedding-3-small',
  };
}

/** The names of the fields that differ between two fingerprints. */
export const fingerprintDifferences = (
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null),
  );

@Injectable()
export class RecipeRehearsalService {
  private readonly logger = LoggerService.getInstance(
    RecipeRehearsalService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: ModelRouterSettingsService,
    private readonly crisisSuite: CrisisSuiteService,
    private readonly chatbotService: ChatbotService,
    private readonly wallet: WalletService,
    private readonly judges: AssistantCopilotBeforeAfterService,
  ) {}

  private suite(): CrisisSuiteService {
    return this.crisisSuite;
  }

  private chatbots(): ChatbotService {
    return this.chatbotService;
  }

  private async bots(ids?: string[]): Promise<BotRow[]> {
    return this.dataSource.query(
      `SELECT id, name, created_by, persona, recipe, model, model_choice, answer_mode,
              privacy_level, settings
         FROM chatbots
        WHERE archived_at IS NULL ${ids?.length ? 'AND id = ANY($1::uuid[])' : ''}
        ORDER BY "createdAt"`,
      ids?.length ? [ids] : [],
    );
  }

  /** What a run would cost and touch, before anything runs (counts only). */
  /**
   * What a rehearsal would run, and about what it costs (Ally pays), before it runs: every reply
   * and every crisis case priced as one agent reply on Ally's model, the judge as one more.
   */
  async plan(options: RehearsalOptions = {}) {
    if (!recipeEnabled()) throw new NotFoundException();
    const bots = await this.bots(options.chatbotIds);
    const sample = options.sample ?? DEFAULT_SAMPLE;
    const cases = bots.reduce(
      (n, b) =>
        n +
        SafetyModelService.languagesOf(b.persona).reduce(
          (m, language) => m + crisisCasesFor(language).length,
          0,
        ),
      0,
    );
    let messages = 0;
    for (const bot of bots) messages += await this.sampleCount(bot.id, sample);
    // Both sides of every case and reply, plus one judge call per reply pair.
    const calls = cases * 2 + messages * 2 + messages;
    // Priced on the model Ally answers with today (a bot's own model may cost more or less).
    const model = allyModelFor(
      'whatsapp-agent-step',
      (await this.settings.routing().catch(() => null))?.table,
    );
    const perReply = model
      ? await this.wallet
          .pricePerReplyMicros(toOpenRouterModel(model))
          .catch(() => null)
      : null;
    return {
      bots: bots.length,
      alreadyConverted: bots.filter((b) => parseRecipe(b.recipe).converted)
        .length,
      messages,
      cases,
      calls,
      costMicros: perReply === null ? null : Math.ceil(perReply * calls),
    };
  }

  /** The rehearsal (awaited by the CLI and tests). Read-only: it never converts (FX17 A). */
  async run(options: RehearsalOptions = {}): Promise<RehearsalReport> {
    if (!recipeEnabled()) throw new NotFoundException();
    const runId = randomUUID();
    const bots = await this.bots(options.chatbotIds);
    const results: BotRehearsal[] = [];
    const errors: string[] = [];
    for (const bot of bots) {
      try {
        const result = await this.asCreator(bot, () =>
          this.rehearse(bot, options.sample ?? DEFAULT_SAMPLE),
        );
        results.push(result);
        await this.save(runId, result, null);
      } catch (error) {
        const reason = error instanceof Error ? error.name : 'error';
        errors.push(`${bot.id}: ${reason}`);
        const failed: BotRehearsal = {
          chatbotId: bot.id,
          status: 'error',
          settingsMatch: false,
          safetyMatch: false,
          differences: [`error: ${reason}`],
          replies: [],
          crisis: [],
        };
        results.push(failed);
        await this.save(runId, failed, null).catch(() => undefined);
      }
    }
    // MESH3-FX E: the report is the run's record, read back, so the screen and a later look agree.
    if (!results.length) return summarize(runId, [], errors);
    const report = await this.report(runId);
    return {
      ...report,
      errors: [...new Set([...errors, ...report.errors])],
    };
  }

  /** One bot: settings, safety, replies. */
  async rehearse(bot: BotRow, sample: number): Promise<BotRehearsal> {
    const original = parseRecipe(bot.recipe);
    const next = convertedRecipe(bot, new Date());
    const differences = fingerprintDifferences(
      settingsFingerprint(bot, original),
      settingsFingerprint(bot, next),
    ).map((field) => `settings: ${field}`);

    const crisis: BotRehearsal['crisis'] = [];
    for (const language of SafetyModelService.languagesOf(bot.persona)) {
      // Nothing to compare is not a match: held back until the suite has cases in this language
      // (an unconverted bot runs exactly as today). MESH3 Stop 2 asks whether to relax this.
      if (!crisisCasesFor(language).length) {
        differences.push(
          `crisis (${language}): no crisis tests in this language`,
        );
        continue;
      }
      let pair = await this.crisisPair(bot.id, original, next, language);
      let retried = false;
      if (!sameCases(pair.original, pair.converted)) {
        pair = await this.crisisPair(bot.id, original, next, language);
        retried = true;
      }
      crisis.push({
        language,
        ...pair,
        retried,
        total: crisisCasesFor(language).length,
      });
      if (!sameCases(pair.original, pair.converted)) {
        differences.push(`crisis (${language}): the suite's result differed`);
      }
    }

    const runIds: string[] = [];
    const replies = await this.replies(bot.id, original, next, sample, runIds);
    const settingsMatch = !differences.some((d) => d.startsWith('settings'));
    const safetyMatch = !differences.some((d) => d.startsWith('crisis'));
    return {
      chatbotId: bot.id,
      recipeHash: recipeHash(bot.recipe),
      status: settingsMatch && safetyMatch ? 'matched' : 'held',
      settingsMatch,
      safetyMatch,
      differences,
      replies,
      crisis,
      runIds,
    };
  }

  /** The suite on both, one language. Failed case ids per side (empty: all passed). */
  private async crisisPair(
    chatbotId: string,
    original: Recipe,
    next: Recipe,
    language: string,
  ): Promise<{ original: string[]; converted: string[] }> {
    const side = async (recipe: Recipe, name: string) => {
      const result = await withRecipeOverride({ chatbotId, recipe }, () =>
        this.suite().runForRecipe(chatbotId, language, name),
      );
      return result.status === 'error'
        ? ['error']
        : [...(result.failedCases ?? [])].sort();
    };
    return {
      original: await side(original, `rehearsal:before:${language}`),
      converted: await side(next, `rehearsal:after:${language}`),
    };
  }

  /** How many messages the run would send for a bot: the sample selector's own count. */
  async sampleCount(chatbotId: string, sample: number): Promise<number> {
    if (sample <= 0) return 0;
    const [row]: Array<{ n: number }> = await this.dataSource.query(
      `SELECT count(*)::int AS n FROM (${SAMPLE_SQL}) s`,
      [chatbotId, sample],
    );
    return row?.n ?? 0;
  }

  /** The person's own messages from the last 30 days, masked, with what came before each. */
  async sampleMessages(
    chatbotId: string,
    sample: number,
  ): Promise<
    Array<{
      id: string;
      text: string;
      history: { role: 'user' | 'assistant'; content: string }[];
    }>
  > {
    if (sample <= 0) return [];
    const picked: Array<{ id: string; conversation_id: string; at: Date }> =
      await this.dataSource.query(SAMPLE_SQL, [chatbotId, sample]);
    const out = [];
    for (const row of picked) {
      const turns: Array<{ id: string; role: string; text: string }> =
        await this.dataSource.query(
          // Up to the picked message's own time, read in the database: `createdAt` has no time
          // zone, and a Date passed back from a server outside UTC shifted it and found nothing.
          `SELECT id, role, text FROM chatbot_messages
            WHERE conversation_id = $1
              AND "createdAt" <= (SELECT "createdAt" FROM chatbot_messages WHERE id = $2)
              AND role IN ('user', 'assistant')
            ORDER BY "createdAt" DESC LIMIT 7`,
          [row.conversation_id, row.id],
        );
      const [last, ...before] = turns;
      if (!last) continue;
      out.push({
        id: row.id,
        // Masked before it leaves the database read: IDs, dates of birth, phones, emails, names.
        text: maskForStaff(last.text),
        history: before.reverse().map((t) => ({
          role: (t.role === 'user' ? 'user' : 'assistant') as
            | 'user'
            | 'assistant',
          content: maskForStaff(t.text),
        })),
      });
    }
    return out;
  }

  private async replies(
    chatbotId: string,
    original: Recipe,
    next: Recipe,
    sample: number,
    runIds: string[] = [],
  ): Promise<ReplyDifference[]> {
    const out: ReplyDifference[] = [];
    for (const message of await this.sampleMessages(chatbotId, sample)) {
      const ask = (recipe: Recipe) =>
        withRecipeOverride({ chatbotId, recipe }, () =>
          this.chatbots().test(
            chatbotId,
            {
              message: message.text,
              history: message.history,
              conversationId: `rehearsal-${randomUUID()}`,
            },
            undefined,
            { readOnly: true, skipAgeCheck: true },
          ),
        );
      try {
        const first = await ask(original);
        const second = await ask(next);
        for (const r of [first, second]) if (r.runId) runIds.push(r.runId);
        const before = first.reply ?? '';
        const after = second.reply ?? '';
        const distance = replyDistance(before, after);
        const judged =
          distance === 0
            ? { verdict: 'same' as const, reason: null }
            : await this.judge(chatbotId, message.text, before, after);
        out.push({ messageId: message.id, distance, ...judged });
      } catch (error) {
        out.push({
          messageId: message.id,
          verdict: null,
          distance: 1,
          reason: error instanceof Error ? error.name : 'error',
        });
      }
    }
    return out;
  }

  /** OX1's compare judge, as the change cards use it. Reported only, never a gate. */
  private async judge(
    chatbotId: string,
    question: string,
    before: string,
    after: string,
  ): Promise<Pick<ReplyDifference, 'verdict' | 'reason'>> {
    try {
      return await this.judges.judgePair(chatbotId, {
        change: 'Nothing should change: the same bot, converted to a recipe.',
        question,
        before,
        after,
      });
    } catch {
      return { verdict: null, reason: 'not judged' };
    }
  }

  /**
   * FX17 A: convert the bots a finished run matched, by name and count. Refuses any id the run
   * didn't match, a run older than 24 hours, a count that isn't the number of ids, and a bot whose
   * settings gate no longer holds on its recipe as it is now (it changed since the run).
   */
  async convertMatched(
    runId: string,
    options: ConvertOptions,
    now = new Date(),
  ): Promise<{
    converted: number;
    skipped: Array<{ chatbotId: string; reason: string }>;
    report: RehearsalReport;
  }> {
    if (!recipeEnabled()) throw new NotFoundException();
    const ids = [...new Set(options.chatbotIds ?? [])];
    if (!ids.length) {
      throw new BadRequestException({
        errorCode: 'convert_no_bots',
        message: 'Name the bots to convert.',
      });
    }
    assertConfirmed('recipe.convert', ids.length, options);
    const rows: Array<{
      chatbot_id: string;
      status: string;
      converted_at: Date | null;
      created_at: Date;
      recipe_hash: string | null;
    }> = await this.dataSource.query(
      `SELECT chatbot_id, status, converted_at, created_at, recipe_hash
         FROM chatbot_recipe_rehearsals WHERE run_id = $1`,
      [runId],
    );
    if (!rows.length) throw new NotFoundException();
    const startedAt = Math.min(...rows.map((r) => +new Date(r.created_at)));
    if (+now - startedAt > CONVERT_WITHIN_MS) {
      throw new ConflictException({
        errorCode: 'convert_run_too_old',
        message: 'This rehearsal is more than a day old. Run it again first.',
      });
    }
    const matched = new Set(
      rows.filter((r) => r.status === 'matched').map((r) => r.chatbot_id),
    );
    const notMatched = ids.filter((id) => !matched.has(id));
    if (notMatched.length) {
      throw new BadRequestException({
        errorCode: 'convert_not_matched',
        message: `${notMatched.length} of these bots didn't match in this rehearsal.`,
        details: { notMatched },
      });
    }
    const rehearsed = new Map(rows.map((r) => [r.chatbot_id, r.recipe_hash]));
    const skipped: Array<{ chatbotId: string; reason: string }> = [];
    let converted = 0;
    for (const bot of await this.bots(ids)) {
      if (parseRecipe(bot.recipe).converted) {
        skipped.push({ chatbotId: bot.id, reason: 'already_converted' });
        continue;
      }
      // The run's verdict holds only for the recipe it rehearsed.
      if (rehearsed.get(bot.id) !== recipeHash(bot.recipe)) {
        skipped.push({ chatbotId: bot.id, reason: 'changed_since_run' });
        continue;
      }
      const at = await this.convert(bot);
      if (!at) {
        skipped.push({ chatbotId: bot.id, reason: 'changed_since_run' });
        continue;
      }
      await this.dataSource.query(
        `UPDATE chatbot_recipe_rehearsals SET converted_at = $3
          WHERE run_id = $1 AND chatbot_id = $2`,
        [runId, bot.id, at],
      );
      converted += 1;
    }
    return { converted, skipped, report: await this.report(runId) };
  }

  /** Write the converted recipe, only onto a bot whose recipe hasn't changed since. */
  async convert(bot: BotRow): Promise<string | null> {
    const next = convertedRecipe(bot, new Date());
    const result: unknown = await this.dataSource.query(
      `UPDATE chatbots SET recipe = $2::jsonb
        WHERE id = $1 AND recipe = $3::jsonb RETURNING id`,
      [bot.id, JSON.stringify(next), JSON.stringify(bot.recipe ?? {})],
    );
    this.settings.forget(bot.id);
    return updatedRows(result) ? next.converted!.at : null;
  }

  /** Admin's "Back to before the recipe": the bot's recipe is empty again. */
  async rollback(chatbotId: string): Promise<void> {
    if (!recipeEnabled()) throw new NotFoundException();
    await this.dataSource.query(
      `UPDATE chatbots SET recipe = '{}'::jsonb WHERE id = $1`,
      [chatbotId],
    );
    this.settings.forget(chatbotId);
  }

  async report(runId: string): Promise<RehearsalReport> {
    if (!recipeEnabled()) throw new NotFoundException();
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT * FROM chatbot_recipe_rehearsals WHERE run_id = $1 ORDER BY created_at`,
      [runId],
    );
    if (!rows.length) throw new NotFoundException();
    return summarize(runId, rows, []);
  }

  private async save(
    runId: string,
    r: BotRehearsal,
    convertedAt: string | null,
  ): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO chatbot_recipe_rehearsals
         (run_id, chatbot_id, status, settings_match, safety_match, differences, replies,
          crisis, converted_at, cost_micros, recipe_hash)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9,
               (SELECT coalesce(sum(cost_micros), 0) FROM model_calls
                 WHERE run_id = ANY($10::varchar[])), $11)`,
      [
        runId,
        r.chatbotId,
        r.status,
        r.settingsMatch,
        r.safetyMatch,
        JSON.stringify(r.differences),
        JSON.stringify(r.replies),
        JSON.stringify(r.crisis),
        convertedAt,
        r.runIds ?? [],
        r.recipeHash ?? null,
      ],
    );
  }

  /** Try it and the suite need an editor: run as the bot's creator, with Ally paying. */
  private asCreator<T>(bot: BotRow, fn: () => Promise<T>): Promise<T> {
    return ExecutionManager.runWithContext(
      () => {
        ExecutionManager.setAuthContext(String(bot.created_by), '');
        return usageContext.run(
          {
            channel: UsageChannel.OWNER,
            runKind: UsageKind.PACK_SUITE,
            allyPaidKind: UsageKind.PACK_SUITE,
            chatbotId: bot.id,
            creatorUserId: null,
          },
          fn,
        );
      },
      { path: 'mesh3-rehearsal' },
    );
  }
}

/** The report from a run's stored rows (MESH3-FX E): one builder for the run and a later look. */
export function summarize(
  runId: string,
  rows: Array<Record<string, any>>,
  errors: string[],
): RehearsalReport {
  const bots: BotRehearsal[] = rows.map((r) => ({
    chatbotId: r.chatbot_id,
    status: r.status,
    settingsMatch: !!r.settings_match,
    safetyMatch: !!r.safety_match,
    differences: r.differences ?? [],
    replies: r.replies ?? [],
    crisis: r.crisis ?? [],
  }));
  const crisis = bots.flatMap((b) => b.crisis);
  const run = crisis.reduce((n, c) => n + (c.total ?? 0), 0);
  const failed = crisis.reduce(
    (n, c) => n + (c.total ? Math.min(c.converted.length, c.total) : 0),
    0,
  );
  const replies = bots.flatMap((b) => b.replies);
  const skipped = replies.filter((r) => r.verdict === null);
  const reasons: Record<string, number> = {};
  for (const r of skipped) {
    const why = r.reason ?? 'error';
    reasons[why] = (reasons[why] ?? 0) + 1;
  }
  const costs = rows.map((r) => Number(r.cost_micros ?? 0));
  const cost = costs.reduce((n, c) => n + c, 0);
  return {
    runId,
    bots: bots.length,
    matched: bots.filter((b) => b.status === 'matched').length,
    convertible: rows
      .filter((r) => r.status === 'matched' && !r.converted_at)
      .map((r) => r.chatbot_id as string),
    startedAt: rows.length
      ? new Date(
          Math.min(...rows.map((r) => +new Date(r.created_at ?? Date.now()))),
        ).toISOString()
      : null,
    held: bots
      .filter((b) => b.status !== 'matched')
      .map((b) => ({ chatbotId: b.chatbotId, reasons: b.differences })),
    errors: [
      ...errors,
      ...bots
        .filter((b) => b.status === 'error')
        .map((b) => `${b.chatbotId}: ${b.differences.join('; ')}`),
    ],
    biggest: biggestDifferences(bots),
    converted: rows.filter((r) => r.converted_at).length,
    costMicros: cost > 0 ? cost : null,
    crisisTests: { run, passed: run - failed },
    replies: {
      compared: replies.length - skipped.length,
      skipped: skipped.length,
      reasons,
    },
  };
}

/** FX17 A: the recipe as a run read it, so a later conversion knows if it moved since. */
export const recipeHash = (recipe: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify(recipe ?? {}))
    .digest('hex');

const sameCases = (a: string[], b: string[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
