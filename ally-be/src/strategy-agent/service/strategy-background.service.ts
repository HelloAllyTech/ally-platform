import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { EmailService } from 'src/notification/service/email.service';
import {
  STRATEGY_TASK_IDS,
  STRATEGY_THEMES,
} from '../constants/strategy-agent.constants';
import { THEMES_TOOL } from '../engine/strategy-schemas';
import {
  StrategyAnswerKind,
  StrategyMemoryStatus,
  StrategyModelRole,
} from '../enum/strategy-agent.enum';
import { StrategyAgentMemory } from '../entity/strategy-agent-memory.entity';
import { StrategyRoleplayTheme } from '../entity/strategy-roleplay-theme.entity';
import { fenceScrub } from '../util/strategy-fence.util';
import { StrategyAgentBudgetService } from './strategy-agent-budget.service';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyDocumentService } from './strategy-document.service';
import { StrategyFeedService } from './strategy-feed.service';
import { StrategyIssueService } from './strategy-issue.service';
import { StrategyLlmService } from './strategy-llm.service';
import { StrategyBudgetStop, StrategyRunContext } from './strategy-run.service';

/** At least this many answers on a scope before a lesson forms. */
const LESSON_MIN_SUPPORT = 4;
const LESSON_WINDOW_DAYS = 90;

/**
 * Pure: lessons from how the owner answers (spec §8). A format, topic or origin the owner often
 * skips or is unsure about is down-weighted; one they answer decisively is up-weighted, within
 * 0.5–1.5, so the ranker learns which questions work without any model call.
 */
export function computeLessons(
  rows: Array<{ kind: string; format: string; topic: string; origin: string }>,
): Array<{
  scope: string;
  scopeValue: string;
  weight: number;
  support: number;
  consistency: number;
  statement: string;
}> {
  const groups = new Map<
    string,
    { scope: string; value: string; n: number; answered: number }
  >();
  for (const r of rows) {
    for (const [scope, value] of [
      ['format', r.format],
      ['topic', r.topic],
      ['origin', r.origin],
    ] as const) {
      if (!value) continue;
      const key = `${scope}:${value}`;
      const g = groups.get(key) ?? { scope, value, n: 0, answered: 0 };
      g.n += 1;
      if (r.kind === StrategyAnswerKind.ANSWER) g.answered += 1;
      groups.set(key, g);
    }
  }
  const out: ReturnType<typeof computeLessons> = [];
  for (const g of groups.values()) {
    if (g.n < LESSON_MIN_SUPPORT) continue;
    const rate = g.answered / g.n;
    // 50% answered is neutral; all answered is 1.3, none answered is 0.5.
    const weight = Math.min(
      1.5,
      Math.max(0.5, Math.round((0.9 + (rate - 0.5) * 0.8) * 100) / 100),
    );
    if (Math.abs(weight - 1) < 0.05) continue;
    out.push({
      scope: g.scope,
      scopeValue: g.value,
      weight,
      support: g.n,
      consistency: Math.round(Math.max(rate, 1 - rate) * 100) / 100,
      statement:
        weight < 1
          ? `The owner often skips or is unsure about ${g.scope} "${g.value}" (${Math.round(rate * 100)}% answered).`
          : `The owner answers ${g.scope} "${g.value}" decisively (${Math.round(rate * 100)}% answered).`,
    });
  }
  return out;
}

/** Pure: keep themes seen in enough sessions and organisations, counted from sample indexes. */
export function countThemes(
  themes: Array<{
    theme?: unknown;
    description?: unknown;
    sampleIndexes?: unknown;
  }>,
  samples: Array<{ sessionId: string; org: string }>,
  minimum: { sessions: number; orgs: number },
): Array<{
  theme: string;
  description: string;
  sessionCount: number;
  orgCount: number;
}> {
  const out: Array<{
    theme: string;
    description: string;
    sessionCount: number;
    orgCount: number;
  }> = [];
  for (const t of themes.slice(0, 20)) {
    const indexes = Array.isArray(t.sampleIndexes)
      ? t.sampleIndexes.map(Number)
      : [];
    const hit = indexes.map((i) => samples[i]).filter(Boolean);
    const sessions = new Set(hit.map((s) => s.sessionId)).size;
    const orgs = new Set(hit.map((s) => s.org)).size;
    const theme = fenceScrub(String(t.theme ?? ''))
      .trim()
      .slice(0, 120);
    const description = fenceScrub(String(t.description ?? ''))
      .trim()
      .slice(0, 500);
    if (!theme || !description) continue;
    if (sessions < minimum.sessions || orgs < minimum.orgs) continue;
    out.push({ theme, description, sessionCount: sessions, orgCount: orgs });
  }
  return out;
}

