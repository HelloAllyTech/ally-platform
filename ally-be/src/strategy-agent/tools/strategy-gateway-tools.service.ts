import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AgentGatewayRegistry } from 'src/agent-gateway/agent-gateway.service';
import {
  AgentGatewayCallContext,
  AgentGatewayCallRecord,
  AgentGatewayRefusal,
  AgentGatewayTool,
} from 'src/agent-gateway/agent-gateway.types';
import { CodeToolsService } from 'src/builder/service/code-tools.service';
import { STRATEGY_BUDGET } from '../constants/strategy-agent.constants';
import { rankCandidates } from '../engine/strategy-ranker';
import {
  cleanChangeNotes,
  cleanQuestionDraft,
} from '../engine/strategy-schemas';
import { normaliseDraftFormat } from '../engine/strategy-formats';
import { StrategyAnswer } from '../entity/strategy-answer.entity';
import { StrategyRun } from '../entity/strategy-run.entity';
import { StrategyRunStep } from '../entity/strategy-run-step.entity';
import {
  StrategyElementStatus,
  StrategyIssueSeverity,
  StrategyQuestionOrigin,
  StrategyRunKind,
  StrategyRunStatus,
} from '../enum/strategy-agent.enum';
import { StrategyAgentSettingsService } from '../service/strategy-agent-settings.service';
import { StrategyDocumentService } from '../service/strategy-document.service';
import { StrategyEvidenceService } from '../service/strategy-evidence.service';
import {
  applyAnswerChanges,
  benchDrafts,
  supersedeStale,
} from '../service/strategy-fast-pass-writes';
import { StrategyFeedService } from '../service/strategy-feed.service';
import { StrategyIssueService } from '../service/strategy-issue.service';
import { StrategyModelService } from '../service/strategy-model.service';
import {
  StrategyElementChange,
  StrategyQuestionDraft,
} from '../type/strategy-agent.type';
import { fenceScrub, fenceScrubDeep } from '../util/strategy-fence.util';
import { isUuid } from '../util/strategy-ids.util';
import { StrategyToolsService } from './strategy-tools.service';

/** The token `agent` claim the Strategy Agent's runs carry. */
export const STRATEGY_GATEWAY_AGENT = 'strategy_agent';

/**
 * The read tools: every in-process research tool (StrategyToolsService) with its name, input and
 * result unchanged, plus `code_knowledge`, the quick code lookup only the gateway serves.
 */
export const STRATEGY_GATEWAY_READ_TOOLS = [
  'manual_search',
  'manual_read',
  'code_search',
  'code_read',
  'code_tree',
  'code_knowledge',
  'wiki_search',
  'wiki_read',
  'analytics_ask',
  'ux_friction',
  'known_bugs',
  'roadmap_search',
  'interview_summaries',
  'business_numbers',
  'principles_search',
  'principles_get',
  'roleplay_themes',
  'evidence_search',
  'target_orgs',
] as const;

/** The write tools: each writes only `strategy_*` tables. */
export const STRATEGY_GATEWAY_WRITE_TOOLS = [
  'add_evidence',
  'propose_element_change',
  'raise_issue',
  'propose_questions',
  'publish_version',
  'report_progress',
  'apply_answer_changes',
  'supersede_questions',
  'add_followups',
] as const;

/** The fast pass's writes (chunk 15): only a `fast` run, only on its own batch. */
export const STRATEGY_FAST_WRITE_TOOLS = [
  'apply_answer_changes',
  'supersede_questions',
  'add_followups',
] as const;

/** What ally-be stores on an `ai` fast run's checkpoint when it starts it. */
export interface StrategyAiFastBatch {
  answerIds: string[];
  questionIds: string[];
}

/** Issue criterion for an agent's proposal to reopen a decided element (rule 3). */
export const STRATEGY_REOPEN_CRITERION = 'reopen';

/**
 * The contract's evidence source types (evals/strategy-agent/contract/gateway-tools.json) mapped
 * onto the ledger's (StrategyEvidenceService). The ledger's own types pass through; the four it
 * does not have map to the nearest one rather than all landing on `web`.
 */
