import type {
  GoalOpportunity,
  PlanRow,
  TriedOpportunity,
} from './manage.rules';
import { spread } from '../ranking/ranking.rules';
import type { HubMetric } from '../shelf/metrics.rules';
import { type OnePage, withOnePage } from '../shelf/one-page.rules';
import type { LessonOutcome } from './agent-lessons.rules';
import type { HubJobs } from '../roles/hub-roles.rules';
import type { CheckAsk } from '../roles/hub-roles.rules';
import { loadHubJobs } from '../roles/hub-roles.store';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { excludeTestTenants } from 'src/analytics/util/test-tenant.util';
import { returnedRows } from '../front-door/hub-events';
import { SqlOpportunityTx } from '../opportunities/opportunities.store';
import { rowIdeaStage } from '../opportunities/old-roadmap-link';
import {
  bornStage,
  hubStageOf,
  type BornLifecycle,
} from '../opportunities/opportunity-stage.rules';
import { IDEA_LOCK_NAMESPACE } from '../pieces/pieces.constants';
import {
  emptyContent,
  type PrdDocBody,
} from '../prd-document/prd-document.rules';
import { PRD_SECTION_OF_CHECK } from '../prd-document/prd-document.constants';
import { SqlPieceTx } from '../pieces/pieces.store';
import { meetsLock, pieceOutcomes } from '../pieces/pieces.rules';
import type { AskKind, Doubt, WaitingFor } from './ask.constants';
import type { AcceptedExample, HeldIdea } from './ask.rules';
import { caseEvidence, HUB_AGENT_CHECK } from './case-evidence.rules';
import {
  GENERATOR_LIMITS as L,
  HUB_AGENT_AUTHOR,
  HUB_AGENT_EDIT_USER_ID,
} from './generator.constants';
import type {
  CandidateBucket,
  CandidateReaction,
  GeneratedDraftState,
  GenerationRunStatus,
  GenerationTrigger,
  RecipientReason,
} from './generator.constants';
import {
  signalMix,
  type GateCandidate,
  type GateDraft,
  type GateSignal,
  type NoteTopic,
} from './generator.rules';

import {
  prdBodyText,
  prdSectionsText,
  REJECTED_PRD_LIMITS,
  withMiniPrd,
  type MiniPrd,
} from './mini-prd.rules';

export const GENERATOR_STORE = Symbol('GENERATOR_STORE');

export interface GenerationRunRow {
  id: string;
  trigger: GenerationTrigger;
  scheduledFor: string | null;
  requestedBy: number | null;
  requestedByName?: string | null;
  status: GenerationRunStatus;
  stopReason: string | null;
  capUsd: number;
  spendUsd: number | null;
  toolSpendUsd: number;
  maxDrafts: number;
  inputCounts: Record<string, number>;
  inputRefs: GenerationInputRefs;
  seenRefs: string[];
  settings: Record<string, unknown>;
  report: Record<string, unknown> | null;
  startedAt: Date;
  finishedAt: Date | null;
}

/** What the gate checks a run's citations against (kept on the run row). */
export interface GenerationInputRefs {
  notes?: {
    id: string;
    person: boolean;
    authorUserId: number | null;
    /** A Roadmap idea read in place (its id is the idea's, not a note's). */
    idea?: boolean;
    /** 12-23: a saved plan: a draft citing it meets the evidence bar by itself. */
    plan?: boolean;
  }[];
  decisionIds?: string[];
  opportunityCodes?: string[];
  people?: number[];
  open?: { title: string }[];
  rejected?: { title: string; sources: string[] }[];
  /** Piece 7: the sourceRefs of the signals packed for this run (a draft may cite only these). */
  signals?: string[];
  /** Piece 12: the Opportunity case sent to this run, and the idea types (key → id). */
  case?: {
    criteriaSetId: string;
    criteria: { key: string; required: boolean }[];
  };
  typeIds?: Record<string, string>;
  /** 12-23: the version of How things get decided whose definitions this run was given. */
  rulesVersion?: number;
  /** Piece 8: the lanes sent (a candidate may name only these). */
  laneIds?: string[];
  /** 12-29: the metrics sent, as they stood then. */
  metrics?: HubMetric[];
  /** The run was asked for bets on the number their own work moves. */
  directResult?: boolean;
  /** Piece 9: a candidate run's 👍 candidates: candidate id → theme key. */
  candidates?: Record<string, string>;
  /** 12-25: those the agent picked itself: the evidence bar still holds for them. */
  agentPicked?: string[];
  /** Which mode ally-ai ran in (absent: drafts). */
  mode?: 'drafts' | 'candidates' | 'draft_candidates';
  /** 12-25: people's answers about the ideas it drafts, by source ref (`GateContext.answers`). */
  answers?: Record<string, number | null>;
}

/** Piece 12: the Opportunity case piece's current criteria, as a run sends them. */
export interface CaseShape {
  pieceId: string;
  criteriaSetId: string;
  criteria: { key: string; label: string; check: string; required: boolean }[];
}

/** One of a generated draft's questions, with who holds it and what came back. */
export interface DraftQuestion {
  id: string;
  text: string;
  proposedAnswers: string[];
  recipients: { userId: number; why: RecipientReason }[];
  /** Piece 12: the Opportunity case criterion its answer would settle. */
  criterionKey?: string;
  /** Who it waits on now (Hub holders only, CONTEXT rule 9). */
  holders: number[];
  status: 'asked' | 'answered' | 'expired';
  answer: {
    text: string;
    chosen: number | null;
    userId: number;
    name: string | null;
    at: string;
  } | null;
  passes: {
    fromUserId: number;
    toUserId: number;
    note: string | null;
    at: string;
  }[];
  askedAt: string;
  /** When it last went to someone new because nobody before them answered. */
  movedAt?: string;
  /** 12-25: asked before the idea was written up, and what for. One person at a time holds it. */
  kind?: AskKind;
  /** 12-25: who a question like that was given to, and when: a person gets only a few a day. */
  given?: { userId: number; at: string }[];
  /** 12-25: who said they don't know. */
  unsure?: { userId: number; at: string }[];
}

export interface GeneratedDraftRow {
  id: string;
  runId: string;
  themeKey: string;
  title: string;
  summary: string;
  prd: Record<string, string>;
  miniPrd?: MiniPrd | null;
  /** 12-29: the page the product owner reads first (null: from before the shelf). */
  onePage?: OnePage | null;
  /** 12-29: when it was sent to be written again, and what the product owner said. */
  againAt?: Date | null;
  againComment?: string | null;
  claims: GateDraft['claims'];
  questions: DraftQuestion[];
  reviewer: GateDraft['reviewer'] | Record<string, never>;
  state: GeneratedDraftState;
  dropReason: string | null;
  signalMix: Record<string, number>;
  exploration: boolean;
  withOwnerAt: Date | null;
  decidedAt: Date | null;
  opportunityId: string | null;
  code?: string | null;
  /** Piece 12: the type it picked, and the Opportunity case version `prd` answers. */
  typeId?: string | null;
  caseCriteriaSetId?: string | null;
  /** Pieces 8-9: a candidate's bucket, lane, card and the owner's reaction. */
  bucket?: CandidateBucket | null;
  laneId?: string | null;
  card?: CandidateCard | null;
  reaction?: CandidateReaction | null;
  reactionReason?: string | null;
  reactionNote?: string | null;
  reactedBy?: number | null;
  reactedAt?: Date | null;
  draftRunId?: string | null;
  /** 12-25: what it waits for; kept, with when it was answered, once it is back in line. */
  waiting?: (WaitingFor & { answeredAt?: string }) | null;
  doubts?: Doubt[];
  createdAt: Date;
}

/** Piece 9: what a candidate's card shows (the bucket is never shown). */
export interface CandidateCard {
  problem: string;
  why: string;
  size: string;
  evidence: string;
  labels: string[];
  score: number;
  /** 01-01: the goal's review behind it (`manage.rules.ts`). */
  opportunity?: GoalOpportunity;
}

export interface DraftSignalRow {
  id: string;
  draftId: string;
  ref: string;
  source: string;
  sourceRef: string;
  noteId: string | null;
  seenAt: Date | null;
  quote: string | null;
  noteBody?: string | null;
  noteAuthorName?: string | null;
  noteAuthorUserId?: number | null;
  /** 12-25: the note is a saved plan, which meets the evidence bar by itself. */
  notePlan?: boolean | null;
  authorUserId?: number | null;
}

export interface SourceItem {
  sourceRef: string;
  title: string;
  text: string;
  seenAt: string | null;
}

export interface PackedOpportunity {
  id: string;
  code: string | null;
  title: string;
  problem: string;
  stage: string;
  leaderUserId: number | null;
  workerUserIds: number[];
  rejectedFeedback: string | null;
  /** 12-25: when it was released (at the latest), for one whose stage is `released`. */
  releasedAt?: string | null;
}

/** An Opportunity as `opportunities` reads it, with its old Roadmap row when it was copied in. */
interface OpportunityStageRow extends BornLifecycle {
  imported: boolean;
  oldStage: string | null;
  oldStageOverride: string | null;
  oldReviewState: string | null;
  oldReleasedAt: Date | null;
  createdAt: Date;
}

export interface QuestionsWrite<T> {
  questions?: DraftQuestion[];
  move?: 'candidate' | 'lapsed' | null;
  out: T;
}

