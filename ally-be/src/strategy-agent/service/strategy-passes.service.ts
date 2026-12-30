import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import {
  STRATEGY_FEED,
  STRATEGY_RUNTIME,
  STRATEGY_TASK_IDS,
} from '../constants/strategy-agent.constants';
import { STRATEGY_FORMATS } from '../engine/strategy-formats';
import { rankCandidates } from '../engine/strategy-ranker';
import { renderModelForPrompt } from '../engine/strategy-render';
import {
  cleanChangeNotes,
  cleanChanges,
  cleanIssues,
  cleanQuestionDraft,
  DRIFT_TOOL,
  INTERPRET_TOOL,
  INSIGHT_RULES,
  QUESTIONS_TOOL,
  REVIEW_TOOL,
  REVISION_TOOL,
} from '../engine/strategy-schemas';
import {
  StrategyAnswerKind,
  StrategyEditKind,
  StrategyElementStatus,
  StrategyJobClass,
  StrategyMemoryStatus,
  StrategyModelRole,
  StrategyQuestionOrigin,
  StrategyQuestionStatus,
} from '../enum/strategy-agent.enum';
import { StrategyAgentMemory } from '../entity/strategy-agent-memory.entity';
import { StrategyAnswer } from '../entity/strategy-answer.entity';
import { StrategyEvidence } from '../entity/strategy-evidence.entity';
import { StrategyQuestion } from '../entity/strategy-question.entity';
import type {
  StrategyModelSnapshot,
  StrategyQuestionDraft,
} from '../type/strategy-agent.type';
import { jobAllowed, useCheaperModels } from '../util/strategy-budget.util';
import { fenceScrub } from '../util/strategy-fence.util';
import { StrategyRunLedger } from '../util/strategy-ledger';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyDocumentService } from './strategy-document.service';
import { StrategyEditService } from './strategy-edit.service';
import { StrategyEvidenceService } from './strategy-evidence.service';
import { StrategyFeedService } from './strategy-feed.service';
import { StrategyIssueService } from './strategy-issue.service';
import {
  StrategyLlmService,
  StrategyStructuredResult,
} from './strategy-llm.service';
import { StrategyModelService } from './strategy-model.service';
import { StrategyResearchService } from './strategy-research.service';
import {
  applyAnswerChanges,
  benchDrafts,
  supersedeStale,
} from './strategy-fast-pass-writes';
import { StrategyBudgetStop, StrategyRunContext } from './strategy-run.service';

/** The broad first look of discovery: what a strategist must learn before asking anything. */
export const DISCOVERY_BRIEF = [
  'What is Ally, who uses it, and what are its main products and features today?',
  'Who are the paying customers and partners (types of organisations), and how many are active?',
  'How is usage trending: active organisations, learners, roleplay sessions and live sessions over the last 90 days?',
  'What does Ally earn and spend: plans and prices, subscribers, AI and messaging costs, margins?',
  'What is on the roadmap now: what is being built, what was released recently, and which product goals exist?',
  'What do customers say they need, from interview summaries?',
  'Where do users struggle (UX friction, open bugs)?',
  'What do counsellor learners practise most and where do they struggle (roleplay themes)?',
  "What are the team's first principles and product outcomes?",
];

export const WEB_DISCOVERY_BRIEF = [
  'Who are the main competitors and substitutes for AI-based counsellor and helpline training and roleplay simulation, and how do they price?',
  'What are the main buyer types for counsellor and crisis-line training (helplines, NGOs, universities, health systems), and what do they care about?',
  'What regulation and standards apply to AI in mental health training and support (privacy, clinical safety) in Ally’s likely markets?',
  'What trends are shaping the market for mental health workforce training?',
];

/** What the owner did to a statement, in the words the agent reads. */
const OWNER_DID: Partial<Record<StrategyEditKind, string>> = {
  [StrategyEditKind.EDIT]: 'owner edited',
  [StrategyEditKind.REMOVE]:
    'owner removed this statement (do not write it again) from',
  [StrategyEditKind.RESTORE]: 'owner put this statement back in',
};

const isoDays = (date: Date | null | undefined, now = Date.now()) =>
  date ? Math.floor((now - new Date(date).getTime()) / 86_400_000) : null;

/**
 * The agent's passes (spec §7, §8): the fast pass after an answer, the deep pass every N answers
 * (and nightly, and on Refresh, and after a comment), discovery on first use, and the weekly drift
 * check. Each runs inside a durable run (StrategyRunService) with its own ledger.
 */
@Injectable()
export class StrategyPassesService {
  private readonly logger = LoggerService.getInstance(
    StrategyPassesService.name,
  );

  constructor(
    private readonly llm: StrategyLlmService,
    private readonly research: StrategyResearchService,
    private readonly model: StrategyModelService,
    private readonly documents: StrategyDocumentService,
    private readonly evidence: StrategyEvidenceService,
    private readonly issues: StrategyIssueService,
    private readonly feed: StrategyFeedService,
    private readonly edits: StrategyEditService,
    private readonly settings: StrategyAgentSettingsService,
    @InjectRepository(StrategyAgentMemory)
    private readonly memory: Repository<StrategyAgentMemory>,
    @InjectRepository(StrategyQuestion)
    private readonly questions: Repository<StrategyQuestion>,
  ) {}

