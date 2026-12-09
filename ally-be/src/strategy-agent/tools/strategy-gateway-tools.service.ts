import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AgentGatewayRegistry } from 'src/agent-gateway/agent-gateway.service';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import { AgentCodeQuestionService } from 'src/agent-gateway/code-questions/agent-code-question.service';
import {
  AgentGatewayCallContext,
  AgentGatewayCallRecord,
  AgentGatewayRefusal,
  AgentGatewayTool,
} from 'src/agent-gateway/agent-gateway.types';
import { CodeToolsService } from 'src/builder/service/code-tools.service';
import { STRATEGY_BUDGET } from '../constants/strategy-agent.constants';
import {
  baseScore,
  rankCandidates,
  similarity,
} from '../engine/strategy-ranker';
import {
  cleanChangeNotes,
  cleanIssues,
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
import { StrategyPassesService } from '../service/strategy-passes.service';
import { StrategyTargetsService } from '../service/strategy-targets.service';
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
  'apply_revision',
  'record_review',
  'renew_token',
  'ask_code_question',
] as const;

/**
 * A deep pass's or discovery's own tools (chunk 16): its phase texts, the writer's revision, the
 * critic's verdict and a fresh token. Only a `deep` or `discovery` run may call them.
 */
export const STRATEGY_DEEP_TOOLS = [
  'strategy_context',
  'apply_revision',
  'record_review',
  'renew_token',
] as const;

/**
 * Drift and target organisations' own tools (port chunk 17). `background_context` renders each
 * step's text with the in-process code (as `strategy_context` does for a deep pass); the writes
 * store answers through the in-process cleaners. Each is refused outside its own run kind.
 */
export const STRATEGY_DRIFT_TOOLS = [
  'background_context',
  'supersede_stale_evidence',
  'record_drift',
  'renew_token',
] as const;
export const STRATEGY_TARGET_SORT_TOOLS = [
  'background_context',
  'save_target_tags',
  'save_target_focus',
  'renew_token',
] as const;
export const STRATEGY_TARGET_RESEARCH_TOOLS = [
  'background_context',
  'save_target_fit',
  'renew_token',
] as const;

/** Every chunk 17 tool (the gateway-only tools drift and target runs add). */
export const STRATEGY_BACKGROUND_TOOLS = [
  'background_context',
  'supersede_stale_evidence',
  'record_drift',
  'save_target_tags',
  'save_target_focus',
  'save_target_fit',
] as const;

/** The tools an `ai` drift check may call: every read tool, evidence, progress and its own. */
export function strategyAiDriftTools(): string[] {
  return [
    ...STRATEGY_GATEWAY_READ_TOOLS,
    'add_evidence',
    'report_progress',
    ...STRATEGY_DRIFT_TOOLS,
  ];
}

/**
 * The tools an `ai` target run may call. No read tool: organisation data reaches the model only
 * in the text `background_context` renders (scrubbed, people columns never stored).
 */
export function strategyAiTargetTools(
  kind: 'targets_sort' | 'targets_research',
): string[] {
  return [
    'report_progress',
    ...(kind === 'targets_sort'
      ? STRATEGY_TARGET_SORT_TOOLS
      : STRATEGY_TARGET_RESEARCH_TOOLS),
  ];
}

/** The tools a run of this kind is signed for (and renewed with). */
export function strategyAiToolsFor(kind: string): string[] | null {
  if (kind === StrategyRunKind.DEEP || kind === StrategyRunKind.DISCOVERY)
    return strategyAiDeepTools();
  if (kind === StrategyRunKind.DRIFT) return strategyAiDriftTools();
  if (
    kind === StrategyRunKind.TARGETS_SORT ||
    kind === StrategyRunKind.TARGETS_RESEARCH
  )
    return strategyAiTargetTools(kind);
  return null;
}

/** How long a run may keep renewing its token: the longest a deep pass or discovery may run. */
export const STRATEGY_TOKEN_RENEW_LIFETIME_MS = 3 * 60 * 60 * 1000;

/**
 * The tools an `ai` deep pass or discovery may call (chunk 16): every read tool, its own phase
 * tools, evidence, questions, publishing, progress, retiring live questions and a code question.
 */
