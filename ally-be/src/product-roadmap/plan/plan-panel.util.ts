import type {
  PlanCheck,
  PlanCheckFinding,
  PlanCheckStatus,
} from 'src/product-planning/entity/plan-check.entity';
import type { PlanCloseReadiness } from 'src/product-planning/util/plan-close-readiness.util';
import { successMeasureGaps } from 'src/product-planning/util/plan-readiness.util';
import type { PlanSuccessMeasure } from 'src/product-planning/type/plan-record.type';

/**
 * The idea page's plan panel (US-21..28): the specialist checks with their findings, the
 * success measure, what is still missing before Plan is ready, and whether the agent is on a
 * turn. Pure; PlanPanelService gathers the inputs.
 */

/** A review that has said nothing for this long stopped without an answer (a restart, a crash). */
export const CHECK_STALE_MS = 10 * 60 * 1000;

export const CHECK_LABELS: Record<string, string> = {
  safety: 'Safety',
  privacy: 'Privacy',
  ai_quality: 'AI quality',
};

export const CHECK_STOPPED_ERROR =
  'The review stopped without an answer. Run it again.';

export interface PanelFinding {
  id: string;
  severity: PlanCheckFinding['severity'];
  title: string;
  detail: string;
  mitigation: string | null;
  resolution: PlanCheckFinding['resolution'] | null;
}

export interface PanelCheck {
  kind: string;
  label: string;
  status: PlanCheckStatus;
  /** Shadow: a new reviewer whose findings are shown but do not block Plan is ready. */
  mode: 'shadow' | 'live';
  /** Open findings block Plan is ready (a live reviewer). */
  blocking: boolean;
  error: string | null;
  ranAt: string | null;
  openFindings: number;
  findings: PanelFinding[];
}

const iso = (value: unknown): string | null => {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};

/** One check as the panel shows it. A review still "running" after CHECK_STALE_MS has failed. */
export function panelCheck(row: PlanCheck, now = new Date()): PanelCheck {
  const updated = iso(row.updatedAt);
  const stale =
    row.status === 'running' &&
    !!updated &&
    now.getTime() - new Date(updated).getTime() > CHECK_STALE_MS;
  const status: PlanCheckStatus = stale ? 'failed' : row.status;
  const findings = (row.findings ?? []).map((f) => ({
    id: f.id,
    severity: f.severity,
    title: f.title,
    detail: f.detail,
    mitigation: f.mitigation ?? null,
    resolution: f.resolution ?? null,
  }));
  const openFindings = findings.filter((f) => !f.resolution).length;
  return {
    kind: row.kind,
    label: CHECK_LABELS[row.kind] ?? row.kind,
    status,
    mode: row.mode,
    blocking: row.mode === 'live' && openFindings > 0,
    error: stale ? CHECK_STOPPED_ERROR : (row.error ?? null),
    ranAt: status === 'running' ? null : updated,
    openFindings,
    findings,
  };
}

/** Who can clear a readiness item. */
export type PlanReadinessWho = 'agent' | 'planner' | 'owner';

export interface PlanReadinessItem {
  id: 'prd' | 'measure' | 'checks' | 'design' | 'answers';
  label: string;
  met: boolean;
  who: PlanReadinessWho;
  /** The part of the idea page where it is cleared. */
  where: 'conversation' | 'measure' | 'checks' | 'design' | 'answers';
}

/**
 * One readiness answer for a plan, in the shape the draft readiness uses
 * (`{ items: [{ id, label, met, who, where }], summary, ready }`) so the foundation pass can
 * merge the two. Built from the close gate's blockers: nothing here decides readiness itself.
 */
export interface PlanReadinessView {
  items: PlanReadinessItem[];
  summary: string;
  ready: boolean;
}

const CHECK_BLOCKER = /\bcheck\b/i;

export function planReadinessView(
  gate: PlanCloseReadiness,
  measure: PlanSuccessMeasure | null | undefined,
): PlanReadinessView {
  const measureGaps = new Set(successMeasureGaps(measure));
  const prd: string[] = [];
  const measureOpen: string[] = [];
  const checks: string[] = [];
  const design: string[] = [];
  const answers: string[] = [];
  for (const b of gate.blockers) {
    if (b.kind === 'design') design.push(b.text);
    else if (b.kind === 'answers') answers.push(b.text);
    else if (measureGaps.has(b.text)) measureOpen.push(b.text);
    else if (CHECK_BLOCKER.test(b.text)) checks.push(b.text);
    else prd.push(b.text);
  }
  const row = (
    id: PlanReadinessItem['id'],
    done: string,
    open: string[],
    who: PlanReadinessWho,
    where: PlanReadinessItem['where'],
  ): PlanReadinessItem => ({
    id,
    label: open.length
      ? open.length > 1
        ? `${open[0]} (+${open.length - 1} more)`
        : open[0]
      : done,
    met: open.length === 0,
    who,
    where,
  });
  const items: PlanReadinessItem[] = [
    row('prd', 'PRD complete', prd, 'agent', 'conversation'),
    row('measure', 'Success measure set', measureOpen, 'planner', 'measure'),
    row('checks', 'Reviews clear', checks, 'planner', 'checks'),
    row('design', 'Design approved', design, 'planner', 'design'),
    row('answers', 'Answers agree', answers, 'planner', 'answers'),
  ];
  const met = items.filter((i) => i.met).length;
  const ready = met === items.length;
  return {
    items,
    ready,
    summary: ready
      ? 'Everything is in place: the plan is ready.'
      : `${met} of ${items.length} in place`,
  };
}