  // -------------------------------------------------------------------------------------------
  // Fast pass

  async fastPass(ctx: StrategyRunContext): Promise<void> {
    const answers = await this.feed.unprocessedAnswers(20);
    if (!answers.length) return;
    const settings = await this.settings.get();
    const snapshot = await this.model.snapshot();
    const [live, bench] = await Promise.all([
      this.feed.live(),
      this.feed.bench(20),
    ]);
    const decisive = answers.filter((a) => a.kind !== StrategyAnswerKind.SKIP);

    if (decisive.length) {
      const result = await ctx.step('interpret', async (log) => {
        const res = await this.structured(ctx, {
          role: StrategyModelRole.INTERPRETER,
          taskId: STRATEGY_TASK_IDS.INTERPRETER,
          promptCode: 'strategy_agent_interpreter',
          tool: INTERPRET_TOOL,
          maxTokens: 6000,
          user: await this.interpreterInput(snapshot, decisive, [
            ...live,
            ...bench,
          ]),
          choices: settings.models,
        });
        log({ status: res.status, costUsd: res.costUsd });
        return res;
      });
      if (result.status === 'budget') throw new StrategyBudgetStop();
      if (result.status === 'failed') throw new Error(result.error);
      const value = result.value as Record<string, any>;
      const applied = await applyAnswerChanges(
        this.model,
        value.changes,
        decisive.map((a) => a.id),
        settings.recheckDays,
      );
      // Only cards the model was shown: a mistyped or cut-off id is dropped, not queried.
      await supersedeStale(
        this.feed,
        value.supersede,
        new Set([...live, ...bench].map((q) => q.id)),
      );
      await this.benchDrafts(
        value.followUps,
        StrategyQuestionOrigin.NOT_SURE_FOLLOWUP,
        ctx.run.id,
      );
      if (applied.applied.length) {
        const notes = cleanChangeNotes(value.changeSummary);
        // Owner decisions only: published at once, carrying the last reviewed score.
        await this.documents.publish({
          model: await this.model.snapshot(),
          score: await this.lastScore(),
          changeSummary: notes.length ? notes : applied.applied,
          runId: ctx.run.id,
        });
      }
    }

    await this.finishAnswers(answers, settings.recheckDays);
  }

  /**
   * The interpreter's user message, as both engines send it (the `ai` engine renders it here and
   * sends the text to ally-ai, so both see the same input).
   */
  async interpreterInput(
    snapshot: StrategyModelSnapshot,
    decisive: StrategyAnswer[],
    shown: StrategyQuestion[],
  ): Promise<string> {
    return [
      `<model>\n${renderModelForPrompt(snapshot)}\n</model>`,
      `<answers>\n${decisive.map((a) => this.answerLine(a)).join('\n')}\n</answers>`,
      `<questions>\n${shown
        .map((q) => `- [${q.id}] (${q.status}) ${q.text}`)
        .join('\n')}\n</questions>`,
      await this.taughtBlock(),
      this.cardRules(),
    ].join('\n\n');
  }

  /**
   * After a fast pass, either engine: resolve the issues and rechecks the answers settled, mark
   * them processed and top the feed up from the bench.
   */
  async finishAnswers(
    answers: StrategyAnswer[],
    recheckDays: number,
  ): Promise<void> {
    for (const answer of answers) {
      const origin = answer.snapshot as {
        originKind?: string;
        originRef?: string | null;
      };
      if (
        answer.kind === StrategyAnswerKind.ANSWER &&
        (origin.originKind === StrategyQuestionOrigin.ISSUE ||
          origin.originKind === StrategyQuestionOrigin.DRIFT) &&
        origin.originRef
      ) {
        await this.issues.resolveByAnswer(origin.originRef, answer.id);
      }
      if (
        answer.kind === StrategyAnswerKind.ANSWER &&
        origin.originKind === StrategyQuestionOrigin.RECHECK &&
        origin.originRef
      ) {
        await this.model.postponeRecheck(origin.originRef, recheckDays);
      }
      await this.feed.markProcessed(answer.id);
    }
    await this.feed.refill();
  }

  // -------------------------------------------------------------------------------------------
  // Deep pass and discovery

