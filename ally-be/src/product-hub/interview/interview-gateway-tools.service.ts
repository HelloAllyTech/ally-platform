import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { AgentGatewayRegistry } from 'src/agent-gateway/agent-gateway.service';
import {
  AgentGatewayRefusal,
  type AgentGatewayCallContext,
  type AgentGatewayCallRecord,
  type AgentGatewayTool,
} from 'src/agent-gateway/agent-gateway.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { CodeToolsService } from 'src/builder/service/code-tools.service';
import { LoggerService } from 'src/logger/logger.service';
import { fenceScrubDeep } from 'src/strategy-agent/util/strategy-fence.util';
import type { ModelVerdict } from '../old-roadmap/old-roadmap.rules';
import { PieceStateService } from '../pieces/piece-state.service';
import {
  HUB_GATEWAY_AGENT,
  INTERVIEW_LIMITS,
  INTERVIEW_PIECE_KEY,
} from './interview.constants';
import {
  buildSources,
  checkQuestion,
  cleanFindings,
  researchedKeys,
  askedEnough,
  passedOut,
  sourceHits,
  setAside,
} from './interview.rules';
import {
  INTERVIEW_STORE,
  type InterviewStorePort,
  type RunRow,
} from './interview.store';
import type { PieceView } from './interview.service';

/** The source tools the researcher may call: their text as the model reads it. */
export const HUB_RESEARCH_TOOL_DEFS = [
  {
    name: 'code_knowledge',
    description:
      "Quick lookup of what exists in Ally's product: capability catalogue, AI tasks, modules, tables, routes, screens and repo knowledge packs. No GitHub call. Start here.",
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'What to look up, in a few words.',
        },
        repo: {
          type: 'string',
          description: 'Optional: one repo, e.g. ally-be.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'search_code',
    description:
      "Search Ally's code across its repos (or one). Returns files and matching lines.",
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        repo: { type: 'string' },
      },
      required: ['query'],
    },
  },
  {
    name: 'wiki_search',
    description:
      "Search Ally's developer wiki (architecture, features, how things work).",
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
] as const;

const text = (v: unknown, max = 500): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

/**
 * The Idea agent's tools on the shared agent gateway (chunk 06; port-langgraph.md §3). The
 * allowlist is this list and nothing else (rule 2):
 *
 *  - reads: the idea, its linked Hub ideas and its pinned Opportunity case criteria with verdicts
 *    (`hub_interview_context`), and the shared code tools (catalogue, code search, wiki);
 *  - writes, to `product_hub_*` only: research findings, the grading judge's verdicts (through
 *    chunk 05's `recordJudgeResult`, where code checks every quote and decides the lock), a
 *    reopening proposal (never a reopen), and one question card.
 *
 * No tool reads a user, a tenant, learner or end-person data, Report an issue context, helpline or
 * chat content, roleplay transcripts or CRM contacts. Every tool acts on the token's run, whose
 * idea and piece ally-be chose; nothing in a tool's input can point it elsewhere. A run whose
 * starter lost the PRODUCT_HUB toggle is not running.
 */
