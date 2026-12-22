import { cannotRunJob } from './model-job-fit.constants';
import type { BenchRoute } from './bench-route.context';
import { builderMayChoose, routerJob } from './router-table.constants';
import {
  allowedModelsFor,
  bareModelId,
  directVendorFor,
  isAllowedOwnModel,
  toOpenRouterModel,
} from './openrouter-model';
import type { UnavailableModels } from './model-router-settings.service';
import { openRouterProviderPrefs, strictTagsFor } from './privacy';
import {
  ModelChoice,
  PrivacyLevel,
  RouterJob,
  RouteTaken,
  STANDARD_MODEL_CHOICE,
} from './router.types';
import { mayRoute } from './recipe/safety-catalogue';

/** Where today's resolution got its model. Mirrors `LlmTargetSource`. */
export type ResolvedSource =
  | 'request'
  | 'prompt'
  | 'tier'
  | 'floor'
  | 'settings';

export interface RouteInput {
  jobId: string;
  /** The model today's resolution picked (request, prompt row, tier, or settings). */
  resolvedModel: string;
  resolvedSource: ResolvedSource;
  privacy: PrivacyLevel;
  modelChoice?: ModelChoice | null;
  accountId?: number | string | null;
  chatbotId?: string | null;
  routerEnabled: boolean;
  jobsOn: ReadonlySet<string>;
  sendAllDirect: boolean;
  /**
   * Whether a model can be reached straight at its vendor with Ally's own key.
   * Default: the vendor is one we call directly. The services pass a check that
   * also asks whether this environment holds that vendor's key.
   */
  canGoDirect?: (model: string) => boolean;
  /**
   * Models the daily check found the router must not send (OpenRouter ids): past their
   * date, or with no zero-retention provider left (refused for Strict bots only).
   */
  unavailable?: UnavailableModels;
  /** The model to move to when the standard one is unavailable and the job names none. */
  fallbackModel?: string | null;
  /**
   * The job as Assistants admin left it (code row plus the screen's models). Default: the
   * code row. Crisis and safety rows are never changed by the screen.
   */
  job?: RouterJob;
  /** The job's standard model was set on the screen: it wins over the prompt row too. */
  mapped?: boolean;
  /** The model list builders may choose from (OpenRouter ids). Default: the code's. */
  allowlist?: readonly string[];
  /**
   * MESH2: the bot's account pays with its own OpenRouter key (key saved, not failing, wallet
   * and env router on). Every completion job a builder may choose a model for then goes through
   * OpenRouter on that key, whatever Ally has switched on. Crisis and safety jobs never do
   * (decision 1: always Ally's key), nor jobs that stay with their vendor.
   */
  ownKey?: boolean;
  /**
   * A test bench run measuring this call (`benchRouteFor(jobId)`). It decides the route and the
   * privacy level for the jobs it names, whatever the switches say. Never set by live traffic.
   */
  bench?: BenchRoute;
}

export interface RouteDecision {
  route: RouteTaken;
  job?: RouterJob;
  privacy: PrivacyLevel;
  /** The model id in our spelling (`gpt-5.4-mini`), for every per-model rule. */
  model: string;
  /** The id sent to OpenRouter (`openai/gpt-5.4-mini`), when routed there. */
  openRouterModel?: string;
  /** OpenRouter provider preferences for the privacy level, when routed there. */
  providerPrefs?: Record<string, unknown>;
  /** The builder's own model was used. */
  ownModel?: boolean;
  /** A builder's own model refused (not on the allowlist), kept for the log. */
  ownModelRefused?: string;
  /** The emergency switch replaced a builder's own model that has no direct vendor. */
  ownModelOverridden?: string;
  /** The standard model the check found unavailable, replaced by the job's fallback. */
  modelReplaced?: string;
  /**
   * RO1 D: a Strict call that stayed direct because OpenRouter has no provider keeping nothing
   * for its model (or the model check hasn't listed them yet).
   */
  strictUnpinned?: boolean;
  /** The test bench run that routed this call. */
  benchRunId?: string;
  /** MESH2: whose OpenRouter key a routed call uses. */
  keySource?: 'ally' | 'own';
}

/**
 * MESH1: decide how one Good Bots call is reached. Pure: the caller reads the
 * switches and the bot's settings, so every rule here is unit-tested.
 *
 * Model order (brief §2c): emergency switch → crisis and safety jobs use the
 * router table → the bot's own model for the job → the Skills Store prompt row →
 * the router table → today's tier or settings default.
 *
 * Route:
 * - not a Good Bots job, or the router off, or the job not switched on, or the
 *   job stays with its vendor (embeddings, voice notes): DIRECT, today's path,
 *   today's model. Nothing about the call changes.
 * - the emergency switch on: EMERGENCY_DIRECT.
 * - otherwise: OPENROUTER, with the privacy level's provider preferences.
 */