  async deepPass(
    ctx: StrategyRunContext,
    options: { discovery: boolean },
  ): Promise<void> {
    const settings = await this.settings.get();
    const cheaper = useCheaperModels(ctx.level);
    const done = (ctx.run.checkpoint ?? {}) as Record<string, unknown>;
    if (!options.discovery)
      await this.settings.patchInternal({ answersSinceDeepPass: 0 });

    // 1. Research what the strategy is missing.
    if (!done.research && jobAllowed(ctx.level, StrategyJobClass.RESEARCH)) {
      await ctx.step('research', async (log) => {
        const plan = await this.researchBrief(options.discovery);
        if (plan.questions.length) {
          const internal = await this.research.internal({
            brief: {
              questions: plan.questions,
              context: plan.context,
            },
            ledger: ctx.ledger,
            runId: ctx.run.id,
            choices: settings.models,
            cheaper,
            ownerUserId: settings.ownerUserId ?? null,
            maxIterations: plan.maxSteps,
          });
          log({
            internal: internal.evidence.length,
            status: internal.status,
            activity: internal.activity.slice(0, 30),
          });
        }
        if (plan.webQuestions.length) {
          const web = await this.research.web({
            brief: {
              questions: plan.webQuestions,
            },
            ledger: ctx.ledger,
            runId: ctx.run.id,
            choices: settings.models,
            cheaper,
            ownerUserId: settings.ownerUserId ?? null,
          });
          log({
            web: web ? web.evidence.length : 'unavailable',
            status: web?.status,
          });
        }
      });
      await ctx.checkpoint({ research: true });
    }

    // 2. Write.
    let writerProvider: string | undefined;
    let reopen: Array<{
      elementId?: string;
      sectionKey?: string;
      reason: string;
      proposal?: string;
    }> = (done.reopen as never) ?? [];
    let changeNotes = (done.changeNotes as never) ?? [];
    if (!done.written) {
      const comments = await this.edits.unprocessedComments();
      const written = await ctx.step('write', async (log) => {
        const snapshot = await this.model.snapshot();
        const target = await this.llm.resolveTarget({
          role: StrategyModelRole.WRITER,
          taskId: STRATEGY_TASK_IDS.WRITER,
          promptCode: 'strategy_agent_writer',
          choices: settings.models,
          cheaper,
        });
        writerProvider = target.provider;
        const res = await this.structured(ctx, {
          role: StrategyModelRole.WRITER,
          taskId: STRATEGY_TASK_IDS.WRITER,
          promptCode: 'strategy_agent_writer',
          tool: REVISION_TOOL,
          target,
          user: await this.writerInput(snapshot, comments, options.discovery),
          choices: settings.models,
        });
        log({
          status: res.status,
          costUsd: res.costUsd,
          model: res.status === 'ok' ? res.model : null,
        });
        return res;
      });
      if (written.status === 'budget') throw new StrategyBudgetStop();
      if (written.status === 'failed') throw new Error(written.error);
      const revised = await this.applyRevision(
        written.value as Record<string, any>,
        comments.map((c) => c.id),
      );
      reopen = revised.reopen;
      changeNotes = revised.changeNotes as never;
      await ctx.checkpoint({
        written: true,
        reopen,
        changeNotes,
        writerProvider,
      });
    } else {
      writerProvider = done.writerProvider as string | undefined;
    }

    // 3. Critique (on a different provider from the writer) and publish.
    if (!done.published) {
      const snapshot = await this.model.snapshot();
      const reviewed = await ctx.step('critique', async (log) => {
        const target = await this.llm.resolveTarget({
          role: StrategyModelRole.CRITIC,
          taskId: STRATEGY_TASK_IDS.CRITIC,
          promptCode: 'strategy_agent_critic',
          choices: settings.models,
          cheaper,
          avoidProvider: writerProvider,
        });
        const res = await this.structured(ctx, {
          role: StrategyModelRole.CRITIC,
          taskId: STRATEGY_TASK_IDS.CRITIC,
          promptCode: 'strategy_agent_critic',
          tool: REVIEW_TOOL,
          target,
          maxTokens: 8000,
          user: await this.criticInput(snapshot),
          choices: settings.models,
        });
        log({
          status: res.status,
          costUsd: res.costUsd,
          model: res.status === 'ok' ? res.model : null,
        });
        return res;
      });
      if (reviewed.status === 'ok') {
        const value = reviewed.value as Record<string, any>;
        const score = Math.round(
          Math.min(100, Math.max(0, Number(value.score) || 0)),
        );
        const elementIds = new Set(
          snapshot.sections.flatMap((s) => s.elements.map((e) => e.id)),
        );
        await this.issues.replaceCriticIssues(
          cleanIssues(value.issues, elementIds),
          ctx.run.id,
        );
        await this.documents.publish({
          model: snapshot,
          score,
          changeSummary: changeNotes,
          runId: ctx.run.id,
        });
      } else {
        // An unreviewed rewrite is never published (CONTEXT.md rule 10). The model keeps the
        // writer's changes, so the next pass whose critic runs publishes them with a score.
        this.logger.warn(
          `[STRATEGY_AGENT] Critic did not run (${reviewed.status}); no new version this pass.`,
        );
      }
      await ctx.checkpoint({ published: true });
    }

    // 4. New questions for the bench.
    if (!done.questions) {
      await this.generateQuestions(ctx, {
        reopen,
        cheaper,
        discovery: options.discovery,
      });
      await ctx.checkpoint({ questions: true });
    }
    if (options.discovery) {
      await this.settings.patchInternal({ discoveryCompletedAt: new Date() });
    }
  }

