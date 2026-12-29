import {
  BET_RESULT_STORE,
  type BetResultStorePort,
} from '../outcomes/bet-result.store';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';
import {
  betSentence,
  checkSentence,
  type OnePage,
} from '../shelf/one-page.rules';
import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import type { StrategyStatement } from '../interview/interview.rules';
import {
  STRATEGY_LINK,
  type StrategyLinkPort,
} from '../interview/strategy-link.service';
import {
  documentFileName,
  leaderDecider,
  mayUpdateRoadmap,
  prdSectionLabel,
} from '../opportunities/opportunities.rules';
import {
  OPPORTUNITY_STORE,
  type OpportunityStorePort,
} from '../opportunities/opportunities.store';
import { PIECE_STORE, type PieceStorePort } from '../pieces/pieces.store';
import {
  PRD_DOC_HEADINGS,
  PRD_ALL_SECTIONS,
  PRD_EDIT_LIMITS,
  PRD_WRITE_FAILED,
  PRD_WRITER_LIMITS,
  PRD_BUILD_INPUT_SECTIONS,
  PRD_BUILD_PLAN_LIMITS,
  PRD_BUILD_SECTIONS,
  PRD_DOC_SECTIONS_V2,
  type PrdDocSectionKey,
  type PrdTrigger,
} from './prd-document.constants';
import {
  basisOf,
  changedSince,
  draftBasisOf,
  draftHasMaterial,
  isDraftPhase,
  docSectionsOf,
  factLines,
  guardEdits,
  labelFor,
  needsEvidenceOf,
  mergeContent,
  withAgentOpen,
  prdDocumentMarkdown,
  readBuildPlan,
  readWriterOutput,
  sectionMarkdown,
  sectionSources,
  sectionStates,
  sectionsToWrite,
  standingEdits,
  triggerLabel,
  withEdit,
  withReview,
  writerInput,
  type DocAnswer,
  type DocCriterion,
  type DocEvidence,
  type DocPiece,
  type PrdDocBody,
  type PrdDocContent,
  type PrdHubProposal,
} from './prd-document.rules';
import { HUB_AGENT_CHECK } from '../generator/case-evidence.rules';
import {
  acceptedDraftFacts,
  FULL_PRD_SECTIONS,
  type AcceptedDraft,
} from './accepted-draft.rules';
import type { PrdDocumentHook } from './prd-document.hook';
import {
  PRD_DOCUMENT_STORE,
  type PrdDocumentStorePort,
  type PrdVersionRow,
} from './prd-document.store';
import { PRD_WRITER, worstCaseCost, type PrdWriterPort } from './prd-writer';

interface IdeaFacts {
  ideaId: string;
  title: string;
  ownerUserId: number;
  /** Hub-fixes 12-10: the owner's name, for "<Name>'s words" chips. */
  ownerName: string | null;
  pieces: DocPiece[];
  criteria: DocCriterion[];
  evidence: DocEvidence[];
  /** 12-15 (HP11): a draft is written only while the idea is In interview with no Opportunity. */
  ideaState: string;
  hasOpportunity: boolean;
}

const NOT_FOUND = "We couldn't find that PRD.";
const STALE =
  'The PRD changed while you were editing. Copy your text, refresh, and edit the latest version.';

/**
 * The PRD as a written document (chunk 10p). When a needed piece locks, or locks again after a
 * reopen, a writer pass composes the sections that piece settles, plus the Summary, from the
 * locked pieces' met evidence and the idea's answers. An Opportunity with no written version yet
 * is written on its first open. Gemini only, capped per pass and per idea a day, and only for
 * ideas whose owner holds PRODUCT_HUB. Code checks every number and stores one version a pass.
 */
@Injectable()
export class PrdDocumentService implements PrdDocumentHook {
  private readonly logger = LoggerService.getInstance(PrdDocumentService.name);

  constructor(
    @Inject(PRD_DOCUMENT_STORE) private readonly store: PrdDocumentStorePort,
    @Inject(PIECE_STORE) private readonly pieces: PieceStorePort,
    @Inject(OPPORTUNITY_STORE)
    private readonly opportunities: OpportunityStorePort,
    @Inject(PRD_WRITER) private readonly writer: PrdWriterPort,
    private readonly toggles: FeatureToggleService,
    @Optional()
    @Inject(STRATEGY_LINK)
    private readonly strategy?: StrategyLinkPort,
    /** 12-30: the bet a PRD stands on, and who decides on it (absent in older specs). */
    @Optional()
    @Inject(BET_RESULT_STORE)
    private readonly bets?: Pick<BetResultStorePort, 'bets'>,
    @Optional()
    @Inject(OWNER_DECISION_STORE)
    private readonly deciders?: Pick<OwnerDecisionStorePort, 'ownerIds'>,
  ) {}

  /** In flight, so a test (or shutdown) can wait for them. */
  readonly running = new Set<Promise<void>>();

  // ── After a piece write ──────────────────────────────────────────────────────

