import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { verifyQuote } from '../old-roadmap/old-roadmap.rules';
import {
  EVIDENCE_GRADES,
  EVIDENCE_KINDS,
  PIECE_LIMITS,
  type EvidenceGrade,
  type EvidenceKind,
  type PieceEventActor,
} from './pieces.constants';
import {
  AGENT_WRITTEN_LABEL,
  FIT_PART,
  agentWrittenRef,
  agentWrittenState,
  draftParts,
  INTERVIEW_AGENT_CHECK,
  type AgentPartState,
  type DraftPart,
} from './agent-written.rules';
import {
  answererAllowed,
  holdsReopen,
  meetsLock,
  pieceOutcomes,
  planPins,
  quoteIsIn,
  type CriterionOutcome,
  type CriterionRule,
} from './pieces.rules';
import {
  PIECE_STORE,
  type CriterionRow,
  type EventRow,
  type EvidenceRow,
  type IdeaFacts,
  type IdeaPieceRow,
  type PieceStorePort,
  type PieceTx,
} from './pieces.store';
import {
  OPPORTUNITY_HOOK,
  type OpportunityHook,
} from '../opportunities/opportunity-generator';
import {
  PRD_DOCUMENT_HOOK,
  type PrdDocumentHook,
} from '../prd-document/prd-document.hook';
import {
  OWNER_DECISION_HOOK,
  type OwnerDecisionHook,
} from '../owner-decisions/owner-decisions.hook';
import {
  addSectionLabel,
  mayAddSection,
  prdSectionLabel,
  sectionAddable,
} from '../opportunities/opportunities.rules';
import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import {
  PIECE_GRADING_JUDGE,
  type JudgeSource,
  type PieceGradingJudge,
  type PieceGradingResult,
} from './piece-grading.judge';

const NOT_FOUND = "We couldn't find that idea.";
const PIECE_NOT_FOUND = "We couldn't find that piece on this idea.";
const CLOSED_IDEA =
  'This idea is closed. It stays here for reference; its pieces can no longer change.';

export interface EvidenceInput {
  criterionKey?: unknown;
  kind?: unknown;
  grade?: unknown;
  quote?: unknown;
  sourceRef?: unknown;
  sourceLabel?: unknown;
  linkedIdeaId?: unknown;
}

/** What a code check records (no route; later chunks call it). */
export interface CheckEvidence {
  check: string;
  criterionKey: string;
  kind: EvidenceKind;
  grade: EvidenceGrade;
  quote?: string | null;
  sourceRef?: string | null;
  sourceLabel?: string | null;
  linkedIdeaId?: string | null;
}

/** One check the interview's agent wrote (12-22), with the sources it used, by their own words. */
export interface AgentWrittenPart {
  ideaPieceId: string;
  criterionKey: string;
  state: AgentPartState;
  text: string;
  sources: {
    quote: string;
    sourceRef: string | null;
    sourceLabel: string;
    linkedIdeaId?: string | null;
  }[];
}

export type MachineOutcome = 'recorded' | 'proposed' | 'ignored';

/** A piece, its criteria and their evidence, as loaded for one decision. */
interface Loaded {
  idea: IdeaFacts;
  pieces: IdeaPieceRow[];
  criteriaBySet: Map<string, CriterionRow[]>;
  evidence: EvidenceRow[];
  events: EventRow[];
}

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t ? t.slice(0, max) : null;
};

const toRule = (c: CriterionRow): CriterionRule => ({
  key: c.key,
  label: c.label,
  required: c.required,
  evidenceRule: c.evidenceRule,
  answeredBy: c.answeredBy,
  expertiseTagId: c.expertiseTagId,
});