export interface GeneratorStorePort {
  settingsRaw(): Promise<unknown>;
  /** Piece 12: the first live Opportunity case piece (agent `idea`) and its current criteria. */
  caseShape?(): Promise<CaseShape | null>;
  /** Piece 12: the labels a case draft's answers read under, and its type's name. */
  caseView?(
    criteriaSetId: string,
    typeId: string | null,
  ): Promise<{
    criteria: { key: string; label: string; required: boolean }[];
    typeName: string | null;
  }>;
  /** Piece 12: Settings' idea types that are not archived. */
  ideaTypes?(): Promise<{ id: string; key: string; name: string }[]>;
  /** Reserved and spent since `since`: a running run counts its cap, a done one what it spent. */
  spentSince(since: Date): Promise<number>;
  /** Drafts still waiting on people or the product owners. */
  openDraftCount(): Promise<number>;
  /** 12-25: drafts that reached the product owners since `since`, whatever became of them. */
  sentSince(since: Date): Promise<number>;
  runningRun(): Promise<GenerationRunRow | null>;
  /** 12-31: every run going now: several sessions, each on one PRD, may run side by side. */
  running(): Promise<{ id: string; trigger: GenerationTrigger }[]>;
  /** Whether that IST date's weekly or daily run already has a row (run, skipped or failed). */
  scheduledRunTaken(
    trigger: 'schedule' | 'new_notes' | 'daily_min',
    date: string,
  ): Promise<boolean>;
  /** 12-23: a person's note, not withdrawn, that no finished run has read. */
  hasNewNotes(since: Date): Promise<boolean>;
  insertRun(row: {
    trigger: GenerationTrigger;
    scheduledFor: string | null;
    requestedBy: number | null;
    status: GenerationRunStatus;
    stopReason?: string | null;
    capUsd: number;
    maxDrafts: number;
    inputCounts: Record<string, number>;
    inputRefs: GenerationInputRefs;
    settings: Record<string, unknown>;
    /** A session on one PRD starts beside others like it, up to this many in all. */
    sessions?: number;
  }): Promise<GenerationRunRow | null>;
  /** Only a running run finishes; false when it already had. */
  finishRun(
    id: string,
    patch: {
      status: GenerationRunStatus;
      stopReason: string | null;
      spendUsd?: number | null;
      report?: Record<string, unknown> | null;
    },
    m?: EntityManager,
  ): Promise<boolean>;
  run(id: string): Promise<GenerationRunRow | null>;
  runs(limit: number): Promise<GenerationRunRow[]>;
  staleRuns(before: Date): Promise<GenerationRunRow[]>;
  addSeenRefs(runId: string, refs: string[]): Promise<void>;
  addToolSpend(runId: string, usd: number): Promise<void>;
  /** Writes the run's drafts (accepted: asking; dropped: dropped) and their signals, in `m`. */
  insertDrafts(
    m: EntityManager,
    runId: string,
    drafts: { draft: GateDraft; questions: DraftQuestion[] }[],
    dropped: { themeKey: string; title: string | null; reason: string }[],
    authors?: Map<string, number | null>,
  ): Promise<{ themeKey: string; draftId: string }[]>;
  /** 12-24: which notes each topic of the run held, and what came of it, in `m`. */
  insertNoteTopics(
    m: EntityManager,
    runId: string,
    topics: NoteTopic[],
  ): Promise<void>;
  /** 01-01: the plan of the last finished run that kept one (`manage.rules.ts`). */
  lastPlan?(): Promise<Record<string, unknown> | null>;
  /** 01-01: the last plan as people read it, with the work it started. */
  planNow?(): Promise<PlanRow | null>;
  /** 01-01: what became of the opportunities chosen for a goal, newest first. */
  tried?(limit: number): Promise<TriedOpportunity[]>;
  transaction<T>(fn: (m: EntityManager) => Promise<T>): Promise<T>;
  draft(id: string): Promise<GeneratedDraftRow | null>;
  /** Piece 9: a weekly run's candidates (state `candidate`), with their signals. */
  insertCandidates(
    m: EntityManager,
    runId: string,
    candidates: GateCandidate[],
    authors: Map<string, number | null>,
  ): Promise<{ themeKey: string; draftId: string }[]>;
  /**
   * 12-22: the named waiting cards go `lapsed`, in the run's transaction: replaced by a new card
   * on the same theme, or pushed out of the 15 places by a stronger one. Only while unanswered.
   */
  lapseCandidates(m: EntityManager, ids: string[]): Promise<number>;
  /**
   * 12-28: a fresher card keeps the notes behind the one it replaced on the same theme, so
   * nobody's note stops counting because this run cited others.
   */
  keepNotes(
    m: EntityManager,
    fresh: string[],
    replaced: string[],
  ): Promise<void>;
  /** Piece 9: candidates waiting for the owner's reaction, newest run first. */
  /** `again`: also the ones waiting to be written again, which a new run leaves alone. */
  openCandidates(limit: number, again?: boolean): Promise<GeneratedDraftRow[]>;
  /** ally-ai never took the run: what it picked is free again at once. */
  releaseRun(runId: string): Promise<void>;
  /** Piece 9: one reaction, once; null when it was already reacted to. */
  react(
    id: string,
    r: {
      reaction: CandidateReaction;
      reason: string | null;
      note: string | null;
      userId: number;
    },
  ): Promise<GeneratedDraftRow | null>;
  /** Piece 9: 👍 candidates no run has taken yet, oldest first. */
  likedToDraft(limit: number): Promise<GeneratedDraftRow[]>;
  /**
   * 12-24 (one decision): the agent's own pick, best score first. Marked as a 👍 by nobody
   * (`reactedBy` null), so it is drafted like any other and never counts as a person's.
   */
  pickStrongest(limit: number): Promise<number>;
  /** Piece 9: marks them as taken by a run (only those still untaken). */
  takeForRun(ids: string[], runId: string): Promise<string[]>;
  /**
   * 12-25: picked candidates whose run ended without writing or refusing them go back in line,
   * an hour after that run began; one tried `max` times is dropped with `reason` instead.
   */
  putBackStranded(max: number, reason: string): Promise<number>;
  /** Piece 9: a candidate's draft, written in place of its card. */
  writeCandidateDraft(
    m: EntityManager,
    candidateId: string,
    draft: GateDraft,
    questions: DraftQuestion[],
  ): Promise<boolean>;
  /**
   * 12-25: holds a picked idea to ask a person about (state `waiting`), with what is written so far.
   * Nothing written this time keeps what was written before.
   */
  holdCandidate?(
    m: EntityManager,
    held: HeldIdea,
    questions: DraftQuestion[],
    caseCriteriaSetId: string | null,
  ): Promise<boolean>;
  /** 12-25: a person's answer ended it: set aside with why, neither rejected nor deleted. */
  stopCandidate?(
    m: EntityManager,
    candidateId: string,
    reason: string,
  ): Promise<void>;
  /** 12-25: back in line for the next run, as if this one had not taken it. */
  putBack?(m: EntityManager, candidateId: string): Promise<void>;
  /** 12-25: questions given to each person since `since`, on ideas that waited for an answer. */
  givenSince?(since: Date): Promise<Map<number, number>>;
  /** 12-25: what was asked on earlier ideas about the same theme that were set aside. */
  earlierQuestions?(id: string, themeKey: string): Promise<DraftQuestion[]>;
  /** 12-25: the decisions and cards among `ids` made while testing: `[TEST]` in the words. */
  testFeedback?(ids: string[]): Promise<Set<string>>;
  /** 12-25: the newest accepted proposals, and what people changed in them. No tests. */
  acceptedExamples?(limit: number): Promise<AcceptedExample[]>;
  /** 12-25: what people made of the newest proposals written with one of `lessonIds`. No tests. */
  lessonOutcomes?(lessonIds: string[], limit: number): Promise<LessonOutcome[]>;
  /** Piece 9: a 👍 candidate whose draft the gate refused. */
  failCandidateDraft(
    m: EntityManager,
    candidateId: string,
    reason: string,
  ): Promise<void>;
  /** Piece 9: 👎 since a date, as rejection feedback for the next runs. */
  declinedSince(
    since: Date,
    limit: number,
  ): Promise<
    {
      id: string;
      title: string;
      reason: string | null;
      note: string | null;
      reactedAt: Date;
    }[]
  >;
  /**
   * What each rejection turned down and the PRD the product owner read then, by decision id: a
   * draft of the agent's as it stood, or a person's Opportunity at the version of that moment.
   */
  rejectedPrds?(
    decisionIds: string[],
  ): Promise<Map<string, { title: string; prd: string | null }>>;
  draftsOfRun(runId: string): Promise<GeneratedDraftRow[]>;
  signals(draftId: string): Promise<DraftSignalRow[]>;
  /** Drafts asking a question that waits on one of `userIds`. */
  askingDrafts(): Promise<GeneratedDraftRow[]>;
  /** Drafts with a question still open: asking, waiting, or with the product owners (12-24). */
  draftsWithOpenQuestions(): Promise<GeneratedDraftRow[]>;
  /**
   * Runs `fn` on a draft's questions under its lock; the new list is written when fn returns one.
   * 12-25: `move` takes a waiting idea on with it: back in line, or set aside.
   */
  withQuestions<T>(
    draftId: string,
    fn: (d: GeneratedDraftRow) => Promise<QuestionsWrite<T>>,
  ): Promise<T | null>;
  /** asking → with_owner, and its `agent` row in the owners' Decisions, in one transaction. */
  sendToOwners(draftId: string): Promise<boolean>;
  /** The agent's PRDs that wait or are about to, so one root cause gets one (absent in older specs). */
  waitingPrds?(): Promise<{ id: string; title: string; summary: string }[]>;
  /** Packer reads. */
  opportunities(limit: number): Promise<PackedOpportunity[]>;
  /** Settings' roles, and who does each job. */
  jobs(): Promise<HubJobs>;
  /** 12-25: who a check of the agent's own opportunities names, and the piece it is about. */
  checkAsk?(
    key: string,
    criteriaSetId?: string | null,
  ): Promise<{ named: number[]; pieceKey: string } | null>;
  reminderWorkingDays(): Promise<number>;
  /** Who answers questions, and about which pieces (`expertise`: the pieces' names). */
  people(
    limit: number,
  ): Promise<{ userId: number; name: string; expertise: string[] }[]>;
  names(ids: number[]): Promise<Map<number, string>>;
  /** PM Agent filings not copied in yet: filed recommendation cards. */
  pmFilingsToCopy(
    limit: number,
  ): Promise<
    { id: string; title: string; payload: Record<string, unknown> | null }[]
  >;
  insertPmNote(cardId: string, body: string): Promise<boolean>;
  /** Read tools. */
  notStartedIdeas(limit: number): Promise<
    {
      id: string;
      ownerUserId: number | null;
      ownerName: string | null;
      title: string | null;
      words: string;
      createdAt: Date;
    }[]
  >;
  issueReports(query: string, limit: number): Promise<SourceItem[]>;
  pmFindings(query: string, limit: number): Promise<SourceItem[]>;
  /** The generated draft's side of an owner decision (the port). */
  markDecided(
    m: EntityManager,
    draftId: string,
    state: 'accepted' | 'rejected',
    opportunityId: string | null,
  ): Promise<GeneratedDraftRow | null>;
  /** Accept: an idea, its Opportunity and a first PRD version from the draft, in `m`. */
  writeOpportunity(
    m: EntityManager,
    o: {
      draft: GeneratedDraftRow;
      decidedBy: number;
      leaderUserId: number;
    },
  ): Promise<{
    opportunityId: string;
    code: string;
    ideaId: string;
    /** Piece 12: it got the type's pieces and the case evidence. */
    pinned?: boolean;
  }>;
}

