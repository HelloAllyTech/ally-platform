import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import { SlackService } from '../../notification/service/slack.service';
import { RedisService } from '../../redis/service/redis.service';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';

/**
 * Tells the team on Slack when roleplay sessions are being dispatched an AI agent that never joins
 * (learners see "Your practice partner didn't join"). On 2026-12-17, 43 sessions failed this way in
 * bursts and nobody knew until learners complained.
 *
 * Every two minutes (the scheduler's '2min' tick, run under its advisory lock so only one replica
 * checks), one query over `scenario_session_lifecycle_events` counts the sessions whose
 * AGENT_DISPATCHED fell in the last WINDOW minutes and is older than GRACE seconds, and how many of
 * them have no AGENT_JOINED. At THRESHOLD or more it posts to the staff Slack channel, then at most
 * once per COOLDOWN while it stays bad, and once "recovered" when it clears. The alert state lives in
 * Redis so a blue/green pair never posts twice (in memory if Redis is unreachable). Read-only, and
 * it never throws out of the tick.
 *
 * Settings (env):
 *   AGENT_JOIN_ALERT_ENABLED           on/off; unset = on when NODE_ENV=production, off elsewhere
 *   AGENT_JOIN_ALERT_THRESHOLD         failed sessions in the window that alert (3)
 *   AGENT_JOIN_ALERT_WINDOW_MINUTES    how far back dispatches are counted (10)
 *   AGENT_JOIN_ALERT_GRACE_SECONDS     how long a dispatch has to get its agent (90)
 *   AGENT_JOIN_ALERT_COOLDOWN_MINUTES  least time between two alerts while it stays bad (30)
 *   AGENT_JOIN_ALERT_SLACK_CHANNEL     channel; unset = SLACK_CHANNEL
 *
 * Numbers only: no learner, organisation or session id leaves in the message.
 */

export const AGENT_JOIN_ALERT_TASK = 'agent-join-alert';
export const AGENT_JOIN_ALERT_DEFAULTS = {
  threshold: 3,
  windowMinutes: 10,
  graceSeconds: 90,
  cooldownMinutes: 30,
} as const;

/** Redis keys: present while an outage has been announced / while the cooldown runs. */
export const ALERTING_KEY = 'agent-join-alert:alerting';
export const COOLDOWN_KEY = 'agent-join-alert:cooldown';
/** The "alerting" marker outlives any real outage; it only has to survive between ticks. */
const ALERTING_TTL_SECONDS = 24 * 60 * 60;

export interface AgentJoinStats {
  /** Sessions dispatched in the window, old enough to have joined. */
  dispatched: number;
  /** Of those, sessions with no AGENT_JOINED. */
  failed: number;
  firstFailedAt: Date | null;
  lastFailedAt: Date | null;
  /** The dispatch window counted: [from, to]. */
  from: Date;
  to: Date;
}

export interface AgentJoinAlertSettings {
  threshold: number;
  windowMinutes: number;
  graceSeconds: number;
  cooldownMinutes: number;
}

export type AgentJoinAlertOutcome =
  | 'disabled'
  | 'ok'
  | 'alerted'
  | 'suppressed'
  | 'recovered'
  | 'error';

/**
 * The one query. The partial index IDX_ssle_dispatched_occurred (migration 1996130000000) finds the
 * window's dispatches; each session's AGENT_JOINED is looked up on IDX_ssle_session_occurred. A
 * session dispatched more than once counts once, from its first dispatch in the window. A join at
 * any time counts as joined (a very late join is not this alert's concern).
 */
export const AGENT_JOIN_STATS_SQL = `
  WITH dispatched AS (
    SELECT "scenarioSessionId" AS session_id, min("occurredAt") AS dispatched_at
      FROM scenario_session_lifecycle_events
     WHERE "type" = 'AGENT_DISPATCHED'
       AND "occurredAt" >= $1
       AND "occurredAt" <= $2
     GROUP BY "scenarioSessionId"
  ), outcome AS (
    SELECT d.dispatched_at,
           EXISTS (
             SELECT 1 FROM scenario_session_lifecycle_events j
              WHERE j."scenarioSessionId" = d.session_id
                AND j."type" = 'AGENT_JOINED'
           ) AS joined
      FROM dispatched d
  )
  SELECT count(*)::int AS dispatched,
         count(*) FILTER (WHERE NOT joined)::int AS failed,
         min(dispatched_at) FILTER (WHERE NOT joined) AS first_failed_at,
         max(dispatched_at) FILTER (WHERE NOT joined) AS last_failed_at
    FROM outcome`;

