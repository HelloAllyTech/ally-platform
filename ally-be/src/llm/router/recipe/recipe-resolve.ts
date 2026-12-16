import { builderMayChoose, routerJob } from '../router-table.constants';
import {
  BotLimits,
  jobsForPart,
  PartRef,
  PartWhen,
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
  if (bot.steps !== undefined) out.steps = bot.steps;
  const parts: Record<PartRef, number> = {};
  for (const [ref, part] of Object.entries(recipe.parts)) {
    if (part.steps !== undefined) parts[ref] = part.steps;
  }
  if (Object.keys(parts).length) out.parts = parts;
  return Object.keys(out).length ? out : null;
}