const RUN_SELECT = `
  SELECT r."id", r."trigger", to_char(r."scheduledFor", 'YYYY-MM-DD') AS "scheduledFor",
         r."requestedBy", u."name" AS "requestedByName", r."status", r."stopReason",
         r."capUsd"::float AS "capUsd", r."spendUsd"::float AS "spendUsd",
         r."toolSpendUsd"::float AS "toolSpendUsd", r."maxDrafts", r."inputCounts", r."inputRefs",
         r."seenRefs", r."settings", r."report", r."startedAt", r."finishedAt"
    FROM "product_hub_generation_runs" r
    LEFT JOIN "users" u ON u."id" = r."requestedBy"`;

/** Its true stage, and nothing the agent has no use for; null when it was archived. */
export function packedStage(
  o: Omit<PackedOpportunity, 'stage' | 'releasedAt'> & OpportunityStageRow,
): PackedOpportunity | null {
  const stage = o.imported
    ? hubStageOf(
        rowIdeaStage({
          stage: o.oldStage,
          stageOverride: o.oldStageOverride,
          reviewState: o.oldReviewState,
        }),
      )
    : bornStage(o);
  if (stage === 'archived') return null;
  // An old item with no date was released before it was copied in.
  const at = o.imported ? (o.oldReleasedAt ?? o.createdAt) : o.releasedAt;
  return {
    id: o.id,
    code: o.code,
    title: o.title,
    problem: o.problem,
    stage,
    leaderUserId: o.leaderUserId,
    workerUserIds: o.workerUserIds,
    rejectedFeedback: o.rejectedFeedback,
    ...(stage === 'released' && at
      ? { releasedAt: new Date(at).toISOString() }
      : {}),
  };
}

const DRAFT_SELECT = `
  SELECT g."id", g."runId", g."themeKey", g."title", g."summary", g."prd", g."miniPrd", g."claims",
         g."questions", g."reviewer", g."state", g."dropReason", g."signalMix", g."exploration",
         g."withOwnerAt", g."decidedAt", g."opportunityId", o."code", g."typeId",
         g."caseCriteriaSetId", g."bucket", g."laneId", g."card", g."reaction",
         g."reactionReason", g."reactionNote", g."reactedBy", g."reactedAt", g."draftRunId",
         g."waiting", g."doubts", g."onePage", g."againAt", g."againComment", g."createdAt"
    FROM "product_hub_generated_drafts" g
    LEFT JOIN "product_hub_opportunities" o ON o."id" = g."opportunityId"`;

const like = (words: string[], column: string, params: unknown[]): string =>
  words.length
    ? ` AND (${words
        .map((w) => {
          params.push(`%${w}%`);
          return `lower(${column}) LIKE $${params.length}`;
        })
        .join(' OR ')})`
    : '';

/** Whether a draft rests on a note written while testing the Hub (`[TEST]`; `at`: where in it). */
export const restsOnTestNote = (
  draftId: string,
  at: string,
): string => `EXISTS (
  SELECT 1 FROM "product_hub_draft_signals" ts
    JOIN "product_hub_notes" tn ON tn."id" = ts."noteId"
   WHERE ts."draftId" = ${draftId} AND tn."body" ~* '${at}\\[test\\]')`;

/** A decision made while trying the Hub out, by its words: `[TEST]`, or only "Test opportunity". */
export const testWords = (feedback: string): string =>
  `COALESCE(${feedback}, '') ~* '\\[test\\]|^\\s*test( opportunity| proposal| data| idea)?[.!]?\\s*$'`;

/** The Opportunity's current PRD, which carries what people changed. */
const EDITS_JOIN = `
         LEFT JOIN "product_hub_opportunities" o ON o."id" = g."opportunityId"
         LEFT JOIN LATERAL (
           SELECT p."body" FROM "product_hub_prd_versions" p
            WHERE p."ideaId" = o."ideaId" AND p."status" = 'written'
            ORDER BY p."version" DESC LIMIT 1) v ON true`;

export type WrittenRow = Pick<
  GeneratedDraftRow,
  'summary' | 'prd' | 'miniPrd' | 'onePage' | 'caseCriteriaSetId'
> & {
  edits: Record<string, { markdown?: string; userId?: number }> | null;
};

/** The sections a person rewrote, as the agent wrote them and as they are now. */
export function peoplesEdits(r: WrittenRow) {
  const wrote = draftPrdSections(r);
  return Object.entries(r.edits ?? {})
    .filter(
      ([k, e]) =>
        e?.userId !== HUB_AGENT_EDIT_USER_ID &&
        !!e?.markdown?.trim() &&
        !!wrote[k] &&
        e.markdown.trim() !== wrote[k].trim(),
    )
    .map(([section, e]) => ({
      section,
      before: wrote[section],
      after: e.markdown!.trim(),
    }));
}

const queryWords = (query: string): string[] =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 6);

@Injectable()
export class GeneratorStore implements GeneratorStorePort {
  constructor(private readonly db: DataSource) {}

