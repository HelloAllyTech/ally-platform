import { cannotRunJob } from './model-job-fit.constants';
import { Injectable } from '@nestjs/common';
import { usageContext } from 'src/billing/context/usage-context';
import { LoggerService } from 'src/logger/logger.service';
import { BenchRoute, currentBenchRoute } from './bench-route.context';
import { OPENROUTER_AUTO } from './openrouter-model';
import {
  ModelRouterSettingsService,
  ownAllowlist,
} from './model-router-settings.service';
import {
  allowedModelsFor,
  bareModelId,
  directVendorFor,
  isAllowedOwnModel,
  toOpenRouterModel,
} from './openrouter-model';
import {
  builderMayChoose,
  ROUTER_TABLE,
  routerJob,
} from './router-table.constants';
import { PrivacyLevel, RouteTicket } from './router.types';
import {
  resolveSafetyModels,
  resolveTicketParts,
} from './recipe/recipe-resolve';
import { currentRecipeOverride } from './recipe/recipe.context';
import { recipeEnabled } from './recipe/recipe-switch';
import { mayRoute, safetyAllyModel } from './recipe/safety-catalogue';

/** The header ally-ai's router reads. */
export const ROUTE_TICKET_HEADER = 'X-Ally-Route';

/**
 * MESH1: the route ticket ally-be sends with every request to ally-ai, so
 * ally-ai's router obeys the bot's privacy level, model choice and the switches
 * without ever looking a bot up itself.
 *
 * Nothing is sent while the router is off (or no job is switched on), so
 * ally-ai takes today's path. The ticket carries no key and no text.
 */
@Injectable()
export class RouteTicketService {
  private readonly logger = LoggerService.getInstance(RouteTicketService.name);

  constructor(private readonly settings: ModelRouterSettingsService) {}

