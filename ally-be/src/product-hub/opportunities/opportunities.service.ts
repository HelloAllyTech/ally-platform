import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  pieceOutcomes,
  sourceIdOf,
  type CriterionRule,
} from '../pieces/pieces.rules';
import {
  PIECE_STORE,
  type CriterionRow,
  type EvidenceRow,
  type IdeaPieceRow,
  type PieceStorePort,
} from '../pieces/pieces.store';
import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import { ProductHubSettingsService } from '../service/product-hub-settings.service';
import { CASE_PIECE_KEY, OPPORTUNITY_LIMITS } from './opportunities.constants';
import {
  addSectionLabel,
  caseParagraph,
  documentFileName,
  documentMarkdown,
  evidenceNumbers,
  feedStatus,
  mayAddSection,
  mayChooseLeader,
  prdMarkdown,
  prdSectionLabel,
  PRD_TITLE,
  sectionAddable,
  shaping,
  type HubDocument,
  type LeaderDecider,
  type PrdDocument,
} from './opportunities.rules';
import {
  OPPORTUNITY_STORE,
  type OpportunityFacts,
  type OpportunityStorePort,
} from './opportunities.store';
import { deciderFrom } from './opportunity-generator';

const NOT_FOUND = "We couldn't find that Opportunity.";
const NO_DOC = "We couldn't find that document on this Opportunity.";

const toRule = (c: CriterionRow): CriterionRule => ({
  key: c.key,
  label: c.label,
  required: c.required,
  evidenceRule: c.evidenceRule,
  answeredBy: c.answeredBy,
  expertiseTagId: c.expertiseTagId,
});

interface Loaded {
  facts: OpportunityFacts;
  pieces: IdeaPieceRow[];
  criteria: CriterionRow[];
  evidence: EvidenceRow[];
}

/**
 * The Roadmap feed, an Opportunity, its documents and its leader (chunk 08). Every call checks
 * PRODUCT_HUB (rule 8). Everyone who holds it reads the same Roadmap (it is the team's, not one
 * person's); only the person Settings names chooses the leader. Reads only Hub tables and names.
 * No model call: the case paragraph, the numbers and the documents are assembled in code.
 */
@Injectable()
export class OpportunitiesService {
  private readonly logger = LoggerService.getInstance(
    OpportunitiesService.name,
  );

  constructor(
    @Inject(OPPORTUNITY_STORE) private readonly store: OpportunityStorePort,
    @Inject(PIECE_STORE) private readonly pieces: PieceStorePort,
    private readonly settings: ProductHubSettingsService,
    private readonly toggles: FeatureToggleService,
  ) {}

  // ── The feed ─────────────────────────────────────────────────────────────────

  async feed(userId: number) {
    await this.assertHub(userId);
    const [rows, leaderSettings] = await Promise.all([
      this.store.feed(OPPORTUNITY_LIMITS.FEED_MAX),
      this.store.leaderSettings(),
    ]);
    const now = new Date();
    const effective = this.settings.effectiveHolder.bind(this.settings);
    const items = rows.map((r) => ({
      code: r.code,
      ideaId: r.ideaId,
      title: r.title,
      type: r.typeName,
      area: r.area,
      status: feedStatus({
        status: r.status,
        leaderUserId: r.leaderUserId,
      }),
      leader: r.leaderUserId
        ? { userId: Number(r.leaderUserId), name: r.leaderName }
        : null,
      owner: { userId: Number(r.ownerUserId), name: r.ownerName },
      /**
       * Whether choosing its leader waits on me: the Roadmap list's red dot and "Waiting on you".
       * Never for one the old Roadmap import landed as an Opportunity: imported items ask nothing
       * until someone starts them (HP9). It still needs a leader, and Make leader still works.
       */
      youChoose:
        !r.imported &&
        !r.leaderUserId &&
        r.status !== 'revisiting' &&
        mayChooseLeader(
          userId,
          deciderFrom(
            leaderSettings,
            effective,
            Number(r.ownerUserId),
            new Date(r.becameAt),
          ),
          now,
        ),
      pieces: { locked: Number(r.locked), needed: Number(r.needed) },
      becameAt: r.becameAt,
      updatedAt: r.updatedAt,
    }));
    return {
      items,
      counts: {
        all: items.length,
        needsLeader: items.filter((i) => i.status === 'needs_leader').length,
        revisiting: items.filter((i) => i.status === 'revisiting').length,
      },
    };
  }

