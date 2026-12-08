import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  StrategyIssueSeverity,
  StrategyRunKind,
  StrategyRunStatus,
} from '../enum/strategy-agent.enum';
import { StrategyDocumentVersion } from '../entity/strategy-document-version.entity';
import { StrategyQuestion } from '../entity/strategy-question.entity';
import { StrategyRun } from '../entity/strategy-run.entity';
import { SOURCED_INSIGHT_KINDS } from '../engine/strategy-schemas';
import type { StrategyInsight } from '../type/strategy-agent.type';
import { STRATEGY_ROLE_INFO } from './strategy-llm.service';
import {
  StrategyAgentBudgetService,
  StrategyBudgetState,
} from './strategy-agent-budget.service';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyDocumentService } from './strategy-document.service';
import { StrategyEvidenceService } from './strategy-evidence.service';
import { StrategyFeedService } from './strategy-feed.service';
import { StrategyIssueService } from './strategy-issue.service';
import { StrategyModelService } from './strategy-model.service';

const iso = (d: Date | null | undefined) =>
  d ? new Date(d).toISOString() : null;

/** Short label for an evidence chip (no strategy text beyond the claim's first words). */
const chipLabel = (claim: string) =>
  claim.length > 60 ? `${claim.slice(0, 57)}…` : claim;

export interface EvidenceChip {
  id: string;
  sourceType: string;
  label: string;
}

/**
 * A card's insight as the tab shows it. An insight about Ally, its users or its market whose
 * evidence can no longer be found is hidden rather than shown without a source (rule 5).
 */
export function insightView(
  insight: StrategyInsight | null | undefined,
  chips: (ids: string[]) => EvidenceChip[],
) {
  if (!insight?.takeaway) return null;
  const evidence = chips(insight.evidenceIds ?? []);
  if (SOURCED_INSIGHT_KINDS.has(insight.kind) && !evidence.length) return null;
  return {
    kind: insight.kind,
    takeaway: insight.takeaway,
    detail: insight.detail ?? '',
    concept: insight.concept ?? null,
    evidence,
  };
}

/**
 * Builds the response shapes of docs/strategy-agent/api.md. Read-only; every write goes through
 * the feed, edit, settings and run services.
 */
@Injectable()
export class StrategyViewService {
  constructor(
    private readonly settings: StrategyAgentSettingsService,
    private readonly budget: StrategyAgentBudgetService,
    private readonly documents: StrategyDocumentService,
    private readonly evidence: StrategyEvidenceService,
    private readonly feed: StrategyFeedService,
    private readonly issues: StrategyIssueService,
    private readonly model: StrategyModelService,
    @InjectRepository(StrategyRun)
    private readonly runs: Repository<StrategyRun>,
    @InjectRepository(StrategyQuestion)
    private readonly questions: Repository<StrategyQuestion>,
  ) {}

  budgetView(state: StrategyBudgetState) {
    return {
      monthlyLimitUsd: state.monthlyLimitUsd,
      spentUsd: state.spentUsd,
      reservedUsd: state.reservedUsd,
      committedUsd: state.committedUsd,
      level: state.level,
      forecastUsd: state.forecastUsd,
      costPerAnswerUsd: state.costPerAnswerUsd,
      approximate: state.approximate,
      monthStart: state.monthStart,
      monthEnd: state.monthEnd,
    };
  }

  async questionViews(rows: StrategyQuestion[]) {
    const snapshot = await this.model.snapshot();
    const titles = new Map(snapshot.sections.map((s) => [s.key, s.title]));
    const evidenceIds = [
      ...new Set(
        rows.flatMap((q) => [
          ...(q.evidenceIds ?? []),
          ...q.options.flatMap((o) => o.evidenceIds ?? []),
          ...(q.insight?.evidenceIds ?? []),
        ]),
      ),
    ];
    const evidence = new Map(
      (await this.evidence.byIds(evidenceIds)).map((e) => [e.id, e]),
    );
    const chips = (ids: string[]): EvidenceChip[] =>
      ids
        .map((id) => evidence.get(id))
        .filter(Boolean)
        .map((e) => ({
          id: e!.id,
          sourceType: e!.sourceType,
          label: chipLabel(e!.claim),
        }));
    return rows.map((q) => ({
      id: q.id,
      slot: q.slot ?? 0,
      text: q.text,
      why: q.why,
      topic: q.topic,
      affects: (q.affects ?? []).map((key) => ({
        sectionKey: key,
        title: titles.get(key) ?? key,
      })),
      format: q.format,
      formatConfig: q.formatConfig ?? null,
      options: q.options,
      evidence: chips(q.evidenceIds ?? []),
      insight: insightView(q.insight, chips),
      originKind: q.originKind,
      liveAt: iso(q.liveAt),
    }));
  }

  async feedView() {
    return this.questionViews(await this.feed.live());
  }

