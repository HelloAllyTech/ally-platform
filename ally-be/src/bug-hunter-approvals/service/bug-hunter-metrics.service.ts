import { Injectable } from '@nestjs/common';
import { BughunterDbService } from './bughunter-db.service';

/**
 * Bug Hunter v2's success metrics, for Analytics → Bug Agent.
 *
 * Read from Bug Hunter's own tables (`bughunter.bugs`, `.reports`, `.verdicts`), never
 * from v1's `public.bug_findings`: the old engine is retired, and mixing its numbers in
 * would make every trend about the switch rather than about v2.
 *
 * Three small reads, then one pure function (`computeBugHunterMetrics`) does all the
 * counting, so the definitions below are tested without a database. The queue holds a
 * few hundred rows a month; reading them whole is cheaper than keeping the SQL and the
 * definitions in step.
 *
 * Definitions (the tab's captions repeat them):
 * - checked: every bug Bug Hunter took in, from any source.
 * - outcome of a bug, by its status now: fix merged (merged | released), closed by Bug
 *   Hunter (done, reason "no bug" or "duplicate": no person involved), closed after
 *   review (any other done: a person's verdict or dismissal), waiting on a person
 *   (needs_you), still open (anything else: backlog, queued, running, failed, pr_open).
 * - weeks are Monday-starting, in IST, by the day the bug was taken in.
 * - verdicts: the active one per report (not superseded, not retracted, not simulated).
 *   The charts count people's verdicts and PR outcomes; the AI reviewer's applied
 *   verdicts (source 'ai') are counted apart, with its drafts waiting on a person.
 * - a staff report's result time: when Bug Hunter's report or PR appeared, whichever came
 *   first; not `finished_at`, which a later verdict moves.
 */
export interface BugRow {
  id: number;
  source: string;
  status: string;
  reason: string | null;
  created_at: Date | string;
  started_at: Date | string | null;
  pr_number: number | null;
  pr_opened_at: Date | string | null;
  pr_opened_by: string | null;
  updated_at: Date | string | null;
  finished_at: Date | string | null;
  report_at: Date | string | null;
}

export interface VerdictRow {
  diagnosis: string;
  fix: string;
  source?: string;
}

export interface ReportCostRow {
  created_at: Date | string;
  cost_usd: number | string | null;
}

export type BugOutcome =
  | 'fixMerged'
  | 'closedByBugHunter'
  | 'closedAfterReview'
  | 'waitingOnPerson'
  | 'stillOpen';

export const OUTCOMES: BugOutcome[] = [
  'fixMerged',
  'closedByBugHunter',
  'closedAfterReview',
  'waitingOnPerson',
  'stillOpen',
];

type OutcomeCounts = Record<BugOutcome, number>;

export interface BugHunterMetrics {
  computedAt: string;
  since: string | null;
  totals: OutcomeCounts & { checked: number };
  prs: {
    opened: number;
    merged: number;
    closedUnmerged: number;
    open: number;
    openedByBugHunter: number;
    openedOnRequest: number;
  };
  weeks: (OutcomeCounts & {
    week: string;
    checked: number;
    prsOpened: number;
    costUsd: number;
  })[];
  sources: (OutcomeCounts & { source: string; checked: number })[];
  verdicts: {
    judged: number;
    diagnosis: { correct: number; wrong: number; notABug: number };
    fix: { worked: number; neededEdits: number; wrong: number; none: number };
  };
  /** The AI reviewer: verdicts it applied, and drafts waiting for a person. */
  ai: { applied: number; draftsWaiting: number };
  staffReports: {
    count: number;
    medianStartSeconds: number | null;
    medianResultMinutes: number | null;
    items: {
      id: number;
      outcome: BugOutcome;
      startSeconds: number | null;
      resultMinutes: number | null;
      prNumber: number | null;
    }[];
  };
  needsYou: {
    count: number;
    oldestDays: number | null;
    buckets: {
      underOneDay: number;
      oneToThree: number;
      threeToSeven: number;
      overSeven: number;
    };
  };
  cost: {
    totalUsd: number;
    runs: number;
    perRunUsd: number | null;
    perFixUsd: number | null;
  };
}