  // ── One Opportunity ──────────────────────────────────────────────────────────

  async detail(userId: number, code: string) {
    await this.assertHub(userId);
    const loaded = await this.load(code);
    const { facts, pieces, criteria, evidence } = loaded;
    const casePiece = pieces.find((p) => p.pieceKey === CASE_PIECE_KEY) ?? null;
    const caseCriteria = casePiece
      ? criteria.filter((c) => c.criteriaSetId === casePiece.criteriaSetId)
      : [];
    const caseEvidence = casePiece
      ? evidence.filter((e) => e.ideaPieceId === casePiece.id)
      : [];

    const answers = await this.store.answers(facts.ideaId);
    const personAnswers = evidence.filter(
      (e) => e.kind === 'answer' && e.recordedBy === 'person' && !e.withdrawnAt,
    );
    const answerers = [
      ...answers.map((a) => ({ userId: a.userId })),
      ...personAnswers.map((e) => ({ userId: e.recordedByUserId })),
    ];
    const decider = await this.decider(facts);
    const names = await this.store.names([
      facts.ownerUserId,
      ...answerers.map((a) => a.userId!).filter((x) => x != null),
      ...[facts.leaderUserId, facts.leaderChosenBy, decider.userId].filter(
        (x): x is number => x != null,
      ),
    ]);
    const shaped = shaping({
      ideaOwnerUserId: facts.ownerUserId,
      firstMessageAt: facts.ideaCreatedAt,
      caseLockedAt: casePiece?.lockedAt ?? null,
      answers: answerers,
      names,
    });
    const linkedOwners = await this.store.linkedIdeaOwners(facts.ideaId);
    const events = await this.store.events(facts.id);
    const leaderSettings = await this.store.leaderSettings();
    const now = new Date();

    return {
      code: facts.code,
      ideaId: facts.ideaId,
      title: facts.title,
      type: facts.typeName,
      area: facts.area,
      status: feedStatus({
        status: facts.status,
        leaderUserId: facts.leaderUserId,
      }),
      becameAt: facts.becameAt,
      lockedAt: facts.lockedAt,
      case: caseParagraph(
        caseCriteria,
        caseEvidence.map((e) => ({
          criterionKey: e.criterionKey,
          kind: e.kind,
          grade: e.grade,
          quote: e.quote,
          counts: e.counts,
          withdrawn: !!e.withdrawnAt,
          createdAt: e.createdAt,
        })),
      ),
      evidence: evidenceNumbers({
        sourceRefs: caseEvidence
          .filter(
            (e) =>
              e.kind === 'source' &&
              !e.withdrawnAt &&
              e.grade === 'met' &&
              e.counts,
          )
          .map((e) => sourceIdOf(e)),
        linkedIdeaOwners: linkedOwners,
        ideaOwnerUserId: facts.ownerUserId,
      }),
      shapedBy: shaped,
      leader: {
        current: facts.leaderUserId
          ? {
              userId: Number(facts.leaderUserId),
              name: names.get(Number(facts.leaderUserId)) ?? null,
            }
          : null,
        chosenBy: facts.leaderChosenBy
          ? {
              userId: Number(facts.leaderChosenBy),
              name: names.get(Number(facts.leaderChosenBy)) ?? null,
            }
          : null,
        chosenAt: facts.leaderChosenAt,
        decider: decider.userId
          ? {
              userId: decider.userId,
              name: names.get(decider.userId) ?? null,
              reason: decider.reason,
            }
          : { userId: null, name: null, reason: decider.reason },
        canChoose: mayChooseLeader(userId, decider, now),
        asBackup:
          decider.userId !== userId && mayChooseLeader(userId, decider, now),
      },
      /** The agents that write a piece today: anything else is not shown or counted. */
      interviewAgents: [...INTERVIEW_AGENTS],
      /** Each interviewed piece the idea needs, as before (an older admin build reads it). */
      documents: this.sections(loaded)
        .filter((s) => s.needed)
        .map((s) => ({
          pieceKey: s.pieceKey,
          name: s.label,
          state: s.state,
          lockedAt: s.lockedAt,
          met: s.met,
          total: s.total,
        })),
      /**
       * The PRD: one document whose sections are the interviewed pieces. A section the type
       * leaves optional shows as "Add …" where the viewer may add it.
       */
      prd: {
        title: PRD_TITLE,
        sections: this.sections(loaded).map((s) => ({
          ...s,
          addLabel: s.needed ? null : addSectionLabel(s.label),
          canAdd:
            !s.needed &&
            s.addable &&
            mayAddSection(userId, {
              ownerUserId: facts.ownerUserId,
              leaderUserId: facts.leaderUserId,
              productOwnerUserId: leaderSettings?.productOwnerUserId ?? null,
            }),
        })),
      },
      decisions: answers
        .slice(0, OPPORTUNITY_LIMITS.DECISIONS_PAGE)
        .map((a) => ({
          name: a.name,
          question: a.text,
          answer: a.answer,
          piece: prdSectionLabel(a.pieceAgent ?? '', a.pieceName),
          at: a.at,
        })),
      answersCount: shaped.answers,
      log: events.map((e) => ({
        kind: e.kind,
        actor: e.actorUserId
          ? { userId: Number(e.actorUserId), name: e.actorName }
          : null,
        detail: e.detail,
        at: e.createdAt,
      })),
    };
  }

