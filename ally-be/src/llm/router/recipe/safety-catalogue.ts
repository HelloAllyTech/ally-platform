import { ROUTER_TABLE, routerJob } from '../router-table.constants';
import { PrivacyLevel } from '../router.types';

/**
 * MESH3-FX C (M3-4, M3-5): the one safety catalogue. Each entry is what a builder or Ally staff
 * see (a label, never a job id), the router jobs behind it, and whether a staff model can be set
 * on it. The builder's Safety block, Ally admin's Safety models view and the server's checks are
 * all built from this list; the UI renders the labels it is sent.
 *
 * `overridable` is true only where a staff model actually reaches the call: ally-ai's crisis and
 * judge jobs read the ticket's safety models (`resolveSafetyModels`). The reply check
 * (`output-screen`, ally-be) doesn't read them yet, so it is refused rather than silently ignored.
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
  },
  {
    key: 'rule-check',
    label: 'Checks answers keep to the safety rules',
    jobs: ['apply-safety-judge', 'safety-rule-judge'],
    overridable: true,
    routedAt: [],
  },
  {
    key: 'reply-check',
    label: "Checks each reply before it's sent",
    jobs: ['output-screen'],
    overridable: false,
    routedAt: [],
  },
];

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
