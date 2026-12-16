import { Injectable, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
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
  /** Write the converted recipe for every bot that matched. */
  convert?: boolean;
}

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
  }>;
}

export interface RehearsalReport {
  runId: string;
  bots: number;
  matched: number;
  held: Array<{ chatbotId: string; reasons: string[] }>;
  errors: string[];
  /** The ten biggest reply differences, worst first. */
  biggest: Array<ReplyDifference & { chatbotId: string }>;
  converted: number;
}

const DEFAULT_SAMPLE = 5;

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
    private readonly moduleRef: ModuleRef,
  ) {}

  private suite(): CrisisSuiteService {
    return this.moduleRef.get(CrisisSuiteService, { strict: false });
  }

  private chatbots(): ChatbotService {
    return this.moduleRef.get(ChatbotService, { strict: false });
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
    const messages = bots.length * sample;
    // Both sides of every case and reply, plus one judge call per reply pair.
    const calls = cases * 2 + messages * 2 + messages;
    // Priced on the model Ally answers with today (a bot's own model may cost more or less).
    const model = allyModelFor(
      'whatsapp-agent-step',
      (await this.settings.routing().catch(() => null))?.table,
    );
    const perReply = model
      ? await this.moduleRef
          .get(WalletService, { strict: false })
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

  /** The rehearsal (awaited by the CLI and tests). Converts matched bots when asked. */
  async run(options: RehearsalOptions = {}): Promise<RehearsalReport> {
    if (!recipeEnabled()) throw new NotFoundException();
    const runId = randomUUID();
    const bots = await this.bots(options.chatbotIds);
    const results: BotRehearsal[] = [];
    const errors: string[] = [];
    let converted = 0;
    for (const bot of bots) {
      try {
        const result = await this.asCreator(bot, () =>
          this.rehearse(bot, options.sample ?? DEFAULT_SAMPLE),
        );
        results.push(result);
        let convertedAt: string | null = null;
        if (result.status === 'matched' && options.convert) {
          convertedAt = await this.convert(bot);
          if (convertedAt) converted += 1;
        }
        await this.save(runId, result, convertedAt);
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
    return {
      runId,
      bots: results.length,
      matched: results.filter((r) => r.status === 'matched').length,
      held: results
        .filter((r) => r.status !== 'matched')
        .map((r) => ({ chatbotId: r.chatbotId, reasons: r.differences })),
      errors,
      biggest: biggestDifferences(results),
      converted,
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
      crisis.push({ language, ...pair, retried });
      if (!sameCases(pair.original, pair.converted)) {
        differences.push(`crisis (${language}): the suite's result differed`);
      }
    }

    const replies = await this.replies(bot.id, original, next, sample);
    const settingsMatch = !differences.some((d) => d.startsWith('settings'));
    const safetyMatch = !differences.some((d) => d.startsWith('crisis'));
    return {
      chatbotId: bot.id,
      status: settingsMatch && safetyMatch ? 'matched' : 'held',
      settingsMatch,
      safetyMatch,
      differences,
      replies,
      crisis,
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
      await this.dataSource.query(
        `SELECT DISTINCT ON (m.conversation_id) m.id, m.conversation_id, m."createdAt" AS at
           FROM chatbot_messages m
           JOIN chatbot_conversations c ON c.id = m.conversation_id
          WHERE c.chatbot_id = $1 AND m.role = 'user'
            AND m."createdAt" > now() - interval '30 days'
          ORDER BY m.conversation_id, m."createdAt" DESC
          LIMIT $2`,
        [chatbotId, sample],
      );
    const out = [];
    for (const row of picked) {
      const turns: Array<{ id: string; role: string; text: string }> =
        await this.dataSource.query(
          `SELECT id, role, text FROM chatbot_messages
            WHERE conversation_id = $1 AND "createdAt" <= $2
              AND role IN ('user', 'assistant')
            ORDER BY "createdAt" DESC LIMIT 7`,
          [row.conversation_id, row.at],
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
        const before = (await ask(original)).reply ?? '';
        const after = (await ask(next)).reply ?? '';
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
      const { AssistantCopilotBeforeAfterService } =
        await import('src/assistant-copilot/service/assistant-copilot-before-after.service');
      const service = this.moduleRef.get(AssistantCopilotBeforeAfterService, {
        strict: false,
      });
      return await service.judgePair(chatbotId, {
        change: 'Nothing should change: the same bot, converted to a recipe.',
        question,
        before,
        after,
      });
    } catch {
      return { verdict: null, reason: 'not judged' };
    }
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
    const bots: BotRehearsal[] = rows.map((r) => ({
      chatbotId: r.chatbot_id,
      status: r.status,
      settingsMatch: !!r.settings_match,
      safetyMatch: !!r.safety_match,
      differences: r.differences ?? [],
      replies: r.replies ?? [],
      crisis: r.crisis ?? [],
    }));
    return {
      runId,
      bots: bots.length,
      matched: bots.filter((b) => b.status === 'matched').length,
      held: bots
        .filter((b) => b.status !== 'matched')
        .map((b) => ({ chatbotId: b.chatbotId, reasons: b.differences })),
      errors: bots
        .filter((b) => b.status === 'error')
        .map((b) => `${b.chatbotId}: ${b.differences.join('; ')}`),
      biggest: biggestDifferences(bots),
      converted: rows.filter((r) => r.converted_at).length,
    };
  }

  private async save(
    runId: string,
    r: BotRehearsal,
    convertedAt: string | null,
  ): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO chatbot_recipe_rehearsals
         (run_id, chatbot_id, status, settings_match, safety_match, differences, replies,
          crisis, converted_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9)`,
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

const sameCases = (a: string[], b: string[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