  afterPieceWrite(ideaId: string): void {
    void this.ensure(ideaId, { auto: true }).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_PRD_WRITER] check failed idea=${ideaId}: ${(e as Error)?.message}`,
      ),
    );
  }

  /**
   * A person corrected an earlier answer (12-10). The locks didn't change, so nothing else would
   * write again: the writer reads the corrected words now, and later corrections win. Only once
   * a version exists; before that, the first lock writes from the corrected words anyway.
   */
  afterCorrection(ideaId: string, userId: number): void {
    void (async () => {
      const passes = await this.store.passes(ideaId);
      if (!passes.some((p) => p.status === 'written')) return;
      await this.ensure(ideaId, { corrected: true, userId });
    })().catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_PRD_WRITER] correction check failed idea=${ideaId}: ${(e as Error)?.message}`,
      ),
    );
  }

  /**
   * Starts a pass when a needed piece locked (or locked again) since the last version, or when
   * there is none yet. Returns whether one is writing now. A pass that failed for the same locks
   * isn't retried by itself: Retry does that.
   */
  async ensure(
    ideaId: string,
    opts: {
      auto?: boolean;
      force?: boolean;
      userId?: number | null;
      firstOpen?: boolean;
      corrected?: boolean;
    },
  ): Promise<boolean> {
    const facts = await this.facts(ideaId);
    if (!facts) return false;
    if (!(await this.hasHub(facts.ownerUserId))) return false;
    const passes = await this.store.passes(ideaId);
    const latest = passes.find((p) => p.status === 'written') ?? null;
    if (this.writingNow(passes)) return true;
    if (
      !facts.hasOpportunity &&
      facts.ideaState === 'in_interview' &&
      isDraftPhase(facts.pieces)
    )
      return this.ensureDraft(facts, passes, latest, opts);
    // 12-24: an accepted Hub agent draft is written in full, whether or not its case locked, and
    // again when an answer changes it.
    const accepted =
      facts.hasOpportunity && this.store.acceptedDraft
        ? await this.store.acceptedDraft(ideaId)
        : null;
    if (accepted)
      return this.ensureDraft(facts, passes, latest, opts, accepted);
    const basis = basisOf(facts.pieces);
    if (!Object.keys(basis).length) return false;
    const changed = changedSince(facts.pieces, latest?.basis ?? null);
    const forced = !!opts.force || !!opts.corrected;
    if (!changed.length && !forced) return false;
    const last = passes[0];
    if (!forced && last?.status === 'failed' && sameBasis(last.basis, basis)) {
      return false;
    }
    if (
      (await this.store.passesToday(ideaId)) >=
      PRD_WRITER_LIMITS.MAX_PASSES_PER_DAY
    ) {
      this.logger.warn(`[PRODUCT_HUB_PRD_WRITER] daily cap idea=${ideaId}`);
      return false;
    }
    const trigger: PrdTrigger = opts.corrected
      ? 'corrected'
      : opts.force
        ? 'retry'
        : !latest && opts.firstOpen
          ? 'first_open'
          : changed.some((c) => c.kind === 'relocked')
            ? 'relocked'
            : 'locked';
    const id = await this.store.start({
      ideaId,
      trigger,
      triggerPieces: changed.map((c) => c.piece.pieceKey),
      basis,
      startedByUserId: opts.userId ?? null,
    });
    if (!id) return true;
    const run = this.run(
      id,
      facts,
      latest,
      changed.map((c) => c.piece),
      trigger,
    )
      .catch(async (e) => {
        this.logger.warn(
          `[PRODUCT_HUB_PRD_WRITER] failed idea=${ideaId} pass=${id}: ${(e as Error)?.message}`,
        );
        await this.store
          .failed(id, (e as Error)?.message ?? 'failed')
          .catch(() => undefined);
      })
      .finally(() => this.running.delete(run));
    this.running.add(run);
    return true;
  }

  /**
   * 12-15 (HP11): the draft PRD while the idea is interviewed. A pass writes every section from
   * the met evidence on all needed pieces, open ones too, whenever that changed (an answer, a
   * correction, research that settled a check). One at a time: a pass that ends checks again, so
   * answers given while it wrote are not missed. The daily cap and the cost cap still hold.
   */
  private async ensureDraft(
    facts: IdeaFacts,
    passes: PrdVersionRow[],
    latest: PrdVersionRow | null,
    opts: { force?: boolean; corrected?: boolean; userId?: number | null },
    accepted: AcceptedDraft | null = null,
  ): Promise<boolean> {
    const basis = {
      ...draftBasisOf(facts.pieces, facts.evidence),
      ...(accepted ? { accepted_draft: accepted.id } : {}),
    };
    if (!draftHasMaterial(basis)) return false;
    const forced = !!opts.force || !!opts.corrected;
    if (!forced && latest && sameBasis(latest.basis, basis)) return false;
    const last = passes[0];
    if (!forced && last?.status === 'failed' && sameBasis(last.basis, basis))
      return false;
    if (
      (await this.store.passesToday(facts.ideaId)) >=
      PRD_WRITER_LIMITS.MAX_PASSES_PER_DAY
    ) {
      this.logger.warn(
        `[PRODUCT_HUB_PRD_WRITER] daily cap idea=${facts.ideaId}`,
      );
      return false;
    }
    const trigger: PrdTrigger = opts.corrected
      ? 'corrected'
      : opts.force
        ? 'retry'
        : 'locked';
    const id = await this.store.start({
      ideaId: facts.ideaId,
      trigger,
      triggerPieces: [],
      basis,
      startedByUserId: opts.userId ?? null,
    });
    if (!id) return true;
    const run = this.run(id, facts, latest, [], trigger, true, accepted)
      .catch(async (e) => {
        this.logger.warn(
          `[PRODUCT_HUB_PRD_WRITER] draft failed idea=${facts.ideaId} pass=${id}: ${(e as Error)?.message}`,
        );
        await this.store
          .failed(id, (e as Error)?.message ?? 'failed')
          .catch(() => undefined);
      })
      .finally(() => {
        this.running.delete(run);
        // Answers given while this pass wrote: write again from them.
        this.afterPieceWrite(facts.ideaId);
      });
    this.running.add(run);
    return true;
  }

  /** One pass: build the input, call the writer (one retry within the cap), check, store. */
  private async run(
    id: string,
    facts: IdeaFacts,
    previous: PrdVersionRow | null,
    changed: DocPiece[],
    trigger: PrdTrigger,
    draft = false,
    accepted: AcceptedDraft | null = null,
  ): Promise<void> {
    const locked = facts.pieces.filter(
      (p) =>
        p.needed === true &&
        (draft || p.state === 'locked') &&
        (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
    );
    const first =
      draft ||
      !previous?.body ||
      trigger === 'retry' ||
      trigger === 'first_open' ||
      trigger === 'corrected';
    const write = accepted
      ? FULL_PRD_SECTIONS
      : sectionsToWrite(changed, first, locked);
    const own = accepted ? acceptedDraftFacts(accepted) : null;
    const [answers, statements, research] = await Promise.all([
      this.opportunities.answers(facts.ideaId) as Promise<DocAnswer[]>,
      this.statements(),
      // Chunk 10t: What already exists and Assumptions read the idea's research. A failed read
      // writes the rest without it.
      this.store.research
        ? this.store.research(facts.ideaId).catch(() => null)
        : Promise.resolve(null),
    ]);
    const input = writerInput({
      title: facts.title,
      pieces: facts.pieces,
      criteria: facts.criteria,
      // The draft's answers and signals come from the draft itself, with their real sources.
      evidence: own
        ? facts.evidence.filter((e) => e.recordedByCheck !== HUB_AGENT_CHECK)
        : facts.evidence,
      accepted: own,
      answers,
      statements,
      write,
      owner: { userId: facts.ownerUserId, name: facts.ownerName },
      research,
      includeOpen: draft,
    });
    const usage = {
      model: null as string | null,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    };
    const model = await this.writer.model();
    usage.model = model;
    const promptChars = factLines(input).length + 4000;
    let best: ReturnType<typeof readWriterOutput> | null = null;
    let feedback: string | undefined;
    for (let call = 0; call < PRD_WRITER_LIMITS.MAX_CALLS; call++) {
      if (
        usage.costUsd + worstCaseCost(model, promptChars) >
        PRD_WRITER_LIMITS.CAP_USD
      )
        break;
      const answer = await this.writer.write({
        sections: write.join(', '),
        title: input.title,
        facts: factLines(input),
        bet:
          input.betStatement ??
          (accepted ? 'None is named. Never mention a strategy bet.' : ''),
        feedback,
        ideaId: facts.ideaId,
      });
      usage.calls += 1;
      usage.model = answer.model;
      usage.inputTokens += answer.inputTokens;
      usage.outputTokens += answer.outputTokens;
      usage.costUsd += answer.costUsd;
      const out = readWriterOutput(answer.text, input);
      if (!best || out.problems.length < best.problems.length) best = out;
      if (!out.problems.length) break;
      feedback = out.problems
        .slice(0, 20)
        .map((p) => `- ${p}`)
        .join('\n');
    }
    if (!best) {
      await this.store.failed(
        id,
        'Over the cost cap before the first call.',
        usage,
      );
      return;
    }
    if (best.problems.includes('the answer was not JSON')) {
      await this.store.failed(id, 'The writer did not answer in JSON.', usage);
      return;
    }
    const decision = input.decision
      ? { ...input.decision, bet: best.betShortName ?? input.decision.bet }
      : null;
    // The latest version now, not when the pass started: someone may have edited a section
    // while it wrote, and a person's edit wins.
    const base =
      (await this.store.passes(facts.ideaId)).find(
        (p) => p.status === 'written',
      ) ?? previous;
    // 12-15: the build half (requirements when the writer wrote none, settings and toggles,
    // what it depends on, alternatives dropped, reach), drafted from what is written now.
    const layout2 = best.layout === 2 || base?.body?.layout === 2;
    const plan = layout2
      ? await this.buildPlan({
          facts,
          input,
          base,
          written: mergeContent(
            base?.body?.content ?? null,
            best.content,
            write,
            decision,
          ),
          writerWrote: best.content,
          write,
          first,
          model,
          usage,
        })
      : null;
    const writeAll = [
      ...write,
      ...(plan?.wrote ?? []).filter((k) => !write.includes(k)),
    ];
    const written: PrdDocContent = {
      ...best.content,
      ...(plan?.content ?? {}),
    };
    const merged = withAgentOpen(
      mergeContent(base?.body?.content ?? null, written, writeAll, decision),
      facts.evidence,
      input.sources,
    );
    const guarded = guardEdits(
      base?.body ?? null,
      merged,
      written,
      writeAll,
      new Date().toISOString(),
    );
    // What the writer joined from facts this pass is the writer's again; what the planner
    // drafted is proposed.
    const proposed = [
      ...new Set([
        ...(base?.body?.proposed ?? []).filter((k) => !write.includes(k)),
        ...(plan?.wrote ?? []),
      ]),
    ];
    const needsEvidence = [
      ...new Set([
        ...(base?.body?.needsEvidence ?? []).filter(
          (k) => !writeAll.includes(k),
        ),
        ...(own?.needsEvidence ?? []),
      ]),
    ];
    const body: PrdDocBody = {
      ...guarded,
      sources: { ...(base?.body?.sources ?? {}), ...input.sources },
      evidenceToGather: input.evidenceToGather,
      checks: input.checks,
      pieces: input.pieces,
      // Chunk 10t: once the new writer answer wrote a version, the PRD reads in the new layout.
      ...(layout2 ? { layout: 2 as const } : {}),
      ...(proposed.length ? { proposed } : {}),
      ...(needsEvidence.length ? { needsEvidence } : {}),
    };
    const needed = facts.pieces.filter(
      (p) =>
        p.needed === true &&
        (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
    );
    const label = accepted
      ? previous?.basis?.accepted_draft
        ? 'Written again from new answers'
        : 'Full text from the approved PRD'
      : draft
        ? 'PRD from research and answers'
        : trigger === 'corrected'
          ? 'an answer corrected'
          : triggerLabel({
              trigger,
              pieceLabels: (changed.length ? changed : locked).map((p) =>
                prdSectionLabel(p.pieceAgent, p.pieceName),
              ),
              allLocked:
                needed.length > 0 && needed.every((p) => p.state === 'locked'),
            });
    const version = await this.store.written(id, {
      label,
      sectionsWritten: writeAll,
      body,
      dropped: [...best.problems, ...(plan?.problems ?? [])],
      ...usage,
    });
    this.logger.info(
      `[PRODUCT_HUB_PRD_WRITER] written idea=${facts.ideaId} version=${version} trigger=${trigger} calls=${usage.calls} cost=${usage.costUsd.toFixed(4)} dropped=${best.problems.length}`,
    );
  }

  /**
   * 12-15: one build-planner call after the writer, on a first pass or when a section it builds
   * on was written. Never fails the pass: a failure, a refusal over the cap or an answer with
   * nothing to keep leaves the PRD as the writer wrote it.
   */
  private async buildPlan(a: {
    facts: IdeaFacts;
    input: ReturnType<typeof writerInput>;
    base: PrdVersionRow | null;
    written: PrdDocContent;
    writerWrote: PrdDocContent;
    write: PrdDocSectionKey[];
    first: boolean;
    model: string;
    usage: {
      calls: number;
      inputTokens: number;
      outputTokens: number;
      costUsd: number;
    };
  }): Promise<ReturnType<typeof readBuildPlan> | null> {
    if (!this.writer.plan) return null;
    if (!a.first && !a.write.some((k) => PRD_BUILD_INPUT_SECTIONS.includes(k)))
      return null;
    const plannedBefore = (a.base?.body?.proposed ?? []).includes(
      'requirements',
    );
    const withRequirements =
      !a.writerWrote.requirements?.length &&
      (!a.written.requirements?.length || plannedBefore);
    const draft: PrdDocBody = {
      content: a.written,
      sources: {},
      evidenceToGather: [],
      checks: 0,
      pieces: 0,
      edits: standingEdits(a.base?.body?.edits, a.written),
    };
    const prd = PRD_DOC_SECTIONS_V2.filter(
      (k) => !PRD_BUILD_SECTIONS.includes(k) || k === 'requirements',
    )
      .map((k) => {
        const md = sectionMarkdown(draft, k, null);
        return md ? `## ${PRD_DOC_HEADINGS[k]}\n${md}` : '';
      })
      .filter(Boolean)
      .join('\n\n')
      .slice(0, PRD_BUILD_PLAN_LIMITS.MAX_PRD_CHARS);
    const facts = factLines(a.input);
    if (
      worstCaseCost(a.model, prd.length + facts.length + 3000) >
      PRD_BUILD_PLAN_LIMITS.CAP_USD
    )
      return null;
    try {
      const answer = await this.writer.plan({
        title: a.input.title,
        prd: prd || '(nothing written yet)',
        facts,
        ideaId: a.facts.ideaId,
      });
      a.usage.calls += 1;
      a.usage.inputTokens += answer.inputTokens;
      a.usage.outputTokens += answer.outputTokens;
      a.usage.costUsd += answer.costUsd;
      return readBuildPlan(answer.text, a.input, withRequirements);
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_PRD_WRITER] build plan failed idea=${a.facts.ideaId}: ${(e as Error)?.message ?? e}`,
      );
      return null;
    }
  }

  // ── Reads ────────────────────────────────────────────────────────────────────

  /**
   * The PRD document of an Opportunity: the version asked for (or the latest), the Version
   * menu, each section's empty state, and whether a pass is writing or failed. With no version
   * yet, the first open starts writing one.
   */
  async read(userId: number, code: string, versionAsked?: number | null) {
    await this.assertHub(userId);
    const opp = await this.byCode(code);
    const facts = await this.facts(opp.ideaId, opp.title);
    if (!facts) throw new NotFoundException(NOT_FOUND);
    let passes = await this.store.passes(opp.ideaId);
    // A stale document (a piece locked since) or none at all: write it now.
    if (
      await this.ensure(opp.ideaId, { firstOpen: true, userId }).catch(
        () => false,
      )
    ) {
      passes = await this.store.passes(opp.ideaId);
    }
    return this.view(
      userId,
      opp.code,
      facts,
      passes,
      versionAsked ?? null,
      await this.mayEdit(userId, opp),
    );
  }

  /**
   * 12-15 (HP11): an idea's PRD before it is an Opportunity (the draft), read by its creator or a
   * product owner deciding it. The caller checks who may read; nothing here does. Writes a draft
   * now when one is due.
   */
  async readIdea(
    userId: number,
    ideaId: string,
    versionAsked: number | null,
    canEdit: boolean,
  ) {
    await this.assertHub(userId);
    const facts = await this.facts(ideaId);
    if (!facts) throw new NotFoundException(NOT_FOUND);
    let passes = await this.store.passes(ideaId);
    if (await this.ensure(ideaId, { auto: true, userId }).catch(() => false)) {
      passes = await this.store.passes(ideaId);
    }
    return this.view(userId, '', facts, passes, versionAsked, canEdit);
  }

  /** 12-15 (HP11): the draft's title and each written section's Markdown, for a change in words. */
  async ideaSections(ideaId: string) {
    const facts = await this.facts(ideaId);
    if (!facts) return null;
    const passes = await this.store.passes(ideaId);
    const latest =
      passes.find(
        (p) => p.status === 'written' && p.version != null && p.body,
      ) ?? null;
    const writing = this.writingNow(passes);
    if (!latest)
      return { title: facts.title, version: null, writing, sections: [] };
    const owner = { userId: facts.ownerUserId, name: facts.ownerName };
    return {
      title: facts.title,
      version: latest.version!,
      /** A newer version is being written. */
      writing,
      sections: docSectionsOf(latest.body)
        .map((k) => ({
          key: k,
          heading: PRD_DOC_HEADINGS[k],
          markdown: sectionMarkdown(latest.body!, k, null, owner),
        }))
        .filter((x) => x.markdown.trim()),
    };
  }

  /**
   * 12-15 (HP11): a change asked for in words on the draft, made at once as a person's edit (the
   * one asking may edit it: the creator, or a product owner deciding it). Returns the new
   * version, or null when the draft moved on since `baseVersion`.
   */
  async editIdeaFromChat(input: {
    ideaId: string;
    userId: number;
    key: string;
    markdown: string;
    baseVersion: number;
    summary: string | null;
    /** Where it came from, when it isn't the chat. */
    label?: string;
  }): Promise<number | null> {
    if (!(PRD_ALL_SECTIONS as readonly string[]).includes(input.key))
      return null;
    const section = input.key as PrdDocSectionKey;
    const latest = (await this.store.passes(input.ideaId)).find(
      (p) => p.status === 'written' && p.version != null && p.body,
    );
    if (!latest || latest.version !== input.baseVersion) return null;
    const name =
      (await this.opportunities.names([input.userId])).get(input.userId) ??
      null;
    const body = withEdit(latest.body!, section, {
      markdown: input.markdown.slice(0, PRD_EDIT_LIMITS.MAX_MARKDOWN),
      userId: input.userId,
      name,
      at: new Date().toISOString(),
    });
    try {
      await this.addPerson(input.ideaId, latest, body, input.userId, {
        trigger: 'edited',
        label:
          input.label ?? `${PRD_DOC_HEADINGS[section]} edited from the chat`,
        section,
        summary: input.summary,
      });
    } catch {
      return null;
    }
    return latest.version! + 1;
  }

  /**
   * 12-30: an approved change of the bet, in the PRD's own words: the old bet and check give way to
   * the new ones, and the rest of the section stays. Never throws: the decision stands without it.
   */
  async betChanged(
    ideaId: string,
    userId: number,
    before: OnePage,
    page: OnePage,
  ): Promise<void> {
    try {
      // A version saved in between is kept: this one is made again on top of it.
      for (let tries = 0; tries < 3; tries++) {
        const doc = await this.ideaSections(ideaId);
        if (!doc?.version) return;
        const now =
          doc.sections.find((x) => x.key === 'success')?.markdown ?? '';
        const rest = [betSentence(before), checkSentence(before)]
          .reduce((text, old) => text.replace(old, ''), now)
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        const saved = await this.editIdeaFromChat({
          ideaId,
          userId,
          key: 'success',
          markdown: [betSentence(page), checkSentence(page), rest]
            .filter(Boolean)
            .join('\n\n'),
          baseVersion: doc.version,
          summary: null,
          label: 'The bet changed',
        });
        if (saved) return;
      }
      this.logger.warn(
        `[PRODUCT_HUB_PRD_WRITER] bet not written into the PRD idea=${ideaId}`,
      );
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_PRD_WRITER] bet not written into the PRD idea=${ideaId}: ${(e as Error)?.message}`,
      );
    }
  }

  /** "How we'll know it worked" holds the approved bet, so only the product owner rewrites it. */
  private async keepsBet(
    userId: number,
    opportunityId: string,
    section: PrdDocSectionKey,
  ) {
    if (section !== 'success' || !this.bets || !this.deciders) return;
    if (!(await this.bets.bets(opportunityId)).length) return;
    if ((await this.deciders.ownerIds()).includes(userId)) return;
    throw new ForbiddenException(
      'This part holds the approved bet. Use “Change the bet” and the product owner decides.',
    );
  }

  /** "Retry" after a failed pass. */
  async retry(userId: number, code: string) {
    await this.assertHub(userId);
    const opp = await this.byCode(code);
    await this.ensure(opp.ideaId, { force: true, userId });
    return this.read(userId, code);
  }

  /**
   * A person edits one section (12-10): its body as Markdown, with an optional line on what
   * changed. The idea's owner, the Opportunity's leader and the product owner may. It becomes a
   * new version (author, time, summary), made from the version they were reading: a newer one
   * by now is refused, so nobody saves over what they didn't see.
   */
  async editSection(
    userId: number,
    code: string,
    key: string,
    input: { markdown?: unknown; summary?: unknown; baseVersion?: unknown },
  ) {
    const { opp, section, latest } = await this.forChange(userId, code, key);
    await this.keepsBet(userId, opp.id, section);
    const markdown =
      typeof input.markdown === 'string' ? input.markdown.trim() : '';
    if (!markdown) throw new BadRequestException('Write the section first.');
    if (markdown.length > PRD_EDIT_LIMITS.MAX_MARKDOWN)
      throw new BadRequestException(
        `Keep a section under ${PRD_EDIT_LIMITS.MAX_MARKDOWN} characters.`,
      );
    const summary =
      typeof input.summary === 'string'
        ? input.summary.trim().slice(0, PRD_EDIT_LIMITS.MAX_SUMMARY) || null
        : null;
    const baseVersion = Number(input.baseVersion);
    if (latest.version !== baseVersion) throw new ConflictException(STALE);
    const name = (await this.opportunities.names([userId])).get(userId) ?? null;
    const body = withEdit(latest.body!, section, {
      markdown,
      userId,
      name,
      at: new Date().toISOString(),
    });
    await this.addPerson(opp.ideaId, latest, body, userId, {
      trigger: 'edited',
      label: `${PRD_DOC_HEADINGS[section]} edited`,
      section,
      summary,
    });
    return this.read(userId, code);
  }

  /**
   * The Hub has new material for a section a person edited: take the Hub's text (the section
   * follows the interview again) or keep theirs. Either way a new version records the choice.
   */
  async reviewSection(
    userId: number,
    code: string,
    key: string,
    input: { choice?: unknown; baseVersion?: unknown },
  ) {
    const { opp, section, latest } = await this.forChange(userId, code, key);
    const choice =
      input.choice === 'hub' ? 'hub' : input.choice === 'mine' ? 'mine' : null;
    if (!choice) throw new BadRequestException('Choose which text to keep.');
    if (choice === 'hub') await this.keepsBet(userId, opp.id, section);
    if (latest.version !== Number(input.baseVersion))
      throw new ConflictException(STALE);
    const body = withReview(latest.body!, section, choice);
    if (!body)
      throw new ConflictException(
        'There is nothing new from the Hub for that section. Refresh to see the latest.',
      );
    const heading = PRD_DOC_HEADINGS[section];
    const fromChat = latest.body!.proposals?.[section]?.from === 'chat';
    await this.addPerson(opp.ideaId, latest, body, userId, {
      trigger: 'reviewed',
      label: fromChat
        ? choice === 'hub'
          ? `${heading} edited from the chat`
          : `${heading}: suggested edit not taken`
        : choice === 'hub'
          ? `${heading}: the Hub's new text taken`
          : `${heading}: edit kept`,
      section,
      summary: null,
    });
    return this.read(userId, code);
  }

  /**
   * Revamp R9: what the Opportunity chat needs: may this person change the PRD, its latest
   * version, and each section's heading and Markdown (what Edit would open).
   */
  async forChat(userId: number, code: string) {
    await this.assertHub(userId);
    const opp = await this.byCode(code);
    const mayEdit = await this.mayEdit(userId, opp);
    const view = await this.read(userId, code).catch(() => null);
    const latest = view?.version ?? null;
    return {
      ideaId: opp.ideaId,
      code: opp.code,
      title: opp.title,
      mayEdit,
      version: latest?.version ?? null,
      content: (latest?.content ?? null) as Record<string, unknown> | null,
      proposals: (latest?.proposals ?? {}) as Record<
        string,
        { turnId?: string | null }
      >,
      edits: (latest?.edits ?? {}) as Record<string, { markdown: string }>,
      sections: latest
        ? (view!.sections ?? [])
            .map((s: { key: string; heading: string }) => ({
              key: s.key,
              heading: s.heading,
              markdown:
                (latest.sectionMarkdown as Record<string, string>)[s.key] ?? '',
            }))
            .filter((s: { markdown: string }) => s.markdown.trim())
        : [],
    };
  }

  /**
   * Revamp R9: the Hub's edit suggested in the chat, set aside on the latest version as the
   * section's proposal (nothing in the PRD changes until someone who may edit takes it). False when
   * the PRD moved on meanwhile.
   */
  async suggestFromChat(input: {
    ideaId: string;
    version: number;
    key: PrdDocSectionKey;
    markdown: string;
    note: string | null;
    by: { userId: number; name: string | null };
    turnId: string;
    currentContent: unknown;
  }): Promise<boolean> {
    if (!this.store.propose) return false;
    const proposal: PrdHubProposal = {
      content: input.currentContent,
      sources: [],
      at: new Date().toISOString(),
      markdown: input.markdown.slice(0, PRD_EDIT_LIMITS.MAX_MARKDOWN),
      from: 'chat',
      by: input.by,
      turnId: input.turnId,
      note: input.note,
    };
    return this.store.propose(input.ideaId, input.version, input.key, proposal);
  }

  /** The Markdown Copy for Claude Code and Download use, for one version. */
  async markdown(userId: number, code: string, versionAsked?: number | null) {
    const view = await this.read(userId, code, versionAsked);
    return { fileName: view.fileName, markdown: view.markdown };
  }

  /** Who may edit an Opportunity's PRD: whoever may change it on the Roadmap, and the product owner. */
  private async mayEdit(
    userId: number,
    opp: { ownerUserId: number; leaderUserId?: number | null },
  ): Promise<boolean> {
    if (userId === opp.leaderUserId) return true;
    const settings = await this.opportunities
      .leaderSettings()
      .catch(() => null);
    if (!settings) return userId === opp.ownerUserId;
    const decider = leaderDecider(settings.jobs, {
      ideaOwnerId: opp.ownerUserId,
      leaderUserId: opp.leaderUserId,
    });
    return (
      mayUpdateRoadmap(userId, decider, opp.leaderUserId) ||
      settings.productOwnerUserId === userId
    );
  }

  private async forChange(userId: number, code: string, key: string) {
    await this.assertHub(userId);
    const opp = await this.byCode(code);
    if (!(await this.mayEdit(userId, opp)))
      throw new ForbiddenException(
        'Only its leader, or someone who updates the Roadmap, can edit the PRD.',
      );
    if (!(PRD_ALL_SECTIONS as readonly string[]).includes(key))
      throw new BadRequestException('That section is not in the PRD.');
    const latest = (await this.store.passes(opp.ideaId)).find(
      (p) => p.status === 'written' && p.version != null && p.body,
    );
    if (!latest)
      throw new ConflictException(
        'The PRD has no version to edit yet. Wait for it to be written.',
      );
    // Chunk 10t: only a section the latest version shows (an older version has no new sections).
    const section = (docSectionsOf(latest.body) as readonly string[]).includes(
      key,
    )
      ? (key as PrdDocSectionKey)
      : null;
    if (!section)
      throw new BadRequestException('That section is not in the PRD.');
    return { opp, section, latest };
  }

  private async addPerson(
    ideaId: string,
    latest: PrdVersionRow,
    body: PrdDocBody,
    userId: number,
    v: {
      trigger: 'edited' | 'reviewed';
      label: string;
      section: PrdDocSectionKey;
      summary: string | null;
    },
  ) {
    const version = await this.store.addPersonVersion({
      ideaId,
      trigger: v.trigger,
      baseVersion: latest.version!,
      label: v.label,
      basis: latest.basis,
      sectionsWritten: [v.section],
      body,
      authorUserId: userId,
      changeSummary: v.summary,
    });
    if (version == null) throw new ConflictException(STALE);
    this.logger.info(
      `[PRODUCT_HUB_PRD_WRITER] ${v.trigger} idea=${ideaId} version=${version} section=${v.section} by=${userId}`,
    );
  }

  private view(
    userId: number,
    code: string,
    facts: IdeaFacts,
    passes: PrdVersionRow[],
    versionAsked: number | null,
    canEdit = false,
  ) {
    const written = passes.filter(
      (p) => p.status === 'written' && p.version != null,
    );
    const latest = written[0] ?? null;
    const shown =
      (versionAsked != null &&
        written.find((p) => p.version === versionAsked)) ||
      latest;
    const writing = this.writingNow(passes);
    const owner = { userId: facts.ownerUserId, name: facts.ownerName };
    const lastFailed =
      !writing &&
      passes[0]?.status === 'failed' &&
      (!latest || passes[0].createdAt > latest.createdAt)
        ? passes[0]
        : null;
    // The PRD's pieces: the interviewed ones it needs (an engineering doc is not part of it).
    const needed = facts.pieces
      .filter(
        (p) =>
          p.needed === true &&
          (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
      )
      .sort((a, b) => a.piecePosition - b.piecePosition);
    const open = needed.filter((p) => p.state !== 'locked');
    const body = shown?.body ?? null;
    const sources = body
      ? Object.fromEntries(
          Object.entries(body.sources).map(([k, s]) => [
            k,
            { label: labelFor(s, userId, owner), href: s.href, kind: s.kind },
          ]),
        )
      : {};
    const states = sectionStates(facts.pieces, docSectionsOf(body));
    const status: 'ready' | 'writing' | 'failed' | 'empty' = shown
      ? 'ready'
      : writing
        ? 'writing'
        : lastFailed
          ? 'failed'
          : 'empty';
    return {
      code,
      ideaId: facts.ideaId,
      status,
      /** A newer version is being written while this one shows. */
      writing,
      failed: lastFailed
        ? { at: lastFailed.createdAt, message: PRD_WRITE_FAILED }
        : null,
      versions: written.map((p) => ({
        version: p.version!,
        writtenAt: p.writtenAt,
        label: p.label,
        /** Who wrote it: the Hub, or a person (with their one line on what changed). */
        author:
          p.author === 'person'
            ? {
                kind: 'person' as const,
                name:
                  p.authorUserId === userId ? 'You' : (p.authorName ?? null),
              }
            : { kind: 'hub' as const, name: null },
        changeSummary: p.changeSummary,
      })),
      /** The idea's owner, the leader and the product owner may edit a section. */
      canEdit,
      latest: latest?.version ?? null,
      version: shown
        ? {
            version: shown.version!,
            writtenAt: shown.writtenAt,
            label: shown.label,
            content: body!.content,
            evidenceToGather: body!.evidenceToGather,
            checks: body!.checks,
            pieces: body!.pieces,
            /** 12-15: sections the build planner drafted, shown as proposed by the Hub. */
            proposed: body!.proposed ?? [],
            /** 12-24: sections with too few people or sources behind them. */
            needsEvidence: needsEvidenceOf(body!),
            sectionSources: Object.fromEntries(
              PRD_ALL_SECTIONS.map((k) => [
                k,
                // One chip per name: several files read as one "How Ally works today".
                sectionSources(body!.content, k).filter(
                  (key, i, all) =>
                    !sources[key] ||
                    all.findIndex(
                      (o) => sources[o]?.label === sources[key].label,
                    ) === i,
                ),
              ]),
            ) as Record<PrdDocSectionKey, string[]>,
            sources,
            /** Each section's body as Markdown: what Edit opens. */
            sectionMarkdown: Object.fromEntries(
              PRD_ALL_SECTIONS.map((k) => [
                k,
                sectionMarkdown(body!, k, userId, owner),
              ]),
            ) as Record<PrdDocSectionKey, string>,
            /** Sections a person edited: their Markdown is the section; who and when. */
            edits: Object.fromEntries(
              Object.entries(body!.edits ?? {}).map(([k, e]) => [
                k,
                {
                  markdown: e!.markdown,
                  name: e!.userId === userId ? 'You' : e!.name,
                  at: e!.at,
                },
              ]),
            ),
            /** The Hub's newer text for an edited section, to review. */
            proposals: Object.fromEntries(
              Object.entries(body!.proposals ?? {}).map(([k, pr]) => [
                k,
                {
                  content: pr!.content,
                  sources: pr!.sources,
                  at: pr!.at,
                  // Revamp R9: a suggestion from the chat, its Markdown and who told the Hub.
                  ...(pr!.markdown
                    ? {
                        markdown: pr!.markdown,
                        from: pr!.from ?? 'chat',
                        by:
                          pr!.by?.userId === userId
                            ? 'You'
                            : (pr!.by?.name ?? null),
                        note: pr!.note ?? null,
                        turnId: pr!.turnId ?? null,
                      }
                    : {}),
                },
              ]),
            ),
          }
        : null,
      /** "Being updated: <piece>": needed pieces reopened while a version stands. */
      beingUpdated: latest
        ? open.map((p) => prdSectionLabel(p.pieceAgent, p.pieceName))
        : [],
      sections: states,
      pieces: needed.map((p) => ({
        pieceKey: p.pieceKey,
        label: prdSectionLabel(p.pieceAgent, p.pieceName),
        state: p.state,
        lockedAt: p.lockedAt,
      })),
      fileName: documentFileName(code, 'PRD'),
      markdown:
        shown && body
          ? prdDocumentMarkdown({
              code,
              title: facts.title,
              version: shown.version!,
              writtenAt: shown.writtenAt ?? shown.createdAt,
              body,
              viewerId: userId,
              owner,
            })
          : null,
    };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private writingNow(passes: PrdVersionRow[]): boolean {
    return passes.some(
      (p) =>
        p.status === 'writing' &&
        Date.now() - new Date(p.createdAt).getTime() <
          PRD_WRITER_LIMITS.STALE_WRITING_MS,
    );
  }

  private async facts(
    ideaId: string,
    title?: string,
  ): Promise<IdeaFacts | null> {
    return this.pieces.read(ideaId, async (tx) => {
      const idea = await tx.idea();
      if (!idea) return null;
      const pieces = await tx.pieces();
      const criteria = await tx.criteria([
        ...new Set(pieces.map((p) => p.criteriaSetId)),
      ]);
      const evidence = await tx.evidence();
      const ownerUserId = Number(idea.ownerUserId);
      // Without a way to tell (older fakes), treat it as an Opportunity: no draft, as before.
      const otx =
        typeof tx.opportunity === 'function' ? tx.opportunity() : null;
      const hasOpportunity =
        typeof otx?.find === 'function' ? !!(await otx.find()) : true;
      return {
        ideaId,
        ideaState: idea.state,
        hasOpportunity,
        title: title ?? (await tx.opportunity().ideaTitle()),
        ownerUserId,
        ownerName: await this.opportunities
          .names([ownerUserId])
          .then((n) => n.get(ownerUserId) ?? null)
          .catch(() => null),
        pieces: pieces as DocPiece[],
        criteria: criteria as DocCriterion[],
        evidence: evidence as DocEvidence[],
      };
    });
  }

  private async byCode(code: string) {
    const clean = typeof code === 'string' ? code.trim().slice(0, 20) : '';
    const facts = clean ? await this.opportunities.byCode(clean) : null;
    if (!facts) throw new NotFoundException(NOT_FOUND);
    return facts;
  }

  private async statements(): Promise<StrategyStatement[]> {
    if (!this.strategy) return [];
    return (
      (await this.strategy.statements().catch(() => null))?.statements ?? []
    );
  }

  private hasHub(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  private async assertHub(userId: number) {
    if (!(await this.hasHub(userId)))
      throw new ForbiddenException('The Product Hub is not on for you.');
  }
}

const sameBasis = (
  a: Record<string, string> | null | undefined,
  b: Record<string, string>,
) => {
  const x = a ?? {};
  const keys = new Set([...Object.keys(x), ...Object.keys(b)]);
  return [...keys].every((k) => x[k] === b[k]);
};