const ms = (v: Date | string | null | undefined): number | null => {
  if (v == null) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** The Monday (IST) of the week a moment falls in, as YYYY-MM-DD. */
export const weekOf = (v: Date | string): string => {
  const ist = new Date(new Date(v).getTime() + IST_OFFSET_MS);
  const sinceMonday = (ist.getUTCDay() + 6) % 7;
  const monday = new Date(
    Date.UTC(
      ist.getUTCFullYear(),
      ist.getUTCMonth(),
      ist.getUTCDate() - sinceMonday,
    ),
  );
  return monday.toISOString().slice(0, 10);
};

export const outcomeOf = (b: Pick<BugRow, 'status' | 'reason'>): BugOutcome => {
  if (b.status === 'merged' || b.status === 'released') return 'fixMerged';
  if (b.status === 'needs_you') return 'waitingOnPerson';
  if (b.status === 'done') {
    return b.reason === 'no bug' || b.reason === 'duplicate'
      ? 'closedByBugHunter'
      : 'closedAfterReview';
  }
  return 'stillOpen';
};

export const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const zero = (): OutcomeCounts => ({
  fixMerged: 0,
  closedByBugHunter: 0,
  closedAfterReview: 0,
  waitingOnPerson: 0,
  stillOpen: 0,
});

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeBugHunterMetrics(
  bugs: BugRow[],
  verdicts: VerdictRow[],
  reports: ReportCostRow[],
  now: Date = new Date(),
  aiDraftsWaiting = 0,
): BugHunterMetrics {
  const totals = { ...zero(), checked: 0 };
  const weeks = new Map<string, BugHunterMetrics['weeks'][number]>();
  const sources = new Map<string, BugHunterMetrics['sources'][number]>();
  const week = (key: string) => {
    let w = weeks.get(key);
    if (!w) {
      w = { week: key, ...zero(), checked: 0, prsOpened: 0, costUsd: 0 };
      weeks.set(key, w);
    }
    return w;
  };

  const prs = {
    opened: 0,
    merged: 0,
    closedUnmerged: 0,
    open: 0,
    openedByBugHunter: 0,
    openedOnRequest: 0,
  };
  const needsYouAges: number[] = [];
  const staff: BugHunterMetrics['staffReports']['items'] = [];
  let since: number | null = null;

  for (const b of bugs) {
    const outcome = outcomeOf(b);
    const created = ms(b.created_at);
    totals.checked += 1;
    totals[outcome] += 1;
    if (created != null) {
      since = since == null ? created : Math.min(since, created);
      const w = week(weekOf(b.created_at));
      w.checked += 1;
      w[outcome] += 1;
    }
    let s = sources.get(b.source);
    if (!s) {
      s = { source: b.source, ...zero(), checked: 0 };
      sources.set(b.source, s);
    }
    s.checked += 1;
    s[outcome] += 1;

    if (b.pr_number != null) {
      prs.opened += 1;
      if (outcome === 'fixMerged') prs.merged += 1;
      else if (b.status === 'pr_open') prs.open += 1;
      else prs.closedUnmerged += 1;
      if (b.pr_opened_by === 'agent') prs.openedByBugHunter += 1;
      else prs.openedOnRequest += 1;
      const opened = ms(b.pr_opened_at);
      if (opened != null) week(weekOf(new Date(opened))).prsOpened += 1;
    }

    if (b.status === 'needs_you') {
      const since = ms(b.finished_at) ?? ms(b.updated_at) ?? created;
      if (since != null) needsYouAges.push((now.getTime() - since) / DAY_MS);
    }

    if (b.source === 'reported') {
      const started = ms(b.started_at);
      const results = [ms(b.report_at), ms(b.pr_opened_at)].filter(
        (t): t is number => t != null,
      );
      const result = results.length ? Math.min(...results) : null;
      staff.push({
        id: b.id,
        outcome,
        startSeconds:
          created != null && started != null
            ? Math.max(0, Math.round((started - created) / 1000))
            : null,
        resultMinutes:
          created != null && result != null
            ? Math.max(0, Math.round((result - created) / 60_000))
            : null,
        prNumber: b.pr_number ?? null,
      });
    }
  }

  let totalUsd = 0;
  for (const r of reports) {
    const cost = Number(r.cost_usd ?? 0) || 0;
    totalUsd += cost;
    if (ms(r.created_at) != null) week(weekOf(r.created_at)).costUsd += cost;
  }

  const diagnosis = { correct: 0, wrong: 0, notABug: 0 };
  const fix = { worked: 0, neededEdits: 0, wrong: 0, none: 0 };
  const byPeople = verdicts.filter((v) => v.source !== 'ai');
  for (const v of byPeople) {
    if (v.diagnosis === 'correct') diagnosis.correct += 1;
    else if (v.diagnosis === 'wrong') diagnosis.wrong += 1;
    else if (v.diagnosis === 'not_a_bug') diagnosis.notABug += 1;
    if (v.fix === 'worked') fix.worked += 1;
    else if (v.fix === 'needed_edits') fix.neededEdits += 1;
    else if (v.fix === 'wrong') fix.wrong += 1;
    else if (v.fix === 'none') fix.none += 1;
  }

  const buckets = {
    underOneDay: 0,
    oneToThree: 0,
    threeToSeven: 0,
    overSeven: 0,
  };
  for (const d of needsYouAges) {
    if (d < 1) buckets.underOneDay += 1;
    else if (d < 3) buckets.oneToThree += 1;
    else if (d < 7) buckets.threeToSeven += 1;
    else buckets.overSeven += 1;
  }

  staff.sort((a, b) => b.id - a.id);
  return {
    computedAt: now.toISOString(),
    since: since == null ? null : new Date(since).toISOString(),
    totals,
    prs,
    weeks: [...weeks.values()]
      .map((w) => ({ ...w, costUsd: round2(w.costUsd) }))
      .sort((a, b) => a.week.localeCompare(b.week)),
    sources: [...sources.values()].sort((a, b) => b.checked - a.checked),
    verdicts: { judged: byPeople.length, diagnosis, fix },
    ai: {
      applied: verdicts.length - byPeople.length,
      draftsWaiting: aiDraftsWaiting,
    },
    staffReports: {
      count: staff.length,
      medianStartSeconds: median(
        staff.map((s) => s.startSeconds).filter((n): n is number => n != null),
      ),
      medianResultMinutes: median(
        staff.map((s) => s.resultMinutes).filter((n): n is number => n != null),
      ),
      items: staff,
    },
    needsYou: {
      count: needsYouAges.length,
      oldestDays: needsYouAges.length
        ? Math.round(Math.max(...needsYouAges) * 10) / 10
        : null,
      buckets,
    },
    cost: {
      totalUsd: round2(totalUsd),
      runs: reports.length,
      perRunUsd: reports.length ? round2(totalUsd / reports.length) : null,
      perFixUsd: totals.fixMerged ? round2(totalUsd / totals.fixMerged) : null,
    },
  };
}

@Injectable()
export class BugHunterMetricsService {
  constructor(private readonly db: BughunterDbService) {}

  async metrics(now: Date = new Date()): Promise<BugHunterMetrics> {
    const ds = await this.db.get();
    const [bugs, verdicts, reports] = await Promise.all([
      ds.query(
        `SELECT b.id, b.source, b.status, b.reason, b.created_at, b.started_at,
                b.pr_number, b.pr_opened_at, b.pr_opened_by, b.updated_at,
                b.finished_at, r.created_at AS report_at
           FROM bughunter.bugs b
           LEFT JOIN bughunter.reports r ON r.id = b.report_id`,
      ),
      ds.query(
        `SELECT diagnosis, fix, source FROM bughunter.verdicts
          WHERE superseded_by IS NULL AND retracted_at IS NULL
            AND source <> 'simulated'`,
      ),
      ds.query(`SELECT created_at, cost_usd FROM bughunter.reports`),
    ]);
    // before bug-hunter's migration 0011 runs here there is no drafts table: zero
    const drafts = await ds
      .query(
        `SELECT count(*)::int AS n FROM bughunter.verdict_drafts d
          WHERE d.status = 'pending'
            AND NOT EXISTS (SELECT 1 FROM bughunter.verdicts v
                             WHERE v.report_id = d.report_id
                               AND v.superseded_by IS NULL)`,
      )
      .then((rows: { n: number }[]) => Number(rows[0]?.n ?? 0))
      .catch(() => 0);
    return computeBugHunterMetrics(bugs, verdicts, reports, now, drafts);
  }
}
