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
import {
  HUB_BUILDER,
  releaseReady,
  withBuild,
  type HubBuildState,
  type HubBuilderPort,
} from './opportunity-builder.port';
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
import {
  CASE_PIECE_KEY,
  MANUAL_LIMITS,
  OPPORTUNITY_LIMITS,
} from './opportunities.constants';
import {
  addSectionLabel,
  caseParagraph,
  decisionLog,
  documentFileName,
  documentMarkdown,
  evidenceNumbers,
  feedStatus,
  mayAddSection,
  mayChooseLeader,
  mayUpdateRoadmap,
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
import { checkViewEvidence } from '../prd-document/prd-document.rules';
import {
  OUTCOME_STORE,
  type OutcomeStorePort,
} from '../outcomes/outcomes.store';
import { HubBetResultsService } from '../outcomes/bet-result.service';
import {
  PAGE_CHANGE_STORE,
  type PageChangeStorePort,
} from '../shelf/page-changes.store';
import type { StrategyStatement } from '../interview/interview.rules';
import {
  STRATEGY_LINK,
  type StrategyLinkPort,
} from '../interview/strategy-link.service';
import {
  OLD_ROADMAP_LINK,
  type OldItemView,
  type OldRoadmapLinkPort,
} from './old-roadmap-link';
import {
  bornStage,
  stageSince,
  HUB_STAGES,
  needsLeader,
  type HubStage,
} from './opportunity-stage.rules';

const NOT_FOUND = "We couldn't find that PRD.";
const NO_DOC = "We couldn't find that document on this PRD.";
/** Chunk 10d: an imported Opportunity's shared fields are changed on its old Roadmap item. */
export const OLD_OWNS =
  'This PRD came from the old Roadmap: change it there, through its own controls.';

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
    @Inject(OLD_ROADMAP_LINK) private readonly oldLink: OldRoadmapLinkPort,
    /** Chunk 10p: the strategy's bets, to say which one a bet decision serves. */
    @Optional()
    @Inject(STRATEGY_LINK)
    private readonly strategy?: StrategyLinkPort,
    /** 12-15: the build state of a linked Builder session (absent in older specs). */
    @Optional()
    @Inject(HUB_BUILDER)
    private readonly builder?: HubBuilderPort,
    /** 12-25: whether it solved the problem (absent in older specs). */
    @Optional()
    @Inject(OUTCOME_STORE)
    private readonly outcomes?: Pick<OutcomeStorePort, 'of'>,
    /** 12-30: whether each released PRD's bet paid off (absent in older specs). */
    @Optional() private readonly bets?: HubBetResultsService,
    /** 12-30: a change to its bet that waits, or was decided (absent in older specs). */
    @Optional()
    @Inject(PAGE_CHANGE_STORE)
    private readonly changes?: Pick<PageChangeStorePort, 'latest'>,
  ) {}

  /** Linked sessions' build state; empty when Builder can't be read (the page still renders). */
  private async builds(ids: (string | null | undefined)[]) {
    const wanted = ids.filter((x): x is string => !!x);
    if (!this.builder || !wanted.length)
      return new Map<string, HubBuildState>();
    return this.builder.states(wanted).catch((e) => {
      this.logger.warn(
        `[PRODUCT_HUB_OPPORTUNITY] build state unavailable: ${(e as Error)?.message}`,
      );
      return new Map<string, HubBuildState>();
    });
  }

  /** Each released PRD's result by its code; empty when they can't be read (the board still renders). */
  private async results() {
    const all = await this.bets?.all().catch((e) => {
      this.logger.warn(
        `[PRODUCT_HUB_OPPORTUNITY] results unavailable: ${(e as Error)?.message}`,
      );
      return [];
    });
    return new Map(
      (all ?? [])
        .filter((x) => x.bet.releasedAt)
        .map(({ bet, result }) => [
          bet.code,
          { state: result.state, verdict: result.verdict },
        ]),
    );
  }

  /** The Opportunity's build as the page and board show it (null until it is sent). */
  private buildView(stage: HubStage, build: HubBuildState | undefined) {
    if (!build) return null;
    return {
      sessionId: build.sessionId,
      status: build.status,
      started: build.started,
      prs: build.prs,
      /** Its PRs are merged: the page offers Mark released (a person's click). */
      releaseReady: releaseReady(stage, build),
    };
  }

  /** People's names, for the Roadmap's order. */
  names(userIds: number[]) {
    return this.store.names(userIds);
  }

  // ── The feed ─────────────────────────────────────────────────────────────────

  async feed(userId: number) {
    await this.assertHub(userId);
    const [rows, leaderSettings] = await Promise.all([
      this.store.feed(OPPORTUNITY_LIMITS.FEED_MAX),
      this.store.leaderSettings(),
    ]);
    // Chunk 10d: an imported Opportunity reads its old Roadmap row (the one source of truth).
    const old = await this.oldLink.views(
      userId,
      rows.filter((r) => r.imported).map((r) => r.code),
    );
    const builds = await this.builds(
      rows.filter((r) => !r.imported).map((r) => r.builderSessionId),
    );
    const results = await this.results();
    const items = rows.map((r) => {
      const o = r.imported ? old.get(r.code.toUpperCase()) : undefined;
      const build = r.builderSessionId
        ? builds.get(r.builderSessionId)
        : undefined;
      const stage: HubStage = o ? o.stage : withBuild(bornStage(r), build);
      const leader = o
        ? o.lead
        : r.leaderUserId
          ? { userId: Number(r.leaderUserId), name: r.leaderName }
          : null;
      return {
        code: r.code,
        ideaId: r.ideaId,
        title: o?.title ?? r.title,
        type: r.typeName,
        area: r.area,
        status: feedStatus({
          status: r.status,
          leaderUserId: leader?.userId ?? null,
          stage,
        }),
        /** To build, Building, Released, Not pursuing or Archived (chunk 10d). */
        stage,
        /** Imported from the old Roadmap: its stage, title and leader are its old item's. */
        imported: !!r.imported,
        leader,
        owner: { userId: Number(r.ownerUserId), name: r.ownerName },
        /**
         * Whether choosing its leader waits on me: the Roadmap list's red dot and "Waiting on you".
         * Never for one the old Roadmap import landed as an Opportunity: imported items ask nothing
         * until someone starts them (HP9), and their leader is the old Roadmap's builder. Never once
         * it is Released, Not pursuing or Archived.
         */
        youChoose:
          !r.imported &&
          !leader &&
          needsLeader(stage, false) &&
          r.status !== 'revisiting' &&
          mayChooseLeader(
            userId,
            deciderFrom(leaderSettings, {
              ideaOwnerId: Number(r.ownerUserId),
              leaderUserId: null,
            }),
          ),
        pieces: { locked: Number(r.locked), needed: Number(r.needed) },
        plannedMonth: o ? o.plannedMonth : (r.plannedMonth ?? null),
        size: o ? o.size : (r.size ?? null),
        becameAt: r.becameAt,
        updatedAt: r.updatedAt,
        /** The Roadmap list's order (chunk 10d): newest activity first. */
        activityAt: r.activityAt ?? r.updatedAt,
        /**
         * Revamp R4b, the board: since when it has been in its stage (null for an imported one,
         * whose stage history is the old Roadmap's), when it was released, and its goal.
         * 12-15: an imported one's release date is its old item's, so the board's Released
         * column can order every release, old Roadmap ones included, newest first.
         */
        stageSince: o ? null : stageSince(r),
        releasedAt: o ? o.releasedAt : (r.releasedAt ?? null),
        goalId: o ? null : (r.goalId ?? null),
        /** 12-30: whether its bet paid off; null while it is open, or with no bet. */
        result: stage === 'released' ? (results.get(r.code) ?? null) : null,
        /** 12-15: its Builder session, once sent: status, PRs, and whether to offer Mark released. */
        build: o ? null : this.buildView(stage, build),
      };
    });
    const byStage = Object.fromEntries(
      HUB_STAGES.map((st) => [st, items.filter((i) => i.stage === st).length]),
    ) as Record<HubStage, number>;
    return {
      items,
      counts: {
        all: items.length,
        needsLeader: items.filter((i) => i.status === 'needs_leader').length,
        revisiting: items.filter((i) => i.status === 'revisiting').length,
        ...byStage,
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
    // Hub-fixes 12-10: the PRD's Summary once one is written (it is rewritten when an answer is
    // corrected); until then the case paragraph assembled from the case piece's quotes.
    const prdSummary = await this.store
      .prdSummary(facts.ideaId)
      .catch(() => null);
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
    // The Decision log reads the same answers "Thanks to" and the PRD credit (audit #7).
    const pieceOf = new Map(pieces.map((p) => [p.id, p]));
    const checkLabel = new Map(
      criteria.map((c) => [`${c.criteriaSetId}:${c.key}`, c.label]),
    );
    const log = decisionLog(
      answers.map((a) => ({
        userId: a.userId ?? null,
        name: a.name,
        question: a.text,
        answer: a.answer,
        piece: prdSectionLabel(a.pieceAgent ?? '', a.pieceName),
        at: a.at,
      })),
      personAnswers
        .filter((e) => !!e.quote)
        .map((e) => {
          const p = pieceOf.get(e.ideaPieceId);
          return {
            userId: e.recordedByUserId,
            name:
              (e.recordedByUserId != null
                ? names.get(Number(e.recordedByUserId))
                : null) ??
              e.recordedByName ??
              null,
            question:
              checkLabel.get(`${e.criteriaSetId}:${e.criterionKey}`) ??
              e.criterionKey,
            answer: e.quote!,
            piece: p ? prdSectionLabel(p.pieceAgent, p.pieceName) : null,
            at: e.createdAt,
          };
        }),
    );
    const linkedOwners = await this.store.linkedIdeaOwners(facts.ideaId);
    const generatedDraftId = facts.imported
      ? null
      : await this.store.generatedDraftOf(facts.id);
    const events = await this.store.events(facts.id);
    const outcomeChecks = facts.imported
      ? []
      : ((await this.outcomes?.of(facts.id)) ?? []);
    const read = facts.imported ? null : await this.bets?.one(facts.id);
    const change = read ? await this.changes?.latest(facts.id) : null;
    const leaderSettings = await this.store.leaderSettings();
    const old = facts.imported ? await this.oldItem(userId, facts.code) : null;
    const build = old
      ? undefined
      : (await this.builds([facts.builderSessionId])).get(
          facts.builderSessionId ?? '',
        );
    const stage: HubStage = old
      ? old.stage
      : withBuild(bornStage(facts), build);
    const leaderNow = old
      ? old.lead
      : facts.leaderUserId
        ? {
            userId: Number(facts.leaderUserId),
            name: names.get(Number(facts.leaderUserId)) ?? null,
          }
        : null;
    const lifecycleNames = old
      ? new Map<number, string | null>()
      : await this.store.names(
          [
            facts.stageOverrideBy,
            facts.releasedBy,
            facts.notPursuingBy,
            facts.archivedBy,
          ]
            .filter((x): x is number => x != null)
            .map(Number),
        );
    const who = (id: number | null | undefined) =>
      id == null
        ? null
        : { userId: Number(id), name: lifecycleNames.get(Number(id)) ?? null };
    const mayAct =
      !old && mayUpdateRoadmap(userId, decider, facts.leaderUserId);

    return {
      code: facts.code,
      ideaId: facts.ideaId,
      title: old?.title ?? facts.title,
      type: facts.typeName,
      area: facts.area,
      status: feedStatus({
        status: facts.status,
        leaderUserId: leaderNow?.userId ?? null,
        stage,
      }),
      /** To build, Building, Released, Not pursuing or Archived (chunk 10d). */
      stage,
      /**
       * Imported from the old Roadmap: its old item is the one source of truth. The page reads and
       * changes it through the old Roadmap's own routes (and its `can` rules); null for a Hub-born one.
       */
      old: old
        ? {
            code: old.code,
            ideaStage: old.ideaStage,
            leadFromOwner: old.leadFromOwner,
            source: old.source,
          }
        : null,
      /** A Hub-born Opportunity's details and lifecycle; an imported one's come from `old`'s item. */
      details: old
        ? {
            plannedMonth: old.plannedMonth,
            size: old.size,
            goal: old.goal,
            releasedAt: old.releasedAt,
            releasedBy: null,
            stageSetBy: null,
            notPursuing: null,
            archivedAt: null,
            archivedBy: null,
            stopReason: null,
            stopNote: null,
          }
        : {
            plannedMonth: facts.plannedMonth ?? null,
            size: facts.size ?? null,
            goal:
              facts.goalId && facts.goalName
                ? { id: facts.goalId, name: facts.goalName }
                : null,
            releasedAt: facts.releasedAt ?? null,
            releasedBy: who(facts.releasedBy),
            stageSetBy: facts.stageOverride
              ? { ...who(facts.stageOverrideBy), at: facts.stageOverrideAt }
              : null,
            notPursuing: facts.notPursuingAt
              ? {
                  reason: facts.notPursuingReason ?? '',
                  at: facts.notPursuingAt,
                  by: who(facts.notPursuingBy),
                }
              : null,
            archivedAt: facts.archivedAt ?? null,
            archivedBy: who(facts.archivedBy),
            /** 12-25: why work stopped, and an archive's note; null on older rows. */
            stopReason: facts.stopReason ?? null,
            stopNote: facts.stopNote ?? null,
          },
      /**
       * What I may change on a Hub-born Opportunity: its owner, its leader and who chooses leaders.
       * Marking it released is its leader's alone (12-23).
       */
      can: {
        edit: mayAct,
        release: !old && !!facts.leaderUserId && userId === facts.leaderUserId,
      },
      /** 12-15: its Builder session, once sent (null before, and for an imported one). */
      build: this.buildView(stage, build),
      becameAt: facts.becameAt,
      lockedAt: facts.lockedAt,
      // 12-15: one made by hand has no case piece; its own words are its case.
      case:
        prdSummary ??
        (!casePiece && facts.words?.trim() ? facts.words.trim() : null) ??
        caseParagraph(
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
        current: leaderNow,
        /** The leader is the old Roadmap's builder (or, read-only, its owner): changed there. */
        fromOldRoadmap: !!old,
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
              // Why the reader chooses, when they do: it's their idea, or Settings names them.
              reason: !mayChooseLeader(userId, decider)
                ? decider.reason
                : userId === facts.ownerUserId
                  ? ('idea_owner' as const)
                  : ('person' as const),
            }
          : { userId: null, name: null, reason: decider.reason },
        canChoose: !old && mayChooseLeader(userId, decider),
      },
      /** The agents that write a piece today: anything else is not shown or counted. */
      interviewAgents: [...INTERVIEW_AGENTS],
      // Chunk 13g: set when a product owner accepted it from the Hub agent's draft; its PRD is
      // that draft, written without an interview.
      generatedDraftId,
      /** 12-25: the figure at its accept, and each time it was asked whether it solved the problem. */
      outcome:
        facts.figureBefore || outcomeChecks.length
          ? { figureBefore: facts.figureBefore ?? null, checks: outcomeChecks }
          : null,
      /** 12-30: the bet it was approved on and what its metric did since. */
      bet: read
        ? {
            bet: read.bet.page.bet,
            metric: read.bet.page.metric,
            check: read.bet.page.check.kind,
            effort: read.bet.page.effort,
            /** Whoever may change it on the Roadmap may ask, until it is released or closed. */
            mayChange:
              mayAct &&
              !facts.releasedAt &&
              !facts.archivedAt &&
              !facts.notPursuingAt,
            decides: !!decider.ownerIds?.includes(userId),
            change: change
              ? {
                  status: change.status,
                  changed: change.changed,
                  why: change.why,
                  bet: change.page.bet,
                  metric: change.page.metric,
                  effort: change.page.effort.size,
                  askedByName: change.askedByName,
                  askedAt: change.askedAt,
                  decidedByName: change.decidedByName,
                  decidedAt: change.decidedAt,
                  comment: change.comment,
                }
              : null,
            ...read.result,
          }
        : null,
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
      decisions: log.slice(0, OPPORTUNITY_LIMITS.DECISIONS_PAGE).map((d) => ({
        name: d.name,
        question: d.question,
        answer: d.answer,
        piece: d.piece,
        at: d.at,
      })),
      answersCount: log.length,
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
    const doc = this.prdOf(await this.load(code), await this.statements());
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

  private prdOf(
    loaded: Loaded,
    statements: StrategyStatement[] = [],
  ): PrdDocument {
    return {
      code: loaded.facts.code,
      title: loaded.facts.title,
      sections: this.sections(loaded)
        .filter((s) => s.needed)
        .map((s) => ({
          ...this.documentOf(loaded, s.pieceKey, statements),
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
          /** Experiments a check was settled on: its evidence is still to come (owner, 12-09). */
          evidenceToGather: outcomes.flatMap((o) =>
            o.verdict === 'met' && o.settledBy?.by === 'plan'
              ? [o.settledBy.plan]
              : [],
          ),
        };
      })
      .filter((s) => s.needed || s.addable);
  }

  private documentOf(
    loaded: Loaded,
    pieceKey: string,
    statements: StrategyStatement[] = [],
  ): HubDocument {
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
    const settled = new Map(outcomes.map((o) => [o.key, o.settledBy ?? null]));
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
        settledBy: settled.get(c.key) ?? null,
        evidence: own
          .filter((e) => e.criterionKey === c.key && !e.withdrawnAt)
          .map((e) => {
            // Chunk 10p: a readable source (never a raw id) and a bet decision in plain words.
            const shown = checkViewEvidence(e, statements);
            return {
              kind: e.kind,
              grade: e.grade,
              text: shown.text,
              sourceLabel: e.sourceLabel,
              sourceRef: e.sourceRef,
              source: shown.source,
              by:
                e.recordedBy === 'person'
                  ? e.recordedByName
                  : e.recordedBy === 'judge'
                    ? 'Checked by the Hub'
                    : 'Found by the Hub',
              at: e.createdAt,
              counts: e.counts,
            };
          }),
      })),
    };
  }

  private async statements(): Promise<StrategyStatement[]> {
    if (!this.strategy) return [];
    return (
      (await this.strategy.statements().catch(() => null))?.statements ?? []
    );
  }

  // ── Choosing a leader ────────────────────────────────────────────────────────

  /**
   * The people the decider may pick from: everyone the Hub's pickers offer (12-14: not only
   * those with the Product Hub on, so a leader can be chosen before their Hub is switched on; they
   * are told only once they have it). Two people with the same name are told apart by email.
   */
  async leaderOptions(userId: number, code: string) {
    await this.assertHub(userId);
    const loaded = await this.load(code);
    await this.assertChooser(userId, loaded.facts);
    const leadable = await this.leadable();
    const holders = new Set<number>();
    for (const p of leadable)
      if (await this.hasHub(p.userId)) holders.add(p.userId);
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
    const names = new Map(leadable.map((p) => [p.userId, p.name]));
    const seen = new Map<string, number>();
    for (const p of leadable) {
      const k = (p.name ?? '').trim().toLowerCase();
      if (k) seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    const twins = leadable
      // Two people sharing a name, and (12-24) an account with no name at all.
      .filter(
        (p) =>
          !(p.name ?? '').trim() ||
          (seen.get((p.name ?? '').trim().toLowerCase()) ?? 0) > 1,
      )
      .map((p) => p.userId);
    const emails = twins.length
      ? await this.settings.emailsOf(twins).catch(() => new Map())
      : new Map<number, string | null>();
    const people = leadable.map(({ userId: id }) => {
      const n = answeredBy.get(id) ?? 0;
      const raised = id === loaded.facts.ownerUserId;
      const hasHub = holders.has(id);
      const why = raised
        ? n > 0
          ? `raised it and answered ${n}`
          : 'raised it'
        : n > 0
          ? `answered ${n === 1 ? '1 question' : `${n} questions`}`
          : null;
      return {
        userId: id,
        name: names.get(id) ?? null,
        suggested: n > 0 || raised,
        why: hasHub
          ? why
          : [why, 'Product Hub not on for them yet']
              .filter(Boolean)
              .join(' · '),
        email: (emails.get(id) as string | null | undefined) ?? null,
        current: id === loaded.facts.leaderUserId,
        answered: n,
        hasHub,
      };
    });
    people.sort(
      (a, b) =>
        Number(b.suggested) - Number(a.suggested) ||
        Number(b.hasHub) - Number(a.hasHub) ||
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
        email: p.email,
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
    if (facts.imported) throw new BadRequestException(OLD_OWNS);
    await this.assertChooser(userId, facts);
    if (facts.leaderUserId === leader) return this.detail(userId, code);
    if (!(await this.leadable()).some((p) => p.userId === leader)) {
      throw new BadRequestException(
        "That person can't lead it. Choose someone from the list.",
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

  // ── 12-15: New Opportunity, for work that's already decided ──────────────────

  /**
   * An Opportunity made by hand: a title, the problem, what's in scope and (optionally) its
   * leader. It skips the interview and joins the flow at To build, where it is accepted for
   * building like any other. Its idea holds the words, so the page and Builder read them.
   */
  async createManual(
    userId: number,
    body: {
      title?: unknown;
      problem?: unknown;
      scope?: unknown;
      leaderUserId?: unknown;
    },
  ) {
    await this.assertHub(userId);
    if (!this.store.createManual)
      throw new BadRequestException('New PRD is not available yet.');
    const clean = (v: unknown) =>
      typeof v === 'string' ? v.replace(/\s+\n/g, '\n').trim() : '';
    const title = clean(body.title).replace(/\s+/g, ' ');
    const problem = clean(body.problem);
    const scope = clean(body.scope);
    if (title.length < 3)
      throw new BadRequestException('Give it a title of a few words.');
    if (title.length > MANUAL_LIMITS.TITLE_MAX)
      throw new BadRequestException(
        `Keep the title to ${MANUAL_LIMITS.TITLE_MAX} characters.`,
      );
    if (!problem)
      throw new BadRequestException(
        'Say what problem it solves, and for whom.',
      );
    const words = scope ? `${problem}\n\nIn scope: ${scope}` : problem;
    if (words.length > MANUAL_LIMITS.WORDS_MAX)
      throw new BadRequestException(
        `Keep the problem and scope to ${MANUAL_LIMITS.WORDS_MAX} characters.`,
      );
    let leader: number | null = null;
    if (body.leaderUserId != null && body.leaderUserId !== '') {
      leader = Number(body.leaderUserId);
      if (!(await this.leadable()).some((p) => p.userId === leader))
        throw new BadRequestException(
          "That person can't lead it. Choose someone from the list.",
        );
    }
    const made = await this.store.createManual({
      ownerUserId: userId,
      title,
      words,
      leaderUserId: leader,
    });
    this.logger.info(
      `[PRODUCT_HUB_OPPORTUNITY] manual code=${made.code} by=${userId} leader=${leader ?? 'none'}`,
    );
    if (leader != null && leader !== userId && (await this.hasHub(leader))) {
      await this.store.notify({
        userId: leader,
        kind: 'leading',
        ideaId: made.ideaId,
        questionId: null,
        actorUserId: userId,
        opportunityId: made.opportunityId,
        text: `You lead ${made.code} "${title}". You choose how it's built and own the result.`.slice(
          0,
          OPPORTUNITY_LIMITS.TEXT_MAX,
        ),
      });
    }
    return this.detail(userId, made.code);
  }

  // ── Chunk 10d: who may change a Hub-born Opportunity ─────────────────────────

  /**
   * A Hub-born Opportunity and whether this person may change it (its owner, its leader, or who
   * chooses leaders). An imported one is refused: its old Roadmap item owns those fields.
   */
  async actor(userId: number, code: string) {
    await this.assertHub(userId);
    const { facts } = await this.load(code);
    if (facts.imported) throw new BadRequestException(OLD_OWNS);
    const decider = await this.decider(facts);
    const chooses = mayChooseLeader(userId, decider);
    const mayAct = mayUpdateRoadmap(userId, decider, facts.leaderUserId);
    const mayRelease = !!facts.leaderUserId && userId === facts.leaderUserId;
    return { facts, mayAct, mayRelease, chooses };
  }

  /** The people it can be handed to or who can be @mentioned: the same list as every picker. */
  hubPeople() {
    return this.leadable();
  }

  /** Whether this person may lead an Opportunity: the same people Make leader offers. */
  async mayLead(userId: number) {
    return (await this.leadable()).some((p) => p.userId === userId);
  }

  /** Whether this person holds PRODUCT_HUB (an @mention notifies only them). */
  holdsHub(userId: number) {
    return this.hasHub(userId);
  }

  private async oldItem(
    userId: number,
    code: string,
  ): Promise<OldItemView | null> {
    return (
      (await this.oldLink.views(userId, [code])).get(code.toUpperCase()) ?? null
    );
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
        imported: !!facts.imported,
      },
      pieces,
      criteria,
      evidence,
    };
  }

  private async decider(facts: OpportunityFacts): Promise<LeaderDecider> {
    return deciderFrom(await this.store.leaderSettings(), {
      ideaOwnerId: facts.ownerUserId,
      leaderUserId: facts.leaderUserId,
    });
  }

  private async assertChooser(userId: number, facts: OpportunityFacts) {
    const decider = await this.decider(facts);
    if (mayChooseLeader(userId, decider)) return;
    const who =
      decider.reason === 'idea_owner'
        ? "the idea's owner"
        : 'whoever Settings names';
    throw new ForbiddenException(`Only ${who} chooses this PRD's leader.`);
  }

  /** Who may lead an Opportunity: everyone the Hub's pickers offer. */
  private leadable() {
    return this.settings.peopleOptions();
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