export function strategyAiDeepTools(): string[] {
  return [
    ...STRATEGY_GATEWAY_READ_TOOLS,
    'add_evidence',
    'propose_questions',
    'publish_version',
    'report_progress',
    'supersede_questions',
    ...STRATEGY_DEEP_TOOLS,
    'ask_code_question',
  ];
}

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

/** Drafts in the caller's order, without near-duplicates of each other or of known texts. */
export function keepOrder(
  drafts: StrategyQuestionDraft[],
  existingTexts: string[],
): ReturnType<typeof rankCandidates> {
  const kept: ReturnType<typeof rankCandidates> = [];
  for (const draft of drafts) {
    const seen = [...existingTexts, ...kept.map((k) => k.draft.text)];
    if (seen.some((t) => similarity(t, draft.text) >= 0.7)) continue;
    kept.push({ draft, breakdown: baseScore(draft) });
  }
  return kept;
}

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
    private readonly passes: StrategyPassesService,
    private readonly targets: StrategyTargetsService,
    private readonly tokens: AgentGatewayTokenService,
    private readonly codeQuestions: AgentCodeQuestionService,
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
    // A code question's answer becomes `code` evidence on the run that asked; the next pass's
    // researcher finds it with evidence_search.
    this.codeQuestions.onAnswer(STRATEGY_GATEWAY_AGENT, async (row, answer) => {
      await this.evidence.add(
        [
          {
            sourceType: 'code',
            sourceRef: answer.citations
              .map((c) => `${c.file}:${c.line}`)
              .join(', ')
              .slice(0, 500),
            claim: `${row.question}: ${answer.answer}`,
            excerpt: answer.answer,
            confidence: answer.confidence,
            staleAfterDays: 60,
          } as never,
        ],
        isUuid(row.runId) ? row.runId : null,
      );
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
      // Deep pass and discovery (chunk 16).
      {
        name: 'strategy_context',
        kind: 'read',
        run: (i, c) => this.strategyContext(i, c),
      },
      write('apply_revision', (i, c) => this.applyRevision(i, c)),
      write('record_review', (i, c) => this.recordReview(i, c)),
      write('renew_token', (i, c) => this.renewToken(i, c)),
      write('ask_code_question', (i, c) => this.askCodeQuestion(i, c)),
      // Drift and target organisations (chunk 17).
      {
        name: 'background_context',
        kind: 'read',
        run: (i, c) => this.backgroundContext(i, c),
      },
      write('supersede_stale_evidence', (i, c) =>
        this.supersedeStaleEvidence(i, c),
      ),
      write('record_drift', (i, c) => this.recordDrift(i, c)),
      write('save_target_tags', (i, c) => this.saveTargetTags(i, c)),
      write('save_target_focus', (i, c) => this.saveTargetFocus(i, c)),
      write('save_target_fit', (i, c) => this.saveTargetFit(i, c)),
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
    const existingTexts = await this.feed.knownTexts();
    // keepOrder: the caller ranked them with the same formula and its lessons and skips (the
    // ai engine's question engine, chunk 16). Only near-duplicates are dropped here.
    const ranked =
      input.keepOrder === true
        ? keepOrder(
            drafts.map((d) => d.draft),
            existingTexts,
          )
        : rankCandidates(
            drafts.map((d) => d.draft),
            { existingTexts },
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
    const run = await this.runOf(ctx.runId);
    // A deep pass may retire live cards the question engine replaced (at most 5, as in-process);
    // a fast pass only the cards its interpreter was shown.
    const allowed =
      run?.kind === StrategyRunKind.DEEP ||
      run?.kind === StrategyRunKind.DISCOVERY
        ? new Set((await this.feed.live()).map((q) => q.id))
        : new Set((await this.fastBatch(ctx.runId)).questionIds);
    const items =
      run?.kind === StrategyRunKind.FAST
        ? input.items
        : input.items.slice(0, 5);
    const superseded = await supersedeStale(this.feed, items, allowed);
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

  // ------------------------------------------------------ deep pass and discovery (chunk 16)

  private async runOf(runId: string): Promise<StrategyRun | null> {
    if (!isUuid(runId)) return null;
    return this.runs.findOne({
      where: { id: runId },
      select: ['id', 'kind', 'checkpoint', 'startedAt', 'createdAt'],
    });
  }

  /** The run, refused unless it is a deep pass or discovery. */
  private async deepRun(runId: string): Promise<StrategyRun> {
    const run = await this.runOf(runId);
    if (
      run?.kind !== StrategyRunKind.DEEP &&
      run?.kind !== StrategyRunKind.DISCOVERY
    ) {
      throw new AgentGatewayRefusal(
        'deep_only: only a deep pass or discovery may do this',
      );
    }
    return run;
  }

  /**
   * The text one phase reads, rendered when it starts by the in-process engine's own code
   * (StrategyPassesService), so both engines see the same bytes. Discovery is the run's kind,
   * never the caller's say.
   */
  private async strategyContext(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const run = await this.deepRun(ctx.runId);
    const discovery = run.kind === StrategyRunKind.DISCOVERY;
    const part = str(input.part, 20);
    if (part === 'research') {
      return { ok: true, ...(await this.passes.researchBrief(discovery)) };
    }
    if (part === 'writer') {
      return { ok: true, ...(await this.passes.writerText(discovery)) };
    }
    if (part === 'critic') {
      return { ok: true, user: await this.passes.criticInput() };
    }
    if (part === 'questions') {
      const reopen = (Array.isArray(input.reopen) ? input.reopen : [])
        .slice(0, 16)
        .map((r: any) => ({
          elementId: r?.elementId ? str(r.elementId, 60) : undefined,
          sectionKey: r?.sectionKey ? str(r.sectionKey, 60) : undefined,
          reason: fenceScrub(str(r?.reason, 400)),
          proposal: r?.proposal ? fenceScrub(str(r.proposal, 400)) : undefined,
        }))
        .filter((r) => r.reason);
      const cheaper = !!(run.checkpoint as Record<string, any> | null)?.aiDeep
        ?.cheaper;
      return {
        ok: true,
        ...(await this.passes.questionsContext({ reopen, cheaper, discovery })),
      };
    }
    return fail(`Unknown part "${part}".`);
  }

  /** The writer's revision with the agent's authority, by the in-process deep pass's code. */
  private async applyRevision(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    await this.deepRun(ctx.runId);
    if (!Array.isArray(input.changes)) return fail('changes must be a list.');
    const out = await this.passes.applyRevision(
      input as Record<string, any>,
      strings(input.commentIds, 100).filter(isUuid),
    );
    return { ok: true, ...out };
  }

  /** The critic's verdict: its issues replace the last critic's open ones (as in-process). */
  private async recordReview(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    await this.deepRun(ctx.runId);
    if (!Array.isArray(input.issues)) return fail('issues must be a list.');
    const snapshot = await this.model.snapshot();
    const elementIds = new Set(
      snapshot.sections.flatMap((s) => s.elements.map((e) => e.id)),
    );
    const issues = cleanIssues(input.issues, elementIds);
    await this.issues.replaceCriticIssues(issues, ctx.runId);
    return { ok: true, issues: issues.length };
  }

  /**
   * A fresh token with the same tools (the token lasts 15 minutes; a deep pass runs longer).
   * The gateway has already checked the run is running; this also caps how long a run may keep
   * renewing, so a leaked token can't live for ever.
   */
  private async renewToken(
    _input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const run = await this.runOf(ctx.runId);
    const tools = run ? strategyAiToolsFor(run.kind) : null;
    if (!run || !tools) {
      throw new AgentGatewayRefusal(
        'renew_not_allowed: this run kind does not renew its token',
      );
    }
    const started = new Date(run.startedAt ?? run.createdAt).getTime();
    if (Date.now() - started > STRATEGY_TOKEN_RENEW_LIFETIME_MS) {
      throw new AgentGatewayRefusal(
        'run_too_long: this run may not renew its token any more',
      );
    }
    return {
      ok: true,
      token: this.tokens.sign({
        agent: STRATEGY_GATEWAY_AGENT,
        runId: ctx.runId,
        tools,
      }),
    };
  }

  // ------------------------------------------- drift and target organisations (chunk 17)

  /** The run, refused unless it is one of `kinds`. */
  private async runOfKind(
    runId: string,
    kinds: StrategyRunKind[],
  ): Promise<StrategyRun> {
    const run = await this.runOf(runId);
    if (!run || !kinds.includes(run.kind)) {
      throw new AgentGatewayRefusal(
        `wrong_run_kind: only a ${kinds.join(' or ')} run may do this`,
      );
    }
    return run;
  }

  /**
   * The text one step of a drift check or target run reads, rendered when it starts by the
   * in-process code, so both engines send the same bytes. Which parts a run may ask for follows
   * its kind, never the caller's say.
   */
  private async backgroundContext(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const part = str(input.part, 30);
    if (part === 'drift_research' || part === 'drift_critic') {
      await this.runOfKind(ctx.runId, [StrategyRunKind.DRIFT]);
      if (part === 'drift_research') {
        return { ok: true, ...(await this.passes.driftBrief()) };
      }
      return { ok: true, user: await this.passes.driftCriticInput() };
    }
    if (part === 'sort_batch' || part === 'focus') {
      await this.runOfKind(ctx.runId, [StrategyRunKind.TARGETS_SORT]);
      if (part === 'sort_batch') {
        const batch = await this.targets.nextSortBatch();
        return batch ? { ok: true, ...batch } : { ok: true, done: true };
      }
      return { ok: true, user: await this.targets.focusText() };
    }
    if (part === 'research_next') {
      await this.runOfKind(ctx.runId, [StrategyRunKind.TARGETS_RESEARCH]);
      const next = await this.targets.nextResearchOrg(strings(input.skip, 100));
      return next ? { ok: true, ...next } : { ok: true, done: true };
    }
    return fail(`Unknown part "${part}".`);
  }

  /** After drift research found evidence: the stale evidence it re-checked. */
  private async supersedeStaleEvidence(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    await this.runOfKind(ctx.runId, [StrategyRunKind.DRIFT]);
    const superseded = await this.passes.supersedeStaleEvidence(
      strings(input.evidenceIds, 20).filter(isUuid),
    );
    return { ok: true, superseded };
  }

  /** The drift checker's items as `drift` issues, by the in-process drift check's code. */
  private async recordDrift(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    await this.runOfKind(ctx.runId, [StrategyRunKind.DRIFT]);
    if (!Array.isArray(input.drift)) return fail('drift must be a list.');
    const issues = await this.passes.addDriftIssues(input.drift, ctx.runId);
    return { ok: true, issues };
  }

  /** The sorter's tags for one batch; every id must still be unsorted. */
  private async saveTargetTags(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    await this.runOfKind(ctx.runId, [StrategyRunKind.TARGETS_SORT]);
    const orgIds = strings(input.orgIds, 200);
    if (!(await this.targets.allUnsorted(orgIds))) {
      return fail('orgIds must name organisations that are not sorted yet.');
    }
    const saved = await this.targets.saveSortTags(orgIds, {
      orgs: input.orgs,
    });
    return { ok: true, saved };
  }

  private async saveTargetFocus(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    await this.runOfKind(ctx.runId, [StrategyRunKind.TARGETS_SORT]);
    const saved = await this.targets.saveFocus(input.focus);
    return { ok: true, saved };
  }

  /** One organisation's fit (or `fit: null` when research gave no answer: marked failed). */
  private async saveTargetFit(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    await this.runOfKind(ctx.runId, [StrategyRunKind.TARGETS_RESEARCH]);
    const orgId = str(input.orgId, 60);
    if (!(await this.targets.researchable(orgId))) {
      return fail(
        'orgId must name an organisation in the focus that is not researched yet.',
      );
    }
    const fit = await this.targets.saveFit(orgId, input.fit ?? null, ctx.runId);
    return { ok: true, status: fit ? fit.status : 'failed' };
  }

  /** Start a code question run (P8); the answer lands as evidence later. */
  private async askCodeQuestion(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ): Promise<Record<string, unknown>> {
    const question = str(input.question, 1000);
    if (question.length < 8) return fail('A question is required.');
    return this.codeQuestions.ask({
      agent: STRATEGY_GATEWAY_AGENT,
      runId: ctx.runId,
      question,
      repos: strings(input.repos, 6).map((r) => str(r, 80)),
      reserve: (usd) => this.charge(ctx.runId, usd),
    });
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