  // ── Documents ────────────────────────────────────────────────────────────────

  async document(userId: number, code: string, pieceKey: string) {
    await this.assertHub(userId);
    const doc = this.documentOf(await this.load(code), pieceKey);
    return {
      ...doc,
      fileName: documentFileName(doc.code, doc.pieceName),
      markdown: documentMarkdown(doc),
    };
  }

  /** The authenticated read Claude Code and downloads use: the document as Markdown. */
  async markdown(userId: number, code: string, pieceKey: string) {
    await this.assertHub(userId);
    const doc = this.documentOf(await this.load(code), pieceKey);
    return {
      fileName: documentFileName(doc.code, doc.pieceName),
      markdown: documentMarkdown(doc),
    };
  }

  /** The whole PRD, every section with its checks and evidence, and its Markdown. */
  async prd(userId: number, code: string) {
    await this.assertHub(userId);
    const doc = this.prdOf(await this.load(code));
    return {
      ...doc,
      fileName: documentFileName(doc.code, PRD_TITLE),
      markdown: prdMarkdown(doc),
    };
  }

  /** The authenticated read Claude Code and downloads use: the whole PRD as Markdown. */
  async prdText(userId: number, code: string) {
    await this.assertHub(userId);
    const doc = this.prdOf(await this.load(code));
    return {
      fileName: documentFileName(doc.code, PRD_TITLE),
      markdown: prdMarkdown(doc),
    };
  }

  private prdOf(loaded: Loaded): PrdDocument {
    return {
      code: loaded.facts.code,
      title: loaded.facts.title,
      sections: this.sections(loaded)
        .filter((s) => s.needed)
        .map((s) => ({
          ...this.documentOf(loaded, s.pieceKey),
          label: s.label,
        })),
    };
  }

  /**
   * Every piece an agent interviews, in Settings' order, under its PRD section name: whether the
   * idea needs it (its type requires it, or a person added it), its state and "n of m" checks met.
   * A piece nothing can write yet is left out, so it is never shown or counted.
   */
  private sections(loaded: Loaded) {
    const { facts, pieces, criteria, evidence } = loaded;
    const interviewed: readonly string[] = INTERVIEW_AGENTS;
    return [...pieces]
      .filter((p) => interviewed.includes(p.pieceAgent))
      .sort((a, b) => a.piecePosition - b.piecePosition)
      .map((p) => {
        const rules = criteria
          .filter((c) => c.criteriaSetId === p.criteriaSetId)
          .map(toRule);
        const outcomes = pieceOutcomes(
          rules,
          evidence.filter((e) => e.ideaPieceId === p.id),
        );
        return {
          pieceKey: p.pieceKey,
          ideaPieceId: p.id,
          label: prdSectionLabel(p.pieceAgent, p.pieceName),
          needed: p.needed === true,
          requirement: p.requirement,
          addable: sectionAddable({
            agent: p.pieceAgent,
            requirement: p.requirement,
            needed: p.needed,
            ideaState: facts.ideaState ?? 'opportunity',
            interviewed,
          }),
          state: p.state,
          lockedAt: p.lockedAt,
          met: outcomes.filter((o) => o.verdict === 'met').length,
          total: rules.length,
        };
      })
      .filter((s) => s.needed || s.addable);
  }

