import { ROUTER_TABLE } from '../router-table.constants';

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
  },
  {
    key: 'rule-check',
    label: 'Checks answers keep to the safety rules',
    jobs: ['apply-safety-judge', 'safety-rule-judge'],
    overridable: true,
  },
  {
    key: 'reply-check',
    label: "Checks each reply before it's sent",
    jobs: ['output-screen'],
    overridable: false,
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