  private async generateQuestions(
    ctx: StrategyRunContext,
    input: {
      reopen: Array<{
        elementId?: string;
        sectionKey?: string;
        reason: string;
        proposal?: string;
      }>;
      cheaper: boolean;
      discovery: boolean;
    },
  ): Promise<void> {
    const settings = await this.settings.get();
    const snapshot = await this.model.snapshot();
    const { user, known, rechecks } = await this.questionsInput(
      snapshot,
      input,
    );
    const drafted = await ctx.step('questions', async (log) => {
      const res = await this.structured(ctx, {
        role: StrategyModelRole.SELECTOR,
        taskId: STRATEGY_TASK_IDS.QUESTIONS,
        promptCode: 'strategy_agent_questions',
        tool: QUESTIONS_TOOL,
        maxTokens: STRATEGY_RUNTIME.QUESTIONS_MAX_TOKENS,
        user,
        choices: settings.models,
      });
      log({ status: res.status, costUsd: res.costUsd });
      return res;
    });
    if (drafted.status === 'budget') throw new StrategyBudgetStop();
    if (drafted.status === 'failed') throw new Error(drafted.error);
    const value = drafted.value as Record<string, any>;
    const knownIds = await this.knownIds(snapshot);
    let drafts = (Array.isArray(value.candidates) ? value.candidates : [])
      .slice(0, 40)
      .map((raw: unknown) => cleanQuestionDraft(raw, knownIds))
      .filter(Boolean) as StrategyQuestionDraft[];

    // Never ask what can be looked up (spec §7.2): try the top lookup-able ones first.
    if (jobAllowed(ctx.level, StrategyJobClass.RESEARCH)) {
      const lookups = drafts
        .filter((d) => d.researchQuery && d.ownerOnly < 0.6)
        .sort((a, b) => b.impact - a.impact)
        .slice(0, STRATEGY_FEED.RESEARCH_PRECHECK_TOP);
      if (lookups.length) {
        const answered = await ctx.step('precheck', async (log) => {
          const out = await this.research.internal({
            brief: { questions: lookups.map((d) => d.researchQuery!) },
            ledger: ctx.ledger,
            runId: ctx.run.id,
            choices: settings.models,
            cheaper: input.cheaper,
            ownerUserId: settings.ownerUserId ?? null,
            maxIterations: 6,
          });
          log({ answered: out.answers.length, evidence: out.evidence.length });
          return out.answers.map((a) => a.question.toLowerCase());
        });
        const settled = new Set(
          lookups
            .filter((d) =>
              answered.some((q) =>
                q.includes(d.researchQuery!.toLowerCase().slice(0, 40)),
              ),
            )
            .map((d) => d.text),
        );
        drafts = drafts.filter((d) => !settled.has(d.text));
      }
    }

    const retire = (Array.isArray(value.retire) ? value.retire : []).slice(
      0,
      5,
    );
    for (const r of retire) {
      if (r?.questionId)
        await this.feed.supersede(
          [String(r.questionId)],
          String(r.reason ?? 'Replaced by a better question.'),
        );
    }
    const ranked = rankCandidates(
      drafts,
      {
        skippedTopics: await this.skippedTopics(),
        lessonWeights: await this.lessonWeights(),
        existingTexts: known,
      },
      STRATEGY_FEED.BENCH_TARGET + STRATEGY_FEED.LIVE,
    );
    await this.feed.replaceBench(ranked, ctx.run.id);
    await this.feed.refill();
    for (const e of rechecks) {
      if (ranked.some((r) => r.draft.origin.refId === e.id)) {
        await this.model.postponeRecheck(e.id, 14);
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // Drift

  async driftCheck(ctx: StrategyRunContext): Promise<void> {
    const settings = await this.settings.get();
    const cheaper = useCheaperModels(ctx.level);
    const brief = await this.driftBrief();
    await ctx.step('research', async (log) => {
      const out = await this.research.internal({
        brief: { questions: brief.questions, context: brief.context },
        ledger: ctx.ledger,
        runId: ctx.run.id,
        choices: settings.models,
        cheaper,
        ownerUserId: settings.ownerUserId ?? null,
      });
      if (out.evidence.length)
        await this.supersedeStaleEvidence(brief.staleIds);
      log({ evidence: out.evidence.length, status: out.status });
    });
    const res = await ctx.step('drift', async (log) => {
      const r = await this.structured(ctx, {
        role: StrategyModelRole.CRITIC,
        taskId: STRATEGY_TASK_IDS.DRIFT,
        promptCode: 'strategy_agent_drift',
        tool: DRIFT_TOOL,
        maxTokens: 4000,
        user: await this.driftCriticInput(),
        choices: settings.models,
      });
      log({ status: r.status, costUsd: r.costUsd });
      return r;
    });
    if (res.status === 'budget') throw new StrategyBudgetStop();
    if (res.status === 'failed') throw new Error(res.error);
    await this.addDriftIssues((res.value as any).drift, ctx.run.id);
  }

  // Drift phase inputs and writes, shared by both engines (port chunk 17): the in-process drift
  // check calls these, and the `ai` engine's graph reaches them through the gateway.

  /** What drift research looks at: what changed lately, and stale evidence to re-check. */
  async driftBrief(): Promise<{
    questions: string[];
    context: string;
    staleIds: string[];
    maxSteps: number;
  }> {
    const snapshot = await this.model.snapshot();
    const stale = await this.evidence.stale(new Date(), 6);
    return {
      questions: [
        'What changed on the roadmap in the last 14 days (new items, releases, stage changes)?',
        'How did the key usage and cost numbers move over the last 30 days?',
        ...stale.map((e) => `Is this still true? ${e.claim}`),
      ],
      context: renderModelForPrompt(snapshot),
      staleIds: stale.map((e) => e.id),
      maxSteps: STRATEGY_RUNTIME.RESEARCHER_MAX_ITERATIONS,
    };
  }

  /**
   * After drift research found evidence: the stale evidence it re-checked is superseded. Only
   * ids that are still stale now are touched, whatever the caller sends.
   */
  async supersedeStaleEvidence(ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    const stale = new Set(
      (await this.evidence.stale(new Date(), 6)).map((e) => e.id),
    );
    const valid = ids.filter((id) => stale.has(id));
    if (valid.length) await this.evidence.supersede(valid);
    return valid.length;
  }

  /** The drift checker's input: the model and the latest evidence. */
  async driftCriticInput(): Promise<string> {
    const snapshot = await this.model.snapshot();
    return [
      `<model>\n${renderModelForPrompt(snapshot)}\n</model>`,
      `<evidence>\n${await this.evidenceBlock(40)}\n</evidence>`,
    ].join('\n\n');
  }

  /** The drift checker's items as `drift` issues: at most 8, scrubbed, known elements only. */
  async addDriftIssues(raw: unknown, runId: string): Promise<number> {
    const snapshot = await this.model.snapshot();
    const elementIds = new Set(
      snapshot.sections.flatMap((s) => s.elements.map((e) => e.id)),
    );
    const items = (Array.isArray(raw) ? raw : []).slice(0, 8);
    const added = await this.issues.add(
      items.map((d: any) => ({
        criterion: 'drift',
        severity: ['low', 'medium', 'high'].includes(d?.severity)
          ? d.severity
          : 'medium',
        summary: fenceScrub(String(d?.summary ?? '')).slice(0, 400),
        elementIds: (Array.isArray(d?.elementIds) ? d.elementIds : [])
          .map(String)
          .filter((id: string) => elementIds.has(id)),
        evidenceIds: (Array.isArray(d?.evidenceIds) ? d.evidenceIds : [])
          .map(String)
          .slice(0, 10),
      })),
      runId,
    );
    return Array.isArray(added) ? added.length : items.length;
  }

  // -------------------------------------------------------------------------------------------
  // Phase inputs, shared by both engines (chunk 16): the in-process deep pass calls these, and the
  // `ai` engine's graph asks for them through the gateway's `strategy_context` when each phase
  // starts, so both engines read the same text rendered by the same code.

  /** What research looks at first: the brief, the model as context, and web questions if due. */
  async researchBrief(discovery: boolean): Promise<{
    questions: string[];
    context: string;
    webQuestions: string[];
    maxSteps: number;
  }> {
    const snapshot = await this.model.snapshot();
    const questions = discovery
      ? DISCOVERY_BRIEF
      : await this.deepBrief(snapshot);
    const webDue = discovery || (await this.webEvidenceIsOld());
    return {
      questions,
      context: renderModelForPrompt(snapshot),
      webQuestions: webDue
        ? discovery
          ? WEB_DISCOVERY_BRIEF
          : WEB_DISCOVERY_BRIEF.slice(0, 2)
        : [],
      maxSteps: discovery ? 14 : STRATEGY_RUNTIME.RESEARCHER_MAX_ITERATIONS,
    };
  }

  /** The writer's input and the ids of the comments it reads (marked processed once applied). */
  async writerText(
    discovery: boolean,
  ): Promise<{ user: string; commentIds: string[] }> {
    const comments = await this.edits.unprocessedComments();
    const snapshot = await this.model.snapshot();
    return {
      user: await this.writerInput(snapshot, comments, discovery),
      commentIds: comments.map((c) => c.id),
    };
  }

  /**
   * Apply the writer's revision with the agent's authority (rule 3: a decided element is never
   * changed; it comes back as a reopen proposal), and mark the comments it read processed.
   */
  async applyRevision(
    value: Record<string, any>,
    commentIds: string[],
  ): Promise<{
    reopen: Array<{
      elementId?: string;
      sectionKey?: string;
      reason: string;
      proposal?: string;
    }>;
    changeNotes: unknown[];
    applied: number;
    blocked: number;
  }> {
    for (const section of (Array.isArray(value.newSections)
      ? value.newSections
      : []
    ).slice(0, 3)) {
      if (section?.key && section?.title) {
        await this.model.addSection({
          key: String(section.key),
          title: fenceScrub(String(section.title)),
          purpose: fenceScrub(String(section.purpose ?? '')),
        });
      }
    }
    const applied = await this.model.applyChanges(
      cleanChanges(value.changes),
      'agent',
    );
    const reopen = [
      ...(Array.isArray(value.reopen) ? value.reopen : [])
        .slice(0, 8)
        .map((r: any) => ({
          elementId: r?.elementId ? String(r.elementId) : undefined,
          sectionKey: r?.sectionKey ? String(r.sectionKey) : undefined,
          reason: fenceScrub(String(r?.reason ?? '')).slice(0, 400),
          proposal: r?.proposal
            ? fenceScrub(String(r.proposal)).slice(0, 400)
            : undefined,
        })),
      ...applied.blocked.slice(0, 8).map((b) => ({
        elementId: b.elementId,
        sectionKey: b.sectionKey,
        reason: b.reason,
        proposal: b.statement,
      })),
    ].filter((r) => r.reason);
    const notes = cleanChangeNotes(value.changeSummary);
    await this.edits.markProcessed(commentIds);
    return {
      reopen,
      changeNotes: notes.length ? notes : applied.applied,
      applied: applied.applied.length,
      blocked: applied.blocked.length,
    };
  }

  /** The critic's input: the model, the owner's decisions and recent evidence. */
  async criticInput(snapshot?: StrategyModelSnapshot): Promise<string> {
    const model = snapshot ?? (await this.model.snapshot());
    const decided = model.sections
      .flatMap((s) => s.elements)
      .filter((e) => e.status === StrategyElementStatus.DECIDED)
      .map((e) => `- [${e.id}] ${e.statement}`)
      .join('\n');
    return [
      `<model>\n${renderModelForPrompt(model)}\n</model>`,
      `<decisions>\n${decided || '(none yet)'}\n</decisions>`,
      `<evidence>\n${await this.evidenceBlock(30)}\n</evidence>`,
    ].join('\n\n');
  }

  /**
   * The question drafter's input (gaps: issues, reopen proposals, re-checks due, comments, recent
   * answers, evidence; the live feed; what was asked; what recent cards taught; the card rules).
   */
  async questionsInput(
    snapshot: StrategyModelSnapshot,
    input: {
      reopen: Array<{
        elementId?: string;
        sectionKey?: string;
        reason: string;
        proposal?: string;
      }>;
      cheaper: boolean;
      discovery: boolean;
    },
  ): Promise<{
    user: string;
    known: string[];
    live: Array<{ id: string; text: string }>;
    rechecks: Array<{ id: string; statement: string }>;
  }> {
    const [issues, live, recent, rechecks, comments, known] = await Promise.all(
      [
        this.issues.open(),
        this.feed.live(),
        this.feed.recentAnswers(STRATEGY_RUNTIME.RECENT_ANSWERS_IN_CONTEXT),
        this.model.dueForRecheck(),
        this.edits.unprocessedComments(),
        this.feed.knownTexts(),
      ],
    );
    const wanted = input.cheaper ? 12 : STRATEGY_FEED.CANDIDATES_PER_DEEP_PASS;
    const user = [
      `<model>\n${renderModelForPrompt(snapshot)}\n</model>`,
      `<issues>\n${issues.map((i) => `- [${i.id}] (${i.severity}, ${i.criterion}) ${i.summary}`).join('\n') || '(none)'}\n</issues>`,
      `<reopen>\n${input.reopen.map((r) => `- element ${r.elementId ?? '(new)'} in ${r.sectionKey ?? '?'}: ${r.reason}${r.proposal ? ` → proposed: ${r.proposal}` : ''}`).join('\n') || '(none)'}\n</reopen>`,
      `<rechecks>\n${rechecks.map((e) => `- [${e.id}] ${e.statement}`).join('\n') || '(none due)'}\n</rechecks>`,
      `<comments>\n${comments.map((c) => `- on ${c.sectionKey}: ${fenceScrub(c.body)}`).join('\n') || '(none)'}\n</comments>`,
      `<answers>\n${
        recent
          .slice(0, 30)
          .map((a) => this.answerLine(a))
          .join('\n') || '(none yet)'
      }\n</answers>`,
      `<evidence>\n${await this.evidenceBlock(25)}\n</evidence>`,
      `<live>\n${live.map((q) => `- [${q.id}] ${q.text}`).join('\n') || '(empty)'}\n</live>`,
      `Already asked or answered (do not repeat):\n${
        known
          .slice(0, 80)
          .map((t) => `- ${t}`)
          .join('\n') || '(none)'
      }`,
      await this.taughtBlock(),
      this.cardRules(),
      input.discovery
        ? 'This is the first set of questions. Start with the foundations: the challenge, the aspiration, who Ally serves and how it wins. Mix easy and hard questions.'
        : '',
      `Draft ${wanted} candidates.`,
    ].join('\n\n');
    return { user, known, live, rechecks };
  }

  /** What the `ai` engine's question engine needs: its input plus the ranker's context. */
  async questionsContext(input: {
    reopen: Array<{
      elementId?: string;
      sectionKey?: string;
      reason: string;
      proposal?: string;
    }>;
    cheaper: boolean;
    discovery: boolean;
  }): Promise<{
    user: string;
    knownTexts: string[];
    liveIds: string[];
    skippedTopics: Record<string, number>;
    lessonWeights: Record<string, number>;
    limit: number;
  }> {
    const snapshot = await this.model.snapshot();
    const { user, known, live } = await this.questionsInput(snapshot, input);
    return {
      user,
      knownTexts: known,
      liveIds: live.map((q) => q.id),
      skippedTopics: Object.fromEntries(await this.skippedTopics()),
      lessonWeights: Object.fromEntries(await this.lessonWeights()),
      limit: STRATEGY_FEED.BENCH_TARGET + STRATEGY_FEED.LIVE,
    };
  }

  /** After a deep pass benched its drafts: re-checks it asked about wait 14 days (in-process too). */
  async postponeAskedRechecks(runId: string): Promise<void> {
    const rechecks = await this.model.dueForRecheck();
    if (!rechecks.length) return;
    const benched = await this.questions.find({
      where: { runId },
      select: ['id', 'originRef'],
    });
    const asked = new Set(benched.map((q) => q.originRef).filter(Boolean));
    for (const e of rechecks) {
      if (asked.has(e.id)) await this.model.postponeRecheck(e.id, 14);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Helpers

  private async structured(
    ctx: StrategyRunContext,
    input: {
      role: StrategyModelRole;
      taskId: string;
      promptCode: string;
      tool: typeof INTERPRET_TOOL;
      user: string;
      choices: Record<string, { provider?: string; model: string } | undefined>;
      target?: Awaited<ReturnType<StrategyLlmService['resolveTarget']>>;
      maxTokens?: number;
    },
  ): Promise<StrategyStructuredResult<Record<string, any>>> {
    const [system, target] = await Promise.all([
      this.llm.loadPrompt(input.promptCode),
      input.target
        ? Promise.resolve(input.target)
        : this.llm.resolveTarget({
            role: input.role,
            taskId: input.taskId,
            promptCode: input.promptCode,
            choices: input.choices,
            cheaper: useCheaperModels(ctx.level),
          }),
    ]);
    return this.llm.structured<Record<string, any>>({
      taskId: input.taskId,
      promptCode: input.promptCode,
      target,
      system,
      user: input.user,
      tool: input.tool,
      ledger: ctx.ledger as StrategyRunLedger,
      runId: ctx.run.id,
      role: input.role,
      maxTokens: input.maxTokens,
    });
  }

  private answerLine(a: StrategyAnswer): string {
    const snap = a.snapshot as Record<string, any>;
    const parts = [
      `- [${a.id}] Q: ${snap.text}`,
      `  answer: ${a.kind === StrategyAnswerKind.ANSWER ? snap.reading : a.kind}`,
    ];
    if (a.freeText) parts.push(`  in their words: ${fenceScrub(a.freeText)}`);
    if (a.confidence !== null && a.confidence !== undefined)
      parts.push(`  how sure: ${a.confidence}`);
    parts.push(
      `  affects: ${(snap.affects ?? []).join(', ')}; ${isoDays(a.createdAt)} days ago`,
    );
    return parts.join('\n');
  }

  private cardRules(): string {
    const formats = Object.entries(STRATEGY_FORMATS)
      .map(
        ([key, f]) =>
          `- ${key} (${f.minOptions}–${f.maxOptions} options): ${f.describe}`,
      )
      .join('\n');
    return [
      `Card rules: text at most 200 characters, option labels at most 80, every option with a one-line consequence. Formats:\n${formats}`,
      INSIGHT_RULES,
    ].join('\n\n');
  }

  /**
   * What recent cards already taught, so each new card teaches something new (chunk 19). Only
   * context: if it can't be read, the pass goes on without it rather than hold up the answers.
   */
  private async taughtBlock(): Promise<string> {
    let insights: Array<{ kind: string; takeaway: string }> = [];
    try {
      insights = await this.feed.recentInsights();
    } catch (error) {
      this.logger.warn(
        `[STRATEGY_AGENT] recent insights unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return `<taught>\n${
      insights.map((i) => `- (${i.kind}) ${i.takeaway}`).join('\n') ||
      '(nothing yet)'
    }\n</taught>`;
  }

  private async writerInput(
    snapshot: StrategyModelSnapshot,
    comments: Array<{ id: string; sectionKey: string; body: string }>,
    discovery: boolean,
  ): Promise<string> {
    const [answers, issues, edits] = await Promise.all([
      this.feed.recentAnswers(STRATEGY_RUNTIME.RECENT_ANSWERS_IN_CONTEXT),
      this.issues.open(),
      this.edits.recentEdits(10),
    ]);
    return [
      `<model>\n${renderModelForPrompt(snapshot)}\n</model>`,
      `<answers>\n${answers.map((a) => this.answerLine(a)).join('\n') || '(none yet)'}\n</answers>`,
      `<edits>\n${
        [
          ...edits.map(
            (e) =>
              `- [${e.id}] ${OWNER_DID[e.kind] ?? 'owner edited'} ${e.sectionKey}: ${fenceScrub(e.body)}`,
          ),
          ...comments.map(
            (c) =>
              `- [${c.id}] owner comment on ${c.sectionKey}: ${fenceScrub(c.body)}`,
          ),
        ].join('\n') || '(none)'
      }\n</edits>`,
      `<issues>\n${issues.map((i) => `- [${i.id}] (${i.severity}, ${i.criterion}) ${i.summary}`).join('\n') || '(none)'}\n</issues>`,
      `<evidence>\n${await this.evidenceBlock(40)}\n</evidence>`,
      discovery
        ? 'This is the first draft. The owner has not answered anything yet: write what the evidence supports as hypotheses, mark everything else unknown, and keep it short.'
        : 'Revise the model where the answers, edits, comments, issues or evidence call for it.',
    ].join('\n\n');
  }

  private async evidenceBlock(limit: number): Promise<string> {
    const rows: StrategyEvidence[] = await this.evidence.recent(limit);
    return (
      rows
        .map(
          (e) =>
            `- [${e.id}] (${e.sourceType}, ${Number(e.confidence).toFixed(2)}) ${e.claim}`,
        )
        .join('\n') || '(none yet)'
    );
  }

  private async deepBrief(snapshot: StrategyModelSnapshot): Promise<string[]> {
    const unknowns = snapshot.sections
      .flatMap((s) => s.elements.map((e) => ({ s, e })))
      .filter(
        ({ e }) =>
          e.status === StrategyElementStatus.UNKNOWN ||
          (e.status === StrategyElementStatus.HYPOTHESIS && e.confidence < 0.5),
      )
      .slice(0, 5)
      .map(
        ({ s, e }) =>
          `For "${s.title}": what evidence bears on this? ${e.statement}`,
      );
    const empty = snapshot.sections
      .filter((s) => !s.elements.length)
      .slice(0, 3)
      .map((s) => `What do Ally's own sources say about: ${s.purpose}`);
    const stale = (await this.evidence.stale(new Date(), 3)).map(
      (e) => `Is this still true? ${e.claim}`,
    );
    return [...unknowns, ...empty, ...stale].slice(0, 8);
  }

  private async webEvidenceIsOld(): Promise<boolean> {
    const recent = await this.evidence.recent(200);
    const web = recent.find((e) => e.sourceType === 'web');
    return !web || (isoDays(web.observedAt) ?? 999) > 30;
  }

  private async lastScore(): Promise<number | null> {
    const latest = await this.documents.latest();
    return latest?.score === null || latest?.score === undefined
      ? null
      : Number(latest.score);
  }

  private async knownIds(snapshot: StrategyModelSnapshot) {
    const evidence = await this.evidence.recent(200);
    return {
      sectionKeys: new Set(snapshot.sections.map((s) => s.key)),
      evidenceIds: new Set(evidence.map((e) => e.id)),
    };
  }

  /** Follow-up drafts to the bench (shared with the gateway's `add_followups`). */
  private async benchDrafts(
    raw: unknown,
    fallbackOrigin: StrategyQuestionOrigin,
    runId: string,
  ): Promise<void> {
    await benchDrafts(
      { model: this.model, evidence: this.evidence, feed: this.feed },
      raw,
      fallbackOrigin,
      runId,
    );
  }

  /** Topic → days since the owner last skipped a card on it (the ranker's cool-down). */
  private async skippedTopics(): Promise<Map<string, number>> {
    const since = new Date(
      Date.now() - STRATEGY_FEED.SKIP_COOLDOWN_DAYS * 86_400_000,
    );
    const skipped = await this.questions.find({
      where: {
        status: StrategyQuestionStatus.SKIPPED,
        closedAt: MoreThan(since),
      },
      select: ['topic', 'closedAt'],
      take: 200,
    });
    const map = new Map<string, number>();
    for (const q of skipped) {
      const days = isoDays(q.closedAt) ?? 0;
      const prev = map.get(q.topic);
      if (prev === undefined || days < prev) map.set(q.topic, days);
    }
    return map;
  }

  private async lessonWeights(): Promise<Map<string, number>> {
    const rows = await this.memory.find({
      where: { status: StrategyMemoryStatus.ACTIVE },
      take: 200,
    });
    const map = new Map<string, number>();
    for (const r of rows) {
      if (r.scopeValue) map.set(`${r.scope}:${r.scopeValue}`, Number(r.weight));
    }
    return map;
  }
}
