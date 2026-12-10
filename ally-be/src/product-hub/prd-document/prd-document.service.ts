import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import {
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
  prdSectionLabel,
} from '../opportunities/opportunities.rules';
import {
  OPPORTUNITY_STORE,
  type OpportunityStorePort,
} from '../opportunities/opportunities.store';
import { PIECE_STORE, type PieceStorePort } from '../pieces/pieces.store';
import {
  PRD_DOC_SECTIONS,
  PRD_WRITE_FAILED,
  PRD_WRITER_LIMITS,
  type PrdDocSectionKey,
  type PrdTrigger,
} from './prd-document.constants';
import {
  basisOf,
  changedSince,
  factLines,
  labelFor,
  mergeContent,
  prdDocumentMarkdown,
  readWriterOutput,
  sectionSources,
  sectionStates,
  sectionsToWrite,
  triggerLabel,
  writerInput,
  type DocAnswer,
  type DocCriterion,
  type DocEvidence,
  type DocPiece,
  type PrdDocBody,
} from './prd-document.rules';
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
  pieces: DocPiece[];
  criteria: DocCriterion[];
  evidence: DocEvidence[];
}

const NOT_FOUND = "We couldn't find that Opportunity.";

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
    },
  ): Promise<boolean> {
    const facts = await this.facts(ideaId);
    if (!facts) return false;
    if (!(await this.hasHub(facts.ownerUserId))) return false;
    const passes = await this.store.passes(ideaId);
    const latest = passes.find((p) => p.status === 'written') ?? null;
    if (this.writingNow(passes)) return true;
    const basis = basisOf(facts.pieces);
    if (!Object.keys(basis).length) return false;
    const changed = changedSince(facts.pieces, latest?.basis ?? null);
    if (!changed.length && !opts.force) return false;
    const last = passes[0];
    if (
      !opts.force &&
      last?.status === 'failed' &&
      sameBasis(last.basis, basis)
    ) {
      return false;
    }
    if (
      (await this.store.passesToday(ideaId)) >=
      PRD_WRITER_LIMITS.MAX_PASSES_PER_DAY
    ) {
      this.logger.warn(`[PRODUCT_HUB_PRD_WRITER] daily cap idea=${ideaId}`);
      return false;
    }
    const trigger: PrdTrigger = opts.force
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

  /** One pass: build the input, call the writer (one retry within the cap), check, store. */
  private async run(
    id: string,
    facts: IdeaFacts,
    previous: PrdVersionRow | null,
    changed: DocPiece[],
    trigger: PrdTrigger,
  ): Promise<void> {
    const locked = facts.pieces.filter(
      (p) =>
        p.needed === true &&
        p.state === 'locked' &&
        (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
    );
    const first =
      !previous?.body || trigger === 'retry' || trigger === 'first_open';
    const write = sectionsToWrite(changed, first, locked);
    const [answers, statements] = await Promise.all([
      this.opportunities.answers(facts.ideaId) as Promise<DocAnswer[]>,
      this.statements(),
    ]);
    const input = writerInput({
      title: facts.title,
      pieces: facts.pieces,
      criteria: facts.criteria,
      evidence: facts.evidence,
      answers,
      statements,
      write,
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
        bet: input.betStatement ?? '',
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
    const content = mergeContent(
      previous?.body?.content ?? null,
      best.content,
      write,
      decision,
    );
    const body: PrdDocBody = {
      content,
      sources: { ...(previous?.body?.sources ?? {}), ...input.sources },
      evidenceToGather: input.evidenceToGather,
      checks: input.checks,
      pieces: input.pieces,
    };
    const needed = facts.pieces.filter(
      (p) =>
        p.needed === true &&
        (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
    );
    const label = triggerLabel({
      trigger,
      pieceLabels: (changed.length ? changed : locked).map((p) =>
        prdSectionLabel(p.pieceAgent, p.pieceName),
      ),
      allLocked: needed.length > 0 && needed.every((p) => p.state === 'locked'),
    });
    const version = await this.store.written(id, {
      label,
      sectionsWritten: write,
      body,
      dropped: best.problems,
      ...usage,
    });
    this.logger.info(
      `[PRODUCT_HUB_PRD_WRITER] written idea=${facts.ideaId} version=${version} trigger=${trigger} calls=${usage.calls} cost=${usage.costUsd.toFixed(4)} dropped=${best.problems.length}`,
    );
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
    return this.view(userId, opp.code, facts, passes, versionAsked ?? null);
  }

  /** "Retry" after a failed pass. */
  async retry(userId: number, code: string) {
    await this.assertHub(userId);
    const opp = await this.byCode(code);
    await this.ensure(opp.ideaId, { force: true, userId });
    return this.read(userId, code);
  }

  /** The Markdown Copy for Claude Code and Download use, for one version. */
  async markdown(userId: number, code: string, versionAsked?: number | null) {
    const view = await this.read(userId, code, versionAsked);
    return { fileName: view.fileName, markdown: view.markdown };
  }

  private view(
    userId: number,
    code: string,
    facts: IdeaFacts,
    passes: PrdVersionRow[],
    versionAsked: number | null,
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
            { label: labelFor(s, userId), href: s.href, kind: s.kind },
          ]),
        )
      : {};
    const states = sectionStates(facts.pieces);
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
      })),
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
            sectionSources: Object.fromEntries(
              PRD_DOC_SECTIONS.map((k) => [
                k,
                sectionSources(body!.content, k),
              ]),
            ) as Record<PrdDocSectionKey, string[]>,
            sources,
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
      return {
        ideaId,
        title: title ?? (await tx.opportunity().ideaTitle()),
        ownerUserId: Number(idea.ownerUserId),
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
