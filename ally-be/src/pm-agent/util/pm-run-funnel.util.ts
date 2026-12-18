/**
 * A run's funnel, in plain words (US-47): how many candidates each lane proposed, how many
 * survived each filter, and the top reasons the rest were dropped. Built from what a run
 * already stores: its `lanes` log and its `gate` trace rows. Pure.
 */

export interface PmRunFunnel {
  /** Candidates each lane proposed (and how many it discarded as malformed). */
  lanes: {
    lane: string;
    outcome: string;
    candidates: number;
    discarded: number;
  }[];
  /** Total candidates the lanes proposed. */
  proposed: number;
  /** Left after the rule checks and the duplicate check. */
  afterChecks: number | null;
  /** Left after the critic. */
  afterCritic: number | null;
  /** Cards written to the queue. */
  created: number;
  /** The most common reasons candidates were dropped, in plain words. */
  dropped: { reason: string; count: number }[];
  /** One sentence for the screen. */
  summary: string;
}

export interface PmGateStepLike {
  detail?: Record<string, unknown> | null;
}

/** Plain-words name of a drop reason, from the gate's or critic's raw text. */
export function plainDropReason(raw: string): string {
  const text = raw.toLowerCase();
  if (text.startsWith('duplicate: like rejected card')) {
    return 'Like an idea you rejected before, with nothing new behind it';
  }
  if (text.startsWith('duplicate: the roadmap already archived')) {
    return 'The roadmap already decided against it';
  }
  if (text.startsWith('duplicate: already on the roadmap')) {
    return 'Already on the roadmap';
  }
  if (text.startsWith('duplicate: already a bug hunter')) {
    return 'Already a Bug Hunter finding';
  }
  if (text.startsWith('duplicate: same question')) {
    return 'The same question is already in the queue';
  }
  if (text.startsWith('duplicate: like card')) {
    return 'Like a card already in the queue or filed';
  }
  if (text.startsWith('question: skipped')) {
    return 'A question you skipped in the last 14 days';
  }
  if (text.startsWith('evidence:')) {
    return 'Cited evidence the agent did not fetch in this run';
  }
  if (text.includes('productgoal')) {
    return 'Named a product goal that is not on the roadmap';
  }
  if (text.includes('public prd must not carry')) {
    return 'Contained text that must not be published';
  }
  if (text.includes('instruction-shaped')) {
    return 'Contained text that read like an instruction';
  }
  if (text.startsWith('roadmap_not_ready')) {
    return 'Did not meet the roadmap filing checklist';
  }
  if (/^(grounded|scoped|no_open_decisions|sensible_defaults)/.test(text)) {
    return 'The reviewer judged it not grounded or not ready';
  }
  return 'Did not pass the reviewer';
}

const STOP_TEXT: Record<string, string> = {
  disabled: 'The agent is switched off.',
  queue_full: 'The queue was full, so the run did not start.',
  budget: "This month's budget ran out.",
  timeout: 'The run ran out of time before it finished.',
  error: 'The run failed with an error.',
  abandoned: 'The run stopped reporting and was marked failed.',
  no_candidates: 'The run finished and found nothing new worth proposing.',
  handed_off:
    'The new PM Agent did this run. Its findings go to the Product Hub as notes.',
};

export function plainStopReason(stopReason: string | null): string | null {
  return stopReason ? (STOP_TEXT[stopReason] ?? null) : null;
}

export function buildRunFunnel(
  run: {
    lanes?: Record<string, any> | null;
    cardsCreated: number;
    stopReason?: string | null;
  },
  gateSteps: PmGateStepLike[],
): PmRunFunnel {
  const lanes = Object.entries(
    (run.lanes?.lanes ?? {}) as Record<string, any>,
  ).map(([lane, entry]) => ({
    lane,
    outcome: String(entry?.outcome ?? 'ok'),
    candidates: Number(entry?.candidates ?? 0),
    discarded: Number(entry?.discarded ?? 0),
  }));
  // Revise-now / feedback revisions are lane runs too: shown as one line.
  const revisions = Object.values(
    (run.lanes?.revisions ?? {}) as Record<string, any>,
  ).filter((entry) => entry && entry.candidates !== undefined);
  if (revisions.length) {
    lanes.push({
      lane: 'revisions',
      outcome: String(revisions[0]?.outcome ?? 'ok'),
      candidates: revisions.reduce(
        (sum, e) => sum + Number(e.candidates ?? 0),
        0,
      ),
      discarded: revisions.reduce(
        (sum, e) => sum + Number(e.discarded ?? 0),
        0,
      ),
    });
  }
  const proposed = lanes.reduce((sum, lane) => sum + lane.candidates, 0);

  let afterChecks: number | null = null;
  let afterCritic: number | null = null;
  const counts = new Map<string, number>();
  for (const step of gateSteps) {
    const detail = step.detail ?? {};
    const layer = String(detail.layer ?? '');
    if (layer === 'deterministic+dedupe') {
      afterChecks = Number(detail.passed ?? 0);
    }
    if (layer === 'critic') afterCritic = Number(detail.passed ?? 0);
    const failed = Array.isArray(detail.failed) ? detail.failed : [];
    for (const item of failed as { reasons?: string[] }[]) {
      // One drop per candidate, under its first reason.
      const first = Array.isArray(item.reasons) ? item.reasons[0] : null;
      if (!first) continue;
      const reason = plainDropReason(String(first));
      counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
  }
  const dropped = [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason))
    .slice(0, 5);

  const stop = plainStopReason(run.stopReason ?? null);
  const parts: string[] = [];
  if (run.cardsCreated > 0) {
    parts.push(
      `${run.cardsCreated} card${run.cardsCreated === 1 ? '' : 's'} written: ideas go to the Roadmap for review, questions wait for you.`,
    );
  } else if (stop) {
    parts.push(stop);
  }
  if (proposed > 0 || lanes.length) {
    parts.push(
      `The lanes proposed ${proposed} candidate${proposed === 1 ? '' : 's'}` +
        (afterChecks !== null ? `; ${afterChecks} passed the checks` : '') +
        (afterCritic !== null ? `; ${afterCritic} passed the reviewer` : '') +
        '.',
    );
  }
  if (run.cardsCreated === 0 && dropped.length) {
    parts.push(
      `Most common reason dropped: ${dropped[0].reason.toLowerCase()}.`,
    );
  }
  return {
    lanes,
    proposed,
    afterChecks,
    afterCritic,
    created: run.cardsCreated,
    dropped,
    summary: parts.join(' '),
  };
}