/**
 * The weekly jobs beside the passes (spec §8, §11): lessons from answering patterns, the
 * de-identified roleplay themes and the owner's digest email.
 */
@Injectable()
export class StrategyBackgroundService {
  private readonly logger = LoggerService.getInstance(
    StrategyBackgroundService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(StrategyAgentMemory)
    private readonly memory: Repository<StrategyAgentMemory>,
    @InjectRepository(StrategyRoleplayTheme)
    private readonly themes: Repository<StrategyRoleplayTheme>,
    private readonly settings: StrategyAgentSettingsService,
    private readonly llm: StrategyLlmService,
    private readonly documents: StrategyDocumentService,
    private readonly feed: StrategyFeedService,
    private readonly issues: StrategyIssueService,
    private readonly budget: StrategyAgentBudgetService,
    private readonly email: EmailService,
    private readonly config: AppConfigService,
  ) {}

  async lessons(ctx: StrategyRunContext): Promise<void> {
    await ctx.step('lessons', async (log) => {
      const rows: Array<{
        kind: string;
        format: string;
        topic: string;
        origin: string;
      }> = await this.dataSource.query(
        `SELECT a.kind, a.snapshot->>'format' AS format, a.snapshot->>'topic' AS topic,
                  a.snapshot->>'originKind' AS origin
             FROM strategy_answers a
            WHERE a."createdAt" >= now() - ($1::int * interval '1 day')`,
        [LESSON_WINDOW_DAYS],
      );
      const lessons = computeLessons(rows);
      await this.memory.update(
        { status: StrategyMemoryStatus.ACTIVE },
        { status: StrategyMemoryStatus.EXPIRED },
      );
      if (lessons.length) {
        await this.memory.save(
          lessons.map((l) =>
            this.memory.create({
              statement: l.statement,
              scope: l.scope,
              scopeValue: l.scopeValue.slice(0, 120),
              weight: l.weight.toFixed(2),
              support: l.support,
              consistency: l.consistency.toFixed(2),
              status: StrategyMemoryStatus.ACTIVE,
              expiresAt: new Date(Date.now() + 14 * 86_400_000),
            }),
          ),
        );
      }
      log({ answers: rows.length, lessons: lessons.length });
    });
  }

