import { cannotRunJobs } from '../model-job-fit.constants';
import { builderMayChoose, routerJob } from '../router-table.constants';
import {
  BotLimits,
  jobsForPart,
  PartRef,
  PartWhen,
  HELPER_AFTER_DRAFT_S,
  RECIPE_LIMITS,
  Recipe,
} from './recipe.types';

/** One part as the route ticket carries it to ally-ai: only what routing needs. */
export interface TicketPart {
  model: string;
  when: PartWhen;
}

/** The limits a run obeys, sent in the run's body (they hold with the router off too). */
export interface RunRecipeLimits {
  /** Seconds; already clamped to the channel's ceiling. */
  reply_time_s?: number;
  /** Tool steps per reply. */
  steps?: number;
  /** Tool steps while a part leads, by part ref. */
  parts?: Record<PartRef, number>;
}

export interface ResolvePartsInput {
  recipe: Recipe;
  /** The jobs this request routes (the ticket's `jobs`). */
  routedJobs: readonly string[];
  /** Whether a model may be used for this bot (allowlist, level, date). */
  usable: (model: string) => boolean;
}

/**
 * MESH3: a recipe's part models as the ticket carries them (`MESH3-STEP0.md` §5). Resolution order,
 * per call: the leading part's model (here), else the bot's `model_choice` for the job (MESH2), else
 * Ally's model for the job. A part is dropped when:
 * - it has no model (it uses the bot's default),
 * - none of its jobs is routed on this request (router off, or the job isn't switched on),
 * - a job it names is crisis, safety or builder-side (code never lets a part reach one),
 * - its model isn't usable for this bot.
 * The model never picks its own model: ally-ai chooses the leading part from the run's state.
 */
export function resolveTicketParts({
  recipe,
  routedJobs,
  usable,
}: ResolvePartsInput): Record<PartRef, TicketPart> {
  const routed = new Set(routedJobs);
  const out: Record<PartRef, TicketPart> = {};
  for (const [ref, part] of Object.entries(recipe.parts)) {
    if (!part.model) continue;
    const jobs = jobsForPart(ref).filter((id) => {
      const job = routerJob(id);
      return !!job && builderMayChoose(job) && routed.has(id);
    });
    if (!jobs.length || !usable(part.model)) continue;
    // FX20 B2: never a model that failed one of this part's jobs (it would fail every turn).
    if (cannotRunJobs(part.model, jobs)) continue;
    out[ref] = { model: part.model, when: part.when ?? 'always' };
  }
  return out;
}

/**
 * The safety models Ally staff set through the guarded path, for safety jobs only, and only where
 * the named check passed and was applied (`passedChecks`). Anything else is ignored: the job keeps
 * Ally's model.
 */
export function resolveSafetyModels(
  recipe: Recipe,
  passedChecks: ReadonlySet<string>,
  usable: (model: string) => boolean,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [jobId, setting] of Object.entries(recipe.safety ?? {})) {
    const job = routerJob(jobId);
    if (!job || !(job.crisis || job.safety)) continue;
    if (!passedChecks.has(setting.check_id)) continue;
    if (!usable(setting.model)) continue;
    out[jobId] = setting.model;
  }
  return out;
}

/**
 * The run's limits, clamped to the channel's ceiling: a recipe can lower a limit, never raise one
 * (WhatsApp's 38 s comes from the SQS window; the chat page's 45 s from the stream's).
 */
export function runLimits(
  recipe: Recipe,
  channelCapS: number,
): RunRecipeLimits | null {
  const out: RunRecipeLimits = {};
  const bot: BotLimits = recipe.bot ?? {};
  if (bot.time_s !== undefined) {
    out.reply_time_s = Math.min(
      channelCapS,
      Math.max(RECIPE_LIMITS.minTimeS, bot.time_s),
    );
  }
  // MESH5: after-draft helpers take their seconds from the same limit, so the reply still
  // arrives inside it (WhatsApp's window included).
  const helperS = (recipe.helpers ?? []).reduce(
    (sum, h) => sum + (HELPER_AFTER_DRAFT_S[h] ?? 0),
    0,
  );
  if (helperS) {
    out.reply_time_s = Math.max(
      RECIPE_LIMITS.minTimeS,
      (out.reply_time_s ?? channelCapS) - helperS,
    );
  }
  if (bot.steps !== undefined) out.steps = bot.steps;
  const parts: Record<PartRef, number> = {};
  for (const [ref, part] of Object.entries(recipe.parts)) {
    if (part.steps !== undefined) parts[ref] = part.steps;
  }
  if (Object.keys(parts).length) out.parts = parts;
  return Object.keys(out).length ? out : null;
}

/** Where a part's model comes from (MESH3-FX D): its own, the bot's (MESH2), or Ally's. */
export type ModelSource = 'part' | 'bot' | 'ally';

/**
 * MESH3-FX D (Languages): the fallback order a part's model resolves through, part → bot → Ally's
 * model for its job, with the step that answered. Labels are written from `source`, so a part
 * that falls through to Ally's model never says "the bot's default".
 */
export function resolvePartModel(
  ref: PartRef,
  recipe: Recipe,
  botJobs: Readonly<Record<string, string>> | undefined,
  allyModel: (job: string) => string | null,
): { model: string | null; source: ModelSource } {
  const own = recipe.parts[ref]?.model;
  if (own) return { model: own, source: 'part' };
  const job = jobsForPart(ref)[0];
  if (!job) return { model: null, source: 'ally' };
  const bot = botJobs?.[job];
  if (bot) return { model: bot, source: 'bot' };
  return { model: allyModel(job), source: 'ally' };
}

/** Why a model or a part can't be chosen now (MESH3-FX D); null when it can. */
export type PickReason = 'router_off' | 'not_routed' | 'unpriced';

/**
 * Why a part's own model can't be chosen: none of the part's jobs is routed (`resolveTicketParts`
 * drops it otherwise). FX17 D5 (MESH3-FX open item, the brief's default decision): the router being
 * off no longer stops a choice. It is saved, and `partWaitsFor` says it takes effect later.
 */
export function partPickReason(
  ref: PartRef,
  routing: { routerEnabled: boolean; jobsOn: ReadonlySet<string> },
): PickReason | null {
  return jobsForPart(ref).some((job) => routing.jobsOn.has(job))
    ? null
    : 'not_routed';
}

/** FX17 D5: what a saved part model waits for before it reaches calls; null when nothing. */
export type PartWaitsFor = 'routing';

/**
 * FX20 G7 (T20-10, MESH3-FX open item): it waits while the router is off **or** while none of the
 * part's jobs is routed. FX17 D5 checked only the first, so a part saved with the router on but
 * its job not routed had no effect and said nothing.
 */
export function partWaitsFor(
  routing: { routerEnabled: boolean; jobsOn?: ReadonlySet<string> },
  ref?: PartRef,
): PartWaitsFor | null {
  if (!routing.routerEnabled) return 'routing';
  if (
    ref &&
    routing.jobsOn &&
    !jobsForPart(ref).some((j) => routing.jobsOn!.has(j))
  )
    return 'routing';
  return null;
}
