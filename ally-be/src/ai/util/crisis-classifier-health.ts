/**
 * The crisis classifier's failure rate, and when it is high enough to alert (chunk CM1).
 *
 * A failed classifier is silent by design: the turn goes on with the keyword rules alone. That is
 * the right failure for one message and the wrong one for a day, which is what a shut-down model
 * or an expired key looks like. So every live check's outcome is counted in a sliding window, and
 * when more than `failureRate` of at least `minCalls` checks failed, one alert goes out, at most
 * once per `alertEveryMs`. The alert carries counts only, never a message.
 */
export interface CrisisClassifierLimits {
  windowMs: number;
  minCalls: number;
  failureRate: number;
  alertEveryMs: number;
}

export const CRISIS_CLASSIFIER_HEALTH: CrisisClassifierLimits = {
  windowMs: 15 * 60 * 1000,
  minCalls: 10,
  failureRate: 0.25,
  alertEveryMs: 60 * 60 * 1000,
};

export interface CrisisClassifierAlert {
  failed: number;
  total: number;
  windowMinutes: number;
}

export class CrisisClassifierHealth {
  private outcomes: Array<{ at: number; failed: boolean }> = [];
  private lastAlertAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly limits: CrisisClassifierLimits = CRISIS_CLASSIFIER_HEALTH,
  ) {}

  /** Count one check. Returns the alert to raise, or null. */
  record(failed: boolean, now = Date.now()): CrisisClassifierAlert | null {
    const since = now - this.limits.windowMs;
    this.outcomes = this.outcomes.filter((o) => o.at > since);
    this.outcomes.push({ at: now, failed });
    const total = this.outcomes.length;
    const failedCount = this.outcomes.filter((o) => o.failed).length;
    if (total < this.limits.minCalls) return null;
    if (failedCount / total <= this.limits.failureRate) return null;
    if (now - this.lastAlertAt < this.limits.alertEveryMs) return null;
    this.lastAlertAt = now;
    return {
      failed: failedCount,
      total,
      windowMinutes: Math.round(this.limits.windowMs / 60_000),
    };
  }
}