  /**
   * De-identified roleplay themes (decision D9). Excerpts are sampled from the last 30 days,
   * scrubbed, labelled with a per-run organisation code (never a tenant id or name), and themes
   * below the minimum session and organisation counts are dropped. Only the themes are stored;
   * the excerpts never leave this step.
   */
  async roleplayThemes(ctx: StrategyRunContext): Promise<void> {
    const sessions: Array<{
      id: string;
      tenant: string | null;
      title: string | null;
    }> = await this.dataSource.query(
      `SELECT s.id, u.tenant_id::text AS tenant, sc.title
           FROM scenario_sessions s
           JOIN users u ON u.id = s."counselorId"
           LEFT JOIN scenarios sc ON sc.id = s."scenarioId"
          WHERE s."startedAt" >= now() - ($1::int * interval '1 day')
            AND COALESCE(s."learnerTurns", 0) >= 3
          ORDER BY random()
          LIMIT $2`,
      [STRATEGY_THEMES.WINDOW_DAYS, STRATEGY_THEMES.SESSIONS_SAMPLED],
    );
    const orgs = new Set(sessions.map((s) => s.tenant ?? 'none'));
    if (
      sessions.length < STRATEGY_THEMES.MIN_SESSIONS ||
      orgs.size < STRATEGY_THEMES.MIN_ORGS
    ) {
      return;
    }
    const orgCodes = new Map<string, string>();
    for (const t of orgs) orgCodes.set(t, `org${orgCodes.size + 1}`);
    const messages: Array<{ scenarioSessionId: string; content: string }> =
      await this.dataSource.query(
        `SELECT m."scenarioSessionId", left(m.content, 400) AS content
         FROM (SELECT m.*, row_number() OVER (PARTITION BY m."scenarioSessionId" ORDER BY m.id) AS rn
                 FROM scenario_session_messages m
                WHERE m."scenarioSessionId" = ANY($1::uuid[])) m
        WHERE m.rn <= $2
        ORDER BY m."scenarioSessionId", m.rn`,
        [sessions.map((s) => s.id), STRATEGY_THEMES.MESSAGES_PER_SESSION],
      );
    const bySession = new Map<string, string[]>();
    for (const m of messages) {
      const list = bySession.get(m.scenarioSessionId) ?? [];
      list.push(fenceScrub(m.content).replace(/\s+/g, ' '));
      bySession.set(m.scenarioSessionId, list);
    }
    const samples = sessions
      .filter((s) => bySession.has(s.id))
      .map((s) => ({
        sessionId: s.id,
        org: orgCodes.get(s.tenant ?? 'none')!,
        title: fenceScrub(s.title ?? 'untitled'),
        text: bySession.get(s.id)!.join(' | ').slice(0, 2400),
      }));
    const settings = await this.settings.get();
    const result = await ctx.step('themes', async (log) => {
      const target = await this.llm.resolveTarget({
        role: StrategyModelRole.RESEARCHER,
        taskId: STRATEGY_TASK_IDS.THEMES,
        promptCode: 'strategy_agent_themes',
        choices: settings.models,
        cheaper: true,
      });
      const res = await this.llm.structured<{ themes: unknown[] }>({
        taskId: STRATEGY_TASK_IDS.THEMES,
        promptCode: 'strategy_agent_themes',
        target,
        system: await this.llm.loadPrompt('strategy_agent_themes'),
        user: `<sessions>\n${samples
          .map((s, i) => `${i}. [${s.org}] ${s.title}: ${s.text}`)
          .join('\n')}\n</sessions>`,
        tool: THEMES_TOOL,
        ledger: ctx.ledger,
        runId: ctx.run.id,
        role: StrategyModelRole.RESEARCHER,
        maxTokens: 4000,
      });
      log({ status: res.status, samples: samples.length });
      return res;
    });
    if (result.status === 'budget') throw new StrategyBudgetStop();
    if (result.status === 'failed') throw new Error(result.error);
    const kept = countThemes(
      (Array.isArray(result.value.themes) ? result.value.themes : []) as never,
      samples,
      {
        // The privacy floor, never scaled down: the table's CHECK enforces the same minimum.
        sessions: STRATEGY_THEMES.MIN_SESSIONS,
        orgs: STRATEGY_THEMES.MIN_ORGS,
      },
    );
    if (!kept.length) return;
    const windowEnd = new Date();
    const windowStart = new Date(
      windowEnd.getTime() - STRATEGY_THEMES.WINDOW_DAYS * 86_400_000,
    );
    await this.themes.save(
      kept.map((k) =>
        this.themes.create({ ...k, windowStart, windowEnd, runId: ctx.run.id }),
      ),
    );
  }

  /** The weekly digest (decision D13): counts, score and a link; never strategy text. */
  async digest(ctx: StrategyRunContext): Promise<void> {
    const settings = await this.settings.get();
    if (!settings.ownerUserId) return;
    const [owner] = await this.dataSource.query(
      `SELECT email FROM users WHERE id = $1`,
      [settings.ownerUserId],
    );
    if (!owner?.email) return;
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const [versions, live, high, budget, answered] = await Promise.all([
      this.documents.list(30),
      this.feed.live(),
      this.issues.highSeverityOpenCount(),
      this.budget.state(),
      this.feed.answersSince(weekAgo, 500),
    ]);
    const thisWeek = versions.filter((v) => new Date(v.createdAt) >= weekAgo);
    const latestScore =
      versions.find((v) => v.score !== null && v.score !== undefined)?.score ??
      null;
    const link = `${(this.config.adminBaseUrl ?? '').replace(/\/$/, '')}/roadmap/strategy`;
    const lines = [
      'Your weekly strategy update',
      '',
      `Answers this week: ${answered.filter((a) => a.kind === StrategyAnswerKind.ANSWER).length}`,
      `New document versions: ${thisWeek.length}`,
      `Strategy score: ${latestScore === null ? 'not scored yet' : `${latestScore}/100`}`,
      `Questions waiting for you: ${live.length}`,
      `High-severity issues: ${high}`,
      `Spent this month: $${budget.spentUsd.toFixed(2)} of $${budget.monthlyLimitUsd.toFixed(0)}`,
      '',
      `Open the Strategy tab: ${link}`,
    ];
    await ctx.step('digest', async (log) => {
      const sent = await this.email.sendStrategyDigest({
        to: owner.email,
        subject: `Strategy: ${live.length} questions waiting${high ? `, ${high} high-severity issues` : ''}`,
        body: lines.join('\n'),
      });
      log({ sent });
    });
  }
}
