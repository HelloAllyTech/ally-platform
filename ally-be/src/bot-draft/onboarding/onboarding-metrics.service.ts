import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ONBOARDING_SCREENS } from './onboarding-state';

export interface OnboardingMetrics {
  days: number;
  /** Setups that answered screen 1 in the period. */
  started: number;
  /** How many reached each screen (1 to 7), so the drop between two is where people stop. */
  reached: number[];
  /** Asked a question in Try it and got an answer from what it read. */
  firstAnswer: number;
  /** Turned on from the last screen. */
  live: number;
  /** Medians, in minutes from the first answer on screen 1; null with no setups to measure. */
  minutesToFirstAnswer: number | null;
  minutesToLive: number | null;
  /** "How easy was that?" (1–5). */
  easeAverage: number | null;
  easeAnswers: number;
}

/**
 * UX3 Part 2: how the new onboarding goes, for Ally admins: where people stop, how long the first
 * working answer and turning it on take, and the "How easy was that?" average. Read from what the
 * flow keeps on each draft (`bot_drafts.onboarding`); counts only, no names.
 */
@Injectable()
export class OnboardingMetricsService {
  constructor(private readonly dataSource: DataSource) {}

  async summary(days = 30): Promise<OnboardingMetrics> {
    const period = Math.min(365, Math.max(1, Math.floor(days)));
    const rows = (await this.dataSource.query(
      `SELECT onboarding FROM bot_drafts
        WHERE onboarding IS NOT NULL
          AND (onboarding->>'startedAt')::timestamptz >= now() - ($1 || ' days')::interval
          AND onboarding->>'group' IS NOT NULL`,
      [String(period)],
    )) as {
      onboarding: {
        startedAt?: string;
        reached?: Record<string, string>;
        firstAnswerAt?: string;
        liveAt?: string;
        ease?: number | null;
      };
    }[];
    const minutes = (from?: string, to?: string) =>
      from && to ? (Date.parse(to) - Date.parse(from)) / 60000 : null;
    const median = (values: (number | null)[]) => {
      const v = values
        .filter((x): x is number => x !== null)
        .sort((a, b) => a - b);
      if (!v.length) return null;
      const mid = Math.floor(v.length / 2);
      const m = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
      return Math.round(m * 10) / 10;
    };
    const ease = rows
      .map((r) => r.onboarding.ease)
      .filter((e): e is number => typeof e === 'number');
    return {
      days: period,
      started: rows.length,
      reached: Array.from(
        { length: ONBOARDING_SCREENS },
        (_, i) =>
          rows.filter((r) => r.onboarding.reached?.[String(i + 1)]).length,
      ),
      firstAnswer: rows.filter((r) => r.onboarding.firstAnswerAt).length,
      live: rows.filter((r) => r.onboarding.liveAt).length,
      minutesToFirstAnswer: median(
        rows.map((r) =>
          minutes(r.onboarding.startedAt, r.onboarding.firstAnswerAt),
        ),
      ),
      minutesToLive: median(
        rows.map((r) => minutes(r.onboarding.startedAt, r.onboarding.liveAt)),
      ),
      easeAverage: ease.length
        ? Math.round((ease.reduce((a, b) => a + b, 0) / ease.length) * 10) / 10
        : null,
      easeAnswers: ease.length,
    };
  }
}