/** `draftParts` from the idea's own rows (also read by the product owner's decision page). */
export async function readDraftParts(tx: PieceTx): Promise<DraftPart[]> {
  const pieces = (await tx.pieces()).filter((p) =>
    (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
  );
  if (!pieces.length) return [];
  const criteria = await tx.criteria([
    ...new Set(pieces.map((p) => p.criteriaSetId)),
  ]);
  const parts = draftParts({
    pieces,
    criteria,
    evidence: await tx.evidence(),
  });
  // 12-23: how the idea doesn't fit the definitions comes first. It holds nothing.
  const remark = parts.length ? await tx.fitRemark?.() : null;
  return remark
    ? [{ ...FIT_PART, pieceId: pieces[0].id, text: remark }, ...parts]
    : parts;
}

/**
 * Per-idea piece state (chunk 05, plan.md HP3–HP5). Pins each piece's criteria version when the
 * interview starts, records evidence, decides each criterion's verdict and locks a piece in code,
 * and reopens only on a person's word (rule 6). Every write to one idea runs under its advisory
 * lock. Routes are scoped to the caller's own ideas. Writes go only to `product_hub_idea_pieces`,
 * `product_hub_criterion_evidence` and `product_hub_piece_events`. No model call is made here: the
 * grading judge (port chunk 16) plugs in through `applyJudgeGrades`, which no route calls yet.
 */
@Injectable()
export class PieceStateService {
  private readonly logger = LoggerService.getInstance(PieceStateService.name);

  constructor(
    @Inject(PIECE_STORE) private readonly store: PieceStorePort,
    @Inject(PIECE_GRADING_JUDGE) private readonly judge: PieceGradingJudge,
    /** Chunk 08: generating an Opportunity when every needed piece locks (absent in older specs). */
    @Optional()
    @Inject(OPPORTUNITY_HOOK)
    private readonly opportunities?: OpportunityHook,
    /** Chunk 10p: after a write commits, the PRD document checks for a piece that locked. */
    @Optional()
    @Inject(PRD_DOCUMENT_HOOK)
    private readonly prdDocument?: PrdDocumentHook,
    /** 12-15 (HP11): a settled idea goes to the product owners by itself, the first time. */
    @Optional()
    @Inject(OWNER_DECISION_HOOK)
    private readonly ownerDecisions?: OwnerDecisionHook,
  ) {}

  /**
   * Every piece write runs in the idea's transaction, then (chunk 08) lets the Opportunity rule
   * act on the result in that same transaction: generate, return or move back.
   */
  private async write<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>) {
    const out = await this.store.write(ideaId, async (tx) => {
      const result = await fn(tx);
      if (this.opportunities) await this.opportunities.afterWrite(tx);
      return result;
    });
    // After the commit, never inside it: the writer pass reads what was committed.
    this.prdDocument?.afterPieceWrite(ideaId);
    this.ownerDecisions?.afterPieceWrite(ideaId);
    return out;
  }

  // ── Reads ────────────────────────────────────────────────────────────────────

  async view(userId: number, ideaId: string) {
    return this.store.read(ideaId, async (tx) => {
      const loaded = await this.load(tx, userId);
      return this.render(tx, userId, loaded);
    });
  }

  /** "n of m pieces locked" for My ideas. Only the caller's own ideas with pinned pieces. */
  async summaries(userId: number) {
    return this.store.summaries(userId);
  }

  /** Refuses a type change once pieces are pinned to the type (HP5: nothing changes silently). */
  async assertTypeChange(
    userId: number,
    ideaId: string,
    typeId: string | null | undefined,
  ): Promise<void> {
    if (typeId === undefined) return;
    await this.store.read(ideaId, async (tx) => {
      const idea = await this.idea(tx, userId);
      if ((idea.typeId ?? null) === (typeId ?? null)) return;
      // 12-23: a type is only a label once the checks don't come from it.
      if (await tx.manualPins?.()) return;
      if ((await tx.pieces()).length) {
        throw new ConflictException(
          "This idea's pieces were set up for its type, so the type can't change now.",
        );
      }
    });
  }

  /** The criteria set a piece is pinned to now (the grading tool grades against it; chunk 06). */
  async pinnedCriteriaSetId(
    ideaId: string,
    ideaPieceId: string,
  ): Promise<string> {
    return this.store.read(ideaId, async (tx) => {
      const p = (await tx.pieces()).find((x) => x.id === ideaPieceId);
      if (!p) throw new NotFoundException(PIECE_NOT_FOUND);
      return p.criteriaSetId;
    });
  }

  // ── Pinning (HP5) ────────────────────────────────────────────────────────────

  /** "Set up pieces": pins what Settings asks of a manual idea, at its current version. */
  async pin(userId: number, ideaId: string) {
    return this.write(ideaId, async (tx) => {
      const idea = await this.ownIdea(tx, userId);
      await this.pinIn(tx, idea, true);
      return this.render(tx, userId, await this.load(tx, userId));
    });
  }

  /**
   * After "Start the interview" or a type picked on a ready idea: pins quietly when it can.
   */
  async pinIfReady(userId: number, ideaId: string): Promise<void> {
    await this.write(ideaId, async (tx) => {
      const idea = await this.idea(tx, userId);
      if (idea.state !== 'in_interview') return;
      await this.pinIn(tx, idea, false);
    });
  }

  private async pinIn(tx: PieceTx, idea: IdeaFacts, strict: boolean) {
    if ((await tx.pieces()).length) return;
    const refuse = (message: string) => {
      if (strict) throw new BadRequestException(message);
    };
    if (idea.state === 'closed') return refuse(CLOSED_IDEA);
    if (idea.state === 'not_started') {
      return refuse(
        'Start the interview first. Pieces are set up when it starts.',
      );
    }
    // 12-23: the same checks for every manual idea. Its type is a label.
    const manual = await tx.manualPins?.();
    if (manual) {
      if (manual.rulesVersion) await tx.pinRules?.(manual.rulesVersion);
      return tx.insertPieces(manual.matrixVersionId, manual.rows);
    }
    if (!idea.typeId) {
      return refuse(
        'Pick a type first: the type decides which pieces this idea needs.',
      );
    }
    const matrix = await tx.currentMatrixForType(idea.typeId);
    if (!matrix || !matrix.cells.length) {
      return refuse(
        "This idea's type needs no pieces in Settings. Pick another type or ask a Settings editor.",
      );
    }
    const sets = await tx.currentSets(matrix.cells.map((c) => c.pieceId));
    const rows = planPins(matrix.cells, sets, new Set());
    await tx.insertPieces(matrix.matrixVersionId, rows);
  }

  // ── Evidence ─────────────────────────────────────────────────────────────────

  /**
   * A person records an answer or a source against one criterion. A locked piece still takes
   * it (it can't unlock the piece). An answer from someone who doesn't answer that check is kept
   * but doesn't meet an answer rule. A quote from a linked note must be in it word for word.
   */
  async recordEvidence(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
    input: EvidenceInput,
  ) {
    return this.write(ideaId, async (tx) => {
      const loaded = await this.load(tx, userId);
      this.assertIdea(loaded.idea);
      const piece = this.piece(loaded, ideaPieceId);
      const criterion = this.criterion(loaded, piece, input.criterionKey);
      const kind = EVIDENCE_KINDS.includes(input.kind as EvidenceKind)
        ? (input.kind as EvidenceKind)
        : null;
      if (!kind)
        throw new BadRequestException(
          'Say whether this is an answer or a source.',
        );
      const grade: EvidenceGrade =
        input.grade === undefined
          ? 'met'
          : EVIDENCE_GRADES.includes(input.grade as EvidenceGrade)
            ? (input.grade as EvidenceGrade)
            : (() => {
                throw new BadRequestException(
                  'Say whether it meets the check, partly meets it, or not.',
                );
              })();
      const quote = text(input.quote, PIECE_LIMITS.QUOTE_MAX);
      let sourceRef: string | null = null;
      let sourceLabel: string | null = null;
      let linkedIdeaId: string | null = null;
      let counts = true;

      if (kind === 'answer') {
        if (!quote) throw new BadRequestException('Write the answer first.');
        // Sequential: inside a transaction every query shares one client.
        const userTags = await tx.tagsOf(userId);
        const pieceTags = await tx.pieceTags([piece.pieceId]);
        counts = answererAllowed(criterion, {
          userId,
          ideaOwnerId: loaded.idea.ownerUserId,
          userTagIds: userTags,
          pieceTagIds: pieceTags.get(piece.pieceId) ?? [],
        });
      } else {
        sourceLabel = text(input.sourceLabel, PIECE_LIMITS.SOURCE_LABEL_MAX);
        if (typeof input.linkedIdeaId === 'string' && input.linkedIdeaId) {
          const note = (await tx.linkedIdeas()).find(
            (n) => n.id === input.linkedIdeaId,
          );
          if (!note) {
            throw new BadRequestException(
              'Link that idea to this one as evidence first.',
            );
          }
          if (!quote || !quoteIsIn(quote, note.words)) {
            throw new BadRequestException(
              "That quote isn't in the linked idea word for word. Copy it from there.",
            );
          }
          linkedIdeaId = note.id;
          sourceLabel = sourceLabel ?? note.title;
        } else {
          sourceRef = text(input.sourceRef, PIECE_LIMITS.SOURCE_REF_MAX);
          if (!sourceRef) {
            throw new BadRequestException(
              'Say where the source is: a link, a file or a document.',
            );
          }
        }
      }

      await tx.insertEvidence({
        ideaPieceId: piece.id,
        criterionKey: criterion.key,
        criteriaSetId: piece.criteriaSetId,
        kind,
        grade,
        quote,
        sourceRef,
        sourceLabel,
        linkedIdeaId,
        recordedBy: 'person',
        recordedByUserId: userId,
        recordedByCheck: null,
        counts,
      });
      await this.settle(tx, piece, { actor: 'person', userId });
      return this.render(tx, userId, await this.load(tx, userId));
    });
  }

  /** Withdraws evidence from an open piece. On a locked piece, that is a reopen. */
  async withdrawEvidence(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
    evidenceId: string,
    reason: unknown,
  ) {
    return this.write(ideaId, async (tx) => {
      const loaded = await this.load(tx, userId);
      this.assertIdea(loaded.idea);
      const piece = this.piece(loaded, ideaPieceId);
      if (piece.state === 'locked') {
        throw new ConflictException(
          `${piece.pieceName} is locked. Reopen it to change its evidence.`,
        );
      }
      const row = loaded.evidence.find(
        (e) => e.id === evidenceId && e.ideaPieceId === piece.id,
      );
      if (!row || row.withdrawnAt) {
        throw new NotFoundException("We couldn't find that evidence.");
      }
      await tx.withdrawEvidence(
        [row.id],
        userId,
        text(reason, PIECE_LIMITS.REASON_MAX) ?? 'Withdrawn',
      );
      return this.render(tx, userId, await this.load(tx, userId));
    });
  }

  /** Whether a "required if it has screens" piece is needed for this idea. */
  async setNeeded(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
    needed: unknown,
  ) {
    if (typeof needed !== 'boolean') {
      throw new BadRequestException('Say yes or no.');
    }
    return this.write(ideaId, async (tx) => {
      const loaded = await this.load(tx, userId);
      this.assertIdea(loaded.idea);
      const piece = this.piece(loaded, ideaPieceId);
      if (piece.requirement !== 'required_if_ui') {
        throw new BadRequestException(
          `Whether ${piece.pieceName} is needed comes from the idea's type.`,
        );
      }
      await tx.updatePiece(piece.id, { needed });
      return this.render(tx, userId, await this.load(tx, userId));
    });
  }

  /**
   * "Add requirements": a section the idea's type leaves optional becomes needed, and the piece's
   * history records who added it. Allowed for the idea's owner, its Opportunity's leader and the
   * product owner (Settings), checked here, not only on the page. The idea keeps its state: an
   * added section never holds an idea back from becoming an Opportunity nor moves one back
   * (`opportunityReady` leaves optional pieces out). Returns what the caller needs to start the
   * section's interview. Adding one already added changes nothing.
   */
  async addSection(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
  ): Promise<{ ownerUserId: number; pieceKey: string; added: boolean }> {
    return this.write(ideaId, async (tx) => {
      const idea = await tx.idea();
      if (!idea) throw new NotFoundException(NOT_FOUND);
      const piece = (await tx.pieces()).find((p) => p.id === ideaPieceId);
      if (!piece) throw new NotFoundException(PIECE_NOT_FOUND);
      const leader = (await tx.opportunity().find())?.leaderUserId ?? null;
      const allowed = mayAddSection(userId, {
        ownerUserId: idea.ownerUserId,
        leaderUserId: leader,
        productOwnerUserId: await tx.productOwnerUserId(),
      });
      if (!allowed) {
        throw new ForbiddenException(
          "Only the idea's owner, its leader or the product owner adds a section.",
        );
      }
      const label = prdSectionLabel(piece.pieceAgent, piece.pieceName);
      const interviewed: readonly string[] = INTERVIEW_AGENTS;
      if (
        piece.requirement !== 'optional' ||
        !interviewed.includes(piece.pieceAgent)
      ) {
        throw new BadRequestException(
          `${label} comes from the idea's type, so it can't be added.`,
        );
      }
      if (piece.needed === true) {
        return {
          ownerUserId: idea.ownerUserId,
          pieceKey: piece.pieceKey,
          added: false,
        };
      }
      if (
        !sectionAddable({
          agent: piece.pieceAgent,
          requirement: piece.requirement,
          needed: piece.needed,
          ideaState: idea.state,
          interviewed,
        })
      ) {
        throw new BadRequestException(
          `${label} can be added once the idea's interview has started.`,
        );
      }
      await tx.updatePiece(piece.id, { needed: true });
      await tx.insertEvent({
        ideaPieceId: piece.id,
        kind: 'added',
        actor: 'person',
        actorUserId: userId,
        actorCheck: null,
        detail: { requirement: piece.requirement, ideaState: idea.state },
        status: null,
      });
      this.logger.info(
        `[PRODUCT_HUB_PIECES] added idea=${ideaId} piece=${piece.pieceKey} by=${userId}`,
      );
      return {
        ownerUserId: idea.ownerUserId,
        pieceKey: piece.pieceKey,
        added: true,
      };
    });
  }

  // ── Reopen (rule 6) ──────────────────────────────────────────────────────────

  /**
   * A person who holds the `reopen_piece` decision reopens a locked piece, naming the checks that
   * no longer hold. Their evidence is withdrawn with the reason, and the piece relocks only when
   * new evidence meets them. Open proposals on the piece are settled as accepted.
   */
  async reopen(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
    input: { criterionKeys?: unknown; reason?: unknown },
  ) {
    return this.write(ideaId, async (tx) => {
      const loaded = await this.load(tx, userId);
      this.assertIdea(loaded.idea);
      const piece = this.piece(loaded, ideaPieceId);
      await this.assertReopenHolder(tx, loaded.idea, piece, userId);
      const reason = text(input.reason, PIECE_LIMITS.REASON_MAX);
      if (!reason) throw new BadRequestException('Say why it no longer holds.');
      const keys = this.keysOf(loaded, piece, input.criterionKeys);
      await this.reopenIn(tx, loaded, piece, keys, reason, userId);
      return this.render(tx, userId, await this.load(tx, userId));
    });
  }

  /** A person answers a reopening proposal: accept (a reopen of its checks) or decline. */
  async decideProposal(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
    proposalId: string,
    accept: boolean,
  ) {
    return this.write(ideaId, async (tx) => {
      const loaded = await this.load(tx, userId);
      this.assertIdea(loaded.idea);
      const piece = this.piece(loaded, ideaPieceId);
      const proposal = loaded.events.find(
        (e) =>
          e.id === proposalId &&
          e.ideaPieceId === piece.id &&
          e.kind === 'reopen_proposed',
      );
      if (!proposal || proposal.status !== 'open') {
        throw new NotFoundException('That question has already been answered.');
      }
      await this.assertReopenHolder(tx, loaded.idea, piece, userId);
      if (!accept) {
        await tx.decideProposal(proposal.id, 'declined', userId);
      } else {
        const keys = this.keysOf(
          loaded,
          piece,
          (proposal.detail.criterionKeys as string[]) ?? [],
        );
        const question = (proposal.detail.question as string) ?? '';
        if (piece.state === 'locked') {
          await this.reopenIn(
            tx,
            loaded,
            piece,
            keys,
            `Accepted: ${question}`.slice(0, PIECE_LIMITS.REASON_MAX),
            userId,
          );
        } else {
          await tx.decideProposal(proposal.id, 'accepted', userId);
        }
      }
      return this.render(tx, userId, await this.load(tx, userId));
    });
  }

  private async reopenIn(
    tx: PieceTx,
    loaded: Loaded,
    piece: IdeaPieceRow,
    keys: string[],
    reason: string,
    userId: number,
  ) {
    if (piece.state !== 'locked') {
      throw new ConflictException(`${piece.pieceName} is already open.`);
    }
    const withdraw = loaded.evidence
      .filter(
        (e) =>
          e.ideaPieceId === piece.id &&
          !e.withdrawnAt &&
          keys.includes(e.criterionKey),
      )
      .map((e) => e.id);
    await tx.withdrawEvidence(withdraw, userId, `Reopened: ${reason}`);
    await tx.updatePiece(piece.id, { state: 'open', lockedAt: null });
    await tx.insertEvent({
      ideaPieceId: piece.id,
      kind: 'reopened',
      actor: 'person',
      actorUserId: userId,
      actorCheck: null,
      detail: { criterionKeys: keys, reason, withdrawn: withdraw.length },
      status: null,
    });
    for (const p of loaded.events.filter(
      (e) =>
        e.ideaPieceId === piece.id &&
        e.kind === 'reopen_proposed' &&
        e.status === 'open',
    )) {
      await tx.decideProposal(p.id, 'accepted', userId);
    }
  }

  // ── Moving to a newer criteria version (HP5) ─────────────────────────────────

  /**
   * Moves a piece to its piece's current criteria version. Evidence follows by criterion key.
   * The piece is checked again against the new version: it can lock, or a locked piece can open.
   */
  async moveToCurrent(userId: number, ideaId: string, ideaPieceId: string) {
    return this.write(ideaId, async (tx) => {
      const loaded = await this.load(tx, userId);
      this.assertIdea(loaded.idea);
      const piece = this.piece(loaded, ideaPieceId);
      if (!piece.currentCriteriaSetId) {
        throw new ConflictException(
          `${piece.pieceName} is already on the newest criteria.`,
        );
      }
      const from = piece.criteriaVersion;
      const to = piece.currentCriteriaVersion;
      await tx.updatePiece(piece.id, {
        criteriaSetId: piece.currentCriteriaSetId,
      });
      const criteria = (await tx.criteria([piece.currentCriteriaSetId])).map(
        toRule,
      );
      const evidence = loaded.evidence.filter(
        (e) => e.ideaPieceId === piece.id,
      );
      const met = meetsLock(criteria, pieceOutcomes(criteria, evidence));
      let state = piece.state;
      if (piece.state === 'locked' && !met) {
        await tx.updatePiece(piece.id, { state: 'open', lockedAt: null });
        state = 'open';
      }
      await tx.insertEvent({
        ideaPieceId: piece.id,
        kind: 'version_moved',
        actor: 'person',
        actorUserId: userId,
        actorCheck: null,
        detail: { from, to, wasLocked: piece.state === 'locked', state },
        status: null,
      });
      if (state === 'open') {
        await this.settle(
          tx,
          {
            ...piece,
            state: 'open',
            criteriaSetId: piece.currentCriteriaSetId,
          },
          { actor: 'person', userId },
        );
      }
      return this.render(tx, userId, await this.load(tx, userId));
    });
  }

  // ── Code checks, agents and the judge: record or propose, never reopen ───────

  /**
   * A code check records evidence. An open piece takes it and may lock; a locked piece takes
   * nothing, and a check that finds a criterion no longer met proposes reopening instead.
   */
  async recordFromCheck(
    ideaId: string,
    ideaPieceId: string,
    input: CheckEvidence,
  ): Promise<MachineOutcome> {
    return this.write(ideaId, async (tx) => {
      const piece = (await tx.pieces()).find((p) => p.id === ideaPieceId);
      if (!piece) throw new NotFoundException(PIECE_NOT_FOUND);
      const criteria = await tx.criteria([piece.criteriaSetId]);
      const criterion = criteria.find((c) => c.key === input.criterionKey);
      if (!criterion) return 'ignored';
      const check = input.check.slice(0, PIECE_LIMITS.CHECK_NAME_MAX);
      if (piece.state === 'locked') {
        if (input.grade === 'met') return 'ignored';
        await this.proposeIn(tx, piece, {
          actor: 'code_check',
          actorCheck: check,
          criterionKeys: [criterion.key],
          question: `A check (${check}) finds "${criterion.label}" no longer met. Reopen ${piece.pieceName}?`,
        });
        return 'proposed';
      }
      if (input.grade === 'missing') return 'ignored';
      await tx.insertEvidence({
        ideaPieceId: piece.id,
        criterionKey: criterion.key,
        criteriaSetId: piece.criteriaSetId,
        kind: input.kind,
        grade: input.grade,
        quote: input.quote?.slice(0, PIECE_LIMITS.QUOTE_MAX) ?? null,
        sourceRef:
          input.sourceRef?.slice(0, PIECE_LIMITS.SOURCE_REF_MAX) ?? null,
        sourceLabel:
          input.sourceLabel?.slice(0, PIECE_LIMITS.SOURCE_LABEL_MAX) ?? null,
        linkedIdeaId: input.linkedIdeaId ?? null,
        recordedBy: 'code_check',
        recordedByUserId: null,
        recordedByCheck: check,
        counts: true,
      });
      await this.settle(tx, piece, { actor: 'code_check', check: 'lock_rule' });
      return 'recorded';
    });
  }

  /**
   * 12-22, the short interview: what the agent wrote for the checks its person isn't asked, in one
   * transaction, then the lock rule on each piece. Only open pieces, and only checks still short:
   * what a person or a source settled is never written over (a conflict is always recorded). The
   * rows are code's, marked as the agent's: never a person's answer. Returns how many were kept.
   */
  async recordAgentWritten(
    ideaId: string,
    parts: AgentWrittenPart[],
  ): Promise<number> {
    return this.write(ideaId, async (tx) => {
      const idea = await tx.idea();
      if (idea?.state !== 'in_interview') return 0;
      const pieces = (await tx.pieces()).filter((p) => p.state === 'open');
      let kept = 0;
      for (const piece of pieces) {
        const mine = parts.filter((p) => p.ideaPieceId === piece.id);
        if (!mine.length) continue;
        const rules = (await tx.criteria([piece.criteriaSetId])).map(toRule);
        const before = pieceOutcomes(
          rules,
          (await tx.evidence()).filter((e) => e.ideaPieceId === piece.id),
        );
        for (const part of mine) {
          const now = before.find((o) => o.key === part.criterionKey);
          const words = part.text.trim();
          if (!now || !words) continue;
          if (
            part.state === 'conflict'
              ? now.written === 'conflict'
              : now.verdict === 'met' || !!now.written
          )
            continue;
          const row = {
            ideaPieceId: piece.id,
            criterionKey: part.criterionKey,
            criteriaSetId: piece.criteriaSetId,
            linkedIdeaId: null,
            recordedBy: 'code_check' as const,
            recordedByUserId: null,
            recordedByCheck: INTERVIEW_AGENT_CHECK,
            counts: true,
          };
          await tx.insertEvidence({
            ...row,
            kind: 'answer',
            grade: part.state === 'answer' ? 'met' : 'partly_met',
            quote: words.slice(0, PIECE_LIMITS.QUOTE_MAX),
            sourceRef: agentWrittenRef(part.state),
            sourceLabel: AGENT_WRITTEN_LABEL,
          });
          for (const s of part.state === 'answer' ? part.sources : [])
            await tx.insertEvidence({
              ...row,
              kind: 'source',
              grade: 'met',
              quote: s.quote.slice(0, PIECE_LIMITS.QUOTE_MAX),
              sourceRef:
                s.sourceRef?.slice(0, PIECE_LIMITS.SOURCE_REF_MAX) ?? null,
              sourceLabel: s.sourceLabel.slice(
                0,
                PIECE_LIMITS.SOURCE_LABEL_MAX,
              ),
              linkedIdeaId: s.linkedIdeaId ?? null,
            });
          kept += 1;
        }
        await this.settle(tx, piece, {
          actor: 'code_check',
          check: 'lock_rule',
        });
      }
      return kept;
    });
  }

  /**
   * The idea's owner puts a part the agent wrote in their own words: the agent's row is withdrawn
   * and theirs stands as their answer. The piece keeps its state (a locked one counts as locked
   * now, so the PRD is written again). A conflict isn't theirs to clear: the product owner decides.
   */
  async correctAgentWritten(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
    criterionKey: string,
    words: unknown,
  ): Promise<DraftPart[]> {
    const answer = text(words, PIECE_LIMITS.QUOTE_MAX);
    if (!answer) throw new BadRequestException('Write what it should say.');
    await this.write(ideaId, async (tx) => {
      const idea = await tx.idea();
      if (!idea || idea.ownerUserId !== userId)
        throw new NotFoundException(NOT_FOUND);
      const piece = (await tx.pieces()).find((p) => p.id === ideaPieceId);
      if (!piece) throw new NotFoundException(PIECE_NOT_FOUND);
      const standing = (await tx.evidence()).filter((e) => !e.withdrawnAt);
      const rows = standing.filter(
        (e) => e.ideaPieceId === piece.id && e.criterionKey === criterionKey,
      );
      const written = rows.filter((e) => agentWrittenState(e));
      const theirs = rows.filter(
        (e) => e.recordedBy === 'person' && e.recordedByUserId === userId,
      );
      if (
        idea.state !== 'in_interview' ||
        !rows.length ||
        written.some((e) => agentWrittenState(e) === 'conflict')
      )
        throw new ConflictException(
          "That part can't be changed now. Refresh to see the latest.",
        );
      // What research found for a check their word settles goes too, so the PRD can't say both.
      const rule = (await tx.criteria([piece.criteriaSetId])).find(
        (c) => c.key === criterionKey,
      );
      const found =
        rule?.evidenceRule === 'answer'
          ? rows.filter((e) => e.kind === 'source')
          : [];
      // The agent may have cited the same finding on another part: it goes there too.
      const reused = standing.filter(
        (e) =>
          !rows.includes(e) &&
          e.kind === 'source' &&
          e.recordedByCheck === INTERVIEW_AGENT_CHECK &&
          found.some((f) => f.recordedBy === 'judge' && f.quote === e.quote),
      );
      await tx.withdrawEvidence(
        [...written, ...theirs, ...found, ...reused].map((e) => e.id),
        userId,
        'Put in their own words.',
      );
      await tx.insertEvidence({
        ideaPieceId: piece.id,
        criterionKey,
        criteriaSetId: piece.criteriaSetId,
        kind: 'answer',
        grade: 'met',
        quote: answer,
        sourceRef: null,
        sourceLabel: null,
        linkedIdeaId: null,
        recordedBy: 'person',
        recordedByUserId: userId,
        recordedByCheck: null,
        counts: true,
      });
      if (piece.state === 'locked')
        await tx.updatePiece(piece.id, { lockedAt: new Date() });
      else await this.settle(tx, piece, { actor: 'person', userId });
    });
    return this.draftParts(ideaId);
  }

  /** The draft's parts, with who wrote each (empty until the agent has written its own). */
  async draftParts(ideaId: string): Promise<DraftPart[]> {
    return this.store.read(ideaId, readDraftParts);
  }

  /**
   * A code path withdraws evidence on an open piece in a person's name (the product owner
   * declining an "outside the strategy bets" answer). Only ids on that piece, still active, are
   * withdrawn; a locked piece is left alone (reopening it is a person's reopen, rule 6). Returns
   * how many were withdrawn.
   */
  async withdrawFromCheck(
    ideaId: string,
    ideaPieceId: string,
    evidenceIds: string[],
    byUserId: number,
    reason: string,
  ): Promise<number> {
    return this.write(ideaId, async (tx) => {
      const piece = (await tx.pieces()).find((p) => p.id === ideaPieceId);
      if (!piece) throw new NotFoundException(PIECE_NOT_FOUND);
      if (piece.state !== 'open') return 0;
      const ids = (await tx.evidence())
        .filter(
          (e) =>
            e.ideaPieceId === piece.id &&
            !e.withdrawnAt &&
            evidenceIds.includes(e.id),
        )
        .map((e) => e.id);
      if (!ids.length) return 0;
      await tx.withdrawEvidence(
        ids,
        byUserId,
        reason.slice(0, PIECE_LIMITS.REASON_MAX),
      );
      return ids.length;
    });
  }

  /**
   * The product owner accepted an "outside the strategy bets" answer: a code-check source on that
   * check (with the owner's answer it meets `answer_and_source`), recorded like any code check, so
   * the piece locks only through the lock rule.
   */
  async recordOutsideBetsAccepted(
    ideaId: string,
    ideaPieceId: string,
    input: {
      check: string;
      criterionKey: string;
      quote: string;
      sourceRef: string;
      sourceLabel: string;
    },
  ): Promise<MachineOutcome> {
    return this.recordFromCheck(ideaId, ideaPieceId, {
      ...input,
      kind: 'source',
      grade: 'met',
    });
  }

  /**
   * The Opportunity rule with no piece write behind it, used when there is nothing left to ask and
   * on the Hub's tick: an idea that was an Opportunity before (a reopen moved it back) returns once
   * its needed pieces are all settled (the rest no agent interviews yet). Chunk 10s: it never makes
   * a new one; a ready idea waits for its owner to accept in the chat. Never moves an Opportunity
   * back; the generator does nothing for an owner without PRODUCT_HUB. True when the idea is an
   * Opportunity after.
   */
  async settleOpportunity(ideaId: string): Promise<boolean> {
    const hook = this.opportunities;
    if (!hook) return false;
    const out = await this.store.write(ideaId, async (tx) => {
      await hook.afterWrite(tx, { generateOnly: true });
      return (await tx.idea())?.state === 'opportunity';
    });
    if (!out) this.ownerDecisions?.afterPieceWrite(ideaId);
    return out;
  }

  /**
   * Chunk 10s: every needed piece is locked and the idea waits for its owner to make it an
   * Opportunity (In interview, no Opportunity row). False when the hook can't tell.
   */
  async opportunityPending(ideaId: string): Promise<boolean> {
    const hook = this.opportunities;
    if (!hook?.pending) return false;
    return this.store.read(ideaId, (tx) => hook.pending!(tx));
  }

  /**
   * Chunk 10s: the idea's owner accepts, in its chat, making it an Opportunity. Under the idea's
   * lock, in one transaction, through the generator: the code, cards withdrawn, the updates and the
   * leader choice all as when it was automatic. Only the owner (403); a piece that reopened
   * meanwhile is a 409; an idea that is already an Opportunity answers with its code.
   */
  async acceptOpportunity(
    userId: number,
    ideaId: string,
  ): Promise<{
    code: string;
    created: boolean;
    ownerChoosesLeader: boolean;
  }> {
    const hook = this.opportunities;
    if (!hook?.accept) {
      throw new ConflictException(
        'Making it an Opportunity is not available yet.',
      );
    }
    // 12-15 (HP11): a product owner decides now; the creator's accept in the chat is gone.
    if (this.ownerDecisions) {
      throw new ConflictException(
        'It goes to the product owner, who decides. You will hear back in its chat.',
      );
    }
    const out = await this.store.write(ideaId, (tx) =>
      hook.accept!(tx, userId),
    );
    switch (out.kind) {
      case 'accepted':
        return {
          code: out.outcome.code,
          created: true,
          ownerChoosesLeader: out.outcome.ownerChoosesLeader,
        };
      case 'already':
        return {
          code: out.code,
          created: false,
          ownerChoosesLeader: out.ownerChoosesLeader,
        };
      case 'not_owner':
        throw new ForbiddenException(
          "Only the idea's owner can make it an Opportunity.",
        );
      case 'off':
        throw new ForbiddenException('The Product Hub is not on for you.');
      case 'missing':
        throw new NotFoundException(NOT_FOUND);
      default:
        throw new ConflictException(
          'Something this idea needs changed since you looked, so it is not ready to be an Opportunity yet.',
        );
    }
  }

  /** The Hub product owner (Settings, `productOwnerUserId`), or null. */
  async productOwnerUserId(ideaId: string): Promise<number | null> {
    return this.store.read(ideaId, (tx) => tx.productOwnerUserId());
  }

  /**
   * An agent or a code check asks a person to reopen a locked piece. It never reopens one: the
   * proposal waits on the piece until a person accepts or declines it. The same open question
   * isn't asked twice.
   */
  async proposeReopen(
    ideaId: string,
    ideaPieceId: string,
    input: {
      actor: Exclude<PieceEventActor, 'person'>;
      actorCheck?: string | null;
      criterionKeys: string[];
      question: string;
    },
  ): Promise<string | null> {
    return this.write(ideaId, async (tx) => {
      const piece = (await tx.pieces()).find((p) => p.id === ideaPieceId);
      if (!piece) throw new NotFoundException(PIECE_NOT_FOUND);
      if (piece.state !== 'locked') return null;
      return this.proposeIn(tx, piece, {
        ...input,
        actorCheck: input.actorCheck ?? null,
      });
    });
  }

  private async proposeIn(
    tx: PieceTx,
    piece: IdeaPieceRow,
    input: {
      actor: Exclude<PieceEventActor, 'person'>;
      actorCheck: string | null;
      criterionKeys: string[];
      question: string;
    },
  ): Promise<string> {
    const keys = [...new Set(input.criterionKeys)].sort();
    const existing = (await tx.events()).find(
      (e) =>
        e.ideaPieceId === piece.id &&
        e.kind === 'reopen_proposed' &&
        e.status === 'open' &&
        JSON.stringify(
          [...((e.detail.criterionKeys as string[]) ?? [])].sort(),
        ) === JSON.stringify(keys),
    );
    if (existing) return existing.id;
    return tx.insertEvent({
      ideaPieceId: piece.id,
      kind: 'reopen_proposed',
      actor: input.actor,
      actorUserId: null,
      actorCheck:
        input.actorCheck?.slice(0, PIECE_LIMITS.CHECK_NAME_MAX) ?? null,
      detail: {
        criterionKeys: keys,
        question: input.question.slice(0, PIECE_LIMITS.REASON_MAX),
      },
      status: 'open',
    });
  }

  /**
   * The seat for port chunk 16's grading judge. The judge is called outside the idea's lock;
   * then, under it, code keeps only quotes found word for word in the source they name, records
   * them as `judge` evidence on an open piece (which may lock it), and on a locked piece turns a
   * criterion the judge finds not met into a reopening proposal. Nothing calls this yet.
   */
  async applyJudgeGrades(
    ideaId: string,
    ideaPieceId: string,
    sources: JudgeSource[],
  ): Promise<{ recorded: number; proposed: number; ignored: number }> {
    const { piece, criteria } = await this.store.read(ideaId, async (tx) => {
      const p = (await tx.pieces()).find((x) => x.id === ideaPieceId);
      if (!p) throw new NotFoundException(PIECE_NOT_FOUND);
      return { piece: p, criteria: await tx.criteria([p.criteriaSetId]) };
    });
    const result = await this.judge.grade({
      ideaId,
      piece: { key: piece.pieceKey, name: piece.pieceName },
      criteria: criteria.map((c) => ({
        key: c.key,
        label: c.label,
        check: c.check,
        evidenceRule: c.evidenceRule,
      })),
      sources,
    });
    return this.recordJudgeResult(
      ideaId,
      ideaPieceId,
      piece.criteriaSetId,
      sources,
      result,
    );
  }

  /**
   * Applies a grading the judge already made, against the criteria version it was given
   * (`gradedCriteriaSetId`). `applyJudgeGrades` calls it after calling the judge from ally-be; if
   * port 16's critic runs inside an ally-ai interview graph instead, the Hub's gateway tool (chunk
   * 06) calls this with the critic's answer. Either way the same code checks every quote and
   * decides. Nothing calls this from a route yet.
   */
  async recordJudgeResult(
    ideaId: string,
    ideaPieceId: string,
    gradedCriteriaSetId: string,
    sources: JudgeSource[],
    result: PieceGradingResult,
  ): Promise<{ recorded: number; proposed: number; ignored: number }> {
    const asItems = sources.map((s) => ({ ...s, pieces: [] as string[] }));
    const tally = { recorded: 0, proposed: 0, ignored: 0 };

    return this.write(ideaId, async (tx) => {
      const now = (await tx.pieces()).find((x) => x.id === ideaPieceId);
      if (!now) throw new NotFoundException(PIECE_NOT_FOUND);
      const criteria = await tx.criteria([gradedCriteriaSetId]);
      if (now.criteriaSetId !== gradedCriteriaSetId) {
        // Moved to another version while the judge ran: its grades were against the old rubric.
        tally.ignored = result.verdicts.length;
        return tally;
      }
      for (const v of result.verdicts) {
        const criterion = criteria.find((c) => c.key === v.criterion);
        if (!criterion) {
          tally.ignored += 1;
          continue;
        }
        if (now.state === 'locked') {
          if (v.verdict === 'met') {
            tally.ignored += 1;
            continue;
          }
          await this.proposeIn(tx, now, {
            actor: 'judge',
            actorCheck: result.model,
            criterionKeys: [criterion.key],
            question:
              `The judge finds "${criterion.label}" not fully met: ${v.reason}`.trim(),
          });
          tally.proposed += 1;
          continue;
        }
        if (v.verdict === 'missing') {
          tally.ignored += 1;
          continue;
        }
        const verified = v.evidence.flatMap((e) => {
          const found = verifyQuote(e.quote, e.source, asItems);
          const source = found && sources.find((s) => s.id === found.id);
          return source ? [{ quote: e.quote, source }] : [];
        });
        if (!verified.length) {
          // The model's word alone never meets a criterion (rule 3).
          tally.ignored += 1;
          continue;
        }
        for (const { quote, source } of verified) {
          const counts = await this.answerCounts(tx, now, criterion, source);
          await tx.insertEvidence({
            ideaPieceId: now.id,
            criterionKey: criterion.key,
            criteriaSetId: now.criteriaSetId,
            kind: source.kind,
            grade: v.verdict,
            quote: quote.slice(0, PIECE_LIMITS.QUOTE_MAX),
            sourceRef: source.sourceRef ?? null,
            sourceLabel: source.label.slice(0, PIECE_LIMITS.SOURCE_LABEL_MAX),
            linkedIdeaId: source.linkedIdeaId ?? null,
            recordedBy: 'judge',
            recordedByUserId: null,
            recordedByCheck: result.model.slice(0, PIECE_LIMITS.CHECK_NAME_MAX),
            counts,
          });
        }
        tally.recorded += 1;
      }
      if (now.state === 'open') {
        await this.settle(tx, now, { actor: 'code_check', check: 'lock_rule' });
      }
      this.logger.info(
        `[PRODUCT_HUB_PIECES] judge grades idea=${ideaId} piece=${now.pieceKey} recorded=${tally.recorded} proposed=${tally.proposed} ignored=${tally.ignored}`,
      );
      return tally;
    });
  }

  /**
   * Whether judge evidence quoting this source counts (chunk 07): an answer from someone other
   * than the idea's owner counts only where Settings says they may answer the check. Everything
   * else counts as before.
   */
  private async answerCounts(
    tx: PieceTx,
    piece: IdeaPieceRow,
    criterion: CriterionRow,
    source: JudgeSource,
  ): Promise<boolean> {
    const by = source.answeredByUserId;
    if (source.kind !== 'answer' || by == null) return true;
    const idea = await tx.idea();
    if (!idea || by === idea.ownerUserId) return true;
    const userTags = await tx.tagsOf(by);
    const pieceTags = await tx.pieceTags([piece.pieceId]);
    return answererAllowed(criterion, {
      userId: by,
      ideaOwnerId: idea.ownerUserId,
      userTagIds: userTags,
      pieceTagIds: pieceTags.get(piece.pieceId) ?? [],
    });
  }

  // ── The lock rule (HP3) ──────────────────────────────────────────────────────

  /** Locks an open piece when every required criterion is met. Never unlocks. */
  private async settle(
    tx: PieceTx,
    piece: IdeaPieceRow,
    by:
      | { actor: 'person'; userId: number }
      | { actor: 'code_check'; check: string },
  ): Promise<boolean> {
    if (piece.state !== 'open') return false;
    const criteria = (await tx.criteria([piece.criteriaSetId])).map(toRule);
    const evidence = (await tx.evidence()).filter(
      (e) => e.ideaPieceId === piece.id,
    );
    if (!meetsLock(criteria, pieceOutcomes(criteria, evidence))) return false;
    await tx.updatePiece(piece.id, { state: 'locked', lockedAt: new Date() });
    await tx.insertEvent({
      ideaPieceId: piece.id,
      kind: 'locked',
      // The lock is always code's decision; who triggered it is kept for the history.
      actor: 'code_check',
      actorUserId: by.actor === 'person' ? by.userId : null,
      actorCheck: 'lock_rule',
      detail: { criteriaSetId: piece.criteriaSetId },
      status: null,
    });
    return true;
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async load(tx: PieceTx, userId: number): Promise<Loaded> {
    const idea = await this.idea(tx, userId);
    const pieces = await tx.pieces();
    const setIds = [...new Set(pieces.map((p) => p.criteriaSetId))];
    const criteria = await tx.criteria(setIds);
    const criteriaBySet = new Map<string, CriterionRow[]>();
    for (const c of criteria) {
      criteriaBySet.set(c.criteriaSetId, [
        ...(criteriaBySet.get(c.criteriaSetId) ?? []),
        c,
      ]);
    }
    const evidence = await tx.evidence();
    const events = await tx.events();
    return { idea, pieces, criteriaBySet, evidence, events };
  }

  /** The caller's own idea, or 404: someone else's is never shown or changed. */
  private async idea(tx: PieceTx, userId: number): Promise<IdeaFacts> {
    const idea = await tx.idea();
    if (!idea || idea.ownerUserId !== userId) {
      throw new NotFoundException(NOT_FOUND);
    }
    return idea;
  }

  private async ownIdea(tx: PieceTx, userId: number): Promise<IdeaFacts> {
    const idea = await this.idea(tx, userId);
    this.assertIdea(idea);
    return idea;
  }

  /** A closed idea is kept for reference: its pieces can be read, never changed (HP10). */
  private assertIdea(idea: IdeaFacts) {
    if (idea.state === 'closed') throw new BadRequestException(CLOSED_IDEA);
  }

  private piece(loaded: Loaded, ideaPieceId: string): IdeaPieceRow {
    const piece = loaded.pieces.find((p) => p.id === ideaPieceId);
    if (!piece) throw new NotFoundException(PIECE_NOT_FOUND);
    return piece;
  }

  private criterion(
    loaded: Loaded,
    piece: IdeaPieceRow,
    key: unknown,
  ): CriterionRow {
    const criterion = (
      loaded.criteriaBySet.get(piece.criteriaSetId) ?? []
    ).find((c) => c.key === key);
    if (!criterion) {
      throw new BadRequestException(
        `That check isn't part of ${piece.pieceName}'s criteria for this idea.`,
      );
    }
    return criterion;
  }

  private keysOf(loaded: Loaded, piece: IdeaPieceRow, raw: unknown): string[] {
    const known = new Set(
      (loaded.criteriaBySet.get(piece.criteriaSetId) ?? []).map((c) => c.key),
    );
    const keys = Array.isArray(raw)
      ? [...new Set(raw.filter((k): k is string => typeof k === 'string'))]
      : [];
    if (!keys.length) {
      throw new BadRequestException('Pick the checks that no longer hold.');
    }
    if (keys.some((k) => !known.has(k))) {
      throw new BadRequestException(
        `That check isn't part of ${piece.pieceName}'s criteria for this idea.`,
      );
    }
    return keys;
  }

  private async assertReopenHolder(
    tx: PieceTx,
    idea: IdeaFacts,
    piece: IdeaPieceRow,
    userId: number,
  ) {
    if (!(await this.canReopen(tx, idea, piece, userId))) {
      throw new ForbiddenException(
        'Reopening a locked piece is decided by the person Settings names for it.',
      );
    }
  }

  private async canReopen(
    tx: PieceTx,
    idea: IdeaFacts,
    piece: IdeaPieceRow,
    userId: number,
    cache?: {
      holder: unknown;
      po: number | null;
      tags: Set<string>;
      pieceTags: Map<string, string[]>;
    },
  ): Promise<boolean> {
    const holder = cache
      ? (cache.holder as Awaited<ReturnType<PieceTx['reopenHolder']>>)
      : await tx.reopenHolder();
    const po = cache ? cache.po : await tx.productOwnerUserId();
    const tags = cache ? cache.tags : await tx.tagsOf(userId);
    const pieceTags = cache
      ? cache.pieceTags
      : await tx.pieceTags([piece.pieceId]);
    return holdsReopen(holder, {
      userId,
      ideaOwnerId: idea.ownerUserId,
      productOwnerUserId: po,
      userTagIds: tags,
      pieceTagIds: pieceTags.get(piece.pieceId) ?? [],
    });
  }

  private async render(tx: PieceTx, userId: number, loaded: Loaded) {
    const { idea, pieces } = loaded;
    const pieceIds = pieces.map((p) => p.pieceId);
    // Sequential: inside a transaction every query shares one client.
    const holder = await tx.reopenHolder();
    const po = await tx.productOwnerUserId();
    const tags = await tx.tagsOf(userId);
    const pieceTags = await tx.pieceTags(pieceIds);
    const linked = await tx.linkedIdeas();
    const cache = { holder, po, tags, pieceTags };
    const noteTitles = new Map(linked.map((n) => [n.id, n.title]));

    const views = [];
    for (const piece of pieces) {
      const rows = loaded.criteriaBySet.get(piece.criteriaSetId) ?? [];
      const rules = rows.map(toRule);
      const evidence = loaded.evidence.filter(
        (e) => e.ideaPieceId === piece.id,
      );
      const outcomes = pieceOutcomes(rules, evidence);
      const byKey = new Map<string, CriterionOutcome>(
        outcomes.map((o) => [o.key, o]),
      );
      const keys = new Set(rows.map((r) => r.key));
      const evidenceView = (e: EvidenceRow) => ({
        id: e.id,
        kind: e.kind,
        grade: e.grade,
        quote: e.quote,
        sourceRef: e.sourceRef,
        sourceLabel: e.sourceLabel,
        linkedNote: e.linkedIdeaId
          ? {
              id: e.linkedIdeaId,
              title: noteTitles.get(e.linkedIdeaId) ?? null,
            }
          : null,
        recordedBy: e.recordedBy,
        recordedByName: e.recordedByName,
        recordedByCheck: e.recordedByCheck,
        counts: e.counts,
        createdAt: e.createdAt,
        withdrawn: e.withdrawnAt
          ? {
              at: e.withdrawnAt,
              byName: e.withdrawnByName,
              reason: e.withdrawnReason,
            }
          : null,
      });
      const userTagsHit = (pieceTags.get(piece.pieceId) ?? []).filter((t) =>
        tags.has(t),
      );
      const criteria = rows.map((c) => {
        const outcome = byKey.get(c.key);
        return {
          key: c.key,
          label: c.label,
          check: c.check,
          required: c.required,
          evidenceRule: c.evidenceRule,
          answeredBy: c.answeredBy,
          expertiseTagId: c.expertiseTagId ?? null,
          who: c.who ?? null,
          verdict: outcome?.verdict ?? 'missing',
          shortfall: outcome?.shortfall ?? null,
          settledBy: outcome?.settledBy ?? null,
          /** 12-22: rests on what the interview's agent wrote (answer, open or conflict). */
          written: outcome?.written ?? null,
          youAnswer: answererAllowed(c, {
            userId,
            ideaOwnerId: idea.ownerUserId,
            userTagIds: tags,
            pieceTagIds: userTagsHit,
          }),
          evidence: evidence
            .filter((e) => e.criterionKey === c.key)
            .map(evidenceView),
        };
      });
      const required = criteria.filter((c) => c.required);
      const events = loaded.events.filter((e) => e.ideaPieceId === piece.id);
      const eventView = (e: EventRow) => ({
        id: e.id,
        kind: e.kind,
        actor: e.actor,
        actorName: e.actorName,
        actorCheck: e.actorCheck,
        detail: e.detail,
        status: e.status,
        decidedByName: e.decidedByName,
        decidedAt: e.decidedAt,
        at: e.createdAt,
      });
      views.push({
        id: piece.id,
        piece: {
          id: piece.pieceId,
          key: piece.pieceKey,
          name: piece.pieceName,
          agent: piece.pieceAgent,
        },
        requirement: piece.requirement,
        needed: piece.needed,
        /** Its PRD section name (Settings keeps the piece name). */
        section: prdSectionLabel(piece.pieceAgent, piece.pieceName),
        /** "Add …" on the PRD: the owner may add a section the type leaves optional. */
        addLabel: addSectionLabel(
          prdSectionLabel(piece.pieceAgent, piece.pieceName),
        ),
        canAdd: sectionAddable({
          agent: piece.pieceAgent,
          requirement: piece.requirement,
          needed: piece.needed,
          ideaState: idea.state,
          interviewed: INTERVIEW_AGENTS,
        }),
        state: piece.state,
        lockedAt: piece.lockedAt,
        criteriaVersion: piece.criteriaVersion,
        newerVersion: piece.currentCriteriaVersion,
        canReopen: await this.canReopen(tx, idea, piece, userId, cache),
        counts: {
          total: criteria.length,
          met: criteria.filter((c) => c.verdict === 'met').length,
          partlyMet: criteria.filter((c) => c.verdict === 'partly_met').length,
          missing: criteria.filter((c) => c.verdict === 'missing').length,
          required: required.length,
          requiredMet: required.filter((c) => c.verdict === 'met').length,
        },
        criteria,
        /** Evidence for checks that aren't in the pinned version (kept, not counted). */
        otherEvidence: evidence
          .filter((e) => !keys.has(e.criterionKey) && !e.withdrawnAt)
          .map((e) => ({ ...evidenceView(e), criterionKey: e.criterionKey })),
        proposals: events
          .filter((e) => e.kind === 'reopen_proposed' && e.status === 'open')
          .map(eventView),
        history: events
          .filter((e) => !(e.kind === 'reopen_proposed' && e.status === 'open'))
          .map(eventView),
      });
    }
    // Only pieces an agent writes are counted: one nothing can write yet never shows in "n of m".
    const interviewed: readonly string[] = INTERVIEW_AGENTS;
    const needed = views.filter(
      (v) => v.needed !== false && interviewed.includes(v.piece.agent),
    );
    return {
      ideaId: idea.id,
      /** The agents that write a piece today; the page hides every other piece. */
      interviewAgents: [...INTERVIEW_AGENTS],
      pinned: pieces.length > 0,
      /** Why there are no pieces yet, when there aren't. */
      waitingFor: pieces.length
        ? null
        : idea.state === 'closed'
          ? 'closed'
          : idea.state === 'not_started'
            ? 'start'
            : !idea.typeId && !(await tx.manualPins?.())
              ? 'type'
              : 'setup',
      summary: {
        pinned: views.length,
        needed: needed.length,
        locked: needed.filter((v) => v.state === 'locked').length,
      },
      linkedIdeas: linked.map((n) => ({ id: n.id, title: n.title })),
      /** Before HP10 (no notes now): the same list, for an older admin build. Drop later. */
      linkedNotes: linked.map((n) => ({ id: n.id, title: n.title })),
      pieces: views,
    };
  }
}