@Injectable()
export class InterviewGatewayTools implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    InterviewGatewayTools.name,
  );

  constructor(
    private readonly registry: AgentGatewayRegistry,
    @Inject(INTERVIEW_STORE) private readonly store: InterviewStorePort,
    private readonly pieces: PieceStateService,
    private readonly code: CodeToolsService,
    private readonly toggles: FeatureToggleService,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      agent: HUB_GATEWAY_AGENT,
      tools: this.tools(),
      isRunning: (runId) => this.isRunning(runId),
      fence: (value) => fenceScrubDeep(value),
      record: (runId, call) => this.record(runId, call),
    });
  }

  tools(): AgentGatewayTool[] {
    return [
      {
        name: 'hub_interview_context',
        kind: 'read',
        run: (_i, c) => this.context(c),
      },
      {
        name: 'code_knowledge',
        kind: 'read',
        run: (i, c) =>
          this.looked(c, () =>
            this.code.knowledge(
              text(i.query, 200),
              text(i.repo, 60) || undefined,
            ),
          ),
      },
      {
        name: 'search_code',
        kind: 'read',
        run: (i, c) =>
          this.looked(c, () =>
            this.code.searchCode(
              text(i.query, 200),
              text(i.repo, 60) || undefined,
            ),
          ),
      },
      {
        name: 'wiki_search',
        kind: 'read',
        run: (i, c) =>
          this.looked(c, () => this.code.wikiSearch(text(i.query, 200))),
      },
      {
        name: 'hub_record_research',
        kind: 'write',
        run: (i, c) => this.recordResearch(i, c),
      },
      {
        name: 'hub_submit_grades',
        kind: 'write',
        run: (i, c) => this.submitGrades(i, c),
      },
      {
        name: 'hub_propose_reopen',
        kind: 'write',
        run: (i, c) => this.proposeReopen(i, c),
      },
      {
        name: 'hub_ask_question',
        kind: 'write',
        run: (i, c) => this.askQuestion(i, c),
      },
    ];
  }

  // ── Run checks ───────────────────────────────────────────────────────────────

  async isRunning(runId: string): Promise<boolean> {
    const run = await this.store.run(runId).catch(() => null);
    if (!run || run.status !== 'running' || !run.startedByUserId) return false;
    return this.toggles
      .hasToggle(run.startedByUserId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  private async record(
    runId: string,
    call: AgentGatewayCallRecord,
  ): Promise<void> {
    await this.store.appendToolCall(runId, {
      ...call,
      at: new Date().toISOString(),
    });
  }

  /** The run's idea and its Opportunity case, as of now. */
  private async scope(ctx: AgentGatewayCallContext) {
    const run = await this.store.run(ctx.runId);
    if (!run) throw new AgentGatewayRefusal('run_not_found');
    const idea = await this.store.idea(run.ideaId);
    if (!idea) throw new AgentGatewayRefusal('idea_not_found');
    const view = (await this.pieces.view(
      idea.ownerUserId,
      idea.id,
    )) as unknown as PieceView;
    const piece = view.pieces.find((p) => p.id === run.ideaPieceId);
    if (!piece || piece.piece.key !== INTERVIEW_PIECE_KEY) {
      throw new AgentGatewayRefusal('piece_not_found');
    }
    return { run, idea, piece };
  }

  private async material(
    run: RunRow,
    idea: { id: string; title: string; words: string; ownerUserId?: number },
  ) {
    const [linked, questions, research] = await Promise.all([
      this.store.linked(idea.id),
      this.store.questions(idea.id),
      this.store.research(idea.id),
    ]);
    return {
      linked,
      questions,
      research,
      sources: buildSources({
        idea,
        linked,
        questions,
        research,
        ownerUserId: idea.ownerUserId,
      }),
      runId: run.id,
    };
  }

  // ── Reads ────────────────────────────────────────────────────────────────────

  private async context(ctx: AgentGatewayCallContext) {
    const { run, idea, piece } = await this.scope(ctx);
    const m = await this.material(run, idea);
    const researched = researchedKeys(m.research);
    const gaps = piece.criteria
      .filter((c) => c.required && c.verdict !== 'met')
      .map((c) => c.key);
    return {
      ok: true,
      pass: run.pass,
      trigger: run.trigger,
      idea: { title: idea.title, words: idea.words },
      piece: { name: piece.piece.name, state: piece.state },
      criteria: piece.criteria.map((c) => ({
        key: c.key,
        label: c.label,
        check: c.check,
        required: c.required,
        evidenceRule: c.evidenceRule,
        verdict: c.verdict,
        shortfall: c.shortfall,
      })),
      gaps,
      /** Gaps research answered: only a confirm card may touch them. */
      researched: gaps.filter((k) => researched.includes(k)),
      /** Checks the owner answered Not sure or Skip to, with days since. */
      setAside: setAside(m.questions, new Date()),
      /**
       * Gaps not to ask the owner about now: asked ASKS_PER_CHECK times already (they wait for the
       * owner to pass them on), or out with someone on a passed card (chunk 07).
       */
      askedEnough: [
        ...new Set([
          ...askedEnough(m.questions, gaps),
          ...passedOut(m.questions).filter((k) => gaps.includes(k)),
        ]),
      ],
      linkedIdeas: m.linked.map((l) => ({ id: l.id, title: l.title })),
      questions: m.questions.map((q) => ({
        criterionKeys: q.criterionKeys,
        text: q.text,
        status: q.status,
        answer: q.answer,
      })),
      research: m.research.map((r) => ({
        criterionKey: r.criterionKey,
        text: r.text,
        sourceLabel: r.sourceLabel,
        outcome: r.outcome,
      })),
      sources: m.sources.map((s) => ({
        id: s.id,
        label: s.label,
        text: s.text,
      })),
    };
  }

  // ── Writes ───────────────────────────────────────────────────────────────────

  /**
   * A lookup, remembering what it returned: a research finding later counts only when it cites
   * one of these sources (rule 5, made checkable: no finding from a source no lookup returned).
   */
  private async looked<T>(
    ctx: AgentGatewayCallContext,
    run: () => Promise<T>,
  ): Promise<T> {
    const out = await run();
    const hits = sourceHits(out);
    if (hits.length) {
      await this.store
        .appendToolCall(ctx.runId, {
          tool: 'seen',
          hits,
          at: new Date().toISOString(),
        })
        .catch(() => undefined);
    }
    return out;
  }

  private async recordResearch(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { run, piece } = await this.scope(ctx);
    const before = await this.store.researchCount(run.id);
    const { kept, dropped } = cleanFindings(
      run.id,
      before,
      input.findings,
      piece.criteria.map((c) => c.key),
      await this.store.seenSources(run.id),
    );
    await this.store.appendResearch(run.id, kept);
    return { ok: true, recorded: kept.map((f) => f.id), dropped };
  }

  /**
   * The grading judge's answer (the shared critic, run in ally-ai) reaches chunk 05's
   * `recordJudgeResult`: code keeps only quotes found word for word in the source they name,
   * applies the evidence rule and decides the lock. The sources are rebuilt here from Hub rows,
   * never taken from the input.
   */
  private async submitGrades(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { run, idea, piece } = await this.scope(ctx);
    const model = text(input.model, 60);
    if (!model) throw new AgentGatewayRefusal('needs_model');
    const verdicts: ModelVerdict[] = (
      Array.isArray(input.verdicts) ? input.verdicts : []
    )
      .slice(0, 40)
      .map((v: Record<string, unknown>) => ({
        criterion: text(v?.criterion, 80),
        verdict: (['met', 'partly_met', 'missing'] as const).includes(
          v?.verdict as never,
        )
          ? (v.verdict as ModelVerdict['verdict'])
          : 'missing',
        evidence: (Array.isArray(v?.evidence) ? v.evidence : [])
          .slice(0, 5)
          .map((e: Record<string, unknown>) => ({
            source: text(e?.source, 120),
            quote: text(e?.quote, INTERVIEW_LIMITS.FINDING_MAX),
          }))
          .filter((e) => e.source && e.quote),
        reason: text(v?.reason, 500),
      }))
      .filter((v) => v.criterion);
    const m = await this.material(run, idea);
    const criteriaSetId = await this.pieces.pinnedCriteriaSetId(
      idea.id,
      piece.id,
    );
    const tally = await this.pieces.recordJudgeResult(
      idea.id,
      piece.id,
      criteriaSetId,
      m.sources,
      { verdicts, model },
    );
    const after = (await this.pieces.view(
      idea.ownerUserId,
      idea.id,
    )) as unknown as PieceView;
    const now = after.pieces.find((p) => p.id === piece.id);
    if (now?.state === 'locked') {
      // The case locked: the interview for it ends, and a waiting card is put away.
      await this.store.withdrawAsked(idea.id);
    }
    return {
      ok: true,
      ...tally,
      state: now?.state ?? piece.state,
      gaps: (now?.criteria ?? [])
        .filter((c) => c.required && c.verdict !== 'met')
        .map((c) => c.key),
    };
  }

  private async proposeReopen(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { idea, piece } = await this.scope(ctx);
    const keys = (Array.isArray(input.criterionKeys) ? input.criterionKeys : [])
      .map((k) => text(k, 80))
      .filter((k) => piece.criteria.some((c) => c.key === k));
    const question = text(input.question, 1000);
    if (!keys.length || !question)
      throw new AgentGatewayRefusal('needs_checks_and_question');
    // People's answers win (rule 6): a proposal waits for a person; the agent never reopens.
    const id = await this.pieces.proposeReopen(idea.id, piece.id, {
      actor: 'agent',
      actorCheck: 'idea_agent',
      criterionKeys: keys,
      question,
    });
    if (!id) throw new AgentGatewayRefusal('piece_not_locked');
    return { ok: true, proposalId: id };
  }

  private async askQuestion(
    input: Record<string, unknown>,
    ctx: AgentGatewayCallContext,
  ) {
    const { run, idea, piece } = await this.scope(ctx);
    if (piece.state === 'locked') throw new AgentGatewayRefusal('piece_locked');
    const [questions, research] = await Promise.all([
      this.store.questions(idea.id),
      this.store.research(idea.id),
    ]);
    const waiting = questions.find((q) => q.status === 'asked');
    if (waiting)
      throw new AgentGatewayRefusal('question_waiting', { text: waiting.text });
    // A check out with someone on a passed card isn't asked of the owner meanwhile (chunk 07).
    const out = passedOut(questions);
    const gaps = piece.criteria
      .filter((c) => c.required && c.verdict !== 'met')
      .map((c) => c.key)
      .filter((k) => !out.includes(k));
    const checked = checkQuestion(
      input,
      gaps,
      questions,
      researchedKeys(research),
    );
    if (!checked.ok) {
      throw new AgentGatewayRefusal(
        checked.refused,
        checked.detail ? { detail: checked.detail } : {},
      );
    }
    const id = await this.store.insertQuestion({
      ideaId: idea.id,
      ideaPieceId: piece.id,
      runId: run.id,
      criterionKeys: checked.question.criterionKeys,
      text: checked.question.text,
      why: checked.question.why,
      researchNote: checked.question.researchNote,
      format: checked.question.format,
      options: checked.question.options,
    });
    if (!id) throw new AgentGatewayRefusal('question_waiting');
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] asked run=${run.id} idea=${idea.id} checks=${checked.question.criterionKeys.join(',')}`,
    );
    return { ok: true, questionId: id };
  }
}