  async ticket(chatbotId?: string | null): Promise<RouteTicket | null> {
    const bench = currentBenchRoute();
    if (bench) return this.benchTicket(bench, chatbotId);
    if (!this.settings.enabled()) return null;
    const botId = chatbotId ?? usageContext.current()?.chatbotId ?? null;
    const [state, ownKey] = await Promise.all([
      this.settings.routing(),
      // MESH2: an account paying with its own key routes its choosable jobs on that key, even
      // before Ally's own key is set.
      // A hand-built settings stub without MESH2 means no own key, as before.
      typeof (this.settings as Partial<ModelRouterSettingsService>)
        .ownKeyFor === 'function'
        ? this.settings.ownKeyFor(
            botId,
            usageContext.current()?.payerAccountId ?? null,
          )
        : null,
    ]);
    if (!state.routerEnabled && !ownKey) return null;
    const jobsOn = state.routerEnabled ? state.jobsOn : new Set<string>();
    const ownJobs = ownKey
      ? ROUTER_TABLE.filter(
          (job) =>
            job.runtime === 'ally-ai' &&
            job.path === 'openrouter' &&
            builderMayChoose(job),
        ).map((job) => job.id)
      : [];
    const bot = await this.settings.bot(botId);
    const privacy = bot?.privacy ?? PrivacyLevel.STANDARD;
    // RO1 C: ally-ai routes only what the ticket names. A crisis or safety job is never put on it
    // by the admin switch: only by the catalogue, or by a guarded safety model below (a passed
    // check), which is the catalogue-plus-suite path.
    const aiJobs = ROUTER_TABLE.filter(
      (job) =>
        job.runtime === 'ally-ai' &&
        job.path === 'openrouter' &&
        mayRoute(job.id, privacy) &&
        (jobsOn.has(job.id) || ownJobs.includes(job.id)),
    );
    const guardedPossible =
      state.routerEnabled &&
      recipeEnabled() &&
      Boolean(bot?.recipe || currentRecipeOverride(botId));
    if (!aiJobs.length && !guardedPossible) return null;
    const direct = state.sendAllDirect;
    const unavailable = state.unavailable ?? {
      expired: new Set<string>(),
      noStrictProvider: new Set<string>(),
    };
    const expired = [...unavailable.expired];
    const noStrict =
      privacy === PrivacyLevel.STRICT && !direct
        ? [...unavailable.noStrictProvider]
        : [];
    // RO1 D: a Strict ticket carries each model's pin (OpenRouter's `only`); ally-ai sends a
    // Strict call through OpenRouter only for a model that has one, else today's direct path.
    const strictProviders =
      privacy === PrivacyLevel.STRICT && !direct
        ? strictPins(unavailable.strictProviders)
        : {};
    const refused = (model: string) => {
      const id = toOpenRouterModel(model);
      return expired.includes(id) || noStrict.includes(id);
    };
    const models: Record<string, string> = {};
    if (bot?.modelChoice.mode === 'own') {
      const allowlist = ownAllowlist(
        state.allowlist ?? allowedModelsFor(bot.accountId, bot.chatbotId),
        ownKey,
      );
      for (const job of aiJobs) {
        const own = bot.modelChoice.jobs?.[job.id];
        if (
          own &&
          builderMayChoose(job) &&
          isAllowedOwnModel(own, allowlist) &&
          !refused(own) &&
          // FX20 B2: never a model that failed this job.
          !cannotRunJob(own, job.id)
        ) {
          models[job.id] = own;
        }
      }
    }
    // The screen's models for these jobs; crisis and safety rows never differ from code.
    const table: NonNullable<RouteTicket['table']> = {};
    for (const job of aiJobs) {
      const code = routerJob(job.id);
      const live = state.table?.get(job.id);
      if (!code || !live || job.crisis || job.safety) continue;
      if (
        live.model !== code.model ||
        live.fallbackModel !== code.fallbackModel
      ) {
        table[job.id] = {
          model: live.model,
          fallbackModel: live.fallbackModel,
        };
      }
    }
    // MESH3: the recipe's part models (builder-choosable jobs only) and the safety models Ally
    // staff set through the guarded path (safety jobs only, a passed and applied check only).
    const usable = (model: string) => {
      if (refused(model)) return false;
      const allowlist = ownAllowlist(
        state.allowlist ?? allowedModelsFor(bot?.accountId ?? null, botId),
        ownKey,
      );
      return isAllowedOwnModel(model, allowlist);
    };
    const held = recipeEnabled() ? currentRecipeOverride(botId) : undefined;
    const recipe = held?.recipe ?? bot?.recipe;
    const parts = recipe
      ? resolveTicketParts({
          recipe,
          routedJobs: aiJobs.map((job) => job.id),
          usable,
        })
      : {};
    const safety = recipe
      ? resolveSafetyModels(
          recipe,
          bot?.passedSafetyChecks ?? new Set(),
          (model) => !refused(model),
        )
      : {};
    // The guarded path's crisis suite: the candidate, before any check has passed.
    for (const [jobId, model] of Object.entries(held?.candidateSafety ?? {})) {
      const job = routerJob(jobId);
      if (job && (job.crisis || job.safety) && !refused(model))
        safety[jobId] = model;
    }
    for (const jobId of Object.keys(safety)) {
      const job = routerJob(jobId);
      const onTicket = aiJobs.some((j) => j.id === jobId);
      // A guarded safety model routes its job while the router is on, switch or no switch.
      if (onTicket) continue;
      if (
        state.routerEnabled &&
        job?.runtime === 'ally-ai' &&
        job.path === 'openrouter'
      ) {
        aiJobs.push(job);
      } else delete safety[jobId];
    }
    if (!aiJobs.length) return null;
    return {
      v: 1,
      privacy,
      // RO1 G (M12-8): the one switch. ally-ai follows it unless its own setting is set.
      ...(state.routerEnabled ? { on: true as const } : {}),
      ...(Object.keys(models).length ? { models } : {}),
      ...(Object.keys(parts).length ? { parts } : {}),
      ...(Object.keys(safety).length ? { safety } : {}),
      ...(direct ? { direct: true } : {}),
      jobs: aiJobs.map((job) => job.id),
      ...(expired.length ? { expired } : {}),
      ...(noStrict.length ? { noStrict } : {}),
      ...(Object.keys(strictProviders).length ? { strictProviders } : {}),
      ...(Object.keys(table).length ? { table } : {}),
      language: bot?.language ?? null,
      template: bot?.template ?? null,
      ...(ownKey && ownJobs.length
        ? { keyRef: ownKey.accountId, ownJobs }
        : {}),
    };
  }