const hhmm = (d: Date | null): string =>
  d ? `${d.toISOString().slice(11, 16)} UTC` : '-';
const pct = (failed: number, dispatched: number): string =>
  dispatched > 0 ? `${Math.round((failed / dispatched) * 100)}%` : '-';

export function formatAlert(
  stats: AgentJoinStats,
  settings: AgentJoinAlertSettings,
): string {
  return (
    `:rotating_light: Roleplay AI agent not joining: ${stats.failed} of ${stats.dispatched} sessions ` +
    `(${pct(stats.failed, stats.dispatched)}) dispatched in the last ${settings.windowMinutes} min ` +
    `had no agent join after ${settings.graceSeconds} s. Learners see "Your practice partner didn't join". ` +
    `First failed dispatch ${hhmm(stats.firstFailedAt)}, last ${hhmm(stats.lastFailedAt)} ` +
    `(window ${hhmm(stats.from)}–${hhmm(stats.to)}). Alert at ${settings.threshold}+; ` +
    `next reminder in ${settings.cooldownMinutes} min if it stays bad.`
  );
}

export function formatRecovered(
  stats: AgentJoinStats,
  settings: AgentJoinAlertSettings,
  since: string | null,
): string {
  const sinceText = since ? ` (alerting since ${hhmm(new Date(since))})` : '';
  return (
    `:white_check_mark: Roleplay AI agent joins recovered${sinceText}: ${stats.failed} of ` +
    `${stats.dispatched} sessions dispatched in the last ${settings.windowMinutes} min had no agent ` +
    `join (below ${settings.threshold}).`
  );
}