export const decideRoute = (input: RouteInput): RouteDecision => {
  const job = input.job ?? routerJob(input.jobId);
  const base = { privacy: input.privacy };

  if (
    input.bench &&
    job &&
    job.path === 'openrouter' &&
    input.bench.jobs.has(job.id)
  ) {
    return benchDecision(input, job, input.bench);
  }

  const onOwnKey =
    !!input.ownKey &&
    !!job &&
    job.path === 'openrouter' &&
    builderMayChoose(job);
  // RO1 C: a crisis or safety job goes through OpenRouter only where the safety catalogue
  // says so, whatever the stored job list holds.
  const switchedOn =
    !!job &&
    job.path === 'openrouter' &&
    mayRoute(job.id, input.privacy) &&
    ((input.routerEnabled && input.jobsOn.has(job.id)) || onOwnKey);
  if (!switchedOn) {
    return {
      ...base,
      route: RouteTaken.DIRECT,
      job,
      model: input.resolvedModel,
    };
  }

  // The job's standard model: the router table wins over the tier default, and
  // for crisis and safety jobs, or a model set on the screen, over the prompt row
  // too. Null keeps today's. The screen stores OpenRouter ids: used in our spelling.
  const tableWins =
    !!job.model &&
    (job.crisis ||
      job.safety ||
      (!!input.mapped && input.resolvedSource === 'prompt') ||
      input.resolvedSource === 'tier' ||
      input.resolvedSource === 'floor' ||
      input.resolvedSource === 'settings');
  const standard = tableWins
    ? bareModelId(job.model as string)
    : input.resolvedModel;

  // Past its date: never sent on any route. No Strict provider: never sent at Strict
  // through OpenRouter (the emergency switch goes to the vendor, where it doesn't apply).
  const expired = (m: string) =>
    !!input.unavailable?.expired.has(toOpenRouterModel(m));
  const strictTags = (m: string) =>
    strictTagsFor(toOpenRouterModel(m), input.unavailable?.strictProviders);
  const usableRouted = (m: string) =>
    !expired(m) &&
    !(
      input.privacy === PrivacyLevel.STRICT &&
      (input.unavailable?.noStrictProvider.has(toOpenRouterModel(m)) ||
        !strictTags(m))
    );
  const usable = input.sendAllDirect
    ? (m: string) => !expired(m)
    : usableRouted;

  let model = standard;
  let modelReplaced: string | undefined;
  if (!usable(standard)) {
    const fallback = job.fallbackModel ?? input.fallbackModel ?? undefined;
    if (fallback && usable(fallback)) {
      model = bareModelId(fallback);
      modelReplaced = standard;
    }
  }
  const standardModel = model;

  let ownModel = false;
  let ownModelRefused: string | undefined;
  const choice = input.modelChoice ?? STANDARD_MODEL_CHOICE;
  const own = choice.mode === 'own' ? choice.jobs?.[job.id] : undefined;
  if (own && builderMayChoose(job)) {
    if (
      isAllowedOwnModel(
        own,
        input.allowlist ?? allowedModelsFor(input.accountId, input.chatbotId),
      ) &&
      usable(own) &&
      // FX20 B2: never a model that failed this job.
      !cannotRunJob(own, job.id)
    ) {
      model = bareModelId(own);
      ownModel = true;
    } else {
      ownModelRefused = own;
    }
  }

  if (input.sendAllDirect) {
    const direct = input.canGoDirect ?? ((m: string) => !!directVendorFor(m));
    if (ownModel && !direct(model)) {
      return {
        ...base,
        route: RouteTaken.EMERGENCY_DIRECT,
        job,
        model: standardModel,
        ownModelOverridden: model,
        ownModelRefused,
        modelReplaced,
      };
    }
    return {
      ...base,
      route: RouteTaken.EMERGENCY_DIRECT,
      job,
      model,
      ownModel: ownModel || undefined,
      ownModelRefused,
      modelReplaced,
    };
  }

  // RO1 D: Strict goes through OpenRouter only pinned to providers that keep nothing; with no
  // such provider for the model, the call stays on today's direct path.
  const pin =
    input.privacy === PrivacyLevel.STRICT ? strictTags(model) : undefined;
  if (input.privacy === PrivacyLevel.STRICT && !pin) {
    return {
      ...base,
      route: RouteTaken.DIRECT,
      job,
      model: input.resolvedModel,
      strictUnpinned: true,
      ownModelRefused: ownModel ? model : ownModelRefused,
    };
  }
  return {
    ...base,
    route: RouteTaken.OPENROUTER,
    job,
    model,
    openRouterModel: toOpenRouterModel(model),
    providerPrefs: openRouterProviderPrefs(input.privacy, pin),
    ownModel: ownModel || undefined,
    ownModelRefused,
    modelReplaced,
    keySource: onOwnKey ? 'own' : 'ally',
  };
};

/**
 * A test bench run: the bench's route and privacy level, and each job's usual model (or
 * `openrouter/auto`, bench only). No own model, no emergency switch: the bench measures a route,
 * not a bot.
 */
const benchDecision = (
  input: RouteInput,
  job: RouterJob,
  bench: BenchRoute,
): RouteDecision => {
  const usual =
    job.model && (job.crisis || job.safety)
      ? bareModelId(job.model)
      : input.resolvedModel;
  if (bench.route === 'direct') {
    return {
      route: RouteTaken.DIRECT,
      job,
      privacy: bench.privacy,
      model: usual,
      benchRunId: bench.runId,
    };
  }
  const model = bench.model ?? usual;
  return {
    route: RouteTaken.OPENROUTER,
    job,
    privacy: bench.privacy,
    model,
    openRouterModel: bench.model ?? toOpenRouterModel(model),
    // A Strict bench route is pinned like live traffic; with no pin it runs unpinned and the
    // provider check reports who served it.
    providerPrefs: openRouterProviderPrefs(
      bench.privacy,
      bench.privacy === PrivacyLevel.STRICT
        ? strictTagsFor(
            bench.model ?? toOpenRouterModel(model),
            input.unavailable?.strictProviders,
          )
        : undefined,
    ),
    benchRunId: bench.runId,
  };
};