const EVIDENCE_SOURCE: Record<string, string> = {
  wiki: 'code',
  bugs: 'code',
  principles: 'context_library',
  targets: 'business',
};

const ISSUE_KINDS = new Set(['gap', 'conflict', 'weak_evidence', 'structure']);
const SEVERITIES = new Set<string>(Object.values(StrategyIssueSeverity));
const STATUSES = new Set<string>(Object.values(StrategyElementStatus));
const ORIGINS = new Set<string>(Object.values(StrategyQuestionOrigin));

const str = (value: unknown, max = 300) =>
  String(value ?? '')
    .trim()
    .slice(0, max);
const strings = (value: unknown, max = 40): string[] =>
  Array.isArray(value)
    ? value.filter((v) => typeof v === 'string' && v.trim()).slice(0, max)
    : [];
const fail = (error: string) => ({ ok: false, error });

/**
 * The Strategy Agent behind the shared agent gateway (chunk 14). The engine in ally-ai (chunk 15
 * on) reads and writes only through these tools; the in-process engine keeps calling
 * StrategyToolsService directly until each run kind moves.
 *
 * - Read tools return exactly what the in-process tool returns, through the same fence.
 * - Write tools touch only `strategy_*` tables, through the services the in-process engine uses,
 *   and enforce the rules in code: rule 3 (a decided element changes only through a new owner
 *   answer; otherwise the change is refused and becomes a reopen proposal), rule 4 (a draft that
 *   research answered never reaches the bench), rule 7 (the bench is never emptied by a
 *   replacement with nothing in it) and rule 10 (no version without the critic, except a fast
 *   pass publishing owner decisions with the last score, as the in-process fast pass does).
 * - Every call is written to the run's step records as `tool:<name>`.
 */