  transaction<T>(fn: (m: EntityManager) => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  async settingsRaw(): Promise<unknown> {
    const rows: { hubAgent: unknown }[] = await this.db
      .query(`SELECT "hubAgent" FROM "product_hub_settings" WHERE "id" = 1`)
      .catch(() => []);
    return rows[0]?.hubAgent ?? {};
  }

  async spentSince(since: Date): Promise<number> {
    const [row] = await this.db.query(
      `SELECT (SELECT COALESCE(SUM(
                CASE WHEN "status" = 'running' THEN "capUsd"
                     ELSE COALESCE("spendUsd", 0) END + "toolSpendUsd"), 0)
                 FROM "product_hub_generation_runs"
                WHERE "startedAt" >= $1 AND "status" <> 'skipped')::float
              -- 12-29: the checks of people's own PRDs come out of the same budget.
            + (SELECT COALESCE(SUM(CASE WHEN "status" = 'working' THEN "capUsd" ELSE "costUsd" END), 0)
                 FROM "product_hub_idea_pages" WHERE "createdAt" >= $1)::float AS "usd"`,
      [since],
    );
    return Number(row?.usd ?? 0);
  }

  async openDraftCount(): Promise<number> {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_generated_drafts"
        WHERE "state" IN ('asking', 'with_owner')`,
    );
    return Number(row?.n ?? 0);
  }

  async sentSince(since: Date): Promise<number> {
    const [row] = await this.db.query(
      `SELECT count(*)::int AS "n" FROM "product_hub_generated_drafts"
        WHERE "withOwnerAt" >= $1`,
      [since],
    );
    return Number(row?.n ?? 0);
  }

  async scheduledRunTaken(
    trigger: 'schedule' | 'new_notes' | 'daily_min',
    date: string,
  ): Promise<boolean> {
    const rows = await this.db.query(
      `SELECT 1 FROM "product_hub_generation_runs"
        WHERE "trigger" = $1 AND "scheduledFor" = $2::date LIMIT 1`,
      [trigger, date],
    );
    return rows.length > 0;
  }

  /**
   * Measured from the last finished run that looked at every note. A 👍 run drafts one card, so it
   * doesn't count, and neither does a failed one: its notes are looked at again the next day.
   */
  async hasNewNotes(since: Date): Promise<boolean> {
    const rows = await this.db.query(
      // 12-25: a note someone just said is not a bug is looked at again, like a new one.
      `SELECT 1 FROM "product_hub_notes" n
         LEFT JOIN "product_hub_bug_question_notes" x ON x."noteId" = n."id"
         LEFT JOIN "product_hub_bug_questions" b
           ON b."id" = x."questionId" AND b."status" = 'not_bug'
        WHERE n."source" = 'person' AND n."withdrawnAt" IS NULL
          AND GREATEST(n."createdAt", b."answeredAt") > GREATEST($1::timestamptz, (
            SELECT max(r."startedAt") - make_interval(secs => $2)
              FROM "product_hub_generation_runs" r
             WHERE r."status" = 'finished' AND r."trigger" <> 'candidate'))
        UNION ALL
        -- 12-28: a batch of old Roadmap ideas still waits its turn.
        SELECT 1 FROM "product_hub_notes" o
         WHERE o."agentTurn" IS NOT NULL AND o."readByAgentAt" IS NULL AND o."withdrawnAt" IS NULL
           AND o."movedAt" IS NULL
        LIMIT 1`,
      [since, L.NEW_NOTES_OVERLAP_MS / 1000],
    );
    return rows.length > 0;
  }

  async runningRun(): Promise<GenerationRunRow | null> {
    const rows = await this.db.query(
      `${RUN_SELECT} WHERE r."status" = 'running' ORDER BY r."startedAt" DESC LIMIT 1`,
    );
    return rows[0] ?? null;
  }

  async running(): Promise<{ id: string; trigger: GenerationTrigger }[]> {
    return this.db.query(
      `SELECT "id", "trigger" FROM "product_hub_generation_runs" WHERE "status" = 'running'`,
    );
  }

  async insertRun(row: Parameters<GeneratorStorePort['insertRun']>[0]) {
    const insert = (db: Pick<EntityManager, 'query'>) =>
      db.query(
        `INSERT INTO "product_hub_generation_runs"
         ("trigger", "scheduledFor", "requestedBy", "status", "stopReason", "capUsd", "maxDrafts",
          "inputCounts", "inputRefs", "settings", "finishedAt")
       SELECT $1::varchar, $2::date, $3::int, $4::varchar, $5::varchar, $6::numeric, $7::int,
              $8::jsonb, $9::jsonb, $10::jsonb,
              CASE WHEN $4::varchar = 'running' THEN NULL ELSE now() END
        WHERE $4::varchar <> 'running' OR NOT EXISTS (
          SELECT 1 FROM "product_hub_generation_runs" WHERE "status" = 'running')
           OR ((SELECT count(*) FROM "product_hub_generation_runs" WHERE "status" = 'running')
                 < $11::int
               AND NOT EXISTS (SELECT 1 FROM "product_hub_generation_runs"
                                WHERE "status" = 'running' AND "trigger" <> 'candidate'))
       ON CONFLICT DO NOTHING
       RETURNING "id"`,
        [
          row.trigger,
          row.scheduledFor,
          row.requestedBy,
          row.status,
          row.stopReason ?? null,
          row.capUsd,
          row.maxDrafts,
          JSON.stringify(row.inputCounts),
          JSON.stringify(row.inputRefs),
          JSON.stringify(row.settings),
          row.sessions ?? 0,
        ],
      );
    // One run at a time (or its few sessions), also when two servers start one in the same moment.
    const out =
      row.status === 'running'
        ? await this.db.transaction(async (m) => {
            await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
              IDEA_LOCK_NAMESPACE,
              'generation_run',
            ]);
            return insert(m);
          })
        : await insert(this.db);
    const id = returnedRows<{ id: string }>(out)[0]?.id;
    return id ? this.run(id) : null;
  }

  async finishRun(
    id: string,
    patch: Parameters<GeneratorStorePort['finishRun']>[1],
    m?: EntityManager,
  ): Promise<boolean> {
    const out = await (m ?? this.db.manager).query(
      `WITH run AS (
       UPDATE "product_hub_generation_runs"
          SET "status" = $2, "stopReason" = $3,
              "spendUsd" = COALESCE($4, "spendUsd"), "report" = COALESCE($5::jsonb, "report"),
              "finishedAt" = now()
        WHERE "id" = $1 AND "status" = 'running'
        RETURNING "id", "status", "startedAt"
       ), back AS (
       -- 12-28: a run cut off (a deploy, a model error) hands its old ideas back, so the batch
       -- gets its turn again rather than counting as read.
       UPDATE "product_hub_notes" n SET "readByAgentAt" = NULL
         FROM run WHERE run."status" = 'failed' AND n."agentTurn" IS NOT NULL
          AND n."readByAgentAt" >= run."startedAt"
       )
       SELECT "id" FROM run`,
      [
        id,
        patch.status,
        patch.stopReason,
        patch.spendUsd ?? null,
        patch.report ? JSON.stringify(patch.report) : null,
      ],
    );
    return returnedRows(out).length > 0;
  }

  async run(id: string): Promise<GenerationRunRow | null> {
    const rows = await this.db.query(`${RUN_SELECT} WHERE r."id" = $1`, [id]);
    return rows[0] ?? null;
  }

  runs(limit: number): Promise<GenerationRunRow[]> {
    return this.db.query(`${RUN_SELECT} ORDER BY r."startedAt" DESC LIMIT $1`, [
      limit,
    ]);
  }

  async lastPlan(): Promise<Record<string, unknown> | null> {
    const [row] = await this.db.query(
      `SELECT "report"->'plan' AS "plan" FROM "product_hub_generation_runs"
        WHERE "status" = 'finished' AND jsonb_typeof("report"->'plan') = 'object'
        ORDER BY "startedAt" DESC LIMIT 1`,
    );
    return row?.plan ?? null;
  }

  async planNow(): Promise<PlanRow | null> {
    const [row] = await this.db.query(
      `SELECT r."id", r."startedAt", r."report"->'plan' AS "plan"
         FROM "product_hub_generation_runs" r
        WHERE r."status" = 'finished' AND jsonb_typeof(r."report"->'plan') = 'object'
        ORDER BY r."startedAt" DESC LIMIT 1`,
    );
    if (!row) return null;
    const work = await this.db.query(
      `SELECT g."id", g."title", g."state", g."draftRunId" IS NOT NULL AS "started",
              g."card"->'opportunity'->>'measureId' AS "measureId",
              COALESCE(g."card"->'opportunity'->>'why', g."card"->>'why') AS "why"
         FROM "product_hub_generated_drafts" g
        WHERE g."runId" = $1 AND g."card" ? 'opportunity' AND g."state" <> 'lapsed'
        ORDER BY (g."card"->>'score')::float DESC`,
      [row.id],
    );
    return { at: row.startedAt, plan: row.plan, work };
  }

  tried(limit: number): Promise<TriedOpportunity[]> {
    // `lapsed` was never started on; a candidate still waits.
    return this.db.query(
      `SELECT g."title", g."state", g."card"->'opportunity'->>'measureId' AS "measureId",
              NULLIF(concat_ws(' ', g."dropReason", g."reactionReason", g."reactionNote"), '') AS "why"
         FROM "product_hub_generated_drafts" g
        WHERE g."card" ? 'opportunity' AND g."state" NOT IN ('candidate', 'lapsed')
        ORDER BY g."updatedAt" DESC LIMIT $1`,
      [limit],
    );
  }

  staleRuns(before: Date): Promise<GenerationRunRow[]> {
    return this.db.query(
      `${RUN_SELECT} WHERE r."status" = 'running' AND r."startedAt" < $1`,
      [before],
    );
  }

  async addSeenRefs(runId: string, refs: string[]): Promise<void> {
    if (!refs.length) return;
    await this.db.query(
      `UPDATE "product_hub_generation_runs"
          SET "seenRefs" = ARRAY(SELECT DISTINCT unnest("seenRefs" || $2::text[]))
        WHERE "id" = $1`,
      [runId, refs],
    );
  }

  async addToolSpend(runId: string, usd: number): Promise<void> {
    if (!(usd > 0)) return;
    await this.db.query(
      `UPDATE "product_hub_generation_runs" SET "toolSpendUsd" = "toolSpendUsd" + $2 WHERE "id" = $1`,
      [runId, usd],
    );
  }

  async insertDrafts(
    m: EntityManager,
    runId: string,
    drafts: { draft: GateDraft; questions: DraftQuestion[] }[],
    dropped: { themeKey: string; title: string | null; reason: string }[],
    authors?: Map<string, number | null>,
  ) {
    const written: { themeKey: string; draftId: string }[] = [];
    for (const { draft: d, questions } of drafts) {
      const mix = signalMix(d);
      const out = await m.query(
        `INSERT INTO "product_hub_generated_drafts"
           ("runId", "themeKey", "title", "summary", "prd", "claims", "questions", "reviewer",
            "state", "signalMix", "exploration", "typeId", "caseCriteriaSetId", "miniPrd",
            "doubts", "lessonIds", "onePage")
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, 'asking', $9::jsonb, $10,
                 $11, $12, $13::jsonb, $14::jsonb, $15::uuid[], $16::jsonb)
         RETURNING "id"`,
        [
          runId,
          d.themeKey,
          d.title,
          d.summary,
          JSON.stringify(d.prd),
          JSON.stringify(d.claims),
          JSON.stringify(questions),
          JSON.stringify(d.reviewer),
          JSON.stringify(mix),
          d.exploration,
          d.typeId ?? null,
          d.caseCriteriaSetId ?? null,
          d.miniPrd ? JSON.stringify(d.miniPrd) : null,
          JSON.stringify(d.doubts ?? []),
          d.lessonIds ?? [],
          d.onePage ? JSON.stringify(d.onePage) : null,
        ],
      );
      const draftId = returnedRows<{ id: string }>(out)[0].id;
      await this.insertSignals(m, draftId, d.signals, authors);
      written.push({ themeKey: d.themeKey, draftId });
    }
    for (const x of dropped) {
      await m.query(
        `INSERT INTO "product_hub_generated_drafts"
           ("runId", "themeKey", "title", "summary", "state", "dropReason")
         VALUES ($1, $2, $3, '', 'dropped', $4)`,
        [
          runId,
          (x.themeKey || 'unnamed').slice(0, 120),
          (x.title || x.themeKey || 'Untitled draft').slice(0, 200),
          x.reason.slice(0, 400),
        ],
      );
    }
    return written;
  }

  async insertNoteTopics(m: EntityManager, runId: string, topics: NoteTopic[]) {
    for (const t of topics)
      // From the notes table, so one deleted since the run started is left out, not an error.
      await m.query(
        `INSERT INTO "product_hub_note_topics"
           ("runId", "noteId", "themeKey", "title", "outcome", "needNotes", "needSignals")
         SELECT $1, n."id", $3, $4, $5, $6, $7
           FROM "product_hub_notes" n WHERE n."id" = ANY($2::uuid[])
         ON CONFLICT DO NOTHING`,
        [
          runId,
          t.noteIds,
          t.themeKey,
          t.title,
          t.outcome,
          t.needNotes,
          t.needSignals,
        ],
      );
  }

  private async insertSignals(
    m: EntityManager,
    draftId: string,
    signals: GateSignal[],
    authors?: Map<string, number | null>,
  ) {
    for (const s of signals)
      await m.query(
        `INSERT INTO "product_hub_draft_signals"
           ("draftId", "ref", "source", "sourceRef", "noteId", "seenAt", "quote", "authorUserId")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          draftId,
          s.ref,
          s.source,
          s.sourceRef,
          // An idea is no note: the link to it is the sourceRef (`idea:<id>`).
          s.source === 'roadmap_ideas' ? null : s.noteId,
          s.seenAt,
          s.quote,
          (s.noteId ? authors?.get(s.noteId) : null) ?? null,
        ],
      );
  }

  async insertCandidates(
    m: EntityManager,
    runId: string,
    candidates: GateCandidate[],
    authors: Map<string, number | null>,
  ) {
    const written: { themeKey: string; draftId: string }[] = [];
    for (const c of candidates) {
      const card = {
        problem: c.problem,
        why: c.why,
        size: c.size,
        evidence: c.evidence,
        labels: c.labels,
        score: c.score,
        ...(c.opportunity ? { opportunity: c.opportunity } : {}),
      };
      const out = await m.query(
        `INSERT INTO "product_hub_generated_drafts"
           ("runId", "themeKey", "title", "summary", "state", "signalMix", "exploration",
            "bucket", "laneId", "card")
         VALUES ($1, $2, $3, $4, 'candidate', $5::jsonb, $6, $7, $8, $9::jsonb)
         RETURNING "id"`,
        [
          runId,
          c.themeKey,
          c.title,
          c.problem.slice(0, 600),
          JSON.stringify(signalMix(c)),
          c.bucket === 'wildcard',
          c.bucket,
          c.laneId,
          JSON.stringify(card),
        ],
      );
      const draftId = returnedRows<{ id: string }>(out)[0].id;
      await this.insertSignals(m, draftId, c.signals, authors);
      written.push({ themeKey: c.themeKey, draftId });
    }
    return written;
  }

  async lapseCandidates(m: EntityManager, ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    const out = await m.query(
      `UPDATE "product_hub_generated_drafts"
          SET "state" = 'lapsed', "updatedAt" = now()
        WHERE "id" = ANY($1::uuid[]) AND "state" = 'candidate' AND "reaction" IS NULL
        RETURNING "id"`,
      [ids],
    );
    return returnedRows(out).length;
  }

  async keepNotes(m: EntityManager, fresh: string[], replaced: string[]) {
    if (!fresh.length || !replaced.length) return;
    await m.query(
      `INSERT INTO "product_hub_draft_signals"
         ("draftId", "ref", "source", "sourceRef", "noteId", "seenAt", "quote", "authorUserId")
       SELECT DISTINCT ON (f."id", s."noteId")
              f."id", s."ref", s."source", s."sourceRef", s."noteId", s."seenAt", s."quote", s."authorUserId"
         FROM "product_hub_generated_drafts" f
         JOIN "product_hub_generated_drafts" o
           ON o."themeKey" = f."themeKey" AND o."id" = ANY($2::uuid[])
         JOIN "product_hub_draft_signals" s ON s."draftId" = o."id"
         JOIN "product_hub_notes" n ON n."id" = s."noteId" AND n."withdrawnAt" IS NULL
        WHERE f."id" = ANY($1::uuid[])
          AND NOT EXISTS (SELECT 1 FROM "product_hub_draft_signals" x
                           WHERE x."draftId" = f."id" AND x."noteId" = s."noteId")
        ORDER BY f."id", s."noteId", s."createdAt"`,
      [fresh, replaced],
    );
  }

  async releaseRun(runId: string) {
    await this.db.query(
      `UPDATE "product_hub_generated_drafts" SET "draftRunId" = NULL
        WHERE "draftRunId" = $1 AND "state" = 'candidate'`,
      [runId],
    );
  }

  openCandidates(limit: number, again = false): Promise<GeneratedDraftRow[]> {
    return this.db.query(
      `${DRAFT_SELECT} WHERE g."state" = 'candidate' AND g."reaction" IS NULL
          -- 12-29: one waiting to be written again keeps its place whatever a new run finds.
          AND ($2::boolean OR g."againAt" IS NULL)
        ORDER BY g."createdAt" DESC,
                 COALESCE((g."card"->>'score')::float, 0) DESC
        LIMIT $1`,
      [limit, again],
    );
  }

  async react(
    id: string,
    r: {
      reaction: CandidateReaction;
      reason: string | null;
      note: string | null;
      userId: number;
    },
  ): Promise<GeneratedDraftRow | null> {
    const state =
      r.reaction === 'down'
        ? 'declined'
        : r.reaction === 'later'
          ? 'later'
          : 'candidate';
    const out = await this.db.query(
      `UPDATE "product_hub_generated_drafts"
          SET "reaction" = $2, "reactionReason" = $3, "reactionNote" = $4, "reactedBy" = $5,
              "reactedAt" = now(), "state" = $6::varchar,
              "decidedAt" = CASE WHEN $6::varchar = 'declined' THEN now() ELSE "decidedAt" END,
              "updatedAt" = now()
        WHERE "id" = $1 AND "state" = 'candidate' AND "reaction" IS NULL
        RETURNING "id"`,
      [id, r.reaction, r.reason, r.note, r.userId, state],
    );
    if (!returnedRows(out).length) return null;
    return this.draft(id);
  }

  likedToDraft(limit: number): Promise<GeneratedDraftRow[]> {
    return this.db.query(
      `${DRAFT_SELECT} WHERE g."state" = 'candidate' AND g."reaction" = 'up'
          AND g."draftRunId" IS NULL
        ORDER BY g."againComment" IS NULL, g."waiting" IS NULL, g."reactedAt" ASC LIMIT $1`,
      [limit],
    );
  }

  async pickStrongest(limit: number): Promise<number> {
    if (limit <= 0) return 0;
    // 01-01: once the product manager has planned, only what it chose for a goal is worked out, its
    // newest plan first and in that plan's order. Notes reach a PRD through the plan that read them.
    const planned: { id: string }[] | null = (await this.lastPlan())
      ? await this.db.query(
          `SELECT g."id"
             FROM "product_hub_generated_drafts" g
             JOIN "product_hub_generation_runs" r ON r."id" = g."runId"
            WHERE g."state" = 'candidate' AND g."reaction" IS NULL AND g."card" ? 'opportunity'
            ORDER BY r."startedAt" DESC, (g."card"->>'score')::float DESC
            LIMIT $1`,
          [limit],
        )
      : null;
    if (planned) return this.pick(planned.map((p) => p.id));
    const free: { id: string; score: number; lane: string | null }[] =
      await this.db.query(
        `SELECT g."id", COALESCE((g."rank"->>'score')::float, 0) AS "score", g."rank"->>'lane' AS "lane"
           FROM "product_hub_generated_drafts" g
          WHERE g."state" = 'candidate' AND g."reaction" IS NULL
          ORDER BY (g."rank"->>'score')::float DESC NULLS LAST,
                   COALESCE((g."card"->>'score')::float, 0) DESC, g."createdAt" DESC
          LIMIT 200`,
      );
    const taken: { lane: string | null }[] = await this.db.query(
      `SELECT "rank"->>'lane' AS "lane" FROM "product_hub_generated_drafts"
        WHERE "state" IN ('asking', 'with_owner') OR ("state" = 'candidate' AND "reaction" = 'up')`,
    );
    const picked = spread(
      free,
      taken.map((t) => t.lane),
      limit,
    );
    return this.pick(picked.map((p) => p.id));
  }

  private async pick(ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    const out = await this.db.query(
      `UPDATE "product_hub_generated_drafts"
          SET "reaction" = 'up', "reactedBy" = NULL, "reactedAt" = now(), "updatedAt" = now()
        WHERE "reaction" IS NULL AND "state" = 'candidate' AND "id" = ANY($1::uuid[])
        RETURNING "id"`,
      [ids],
    );
    return returnedRows(out).length;
  }

  async takeForRun(ids: string[], runId: string): Promise<string[]> {
    if (!ids.length) return [];
    const out = await this.db.query(
      `UPDATE "product_hub_generated_drafts"
          SET "draftRunId" = $2, "updatedAt" = now()
        WHERE "id" = ANY($1::uuid[]) AND "state" = 'candidate' AND "reaction" = 'up'
          AND "draftRunId" IS NULL
        RETURNING "id"`,
      [ids, runId],
    );
    return returnedRows<{ id: string }>(out).map((r) => r.id);
  }

  async putBackStranded(max: number, reason: string): Promise<number> {
    const out = await this.db.query(
      `UPDATE "product_hub_generated_drafts" g
          SET "draftRunId" = CASE WHEN t."n" < $1 THEN NULL ELSE g."draftRunId" END,
              "state" = CASE WHEN t."n" < $1 THEN g."state" ELSE 'dropped' END,
              "dropReason" = CASE WHEN t."n" < $1 THEN g."dropReason" ELSE $2 END,
              "updatedAt" = now()
         FROM (SELECT c."id",
                      (SELECT count(*) FROM "product_hub_generation_runs" x
                        WHERE x."inputRefs"->'candidates' ? c."id"::text
                          AND NOT (x."stopReason" IS NOT DISTINCT FROM 'start_failed'
                                   AND x."id" <> c."draftRunId")
                          AND x."startedAt" >= COALESCE(
                            GREATEST((c."waiting"->>'answeredAt')::timestamptz, c."againAt"),
                            '-infinity')) AS "n"
                 FROM "product_hub_generated_drafts" c
                 JOIN "product_hub_generation_runs" r ON r."id" = c."draftRunId"
                WHERE c."state" = 'candidate' AND c."reaction" = 'up'
                  AND r."status" <> 'running'
                  AND r."startedAt" < now() - interval '1 hour') t
        WHERE g."id" = t."id" AND g."state" = 'candidate'
        RETURNING g."id"`,
      [max, reason],
    );
    return returnedRows(out).length;
  }

  async writeCandidateDraft(
    m: EntityManager,
    candidateId: string,
    d: GateDraft,
    questions: DraftQuestion[],
  ): Promise<boolean> {
    const out = await m.query(
      `UPDATE "product_hub_generated_drafts"
          SET "title" = $2, "summary" = $3, "prd" = $4::jsonb, "claims" = $5::jsonb,
              "questions" = $6::jsonb, "reviewer" = $7::jsonb, "state" = 'asking',
              "signalMix" = $8::jsonb, "typeId" = $9, "caseCriteriaSetId" = $10,
              "miniPrd" = $11::jsonb, "doubts" = $12::jsonb, "waiting" = NULL,
              "lessonIds" = $13::uuid[], "onePage" = $14::jsonb,
              "dropReason" = NULL, "updatedAt" = now()
        WHERE "id" = $1 AND "state" = 'candidate' AND "reaction" = 'up'
        RETURNING "id"`,
      [
        candidateId,
        d.title,
        d.summary,
        JSON.stringify(d.prd),
        JSON.stringify(d.claims),
        JSON.stringify(questions),
        JSON.stringify(d.reviewer),
        JSON.stringify(signalMix(d)),
        d.typeId ?? null,
        d.caseCriteriaSetId ?? null,
        d.miniPrd ? JSON.stringify(d.miniPrd) : null,
        JSON.stringify(d.doubts ?? []),
        d.lessonIds ?? [],
        d.onePage ? JSON.stringify(d.onePage) : null,
      ],
    );
    if (!returnedRows(out).length) return false;
    await this.replaceSignals(m, candidateId, d.signals);
    return true;
  }

  /** The draft cites what it cites: the signals it had give way to these. */
  private async replaceSignals(
    m: EntityManager,
    candidateId: string,
    signals: GateSignal[],
  ): Promise<void> {
    const authors = new Map<string, number | null>(
      (
        (await m.query(
          `SELECT "noteId", "authorUserId" FROM "product_hub_draft_signals"
            WHERE "draftId" = $1 AND "noteId" IS NOT NULL`,
          [candidateId],
        )) as { noteId: string; authorUserId: number | null }[]
      ).map((r) => [r.noteId, r.authorUserId]),
    );
    await m.query(
      `DELETE FROM "product_hub_draft_signals" WHERE "draftId" = $1`,
      [candidateId],
    );
    await this.insertSignals(m, candidateId, signals, authors);
  }

  async holdCandidate(
    m: EntityManager,
    h: HeldIdea,
    questions: DraftQuestion[],
    caseCriteriaSetId: string | null,
  ): Promise<boolean> {
    const written = Object.keys(h.prd).length > 0;
    const out = await m.query(
      `UPDATE "product_hub_generated_drafts"
          SET "state" = 'waiting', "waiting" = $2::jsonb, "questions" = $3::jsonb, "title" = $4,
              "summary" = COALESCE(NULLIF($5, ''), "summary"),
              "prd" = CASE WHEN $6 THEN $7::jsonb ELSE "prd" END,
              "claims" = CASE WHEN $6 THEN $8::jsonb ELSE "claims" END,
              "caseCriteriaSetId" = CASE WHEN $6 THEN $9::uuid ELSE "caseCriteriaSetId" END,
              "draftRunId" = NULL, "updatedAt" = now()
        WHERE "id" = $1 AND "state" = 'candidate' AND "reaction" = 'up'
        RETURNING "id"`,
      [
        h.draftId,
        JSON.stringify({ ...h.waiting, since: new Date().toISOString() }),
        JSON.stringify(questions),
        h.title,
        h.summary,
        written,
        JSON.stringify(h.prd),
        JSON.stringify(h.claims),
        caseCriteriaSetId,
      ],
    );
    if (!returnedRows(out).length) return false;
    if (written && h.signals.length)
      await this.replaceSignals(m, h.draftId, h.signals);
    return true;
  }

  async stopCandidate(
    m: EntityManager,
    candidateId: string,
    reason: string,
  ): Promise<void> {
    await m.query(
      `UPDATE "product_hub_generated_drafts"
          SET "state" = 'lapsed', "dropReason" = $2, "updatedAt" = now()
        WHERE "id" = $1 AND "state" = 'candidate' AND "reaction" = 'up'`,
      [candidateId, reason],
    );
  }

  async putBack(m: EntityManager, candidateId: string): Promise<void> {
    await m.query(
      `UPDATE "product_hub_generated_drafts" SET "draftRunId" = NULL, "updatedAt" = now()
        WHERE "id" = $1 AND "state" = 'candidate' AND "reaction" = 'up'`,
      [candidateId],
    );
  }

  async givenSince(since: Date): Promise<Map<number, number>> {
    const rows: { userId: number; n: number }[] = await this.db.query(
      `SELECT (x->>'userId')::int AS "userId", count(*)::int AS "n"
         FROM "product_hub_generated_drafts" g,
              jsonb_array_elements(g."questions") q,
              jsonb_array_elements(COALESCE(q->'given', '[]'::jsonb)) x
        WHERE g."updatedAt" >= $1 AND (x->>'at')::timestamptz >= $1
        GROUP BY 1`,
      [since],
    );
    return new Map(rows.map((r) => [Number(r.userId), Number(r.n)]));
  }

  async earlierQuestions(
    id: string,
    themeKey: string,
  ): Promise<DraftQuestion[]> {
    const rows: { q: DraftQuestion }[] = await this.db.query(
      `SELECT q AS "q" FROM "product_hub_generated_drafts" g,
              jsonb_array_elements(g."questions") q
        WHERE g."themeKey" = $2 AND g."id" <> $1 AND g."state" = 'lapsed'
          AND q->>'kind' IS NOT NULL AND q->>'status' <> 'asked'
        ORDER BY q->>'askedAt'`,
      [id, themeKey],
    );
    return rows.map((r) => r.q);
  }

  async testFeedback(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows: { id: string }[] = await this.db.query(
      `SELECT f."id"
         FROM (SELECT d."id", d."generatedDraftId" AS "draftId",
                      concat_ws(' ', d."feedback", g."title", i."title", i."words") AS "words"
                 FROM "product_hub_owner_decisions" d
                 LEFT JOIN "product_hub_generated_drafts" g ON g."id" = d."generatedDraftId"
                 LEFT JOIN "product_hub_ideas" i ON i."id" = d."ideaId"
                WHERE d."id" = ANY($1::uuid[])
                UNION ALL
               SELECT g."id", g."id", concat_ws(' ', g."title", g."reactionNote")
                 FROM "product_hub_generated_drafts" g WHERE g."id" = ANY($1::uuid[])) f
        WHERE position('[test]' IN lower(f."words")) > 0 OR ${restsOnTestNote('f."draftId"', '')}`,
      [ids],
    );
    return new Set(rows.map((r) => r.id));
  }

  async acceptedExamples(limit: number): Promise<AcceptedExample[]> {
    const rows: (WrittenRow & { title: string; summary: string })[] =
      await this.db.query(
        `SELECT g."title", g."summary", g."prd", g."miniPrd", g."onePage", g."caseCriteriaSetId",
                v."body"->'edits' AS "edits"
           FROM "product_hub_generated_drafts" g ${EDITS_JOIN}
          WHERE g."state" = 'accepted' AND ltrim(g."title") NOT ILIKE '[TEST]%'
            AND NOT ${restsOnTestNote('g."id"', '^\\s*')}
          ORDER BY g."decidedAt" DESC NULLS LAST LIMIT $1`,
        [limit],
      );
    return rows.map((r) => ({
      title: r.title,
      summary: r.summary,
      prd: draftPrdSections(r),
      edited: peoplesEdits(r),
    }));
  }

  async lessonOutcomes(
    lessonIds: string[],
    limit: number,
  ): Promise<LessonOutcome[]> {
    if (!lessonIds.length) return [];
    const rows: (WrittenRow & {
      lessonIds: string[];
      state: string;
      feedback: string | null;
      decidedAt: Date;
    })[] = await this.db.query(
      `SELECT g."lessonIds", g."state", d."feedback", d."decidedAt",
              g."prd", g."miniPrd", g."onePage", g."caseCriteriaSetId", v."body"->'edits' AS "edits"
         FROM "product_hub_generated_drafts" g
         JOIN LATERAL (
           SELECT x."status", x."feedback", x."decidedAt" FROM "product_hub_owner_decisions" x
            WHERE x."generatedDraftId" = g."id" AND x."decidedBy" IS NOT NULL
              AND x."status" IN ('accepted', 'rejected')
            ORDER BY x."decidedAt" DESC LIMIT 1) d ON d."status" = g."state"
         ${EDITS_JOIN}
        WHERE g."lessonIds" && $1::uuid[]
          AND ltrim(g."title") NOT ILIKE '[TEST]%'
          AND NOT ${testWords('d."feedback"')}
          AND NOT ${restsOnTestNote('g."id"', '^\\s*')}
        ORDER BY d."decidedAt" DESC LIMIT $2`,
      [lessonIds, limit],
    );
    return rows.map((r) => ({
      lessonIds: r.lessonIds,
      decidedAt: new Date(r.decidedAt),
      feedback: r.state === 'rejected' ? (r.feedback ?? '').trim() : '',
      edited: r.state === 'accepted' ? peoplesEdits(r) : [],
    }));
  }

  async failCandidateDraft(
    m: EntityManager,
    candidateId: string,
    reason: string,
  ): Promise<void> {
    await m.query(
      `UPDATE "product_hub_generated_drafts"
          SET "state" = 'dropped', "dropReason" = $2, "updatedAt" = now()
        WHERE "id" = $1 AND "state" = 'candidate' AND "reaction" = 'up'`,
      [candidateId, reason.slice(0, 400)],
    );
  }

  declinedSince(
    since: Date,
    limit: number,
  ): Promise<
    {
      id: string;
      title: string;
      reason: string | null;
      note: string | null;
      reactedAt: Date;
    }[]
  > {
    return this.db.query(
      `SELECT "id", "title", "reactionReason" AS "reason", "reactionNote" AS "note", "reactedAt"
         FROM "product_hub_generated_drafts"
        WHERE "state" = 'declined' AND "reactedAt" >= $1
        ORDER BY "reactedAt" DESC LIMIT $2`,
      [since, limit],
    );
  }

  async draft(id: string): Promise<GeneratedDraftRow | null> {
    const rows = await this.db.query(`${DRAFT_SELECT} WHERE g."id" = $1`, [id]);
    return rows[0] ?? null;
  }

  async rejectedPrds(decisionIds: string[]) {
    const out = new Map<string, { title: string; prd: string | null }>();
    if (!decisionIds.length) return out;
    const rows: {
      id: string;
      title: string | null;
      draft: Pick<
        GeneratedDraftRow,
        | 'summary'
        | 'prd'
        | 'miniPrd'
        | 'onePage'
        | 'caseCriteriaSetId'
        | 'questions'
      > | null;
      body: PrdDocBody | null;
    }[] = await this.db.query(
      `SELECT d."id", COALESCE(g."title", i."title") AS "title",
              CASE WHEN g."id" IS NULL THEN NULL ELSE jsonb_build_object(
                'summary', g."summary", 'prd', g."prd", 'miniPrd', g."miniPrd",
                'onePage', g."onePage",
                'caseCriteriaSetId', g."caseCriteriaSetId", 'questions', g."questions") END AS "draft",
              v."body"
         FROM "product_hub_owner_decisions" d
         LEFT JOIN "product_hub_generated_drafts" g ON g."id" = d."generatedDraftId"
         LEFT JOIN "product_hub_ideas" i ON i."id" = d."ideaId"
         LEFT JOIN LATERAL (
           SELECT p."body" FROM "product_hub_prd_versions" p
            WHERE p."ideaId" = d."ideaId" AND p."status" = 'written'
              AND p."writtenAt" <= d."decidedAt"
            ORDER BY p."version" DESC LIMIT 1) v ON true
        WHERE d."id" = ANY($1::uuid[])
        ORDER BY d."decidedAt" DESC LIMIT $2`,
      [decisionIds, REJECTED_PRD_LIMITS.PRD_MAX_COUNT],
    );
    for (const r of rows) {
      if (!r.title) continue;
      const answers = (r.draft?.questions ?? [])
        .filter((q) => q.status === 'answered' && q.answer?.text)
        .map((q) => `${q.text} ${q.answer!.text}`)
        .join('\n');
      const prd = r.draft
        ? prdSectionsText({
            ...draftPrdSections(r.draft),
            ...(answers ? { evidence: answers } : {}),
          })
        : r.body
          ? prdBodyText(r.body)
          : null;
      out.set(r.id, { title: r.title, prd: prd || null });
    }
    return out;
  }

  draftsOfRun(runId: string): Promise<GeneratedDraftRow[]> {
    return this.db.query(
      `${DRAFT_SELECT} WHERE g."runId" = $1 ORDER BY g."state" = 'dropped', g."createdAt"`,
      [runId],
    );
  }

  signals(draftId: string): Promise<DraftSignalRow[]> {
    return this.db.query(
      `SELECT s."id", s."draftId", s."ref", s."source", s."sourceRef", s."noteId", s."seenAt",
              s."quote", s."authorUserId", n."body" AS "noteBody", u."name" AS "noteAuthorName",
              n."authorUserId" AS "noteAuthorUserId", n."input" = 'plan' AS "notePlan"
         FROM "product_hub_draft_signals" s
         LEFT JOIN "product_hub_notes" n ON n."id" = s."noteId" AND n."withdrawnAt" IS NULL
         LEFT JOIN "users" u ON u."id" = n."authorUserId"
        WHERE s."draftId" = $1 ORDER BY s."createdAt", s."ref"`,
      [draftId],
    );
  }

  askingDrafts(): Promise<GeneratedDraftRow[]> {
    return this.db.query(
      `${DRAFT_SELECT} WHERE g."state" = 'asking' ORDER BY g."createdAt" ASC LIMIT 200`,
    );
  }

  draftsWithOpenQuestions(): Promise<GeneratedDraftRow[]> {
    return this.db.query(
      `${DRAFT_SELECT} WHERE g."state" IN ('asking', 'with_owner', 'waiting')
          AND g."questions" @> '[{"status": "asked"}]'::jsonb
        ORDER BY g."createdAt" ASC LIMIT 200`,
    );
  }

  async withQuestions<T>(
    draftId: string,
    fn: (d: GeneratedDraftRow) => Promise<QuestionsWrite<T>>,
  ): Promise<T | null> {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
        IDEA_LOCK_NAMESPACE,
        draftId,
      ]);
      const [row] = await m.query(`${DRAFT_SELECT} WHERE g."id" = $1`, [
        draftId,
      ]);
      if (!row) return null;
      const { questions, move, out } = await fn(row as GeneratedDraftRow);
      if (questions)
        await m.query(
          `UPDATE "product_hub_generated_drafts" SET "questions" = $2::jsonb, "updatedAt" = now() WHERE "id" = $1`,
          [draftId, JSON.stringify(questions)],
        );
      if (move)
        await m.query(
          `UPDATE "product_hub_generated_drafts"
              SET "state" = $2::varchar, "draftRunId" = NULL, "updatedAt" = now(),
                  "waiting" = CASE WHEN $2::varchar = 'candidate'
                    THEN "waiting" || jsonb_build_object('answeredAt', now()) ELSE "waiting" END
            WHERE "id" = $1 AND "state" = 'waiting'`,
          [draftId, move],
        );
      return out;
    });
  }

  waitingPrds(): Promise<{ id: string; title: string; summary: string }[]> {
    return this.db.query(
      // 12-31: and those a session beside this one is writing now.
      `SELECT g."id", g."title", g."summary" FROM "product_hub_generated_drafts" g
        WHERE (g."state" IN ('asking', 'with_owner') AND g."onePage" IS NOT NULL)
           OR (g."state" = 'candidate' AND EXISTS (
                 SELECT 1 FROM "product_hub_generation_runs" r
                  WHERE r."id" = g."draftRunId" AND r."status" = 'running'))
        ORDER BY g."createdAt" DESC LIMIT 50`,
    );
  }

  async sendToOwners(draftId: string): Promise<boolean> {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [
        IDEA_LOCK_NAMESPACE,
        draftId,
      ]);
      const moved = await m.query(
        `UPDATE "product_hub_generated_drafts"
            SET "state" = 'with_owner', "withOwnerAt" = now(), "updatedAt" = now()
          WHERE "id" = $1 AND "state" = 'asking'
          RETURNING "id"`,
        [draftId],
      );
      if (!returnedRows(moved).length) return false;
      await m.query(
        `INSERT INTO "product_hub_owner_decisions"
           ("origin", "generatedDraftId", "round", "submittedBy", "submittedAt")
         SELECT 'agent', $1::uuid, COALESCE(MAX("round"), 0) + 1, NULL, now()
           FROM "product_hub_owner_decisions" WHERE "generatedDraftId" = $1::uuid
         ON CONFLICT DO NOTHING`,
        [draftId],
      );
      return true;
    });
  }

  async opportunities(limit: number): Promise<PackedOpportunity[]> {
    // 12-25: one copied from the old Roadmap keeps its stage there (`old-roadmap-link.ts`): read
    // from the Hub's own row, every released one went to the agent as open work.
    const rows: (Omit<PackedOpportunity, 'stage' | 'releasedAt'> &
      OpportunityStageRow)[] = await this.db.query(
      `SELECT o."id", o."code", i."title", left(i."words", 1200) AS "problem", o."leaderUserId",
              ARRAY[i."ownerUserId"]::int[] AS "workerUserIds", NULL AS "rejectedFeedback",
              o."stageOverride", o."releasedAt", o."notPursuingAt", o."archivedAt", o."createdAt",
              r."id" IS NOT NULL AS "imported", r."stage" AS "oldStage",
              r."stageOverride" AS "oldStageOverride", r."reviewState" AS "oldReviewState",
              r."releasedAt" AS "oldReleasedAt"
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId"
         LEFT JOIN "roadmap_opportunities" r
           ON upper(r."code") = upper(o."code") AND r."deletedAt" IS NULL
          -- 12-28: one a product owner moved keeps its number, but the Hub owns its stage.
          AND o."code" = i."oldRoadmapCode"
        WHERE o."archivedAt" IS NULL AND i."archivedAt" IS NULL
        ORDER BY COALESCE(r."stage" = 'released', false), o."becameAt" DESC LIMIT $1`,
      [limit],
    );
    const hub = rows.map((o) => packedStage(o)).filter((o) => o !== null);
    // Drafts not yet decided (open) and rejected ones, with the owner's feedback. 12-25: an idea that
    // waits for an answer is one of them, so it is never proposed a second time meanwhile.
    const drafts: PackedOpportunity[] = await this.db.query(
      `SELECT g."id", NULL AS "code", g."title", left(COALESCE(g."prd"->>'problem', g."summary"), 1200) AS "problem",
              CASE g."state" WHEN 'rejected' THEN 'rejected' ELSE 'proposed' END AS "stage",
              NULL::int AS "leaderUserId", '{}'::int[] AS "workerUserIds",
              (SELECT d."feedback" FROM "product_hub_owner_decisions" d
                WHERE d."generatedDraftId" = g."id" AND d."status" = 'rejected'
                ORDER BY d."decidedAt" DESC LIMIT 1) AS "rejectedFeedback"
         FROM "product_hub_generated_drafts" g
        WHERE g."state" IN ('asking', 'with_owner', 'waiting', 'rejected')
        ORDER BY g."createdAt" DESC LIMIT $1`,
      [limit],
    );
    return [...hub, ...drafts].map((o) => ({
      ...o,
      leaderUserId: o.leaderUserId == null ? null : Number(o.leaderUserId),
      workerUserIds: (o.workerUserIds ?? []).map(Number).filter(Boolean),
    }));
  }

  jobs(): Promise<HubJobs> {
    return loadHubJobs(this.db);
  }

  async checkAsk(key: string, criteriaSetId?: string | null) {
    const [row]: (CheckAsk & { pieceKey: string })[] = await this.db.query(
      `SELECT c."askRoleId", c."askUserId",
              (SELECT p."key" FROM "product_hub_criteria" h
                 JOIN "product_hub_criteria_sets" s ON s."id" = h."criteriaSetId"
                 JOIN "product_hub_pieces" p ON p."id" = s."pieceId"
                WHERE h."key" = c."key"
                ORDER BY s."createdAt", s."version", p."position" LIMIT 1) AS "pieceKey"
         FROM "product_hub_criteria" c
        WHERE c."key" = $1 AND c."criteriaSetId" = COALESCE($2::uuid,
                (SELECT "notesSetId" FROM "product_hub_decision_rules" WHERE "isCurrent"))`,
      [key, criteriaSetId ?? null],
    );
    if (!row) return null;
    return { named: (await this.jobs()).asked(row), pieceKey: row.pieceKey };
  }

  async reminderWorkingDays(): Promise<number> {
    const [row] = await this.db.query(
      `SELECT "reminderWorkingDays" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return Number(row?.reminderWorkingDays ?? 2);
  }

  async people(limit: number) {
    const jobs = await this.jobs();
    const pieces: { key: string; name: string }[] = await this.db.query(
      `SELECT "key", "name" FROM "product_hub_pieces" WHERE "archivedAt" IS NULL ORDER BY "position"`,
    );
    const knows = new Map<number, string[]>();
    for (const p of pieces)
      for (const id of jobs.answerers(p.key))
        knows.set(id, [...(knows.get(id) ?? []), p.name]);
    const ids = [...knows.keys()].slice(0, limit);
    const names = await this.names(ids);
    return ids.map((userId) => ({
      userId,
      name: names.get(userId) ?? '',
      expertise: knows.get(userId)!,
    }));
  }

  async caseShape(): Promise<CaseShape | null> {
    const [piece] = await this.db.query(
      `SELECT p."id" AS "pieceId", s."id" AS "criteriaSetId"
         FROM "product_hub_pieces" p
         JOIN "product_hub_criteria_sets" s ON s."pieceId" = p."id"
         JOIN "product_hub_decision_rules" r ON r."isCurrent" AND r."notesSetId" = s."id"`,
    );
    if (!piece) return null;
    const criteria: CaseShape['criteria'] = await this.db.query(
      `SELECT "key", "label", "check", "required" FROM "product_hub_criteria"
        WHERE "criteriaSetId" = $1 ORDER BY "position", "key"`,
      [piece.criteriaSetId],
    );
    return criteria.length
      ? { pieceId: piece.pieceId, criteriaSetId: piece.criteriaSetId, criteria }
      : null;
  }

  async caseView(criteriaSetId: string, typeId: string | null) {
    const criteria: { key: string; label: string; required: boolean }[] =
      await this.db.query(
        `SELECT "key", "label", "required" FROM "product_hub_criteria"
          WHERE "criteriaSetId" = $1 ORDER BY "position", "key"`,
        [criteriaSetId],
      );
    const [type] = typeId
      ? await this.db.query(
          `SELECT "name" FROM "product_hub_types" WHERE "id" = $1`,
          [typeId],
        )
      : [];
    return { criteria, typeName: (type?.name as string) ?? null };
  }

  async ideaTypes(): Promise<{ id: string; key: string; name: string }[]> {
    return this.db.query(
      `SELECT "id", "key", "name" FROM "product_hub_types"
        WHERE "archivedAt" IS NULL ORDER BY "position", "key"`,
    );
  }

  async names(ids: number[]): Promise<Map<number, string>> {
    const clean = [...new Set(ids.filter((n) => Number.isInteger(n)))];
    if (!clean.length) return new Map();
    const rows: { id: number; name: string }[] = await this.db.query(
      `SELECT "id", "name" FROM "users" WHERE "id" = ANY($1)`,
      [clean],
    );
    return new Map(rows.map((r) => [Number(r.id), r.name ?? '']));
  }

  pmFilingsToCopy(limit: number) {
    return this.db.query(
      `SELECT c."id", c."title", c."payload"
         FROM "pm_agent_cards" c
        WHERE c."kind" = 'recommendation' AND c."roadmapOpportunityId" IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM "product_hub_notes" n WHERE n."sourceRef" = 'pm_card:' || c."id")
        ORDER BY c."decidedAt" ASC NULLS LAST, c."id" LIMIT $1`,
      [limit],
    );
  }

  async insertPmNote(cardId: string, body: string): Promise<boolean> {
    const out = await this.db.query(
      `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "input", "sourceRef")
       VALUES ('pm_agent', NULL, $1, 'typed', $2)
       ON CONFLICT ("sourceRef") WHERE "sourceRef" IS NOT NULL DO NOTHING
       RETURNING "id"`,
      [body, `pm_card:${cardId}`],
    );
    return returnedRows(out).length > 0;
  }

  /** Roadmap ideas nobody has started, oldest first: their owner's own words. */
  async notStartedIdeas(limit: number): Promise<
    {
      id: string;
      ownerUserId: number | null;
      ownerName: string | null;
      title: string | null;
      words: string;
      createdAt: Date;
    }[]
  > {
    return this.db.query(
      `SELECT i."id", i."ownerUserId", u."name" AS "ownerName", i."title", i."words", i."createdAt"
         FROM "product_hub_ideas" i
         LEFT JOIN "users" u ON u."id" = i."ownerUserId"
        WHERE i."state" = 'not_started' AND i."archivedAt" IS NULL
          AND i."kind" = 'idea' AND length(trim(i."words")) > 0
        ORDER BY i."createdAt" ASC, i."id" LIMIT $1`,
      [limit],
    );
  }

  async issueReports(query: string, limit: number): Promise<SourceItem[]> {
    const params: unknown[] = [];
    const base = `o."deletedAt" IS NULL AND o.type = 'bug' AND ${excludeTestTenants('o."tenant_id"')}`;
    const match = like(queryWords(query), 'o.description', params);
    params.push(limit);
    // Never the reporter, `reporterContext` or the tenant (rule 2): the first line and the stage.
    const rows: {
      code: string;
      stage: string;
      createdAt: Date;
      title: string;
    }[] = await this.db.query(
      `SELECT o.code, o.stage, o."createdAt",
                left(split_part(o.description, E'\\n', 1), 200) AS title
           FROM roadmap_opportunities o
          WHERE ${base}${match}
          ORDER BY o."createdAt" DESC LIMIT $${params.length}`,
      params,
    );
    return rows.map((r) => ({
      sourceRef: `issue_report:${r.code}`,
      title: r.title,
      text: `Reported issue, now ${r.stage}.`,
      seenAt: new Date(r.createdAt).toISOString(),
    }));
  }

  async pmFindings(query: string, limit: number): Promise<SourceItem[]> {
    const params: unknown[] = [];
    const match = like(
      queryWords(query),
      `c."title" || ' ' || COALESCE(c."payload"->>'problem', '')`,
      params,
    );
    params.push(limit);
    const rows: {
      id: string;
      title: string;
      problem: string | null;
      status: string;
      at: Date | null;
    }[] = await this.db.query(
      `SELECT c."id", c."title", c."payload"->>'problem' AS "problem", c."status",
              COALESCE(c."openedAt", c."decidedAt") AS "at"
         FROM "pm_agent_cards" c
        WHERE c."kind" = 'recommendation' AND c."status" <> 'draft'${match}
          -- A filing already copied in as a note is that note: never a second signal.
          AND NOT EXISTS (SELECT 1 FROM "product_hub_notes" n WHERE n."sourceRef" = 'pm_card:' || c."id")
        ORDER BY COALESCE(c."openedAt", c."decidedAt") DESC NULLS LAST LIMIT $${params.length}`,
      params,
    );
    return rows.map((r) => ({
      sourceRef: `pm_finding:${r.id}`,
      title: r.title,
      text: `${(r.problem ?? '').slice(0, 800)} (${r.status})`.trim(),
      seenAt: r.at ? new Date(r.at).toISOString() : null,
    }));
  }

  async markDecided(
    m: EntityManager,
    draftId: string,
    state: 'accepted' | 'rejected',
    opportunityId: string | null,
  ): Promise<GeneratedDraftRow | null> {
    const out = await m.query(
      `UPDATE "product_hub_generated_drafts"
          SET "state" = $2, "decidedAt" = now(), "opportunityId" = COALESCE($3, "opportunityId"),
              "updatedAt" = now()
        WHERE "id" = $1 AND "state" = 'with_owner'
        RETURNING "id"`,
      [draftId, state, opportunityId],
    );
    if (!returnedRows(out).length) return null;
    const [row] = await m.query(`${DRAFT_SELECT} WHERE g."id" = $1`, [draftId]);
    return row ?? null;
  }

  async writeOpportunity(
    m: EntityManager,
    o: { draft: GeneratedDraftRow; decidedBy: number; leaderUserId: number },
  ) {
    // Piece 12: a draft that answered the Opportunity case lands as an idea of its type, with
    // the same pieces and evidence as a manual one; its answers also fill PRD v1 by section.
    const isCase = !!o.draft.caseCriteriaSetId;
    const prdSections = draftPrdSections(o.draft);
    const words = [o.draft.summary, prdSections.problem ?? '']
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 4000);
    const ideas = await m.query(
      `INSERT INTO "product_hub_ideas"
         ("kind", "status", "words", "source", "title", "ownerUserId", "state", "readyForInterviewAt",
          "typeId")
       VALUES ('idea', 'ready_for_interview', $1, 'typed', $2, $3, 'opportunity', now(), $4)
       RETURNING "id"`,
      [
        words,
        o.draft.title,
        o.decidedBy,
        isCase ? (o.draft.typeId ?? null) : null,
      ],
    );
    const ideaId = returnedRows<{ id: string }>(ideas)[0].id;
    const caseResult = isCase
      ? await this.pinCase(m, ideaId, o.draft)
      : { pieces: 0, locked: false };
    const tx = new SqlOpportunityTx(m, ideaId);
    const now = new Date();
    const code = await tx.nextCode();
    const row = await tx.insert(code, now);
    await tx.event(row.id, 'generated', o.decidedBy, {
      pieces: [],
      ...(isCase
        ? { casePieces: caseResult.pieces, caseLocked: caseResult.locked }
        : {}),
      accepted: true,
      ownerDecision: true,
      generatedDraftId: o.draft.id,
    });
    await tx.update(row.id, {
      leaderUserId: o.leaderUserId,
      leaderChosenBy: o.decidedBy,
      leaderChosenAt: now,
      stageOverride: 'accepted',
      stageOverrideBy: o.decidedBy,
      stageOverrideAt: now,
    });
    // The draft PRD becomes the Opportunity's first version: each section as the Hub agent's text.
    // No person wrote it: userId 0 matches no one, so nobody reads "Edited by You" (an edit's
    // userId only picks that label); the owner who accepted it is on the Opportunity's log.
    const at = now.toISOString();
    const edits = Object.fromEntries(
      Object.entries(prdSections).map(([k, markdown]) => [
        k,
        {
          markdown,
          userId: HUB_AGENT_EDIT_USER_ID,
          name: HUB_AGENT_AUTHOR,
          at,
        },
      ]),
    );
    await m.query(
      `INSERT INTO "product_hub_prd_versions"
         ("ideaId", "version", "status", "trigger", "label", "body", "sectionsWritten", "author",
          "writtenAt", "changeSummary")
       VALUES ($1, 1, 'written', 'edited', 'Draft from the Hub agent', $2::jsonb, $3::text[], 'hub',
               now(), 'Written by the Hub agent')`,
      [
        ideaId,
        JSON.stringify({
          content: emptyContent(),
          sources: {},
          evidenceToGather: [],
          checks: 0,
          pieces: 0,
          layout: 2,
          edits,
        }),
        Object.keys(prdSections),
      ],
    );
    return { opportunityId: row.id, code, ideaId, pinned: isCase };
  }

  /**
   * Piece 12: pins the Opportunity case at the checks the draft answered (12-23: the Hub agent's
   * own list, whatever the type), writes the draft's answers and their sources as its evidence,
   * then runs the lock rule, as the old-Roadmap import's prefill does.
   */
  private async pinCase(
    m: EntityManager,
    ideaId: string,
    draft: GeneratedDraftRow,
  ): Promise<{ pieces: number; locked: boolean }> {
    const ptx = new SqlPieceTx(m, ideaId);
    const [set]: { pieceId: string; matrixVersionId: string }[] = await m.query(
      `SELECT s."pieceId", v."id" AS "matrixVersionId"
         FROM "product_hub_criteria_sets" s
         JOIN "product_hub_matrix_versions" v ON v."isCurrent"
        WHERE s."id" = $1`,
      [draft.caseCriteriaSetId],
    );
    if (!set) return { pieces: 0, locked: false };
    await ptx.insertPieces(set.matrixVersionId, [
      {
        pieceId: set.pieceId,
        criteriaSetId: draft.caseCriteriaSetId!,
        requirement: 'required',
        needed: true,
      },
    ]);
    const pieces = await ptx.pieces();
    const [piece] = pieces;
    if (!piece) return { pieces: pieces.length, locked: false };
    const criteria = await ptx.criteria([piece.criteriaSetId]);
    const signals = await this.signals(draft.id);
    const rows = caseEvidence(
      draft,
      signals,
      new Set(criteria.map((c) => c.key)),
    );
    for (const r of rows)
      await ptx.insertEvidence({
        ...r,
        ideaPieceId: piece.id,
        criteriaSetId: piece.criteriaSetId,
      });
    const rules = criteria.map((c) => ({
      key: c.key,
      label: c.label,
      required: c.required,
      evidenceRule: c.evidenceRule,
      answeredBy: c.answeredBy,
      expertiseTagId: c.expertiseTagId,
    }));
    const evidence = (await ptx.evidence()).filter(
      (e) => e.ideaPieceId === piece.id,
    );
    const locked = meetsLock(rules, pieceOutcomes(rules, evidence));
    if (locked) {
      await ptx.updatePiece(piece.id, {
        state: 'locked',
        lockedAt: new Date(),
      });
      await ptx.insertEvent({
        ideaPieceId: piece.id,
        kind: 'locked',
        actor: 'code_check',
        actorUserId: null,
        actorCheck: 'lock_rule',
        detail: { criteriaSetId: piece.criteriaSetId, by: HUB_AGENT_CHECK },
        status: null,
      });
    }
    return { pieces: pieces.length, locked };
  }
}

/** A draft's PRD by section, as the product owner read it: what accept writes as PRD v1. */
export const draftPrdSections = (
  d: Pick<GeneratedDraftRow, 'summary' | 'prd' | 'miniPrd' | 'onePage'> & {
    caseCriteriaSetId?: string | null;
  },
): Record<string, string> =>
  withOnePage(
    withMiniPrd(
      d.caseCriteriaSetId ? caseSections(d.summary, d.prd) : d.prd,
      d.miniPrd,
    ),
    d.onePage,
  );

/**
 * Piece 12: a case draft's answers as PRD v1 sections (the map the PRD writer uses), so an
 * accepted draft has a PRD at once, as before; a criterion with no section goes under Problem.
 */
export function caseSections(
  summary: string,
  answers: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string[]> = { summary: [summary] };
  for (const [key, text] of Object.entries(answers)) {
    if (!text?.trim()) continue;
    const section = PRD_SECTION_OF_CHECK[key] ?? 'problem';
    (out[section] ??= []).push(text.trim());
  }
  return Object.fromEntries(
    Object.entries(out).map(([k, v]) => [k, v.join('\n\n')]),
  );
}