  async state() {
    const [
      settings,
      budget,
      live,
      benchSize,
      activeRun,
      discovery,
      queued,
      badge,
    ] = await Promise.all([
      this.settings.get(),
      this.budget.state(),
      this.feedView(),
      this.questions.count({ where: { status: 'bench' as never } }),
      this.runs.findOne({
        where: {
          status: In([StrategyRunStatus.PENDING, StrategyRunStatus.RUNNING]),
        },
        order: { createdAt: 'DESC' },
      }),
      this.runs.findOne({
        where: { kind: StrategyRunKind.DISCOVERY },
        order: { createdAt: 'DESC' },
      }),
      this.feed.unprocessedAnswers(100),
      this.badge(),
    ]);
    let discoveryStatus: 'not_started' | 'running' | 'done' | 'failed' =
      'not_started';
    if (settings.discoveryCompletedAt) discoveryStatus = 'done';
    else if (
      discovery &&
      [StrategyRunStatus.PENDING, StrategyRunStatus.RUNNING].includes(
        discovery.status,
      )
    ) {
      discoveryStatus = 'running';
    } else if (discovery) discoveryStatus = 'failed';
    return {
      feed: live,
      benchSize,
      badge,
      budget: this.budgetView(budget),
      discovery: {
        status: discoveryStatus,
        startedAt: iso(discovery?.startedAt ?? discovery?.createdAt),
        finishedAt: iso(settings.discoveryCompletedAt ?? discovery?.finishedAt),
      },
      activeRun: activeRun
        ? {
            id: activeRun.id,
            kind: activeRun.kind,
            status: activeRun.status,
            startedAt: iso(activeRun.startedAt),
          }
        : null,
      answersSinceDeepPass: settings.answersSinceDeepPass,
      answersPerDeepPass: settings.answersPerDeepPass,
      paused: settings.paused,
      queuedAnswers: queued.length,
    };
  }

  /** High-severity issues and drift: what the Roadmap nav badge counts (decision D13). */
  async badge() {
    const open = await this.issues.open();
    const items = open
      .filter(
        (i) =>
          i.criterion === 'drift' || i.severity === StrategyIssueSeverity.HIGH,
      )
      .slice(0, 10)
      .map((i) => ({
        kind: (i.criterion === 'drift' ? 'drift' : 'issue') as
          | 'drift'
          | 'issue',
        summary: i.summary,
      }));
    return { count: items.length, items };
  }

  documentShape(row: StrategyDocumentVersion) {
    return {
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      score:
        row.score === null || row.score === undefined
          ? null
          : Number(row.score),
      markdown: row.markdown,
      sections: row.model.sections.map((s) => ({
        key: s.key,
        title: s.title,
        purpose: s.purpose,
        position: s.position,
        elements: s.elements.map((e) => ({
          id: e.id,
          statement: e.statement,
          status: e.status,
          confidence: e.confidence,
          sources: e.sources,
        })),
      })),
      changeSummary: row.changeSummary ?? [],
    };
  }

  async document(isOwner: boolean) {
    const [latest, versions, open, settings] = await Promise.all([
      this.documents.latest(),
      this.documents.list(30),
      this.issues.open(),
      this.settings.get(),
    ]);
    return {
      document: latest ? this.documentShape(latest) : null,
      scoreTrend: versions
        .map((v) => ({
          version: v.version,
          score:
            v.score === null || v.score === undefined ? null : Number(v.score),
          createdAt: new Date(v.createdAt).toISOString(),
        }))
        .reverse(),
      openIssues: open
        .filter((i) => i.criterion !== 'drift')
        .map((i) => ({
          id: i.id,
          criterion: i.criterion,
          severity: i.severity,
          summary: i.summary,
          elementIds: i.elementIds ?? [],
        })),
      ownerSeenVersion: isOwner ? (settings.ownerSeenVersion ?? null) : null,
    };
  }

  async versions() {
    const rows = await this.documents.list(100);
    return {
      versions: rows.map((v) => ({
        version: v.version,
        score:
          v.score === null || v.score === undefined ? null : Number(v.score),
        createdAt: new Date(v.createdAt).toISOString(),
        changeSummary: v.changeSummary ?? [],
      })),
    };
  }

  async settingsView() {
    const s = await this.settings.get();
    return {
      monthlyBudgetUsd: Number(s.monthlyBudgetUsd),
      models: s.models ?? {},
      answersPerDeepPass: s.answersPerDeepPass,
      nightlyHourIst: s.nightlyHourIst,
      driftWeekday: s.driftWeekday,
      digestWeekday: s.digestWeekday,
      digestHourIst: s.digestHourIst,
      recheckDays: s.recheckDays,
      paused: s.paused,
      targetResearchShare: Number(s.targetResearchShare ?? 0),
      engines: s.engines ?? {},
      roles: STRATEGY_ROLE_INFO.map((r) => ({
        role: r.role,
        label: r.label,
        defaultTier: r.defaultTier,
      })),
    };
  }

  async runsView(limit: number) {
    const rows = await this.runs.find({
      order: { createdAt: 'DESC' },
      take: limit,
    });
    return {
      runs: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        trigger: r.trigger,
        status: r.status,
        spentUsd: Number(
          (Number(r.spentUsd) + Number(r.externalSpentUsd)).toFixed(4),
        ),
        error: r.error ?? null,
        startedAt: iso(r.startedAt),
        finishedAt: iso(r.finishedAt),
        createdAt: iso(r.createdAt),
      })),
    };
  }
}