@Injectable()
export class StrategyGatewayToolsService implements OnModuleInit {
  constructor(
    private readonly registry: AgentGatewayRegistry,
    private readonly dataSource: DataSource,
    private readonly tools: StrategyToolsService,
    private readonly code: CodeToolsService,
    private readonly settings: StrategyAgentSettingsService,
    private readonly model: StrategyModelService,
    private readonly evidence: StrategyEvidenceService,
    private readonly issues: StrategyIssueService,
    private readonly feed: StrategyFeedService,
    private readonly documents: StrategyDocumentService,
    @InjectRepository(StrategyRun)
    private readonly runs: Repository<StrategyRun>,
    @InjectRepository(StrategyRunStep)
    private readonly steps: Repository<StrategyRunStep>,
    @InjectRepository(StrategyAnswer)
    private readonly answers: Repository<StrategyAnswer>,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      agent: STRATEGY_GATEWAY_AGENT,
      tools: this.gatewayTools(),
      isRunning: (runId) => this.isRunning(runId),
      fence: (value) => fenceScrubDeep(value),
      record: (runId, call) => this.record(runId, call),
    });
  }

  gatewayTools(): AgentGatewayTool[] {
    const read = (name: string): AgentGatewayTool => ({
      name,
      kind: 'read',
      run: (input, ctx) =>
        name === 'code_knowledge'
          ? this.codeKnowledge(input)
          : this.read(name, input, ctx),
    });
    const write = (
      name: string,
      run: AgentGatewayTool['run'],
    ): AgentGatewayTool => ({ name, kind: 'write', run });
    return [
      ...STRATEGY_GATEWAY_READ_TOOLS.map(read),
      write('add_evidence', (i, c) => this.addEvidence(i, c)),
      write('propose_element_change', (i, c) =>
        this.proposeElementChange(i, c),
      ),
      write('raise_issue', (i, c) => this.raiseIssue(i, c)),
      write('propose_questions', (i, c) => this.proposeQuestions(i, c)),
      write('publish_version', (i, c) => this.publishVersion(i, c)),
      write('report_progress', (i, c) => this.reportProgress(i, c)),
      write('apply_answer_changes', (i, c) => this.applyAnswerChanges(i, c)),
      write('supersede_questions', (i, c) => this.supersedeQuestions(i, c)),
      write('add_followups', (i, c) => this.addFollowups(i, c)),
    ];
  }

  // ------------------------------------------------------------------------------- run checks

  private async isRunning(runId: string): Promise<boolean> {
    if (!isUuid(runId)) return false;
    const running = await this.runs.count({
      where: { id: runId, status: StrategyRunStatus.RUNNING },
    });
    return running > 0;
  }

  private async record(
    runId: string,
    call: AgentGatewayCallRecord,
  ): Promise<void> {
    if (!isUuid(runId)) return;
    const now = new Date();
    await this.steps.insert({
      runId,
      name: `tool:${call.tool}`.slice(0, 80),
      status:
        call.outcome === 'ok'
          ? 'done'
          : call.outcome === 'refused'
            ? 'refused'
            : 'failed',
      log: [{ at: now.toISOString(), ...call }] as never,
      costUsd: '0',
      error: call.reason ?? null,
      finishedAt: now,
    });
  }

  // ------------------------------------------------------------------------------- read tools

  private async read(
    name: string,
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const settings = await this.settings.get();
    const userId = settings.ownerUserId ?? null;
    // analytics_ask is billed outside llm_usage: book it against the run's cap first, as the
    // in-process ledger does, or answer exactly what the in-process tool answers when it can't.
    let charged = false;
    if (name === 'analytics_ask' && userId) {
      charged = await this.charge(ctx.runId, STRATEGY_BUDGET.ANALYTICS_ASK_USD);
    }
    const out = await this.tools.call(name, input, {
      userId,
      runId: ctx.runId,
      charge: () => charged,
    });
    return out.result;
  }

  /**
   * Book an external cost on the run if its cap can take it, atomically: the run's reservation
   * less what it has spent. Only while the run is running.
   */
  private async charge(runId: string, usd: number): Promise<boolean> {
    const result = await this.dataSource.query(
      `UPDATE strategy_runs
          SET "externalSpentUsd" = "externalSpentUsd" + $2
        WHERE id = $1 AND status = $3
          AND "reservedUsd" - "spentUsd" - "externalSpentUsd" >= $2
        RETURNING id`,
      [runId, usd.toFixed(4), StrategyRunStatus.RUNNING],
    );
    const rows = Array.isArray(result?.[0]) ? result[0] : result;
    return Array.isArray(rows) && rows.length > 0;
  }

  private async codeKnowledge(
    input: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return this.code.knowledge(
      str(input.query),
      input.repo ? str(input.repo, 80) : undefined,
    );
  }

  // ------------------------------------------------------------------------------ write tools

  private async addEvidence(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const claim = str(input.claim, 1500);
    if (!claim) return fail('A claim is required.');
    const sourceType = str(input.sourceType, 40);
    const [row] = await this.evidence.add(
      [
        {
          sourceType: EVIDENCE_SOURCE[sourceType] ?? sourceType,
          sourceRef: str(input.sourceRef, 500),
          claim,
          excerpt: str(input.quote, 2000),
          confidence: Number(input.confidence),
        },
      ],
      ctx.runId,
    );
    if (!row) return fail('Nothing was recorded.');
    return { ok: true, evidenceId: row.id };
  }

  /**
   * Rule 3 in code. The change has the owner's authority only when it cites an owner answer
   * (an existing `strategy_answers` row) that the element has not cited before; otherwise it is
   * the agent's. The agent cannot change a decided element: that is refused and recorded as a
   * `reopen` issue, which the question engine turns into a question for the owner. Only an owner
   * answer decides.
   */
  private async proposeElementChange(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const sectionKey = str(input.sectionKey, 60);
    if (!(await this.model.activeSectionKeys()).includes(sectionKey)) {
      return fail(`Unknown section "${sectionKey}".`);
    }
    const statement = str(input.statement, 2000);
    if (!statement) return fail('A statement is required.');
    const status = str(input.status, 20);
    if (!STATUSES.has(status)) return fail(`Unknown status "${status}".`);
    const sources = (input.sources ?? {}) as Record<string, unknown>;
    const evidenceIds = strings(sources.evidenceIds);
    const known = new Set(
      (await this.evidence.byIds(evidenceIds)).map((e) => e.id),
    );
    const unknownEvidence = evidenceIds.filter((id) => !known.has(id));
    if (unknownEvidence.length) {
      return fail(`Unknown evidence ids: ${unknownEvidence.join(', ')}.`);
    }
    const cited = strings(sources.answerIds).filter(isUuid);
    const answerIds = cited.length
      ? (
          await this.answers.find({
            where: { id: In(cited) },
            select: ['id'],
          })
        ).map((a) => a.id)
      : [];
    const editIds = strings(sources.editIds).filter(isUuid);

    const elementKey = input.elementKey ? str(input.elementKey, 60) : '';
    const element = elementKey
      ? isUuid(elementKey)
        ? await this.model.findElement(elementKey)
        : null
      : null;
    if (elementKey && (!element || element.retiredAt)) {
      return fail(`Unknown element "${elementKey}".`);
    }
    const newAnswers = answerIds.filter(
      (id) => !(element?.sources?.answerIds ?? []).includes(id),
    );

    const reopen = async () => {
      const [issue] = await this.issues.add(
        [
          {
            criterion: STRATEGY_REOPEN_CRITERION,
            severity: StrategyIssueSeverity.MEDIUM,
            summary: `Reopen proposed: ${statement}${
              input.reason ? ` (why: ${str(input.reason, 400)})` : ''
            }`,
            elementIds: [element!.id],
            evidenceIds,
          },
        ],
        ctx.runId,
      );
      throw new AgentGatewayRefusal(
        'decided_element: only a new owner answer can change it',
        { reopenProposed: true, ...(issue ? { issueId: issue.id } : {}) },
      );
    };

    if (element?.status === StrategyElementStatus.DECIDED && !newAnswers.length)
      await reopen();
    if (status === StrategyElementStatus.DECIDED && !newAnswers.length) {
      throw new AgentGatewayRefusal(
        'decided_needs_answer: only an owner answer decides',
      );
    }

    const change: StrategyElementChange = {
      op: element ? 'update' : 'add',
      ...(element ? { elementId: element.id } : {}),
      sectionKey,
      statement,
      status: status as StrategyElementStatus,
      confidence: Number(input.confidence),
      addSources: { answerIds: newAnswers, evidenceIds, editIds },
      reason:
        str(input.reason, 300) ||
        `${element ? 'update' : 'add'} in ${sectionKey}`,
    };
    const settings = await this.settings.get();
    const applied = await this.model.applyChanges(
      [change],
      newAnswers.length ? 'owner' : 'agent',
      { recheckDays: settings.recheckDays },
    );
    if (applied.blocked.length) await reopen();
    const key = applied.touchedElementIds[0];
    if (!key) return fail('Nothing changed.');
    return { ok: true, elementKey: key };
  }

  private async raiseIssue(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const kind = str(input.kind, 40);
    if (!ISSUE_KINDS.has(kind)) return fail(`Unknown issue kind "${kind}".`);
    const description = str(input.description, 1000);
    if (!description) return fail('A description is required.');
    const severity = str(input.severity, 10);
    const evidenceIds = strings(input.evidenceIds, 20);
    const known = new Set(
      (await this.evidence.byIds(evidenceIds)).map((e) => e.id),
    );
    const [issue] = await this.issues.add(
      [
        {
          criterion: kind,
          severity: SEVERITIES.has(severity)
            ? (severity as StrategyIssueSeverity)
            : StrategyIssueSeverity.MEDIUM,
          summary: fenceScrub(description),
          evidenceIds: evidenceIds.filter((id) => known.has(id)),
        },
      ],
      ctx.runId,
    );
    if (!issue) return fail('Nothing was recorded.');
    return { ok: true, issueId: issue.id };
  }

  /**
   * Drafts for the bench (never the live feed: ally-be refills the feed from the bench in the
   * answer's transaction, rule 7). Each draft is checked by the same code as the in-process
   * engine's (formats, sections, evidence) and ranked by the same ranker; a draft research
   * already answered is refused (rule 4). `replaceBench` supersedes the old bench only when at
   * least one new draft was accepted.
   */
  private async proposeQuestions(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    if (!Array.isArray(input.questions))
      return fail('questions must be a list.');
    const raw = input.questions.slice(0, 40) as Record<string, any>[];
    const snapshot = await this.model.snapshot();
    const knownEvidence = new Set(
      (
        await this.evidence.byIds(
          raw.flatMap((q) => [
            ...strings(q?.evidenceIds),
            ...strings(q?.researchCheck?.evidenceIds),
            ...(Array.isArray(q?.options)
              ? q.options.flatMap((o: any) => strings(o?.evidenceIds))
              : []),
          ]),
        )
      ).map((e) => e.id),
    );
    const known = {
      sectionKeys: new Set(snapshot.sections.map((s) => s.key)),
      evidenceIds: knownEvidence,
    };
    const rejected: Array<{ index: number; error: string }> = [];
    const drafts: Array<{ index: number; draft: StrategyQuestionDraft }> = [];
    raw.forEach((q, index) => {
      if (q?.researchCheck?.outcome === 'answered') {
        rejected.push({
          index,
          error:
            'research_answered: research already answers this; record it as evidence instead',
        });
        return;
      }
      const format = normaliseDraftFormat({
        format: q?.format,
        options: q?.options,
        formatConfig: q?.formatConfig,
      });
      if (!format.ok) {
        rejected.push({ index, error: format.error });
        return;
      }
      const draft = cleanQuestionDraft(
        {
          ...q,
          text: q?.question,
          origin: {
            kind: ORIGINS.has(q?.source)
              ? q.source
              : StrategyQuestionOrigin.UNKNOWN,
            ...(q?.originRef ? { refId: q.originRef } : {}),
          },
          evidenceIds: [
            ...strings(q?.evidenceIds),
            ...strings(q?.researchCheck?.evidenceIds),
          ],
        },
        known,
      );
      if (!draft) {
        rejected.push({
          index,
          error:
            'invalid_card: a question needs at least 8 characters and a why',
        });
        return;
      }
      drafts.push({ index, draft });
    });
    const ranked = rankCandidates(
      drafts.map((d) => d.draft),
      { existingTexts: await this.feed.knownTexts() },
    );
    const kept = new Set(ranked.map((r) => r.draft));
    for (const d of drafts) {
      if (!kept.has(d.draft)) {
        rejected.push({
          index: d.index,
          error:
            'duplicate: a live, benched or answered question already asks this',
        });
      }
    }
    if (input.replaceBench === true && ranked.length) {
      const old = await this.feed.bench(1000);
      await this.feed.supersede(
        old.map((q) => q.id),
        'Replaced by a newer ranking.',
      );
    }
    const saved = await this.feed.addToBench(ranked, ctx.runId);
    const idFor = new Map(ranked.map((r, i) => [r.draft, saved[i]?.id]));
    const accepted = drafts
      .filter((d) => idFor.get(d.draft))
      .map((d) => ({ index: d.index, questionId: idFor.get(d.draft)! }));
    return {
      ok: true,
      accepted: accepted.map((a) => ({
        questionId: a.questionId,
        index: a.index,
      })),
      rejected: rejected.sort((a, b) => a.index - b.index),
    };
  }

  /**
   * Rule 10: a new version needs the critic's score (0–1). Without one, only a fast pass may
   * publish, carrying the last reviewed score, exactly as the in-process fast pass publishes
   * owner decisions.
   */
  private async publishVersion(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const summary = str(input.summary, 400);
    if (!summary) return fail('A summary is required.');
    const critic = Number(input.criticScore);
    const hasCritic =
      input.criticScore !== undefined &&
      input.criticScore !== null &&
      Number.isFinite(critic);
    let score: number | null;
    if (hasCritic) {
      score = Math.max(0, Math.min(1, critic)) * 100;
    } else {
      const run = await this.runs.findOne({
        where: { id: ctx.runId },
        select: ['id', 'kind'],
      });
      if (run?.kind !== StrategyRunKind.FAST) {
        throw new AgentGatewayRefusal(
          'critic_required: no new version without the critic',
        );
      }
      const latest = await this.documents.latest();
      score =
        latest?.score === null || latest?.score === undefined
          ? null
          : Number(latest.score);
    }
    const notes = cleanChangeNotes(input.changes);
    const saved = await this.documents.publish({
      model: await this.model.snapshot(),
      score,
      changeSummary: notes.length
        ? notes
        : [{ sectionKey: 'document', summary }],
      runId: ctx.runId,
    });
    return { ok: true, versionId: saved.id, version: saved.version };
  }

  // ------------------------------------------------------------- fast-pass writes (chunk 15)

  /**
   * The batch an `ai` fast run was started on (`checkpoint.aiFast`, written by ally-be before it
   * called ally-ai). Every fast-pass write is limited to it: the owner's authority comes only from
   * these answers, and only these cards can be retired.
   */
  private async fastBatch(runId: string): Promise<StrategyAiFastBatch> {
    const run = await this.runs.findOne({
      where: { id: runId },
      select: ['id', 'kind', 'checkpoint'],
    });
    if (run?.kind !== StrategyRunKind.FAST) {
      throw new AgentGatewayRefusal('fast_only: only a fast pass may do this');
    }
    const batch = ((run.checkpoint ?? {}) as Record<string, any>).aiFast;
    return {
      answerIds: strings(batch?.answerIds, 40).filter(isUuid),
      questionIds: strings(batch?.questionIds, 200).filter(isUuid),
    };
  }

  /** The interpreter's changes, through the in-process fast pass's own code. */
  private async applyAnswerChanges(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    if (!Array.isArray(input.changes)) return fail('changes must be a list.');
    const batch = await this.fastBatch(ctx.runId);
    if (!batch.answerIds.length) {
      throw new AgentGatewayRefusal(
        'no_answers: this run has no owner answers to apply',
      );
    }
    const settings = await this.settings.get();
    const applied = await applyAnswerChanges(
      this.model,
      input.changes,
      batch.answerIds,
      settings.recheckDays,
    );
    return {
      ok: true,
      applied: applied.applied,
      blocked: applied.blocked.length,
      elementKeys: applied.touchedElementIds,
    };
  }

  private async supersedeQuestions(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    if (!Array.isArray(input.items)) return fail('items must be a list.');
    const batch = await this.fastBatch(ctx.runId);
    const superseded = await supersedeStale(
      this.feed,
      input.items,
      new Set(batch.questionIds),
    );
    return { ok: true, superseded };
  }

  private async addFollowups(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    if (!Array.isArray(input.drafts)) return fail('drafts must be a list.');
    await this.fastBatch(ctx.runId);
    const added = await benchDrafts(
      { model: this.model, evidence: this.evidence, feed: this.feed },
      input.drafts,
      StrategyQuestionOrigin.NOT_SURE_FOLLOWUP,
      ctx.runId,
    );
    return { ok: true, added };
  }

  /** A step the tab shows, and the run's heartbeat (so the reaper sees it alive). */
  private async reportProgress(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const step = str(input.step, 70);
    const message = str(input.message, 600);
    if (!step || !message) return fail('A step and a message are required.');
    const now = new Date();
    await this.steps.insert({
      runId: ctx.runId,
      name: `progress:${step}`.slice(0, 80),
      status: 'done',
      log: [{ at: now.toISOString(), message: fenceScrub(message) }] as never,
      costUsd: '0',
      finishedAt: now,
    });
    await this.runs.update(
      { id: ctx.runId, status: StrategyRunStatus.RUNNING },
      { heartbeatAt: now },
    );
    return { ok: true };
  }
}
