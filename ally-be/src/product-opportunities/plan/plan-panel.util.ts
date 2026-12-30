import type {
  PlanCheck,
  PlanCheckFinding,
  PlanCheckStatus,
} from 'src/product-planning/entity/plan-check.entity';
import type { PlanCloseReadiness } from 'src/product-planning/util/plan-close-readiness.util';
import { successMeasureGaps } from 'src/product-planning/util/plan-readiness.util';
import type { PlanSuccessMeasure } from 'src/product-planning/type/plan-record.type';
import {
  buildReadiness,
  Readiness,
  ReadinessItem,
} from '../util/roadmap-readiness.util';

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

export interface PlanReadinessItem extends ReadinessItem {
  id: 'prd' | 'measure' | 'checks' | 'design' | 'answers';
  who: PlanReadinessWho;
  /** The part of the idea page where it is cleared. */
  where: 'conversation' | 'measure' | 'checks' | 'design' | 'answers';
}

/**
 * The ONE readiness answer for a plan (US-02): the shared `Readiness` shape with subject 'plan',
 * so the plan panel, the PRD tab's verdict, the Design tab's "PRD ready" and the Plan is ready
 * dialog all read the same object. Built from the close gate's blockers: nothing here decides
 * readiness itself. `items`, `summary` and `ready` keep the fields the deployed bundle reads.
 */
export interface PlanReadinessView extends Readiness {
  subject: 'plan';
  items: PlanReadinessItem[];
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
    fix: open.length ? `${open[0]} ${FIX_WHERE[where]}` : null,
  });
  const items: PlanReadinessItem[] = [
    row('prd', 'PRD complete', prd, 'agent', 'conversation'),
    row('measure', 'Success measure set', measureOpen, 'planner', 'measure'),
    row('checks', 'Reviews clear', checks, 'planner', 'checks'),
    row('design', 'Design approved', design, 'planner', 'design'),
    row('answers', 'Answers agree', answers, 'planner', 'answers'),
  ];
  const readiness = buildReadiness({
    subject: 'plan',
    items,
    readySummary: 'Everything is in place: the plan is ready.',
  });
  return {
    ...readiness,
    subject: 'plan',
    items,
    // A sentence, never a bare count: what is in place and what comes first.
    summary: readiness.ready
      ? readiness.summary
      : `${readiness.metCount} of ${readiness.total} in place. Next: ${readiness.blocker?.message ?? ''}`.trim(),
  };
}

/** Where each item is cleared, appended to its fix so it names the place as well as the task. */
const FIX_WHERE: Record<PlanReadinessItem['where'], string> = {
  conversation: '(Ask the plan agent in the conversation.)',
  measure: '(Set it in the Success measure section of the PRD tab.)',
  checks: '(Clear it in the Reviews section of the PRD tab.)',
  design: '(Do it in the Design tab.)',
  answers: '(Choose in the conversation.)',
};
