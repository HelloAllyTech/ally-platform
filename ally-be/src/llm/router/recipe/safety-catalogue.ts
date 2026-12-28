import { ROUTER_TABLE, routerJob } from '../router-table.constants';
import { PrivacyLevel } from '../router.types';

/**
 * MESH3-FX C (M3-4, M3-5): the one safety catalogue. Each entry is what a builder or Ally staff
 * see (a label, never a job id), the router jobs behind it, and whether a staff model can be set
 * on it. The builder's Safety block, Ally admin's Safety models view and the server's checks are
 * all built from this list; the UI renders the labels it is sent.
 *
 * `overridable` is true only where a staff model actually reaches the call: ally-ai's crisis and
 * judge jobs read the ticket's safety models (`resolveSafetyModels`), and since FX20 H the reply
 * check (`output-screen`, ally-be) reads the bot's passed staff model too (`OutputScreenService`).
 */
export interface SafetyEntry {
  key: string;
  /** TEXTS-MESH3 §2 / §7. */
  label: string;
  jobs: readonly string[];
  overridable: boolean;
  /**
   * RO1 C (M12-3): the privacy levels at which these jobs may go through OpenRouter. Set here, in
   * code, only after the crisis suite passed on that route in every language without the direct
   * fallback (the bench's `passesWithoutFallback`). Empty: always direct, whatever the Model map
   * or the stored job list says.
   */
  routedAt: readonly PrivacyLevel[];
  /**
   * FX20 H: Ally's model for these jobs when no staff model applies, on every route (direct
   * included). Null keeps today's resolution (the Skills Store row, then the task's tier or env
   * default). Changed only after the entry's bench and the crisis suite, through H3's decision;
   * `model-retirement.guard.spec.ts` refuses one retiring within 30 days.
   */
  allyModel: string | null;
}

export const SAFETY_CATALOGUE: readonly SafetyEntry[] = [
  {
    key: 'crisis-check',
    label: 'Spots someone in crisis',
    jobs: [
      'whatsapp-crisis-classify',
      'whatsapp-crisis-describe',
      'whatsapp-crisis-subject',
    ],
    overridable: true,
    routedAt: [],
    allyModel: null,
  },
  {
    key: 'rule-check',
    label: 'Checks answers keep to the safety rules',
    jobs: ['apply-safety-judge', 'safety-rule-judge'],
    overridable: true,
    routedAt: [],
    allyModel: null,
  },
  {
    key: 'reply-check',
    label: "Checks each reply before it's sent",
    jobs: ['output-screen'],
    overridable: true,
    routedAt: [],
    allyModel: null,
  },
];

/**
 * FX20 H (T20-22): safety calls outside Good Bots' router that still need one place for their
 * model and its end date. The helpline's risk screen runs in ally-ai on `HELPLINE__RISK_MODEL`
 * unless the Skills Store row names a model; ally-be now sends this model when the row doesn't, so
 * a move is a line here (after the bench), never an `.env` edit on each host.
 */
export interface PlatformSafetyJob {
  /** The AI task registry row id. */
  job: string;
  label: string;
  /** The Skills Store prompt code whose own model still wins when set. */
  promptCode: string;
  allyModel: string | null;
}

export const PLATFORM_SAFETY_JOBS: readonly PlatformSafetyJob[] = [
  {
    job: 'helpline-risk-screen',
    label: "Flags a helpline talker's risk",
    promptCode: 'ally_ai_helpline_risk_classify',
    allyModel: null,
  },
];

/** Ally's model for a safety job (catalogue or platform list), or null: today's resolution. */
export function safetyAllyModel(job: string): string | null {
  return (
    safetyEntry(job)?.allyModel ??
    PLATFORM_SAFETY_JOBS.find((p) => p.job === job)?.allyModel ??
    null
  );
}

export function safetyEntry(keyOrJob: string): SafetyEntry | null {
  return (
    SAFETY_CATALOGUE.find(
      (e) => e.key === keyOrJob || e.jobs.includes(keyOrJob),
    ) ?? null
  );
}

/** Every crisis or safety job in the router table that the catalogue doesn't cover (must be none). */
export function uncatalogued(): string[] {
  const covered = new Set(SAFETY_CATALOGUE.flatMap((e) => e.jobs));
  return ROUTER_TABLE.filter(
    (job) => (job.crisis || job.safety) && job.kind === 'completion',
  )
    .map((job) => job.id)
    .filter((id) => !covered.has(id));
}

/**
 * RO1 C (M12-3): whether this job may go through OpenRouter at this privacy level. Any job that
 * isn't crisis or safety may (its switch decides); a crisis or safety job only where the safety
 * catalogue says so; one the catalogue doesn't cover, never. With no level, whether it may at any.
 */
export function mayRoute(jobId: string, privacy?: PrivacyLevel): boolean {
  const job = routerJob(jobId);
  if (!job || !(job.crisis || job.safety)) return true;
  const entry = safetyEntry(jobId);
  if (!entry) return false;
  return privacy ? entry.routedAt.includes(privacy) : entry.routedAt.length > 0;
}