  private documentOf(loaded: Loaded, pieceKey: string): HubDocument {
    const { facts, pieces, criteria, evidence } = loaded;
    const piece = pieces.find(
      (p) => p.pieceKey === pieceKey && p.needed !== false,
    );
    if (!piece) throw new NotFoundException(NO_DOC);
    const rows = criteria
      .filter((c) => c.criteriaSetId === piece.criteriaSetId)
      .sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));
    const own = evidence.filter((e) => e.ideaPieceId === piece.id);
    const outcomes = pieceOutcomes(rows.map(toRule), own);
    const verdict = new Map(outcomes.map((o) => [o.key, o.verdict]));
    return {
      code: facts.code,
      title: facts.title,
      pieceKey: piece.pieceKey,
      pieceName: piece.pieceName,
      state: piece.state,
      lockedAt: piece.lockedAt,
      criteriaVersion: piece.criteriaVersion,
      met: outcomes.filter((o) => o.verdict === 'met').length,
      total: rows.length,
      sections: rows.map((c) => ({
        key: c.key,
        label: c.label,
        check: c.check,
        required: c.required,
        verdict: verdict.get(c.key) ?? 'missing',
        evidence: own
          .filter((e) => e.criterionKey === c.key && !e.withdrawnAt)
          .map((e) => ({
            kind: e.kind,
            grade: e.grade,
            text: e.quote,
            sourceLabel: e.sourceLabel,
            sourceRef: e.sourceRef,
            by:
              e.recordedBy === 'person'
                ? e.recordedByName
                : e.recordedBy === 'judge'
                  ? 'Checked by the Hub'
                  : 'Found by the Hub',
            at: e.createdAt,
            counts: e.counts,
          })),
      })),
    };
  }

  // ── Choosing a leader ────────────────────────────────────────────────────────

  /** The people the decider may pick from: the same options as passing (toggle holders while Dark). */
  async leaderOptions(userId: number, code: string) {
    await this.assertHub(userId);
    const loaded = await this.load(code);
    await this.assertChooser(userId, loaded.facts);
    const eligible = await this.eligible();
    const answers = await this.store.answers(loaded.facts.ideaId);
    const answeredBy = new Map<number, number>();
    for (const a of answers) {
      if (a.userId == null) continue;
      answeredBy.set(a.userId, (answeredBy.get(a.userId) ?? 0) + 1);
    }
    for (const e of loaded.evidence) {
      if (
        e.kind === 'answer' &&
        e.recordedBy === 'person' &&
        e.recordedByUserId != null &&
        !e.withdrawnAt
      ) {
        answeredBy.set(
          e.recordedByUserId,
          (answeredBy.get(e.recordedByUserId) ?? 0) + 1,
        );
      }
    }
    const names = await this.store.names([...eligible]);
    const people = [...eligible].map((id) => {
      const n = answeredBy.get(id) ?? 0;
      const raised = id === loaded.facts.ownerUserId;
      return {
        userId: id,
        name: names.get(id) ?? null,
        suggested: n > 0 || raised,
        why: raised
          ? n > 0
            ? `raised it and answered ${n}`
            : 'raised it'
          : n > 0
            ? `answered ${n === 1 ? '1 question' : `${n} questions`}`
            : null,
        current: id === loaded.facts.leaderUserId,
        answered: n,
      };
    });
    people.sort(
      (a, b) =>
        Number(b.suggested) - Number(a.suggested) ||
        b.answered - a.answered ||
        (a.name ?? '').localeCompare(b.name ?? '') ||
        a.userId - b.userId,
    );
    return {
      people: people.map((p) => ({
        userId: p.userId,
        name: p.name,
        suggested: p.suggested,
        why: p.why,
        current: p.current,
      })),
    };
  }

  async chooseLeader(userId: number, code: string, leaderUserId: unknown) {
    await this.assertHub(userId);
    const leader = Number(leaderUserId);
    if (!Number.isInteger(leader) || leader <= 0) {
      throw new BadRequestException('Choose who leads it.');
    }
    const loaded = await this.load(code);
    const { facts } = loaded;
    await this.assertChooser(userId, facts);
    if (facts.leaderUserId === leader) return this.detail(userId, code);
    if (!(await this.eligible()).has(leader)) {
      throw new BadRequestException(
        "That person can't lead it: only people with the Product Hub on can, while it's in development.",
      );
    }
    const applied = await this.store.setLeader({
      opportunityId: facts.id,
      expectedLeader: facts.leaderUserId ?? null,
      leaderUserId: leader,
      by: userId,
    });
    if (!applied) {
      throw new ConflictException(
        'Someone changed the leader just now. Look again before you choose.',
      );
    }
    this.logger.info(
      `[PRODUCT_HUB_LEADER] code=${facts.code} from=${facts.leaderUserId ?? 'none'} to=${leader} by=${userId}`,
    );
    if (leader !== userId && (await this.hasHub(leader))) {
      await this.store.notify({
        userId: leader,
        kind: 'leading',
        ideaId: facts.ideaId,
        questionId: null,
        actorUserId: userId,
        opportunityId: facts.id,
        text: `You lead ${facts.code} "${facts.title}". You choose how it's built and own the result.`,
      });
    }
    return this.detail(userId, code);
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async load(code: string): Promise<Loaded> {
    const clean = typeof code === 'string' ? code.trim().slice(0, 20) : '';
    const facts = clean ? await this.store.byCode(clean) : null;
    if (!facts) throw new NotFoundException(NOT_FOUND);
    const { pieces, criteria, evidence } = await this.pieces.read(
      facts.ideaId,
      async (tx) => {
        const ps = await tx.pieces();
        const cs = await tx.criteria([
          ...new Set(ps.map((p) => p.criteriaSetId)),
        ]);
        const ev = await tx.evidence();
        return { pieces: ps, criteria: cs, evidence: ev };
      },
    );
    return {
      facts: {
        ...facts,
        leaderUserId:
          facts.leaderUserId == null ? null : Number(facts.leaderUserId),
        leaderChosenBy:
          facts.leaderChosenBy == null ? null : Number(facts.leaderChosenBy),
        ownerUserId: Number(facts.ownerUserId),
      },
      pieces,
      criteria,
      evidence,
    };
  }

  private async decider(facts: OpportunityFacts): Promise<LeaderDecider> {
    return deciderFrom(
      await this.store.leaderSettings(),
      this.settings.effectiveHolder.bind(this.settings),
      facts.ownerUserId,
      new Date(facts.becameAt),
    );
  }

  private async assertChooser(userId: number, facts: OpportunityFacts) {
    const decider = await this.decider(facts);
    if (mayChooseLeader(userId, decider, new Date())) return;
    const who =
      decider.reason === 'product_owner'
        ? 'the product owner'
        : decider.reason === 'idea_owner'
          ? "the idea's owner"
          : 'the person Settings names';
    throw new ForbiddenException(
      `Only ${who} chooses this Opportunity's leader (Settings › Decisions).`,
    );
  }

  /** Platform admins who hold PRODUCT_HUB: the same people passing offers (chunk 07). */
  private async eligible(): Promise<Set<number>> {
    const [holders, people] = await Promise.all([
      this.toggles
        .listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB)
        .catch(() => [] as number[]),
      this.settings.peopleOptions(),
    ]);
    const admins = new Set(people.map((p) => p.userId));
    const out = new Set<number>();
    for (const id of holders) {
      if (admins.has(id) && (await this.hasHub(id))) out.add(id);
    }
    return out;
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