  /**
   * A test bench run: the bench's jobs on OpenRouter at the bench's level, or none for the direct
   * route (today's path). Always sent, so ally-ai tags the run's calls in the call log. Never the
   * bot's own models or the switches.
   */
  private async benchTicket(
    bench: BenchRoute,
    chatbotId?: string | null,
  ): Promise<RouteTicket | null> {
    const jobs =
      bench.route === 'direct'
        ? []
        : ROUTER_TABLE.filter(
            (job) =>
              job.runtime === 'ally-ai' &&
              job.path === 'openrouter' &&
              bench.jobs.has(job.id),
          ).map((job) => job.id);
    const bot = await this.settings.bot(
      chatbotId ?? usageContext.current()?.chatbotId ?? null,
    );
    const strictProviders =
      bench.privacy === PrivacyLevel.STRICT && jobs.length
        ? strictPins(
            (await this.settings.routing()).unavailable?.strictProviders,
          )
        : undefined;
    return {
      v: 1,
      privacy: bench.privacy,
      jobs,
      ...(strictProviders ? { strictProviders } : {}),
      bench: true,
      benchRun: bench.runId,
      ...(bench.model === OPENROUTER_AUTO && jobs.length
        ? { benchModel: bench.model }
        : {}),
      // MESH5: a per-model run's one model (ally-ai never uses it for crisis or safety).
      ...(bench.model && bench.model !== OPENROUTER_AUTO && jobs.length
        ? { benchOneModel: bench.model }
        : {}),
      language: bot?.language ?? null,
      template: bot?.template ?? null,
    };
  }

  /**
   * FX20 H (FX17 D2): the model an ally-be safety job runs on for this bot, in our spelling, or
   * null for today's resolution. A staff model applies only after its guarded check passed and was
   * applied (the same rule as ally-ai's crisis jobs, `resolveSafetyModels`), and only when its
   * vendor is one ally-be calls directly: safety jobs never go through OpenRouter. Otherwise Ally's
   * catalogue model (`allyModel`), else null. Never throws: a failure is today's model.
   */
  async safetyModelFor(
    jobId: string,
    chatbotId?: string | null,
  ): Promise<string | null> {
    const ally = safetyAllyModel(jobId);
    try {
      if (recipeEnabled() && chatbotId) {
        const [bot, state] = await Promise.all([
          this.settings.bot(chatbotId),
          this.settings.routing(),
        ]);
        const expired = state.unavailable?.expired ?? new Set<string>();
        const staff = bot?.recipe
          ? resolveSafetyModels(
              bot.recipe,
              bot.passedSafetyChecks ?? new Set(),
              (model) => !expired.has(toOpenRouterModel(model)),
            )[jobId]
          : undefined;
        // The guarded path's crisis suite runs on the candidate before any check has passed.
        const candidate =
          currentRecipeOverride(chatbotId)?.candidateSafety?.[jobId];
        const chosen = candidate ?? staff;
        if (chosen && directVendorFor(chosen)) return bareModelId(chosen);
        if (chosen) {
          this.logger.warn(
            `safety model for ${jobId} has no direct vendor; Ally's model is used`,
          );
        }
      }
    } catch (error) {
      this.logger.warn(
        `safety model for ${jobId} unread: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
    return ally ? bareModelId(ally) : null;
  }

  /** The header for one request to ally-ai, or `{}` when the router routes nothing. */
  async headers(chatbotId?: string | null): Promise<Record<string, string>> {
    try {
      const ticket = await this.ticket(chatbotId);
      return ticket ? { [ROUTE_TICKET_HEADER]: JSON.stringify(ticket) } : {};
    } catch (error) {
      // No ticket means today's path in ally-ai: the safe side of a failure here.
      this.logger.warn(
        `route ticket skipped: ${error instanceof Error ? error.name : 'error'}`,
      );
      return {};
    }
  }
}

/** RO1 D: model → the tags a Strict call is pinned to, as the ticket carries them. */
const strictPins = (
  providers?: ReadonlyMap<string, ReadonlyArray<{ tag: string }>>,
): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const [model, list] of providers ?? []) {
    if (list.length) out[model] = list.map((p) => p.tag);
  }
  return out;
};