@Injectable()
export class AgentJoinAlertService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    AgentJoinAlertService.name,
  );
  /** Used only when Redis cannot be reached, so a Redis outage never silences the alert. */
  private readonly memory = new Map<string, { value: string; until: number }>();

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly slack?: SlackService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('2min', AGENT_JOIN_ALERT_TASK, async () => {
      await this.runScheduled();
    });
  }

  enabled(): boolean {
    const raw = this.config?.get<string | boolean>('AGENT_JOIN_ALERT_ENABLED');
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return this.config?.get<string>('NODE_ENV') === 'production';
    }
    const text = String(raw).trim().toLowerCase();
    return !(text === 'false' || text === '0' || text === 'off');
  }

  settings(): AgentJoinAlertSettings {
    const windowMinutes = this.positive(
      'AGENT_JOIN_ALERT_WINDOW_MINUTES',
      AGENT_JOIN_ALERT_DEFAULTS.windowMinutes,
    );
    const graceSeconds = Math.min(
      this.positive(
        'AGENT_JOIN_ALERT_GRACE_SECONDS',
        AGENT_JOIN_ALERT_DEFAULTS.graceSeconds,
      ),
      // A grace as long as the window would leave nothing to count.
      Math.max(1, windowMinutes * 60 - 60),
    );
    return {
      threshold: this.positive(
        'AGENT_JOIN_ALERT_THRESHOLD',
        AGENT_JOIN_ALERT_DEFAULTS.threshold,
      ),
      windowMinutes,
      graceSeconds,
      cooldownMinutes: this.positive(
        'AGENT_JOIN_ALERT_COOLDOWN_MINUTES',
        AGENT_JOIN_ALERT_DEFAULTS.cooldownMinutes,
      ),
    };
  }

  private positive(name: string, fallback: number): number {
    const value = Number(this.config?.get(name));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  /** The scheduled entry. Never throws: a monitor must not break the scheduler's tick. */
  async runScheduled(now = new Date()): Promise<AgentJoinAlertOutcome> {
    try {
      if (!this.enabled()) return 'disabled';
      const settings = this.settings();
      const stats = await this.stats(now, settings);
      return await this.evaluate(stats, settings, now);
    } catch (error) {
      this.logger.error(
        `[METRIC] agent_join_alert_check_failed ${error instanceof Error ? error.message : String(error)}`,
      );
      return 'error';
    }
  }

  async stats(
    now: Date,
    settings: AgentJoinAlertSettings,
  ): Promise<AgentJoinStats> {
    const from = new Date(now.getTime() - settings.windowMinutes * 60_000);
    const to = new Date(now.getTime() - settings.graceSeconds * 1000);
    const [row] = (await this.dataSource.query(AGENT_JOIN_STATS_SQL, [
      from,
      to,
    ])) as Array<Record<string, unknown>>;
    const date = (v: unknown): Date | null =>
      v === null || v === undefined ? null : new Date(v as string | Date);
    return {
      dispatched: Number(row?.dispatched ?? 0) || 0,
      failed: Number(row?.failed ?? 0) || 0,
      firstFailedAt: date(row?.first_failed_at),
      lastFailedAt: date(row?.last_failed_at),
      from,
      to,
    };
  }

  /** Threshold, cooldown and recovery. State is shared through Redis across replicas. */
  async evaluate(
    stats: AgentJoinStats,
    settings: AgentJoinAlertSettings,
    now: Date,
  ): Promise<AgentJoinAlertOutcome> {
    if (stats.failed >= settings.threshold) {
      this.logger.error(
        `[METRIC] agent_join_failures failed=${stats.failed} dispatched=${stats.dispatched} windowMinutes=${settings.windowMinutes}`,
      );
      const since = (await this.get(ALERTING_KEY)) ?? now.toISOString();
      const claimed = await this.setIfAbsent(
        COOLDOWN_KEY,
        now.toISOString(),
        settings.cooldownMinutes * 60,
      );
      if (!claimed) {
        // Still bad and already announced: keep the marker alive so recovery is reported.
        await this.set(ALERTING_KEY, since, ALERTING_TTL_SECONDS);
        return 'suppressed';
      }
      const sent = await this.post(formatAlert(stats, settings));
      if (!sent) {
        // Not delivered: free the cooldown so the next tick tries again.
        await this.del(COOLDOWN_KEY);
        return 'error';
      }
      await this.set(ALERTING_KEY, since, ALERTING_TTL_SECONDS);
      return 'alerted';
    }

    const since = await this.take(ALERTING_KEY);
    if (since === null) return 'ok';
    const sent = await this.post(formatRecovered(stats, settings, since));
    if (!sent) {
      await this.set(ALERTING_KEY, since, ALERTING_TTL_SECONDS);
      return 'error';
    }
    await this.del(COOLDOWN_KEY);
    return 'recovered';
  }

  private async post(text: string): Promise<boolean> {
    if (!this.slack) {
      this.logger.warn(`agent-join alert not posted (no Slack): ${text}`);
      return false;
    }
    try {
      const channel =
        this.config?.get<string>('AGENT_JOIN_ALERT_SLACK_CHANNEL') || undefined;
      const sent = await this.slack.sendBlocks({
        text,
        blocks: [{ type: 'section', text: { type: 'mrkdwn', text } }],
        channel,
      });
      return sent.ok;
    } catch (error) {
      this.logger.error(
        `[METRIC] agent_join_alert_slack_failed ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }

  // Redis with an in-memory fallback. Redis is what keeps two replicas from both posting; if it is
  // down, alerting from memory (worst case a duplicate) beats not alerting.

  private async setIfAbsent(
    key: string,
    value: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    try {
      if (this.redis)
        return await this.redis.setIfAbsent(key, value, ttlSeconds);
    } catch (error) {
      this.redisFailed(error);
    }
    if (this.memGet(key) !== null) return false;
    this.memory.set(key, { value, until: Date.now() + ttlSeconds * 1000 });
    return true;
  }

  private async get(key: string): Promise<string | null> {
    try {
      if (this.redis) return await this.redis.get(key);
    } catch (error) {
      this.redisFailed(error);
    }
    return this.memGet(key);
  }

  private async set(
    key: string,
    value: string,
    ttlSeconds: number,
  ): Promise<void> {
    try {
      if (this.redis) return await this.redis.set(key, value, ttlSeconds);
    } catch (error) {
      this.redisFailed(error);
    }
    this.memory.set(key, { value, until: Date.now() + ttlSeconds * 1000 });
  }

  private async take(key: string): Promise<string | null> {
    try {
      if (this.redis) return await this.redis.take(key);
    } catch (error) {
      this.redisFailed(error);
    }
    const value = this.memGet(key);
    this.memory.delete(key);
    return value;
  }

  private async del(key: string): Promise<void> {
    try {
      if (this.redis) return await this.redis.del(key);
    } catch (error) {
      this.redisFailed(error);
    }
    this.memory.delete(key);
  }

  private memGet(key: string): string | null {
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (entry.until <= Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return entry.value;
  }

  private redisFailed(error: unknown): void {
    this.logger.warn(
      `agent-join alert state: Redis unavailable, using memory (${error instanceof Error ? error.message : String(error)})`,
    );
  }
}
