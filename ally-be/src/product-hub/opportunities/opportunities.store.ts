import { Injectable } from '@nestjs/common';
import { recordHubEvent } from '../front-door/hub-events';
import { DataSource, EntityManager } from 'typeorm';
import type { IdeaState } from '../capture/capture.constants';
import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import type { NewNotification } from '../needs-you/needs-you.store';
import {
  OPPORTUNITY_CODE_SQL,
  OPPORTUNITY_LIMITS,
  type OpportunityEventKind,
  type OpportunityStatus,
} from './opportunities.constants';

export interface OpportunityRow {
  id: string;
  ideaId: string;
  code: string;
  status: OpportunityStatus;
  leaderUserId: number | null;
  leaderChosenBy: number | null;
  leaderChosenAt: Date | null;
  becameAt: Date;
  lockedAt: Date;
  revisitedAt: Date | null;
  updatedAt: Date;
}

/**
 * A Hub-born Opportunity's lifecycle and details (chunk 10d). Empty on an imported one, whose
 * values live on its old Roadmap row.
 */
export interface LifecycleColumns {
  stageOverride?: string | null;
  stageOverrideBy?: number | null;
  stageOverrideAt?: Date | null;
  releasedAt?: Date | null;
  releasedBy?: number | null;
  notPursuingReason?: string | null;
  notPursuingAt?: Date | null;
  notPursuingBy?: number | null;
  archivedAt?: Date | null;
  archivedBy?: number | null;
  plannedMonth?: string | null;
  size?: string | null;
  goalId?: string | null;
  /** 12-15: the Builder session it was sent to. */
  builderSessionId?: string | null;
  builderSentAt?: Date | null;
  builderSentBy?: number | null;
}

export const LIFECYCLE_KEYS: (keyof LifecycleColumns)[] = [
  'stageOverride',
  'stageOverrideBy',
  'stageOverrideAt',
  'releasedAt',
  'releasedBy',
  'notPursuingReason',
  'notPursuingAt',
  'notPursuingBy',
  'archivedAt',
  'archivedBy',
  'plannedMonth',
  'size',
  'goalId',
  'builderSessionId',
  'builderSentAt',
  'builderSentBy',
];

export interface CommentRow {
  id: string;
  userId: number | null;
  name: string | null;
  body: string;
  mentionUserIds: number[];
  createdAt: Date;
}

/** An Opportunity's writes inside its idea's piece transaction (HP4: one writer per idea). */
/** 12-15 (HP11): what a product owner's accept sets on the new Opportunity. */
export interface OpportunityAssignPatch {
  leaderUserId: number | null;
  leaderChosenBy: number | null;
  leaderChosenAt: Date | null;
  stageOverride: 'accepted' | null;
  stageOverrideBy: number | null;
  stageOverrideAt: Date | null;
}

export interface OpportunityTx {
  find(): Promise<OpportunityRow | null>;
  /** The next `OPP-` code from the old Roadmap's sequence (HP1; `nextval` only). */
  nextCode(): Promise<string>;
  insert(code: string, at: Date): Promise<OpportunityRow>;
  update(
    id: string,
    patch: Partial<
      Pick<OpportunityRow, 'status' | 'lockedAt' | 'revisitedAt'> &
        OpportunityAssignPatch
    >,
  ): Promise<void>;
  event(
    opportunityId: string,
    kind: OpportunityEventKind,
    actorUserId: number | null,
    detail: Record<string, unknown>,
  ): Promise<void>;
  setIdeaState(state: IdeaState): Promise<void>;
  ideaTitle(): Promise<string>;
  /**
   * Withdraws this idea's cards that are still out (asked, or passed to someone): each becomes
   * `withdrawn`, and a passed one records a `withdrawn` move. Returns who held a passed card.
   */
  withdrawOutCards(): Promise<{ questionId: string; holderUserId: number }[]>;
  /**
   * Audit #6: withdraws this idea's cards still out on a piece that has locked (its checks are
   * settled, so nobody needs to answer them). Same moves as above. Returns who held a passed card.
   */
  withdrawLockedPieceCards(): Promise<
    { questionId: string; holderUserId: number; ideaPieceId: string }[]
  >;
  notify(row: NewNotification): Promise<void>;
}

export interface FeedRow extends LifecycleColumns {
  id: string;
  ideaId: string;
  code: string;
  title: string;
  typeName: string | null;
  area: string | null;
  status: OpportunityStatus;
  leaderUserId: number | null;
  leaderName: string | null;
  /** Who raised the idea: the Roadmap list's "raised by" and who chooses a leader by default. */
  ownerUserId: number;
  ownerName: string | null;
  /** Landed as an Opportunity by the old Roadmap import (it kept its old code): asks nothing (HP9). */
  imported: boolean;
  becameAt: Date;
  updatedAt: Date;
  /** Its latest activity: became one, a stage or leader change, a question asked or answered (chunk 10d). */
  activityAt?: Date;
  needed: number;
  locked: number;
}

/** An idea in interview on the Roadmap board (revamp R4b). */
export interface BoardIdeaRow {
  id: string;
  title: string;
  ownerUserId: number;
  ownerName: string | null;
  since: Date;
}

export interface OpportunityFacts extends OpportunityRow, LifecycleColumns {
  title: string;
  /** Landed by the old Roadmap import (it kept its old code): its old row is the source of truth. */
  imported?: boolean;
  goalName?: string | null;
  words: string;
  typeName: string | null;
  area: string | null;
  ownerUserId: number;
  ideaCreatedAt: Date;
  /** The idea's state (an added section's interview runs while it is an Opportunity). */
  ideaState?: string;
}

export interface AnswerRow {
  questionId: string;
  text: string;
  answer: string;
  userId: number | null;
  name: string | null;
  pieceName: string;
  /** The piece's agent: the decision log names it by its PRD section. */
  pieceAgent?: string;
  at: Date;
  /** Chunk 10t: how it was answered, and the card's source chips (the PRD's Assumptions). */
  answerVia?: string | null;
  cardSources?: string[] | null;
  options?: { label: string; sources?: string[] }[] | null;
}

export interface OpportunityEventRow {
  kind: OpportunityEventKind;
  actorUserId: number | null;
  actorName: string | null;
  detail: Record<string, unknown>;
  createdAt: Date;
}

export interface LeaderSettings {
  holderKind: 'role' | 'person';
  holderRole: string | null;
  holderUserId: number | null;
  backupKind: 'role' | 'person' | null;
  backupRole: string | null;
  backupUserId: number | null;
  productOwnerUserId: number | null;
  ownerAssignsLeaders: boolean;
  /** 12-15: told when an Opportunity is sent to Builder (absent before the migration runs). */
  buildWatcherUserIds?: number[] | null;
  reminderWorkingDays: number;
}

/** Reads for the Roadmap feed and an Opportunity, and the leader's write. */
export interface OpportunityStorePort {
  feed(limit: number): Promise<FeedRow[]>;
  /** Revamp R4b: the board's idea columns. Optional so older fakes read as no ideas. */
  boardIdeas?(
    limit: number,
  ): Promise<{ inInterview: BoardIdeaRow[]; notStarted: number }>;
  byCode(code: string): Promise<OpportunityFacts | null>;
  answers(ideaId: string): Promise<AnswerRow[]>;
  events(opportunityId: string): Promise<OpportunityEventRow[]>;
  linkedIdeaOwners(ideaId: string): Promise<number[]>;
  /** Chunk 13g: the Hub agent's draft this Opportunity was accepted from, if any. */
  generatedDraftOf(opportunityId: string): Promise<string | null>;
  /**
   * Hub-fixes 12-10: the latest written PRD version's Summary (a person's edit wins), or null.
   * The PRD is written again when an answer is corrected, so it is the summary that is current.
   */
  prdSummary(ideaId: string): Promise<string | null>;
  /**
   * Chunk 10d: one change to a Hub-born Opportunity's lifecycle, details, leader or title, with
   * its event, in one transaction. `expectedLeader` (when given) guards a leader change.
   */
  applyChange(input: {
    opportunityId: string;
    ideaId: string;
    by: number;
    patch: LifecycleColumns & { leaderUserId?: number | null };
    title?: string;
    expectedLeader?: number | null;
    /** 12-15: only while no Builder session is linked yet (two Send to Builder presses race). */
    unlinkedBuilder?: boolean;
    event: { kind: OpportunityEventKind; detail: Record<string, unknown> };
  }): Promise<boolean>;
  /**
   * 12-15, "New Opportunity": work that's already decided skips the interview. Its idea is
   * written straight as an Opportunity (its words hold the problem and scope), with the next
   * OPP- code, in one transaction. Optional so older fakes don't need it.
   */
  createManual?(input: {
    ownerUserId: number;
    title: string;
    words: string;
    leaderUserId: number | null;
  }): Promise<{ code: string; ideaId: string; opportunityId: string }>;
  comments(opportunityId: string): Promise<CommentRow[]>;
  addComment(input: {
    opportunityId: string;
    userId: number;
    body: string;
    mentionUserIds: number[];
  }): Promise<CommentRow>;
  /** The old Roadmap's product goals, in display order (read only). */
  goals(): Promise<{ id: string; name: string }[]>;
  leaderSettings(): Promise<LeaderSettings | null>;
  names(userIds: number[]): Promise<Map<number, string | null>>;
  /**
   * Sets the leader only if it is still `expectedLeader` (two people choosing at once can't both
   * win), logs the change, and returns whether it applied.
   */
  setLeader(input: {
    opportunityId: string;
    expectedLeader: number | null;
    leaderUserId: number;
    by: number;
  }): Promise<boolean>;
  notify(row: NewNotification): Promise<void>;
}

export const OPPORTUNITY_STORE = Symbol('OPPORTUNITY_STORE');

const OPP_COLUMNS = `o."id", o."ideaId", o."code", o."status", o."leaderUserId", o."leaderChosenBy",
  o."leaderChosenAt", o."becameAt", o."lockedAt", o."revisitedAt", o."updatedAt"`;

/** Chunk 10d: a Hub-born Opportunity's lifecycle and details. */
const LIFECYCLE_COLUMNS = `o."stageOverride", o."stageOverrideBy", o."stageOverrideAt",\n  o."releasedAt", o."releasedBy", o."notPursuingReason", o."notPursuingAt", o."notPursuingBy",\n  o."archivedAt", o."archivedBy", o."plannedMonth", o."size", o."goalId",
  o."builderSessionId", o."builderSentAt", o."builderSentBy"`;

const first = <T>(rows: unknown): T | null => {
  const list = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
  return Array.isArray(list) && list.length ? (list[0] as T) : null;
};

/** The SQL behind `OpportunityTx`, on the piece transaction's manager. */
export class SqlOpportunityTx implements OpportunityTx {
  constructor(
    private readonly m: EntityManager,
    private readonly ideaId: string,
  ) {}

  async find(): Promise<OpportunityRow | null> {
    const [row] = await this.m.query(
      `SELECT ${OPP_COLUMNS} FROM "product_hub_opportunities" o WHERE o."ideaId" = $1`,
      [this.ideaId],
    );
    return row ?? null;
  }

  async nextCode(): Promise<string> {
    const [row] = await this.m.query(OPPORTUNITY_CODE_SQL);
    return row.code as string;
  }

  async insert(code: string, at: Date): Promise<OpportunityRow> {
    const rows = await this.m.query(
      `INSERT INTO "product_hub_opportunities" ("ideaId", "code", "becameAt", "lockedAt")
       VALUES ($1, $2, $3, $3)
       RETURNING "id", "ideaId", "code", "status", "leaderUserId", "leaderChosenBy",
                 "leaderChosenAt", "becameAt", "lockedAt", "revisitedAt", "updatedAt"`,
      [this.ideaId, code, at],
    );
    return first<OpportunityRow>(rows)!;
  }

  async update(
    id: string,
    patch: Partial<
      Pick<OpportunityRow, 'status' | 'lockedAt' | 'revisitedAt'> &
        OpportunityAssignPatch
    >,
  ): Promise<void> {
    const sets: string[] = [];
    const args: unknown[] = [id];
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) continue;
      args.push(v);
      sets.push(`"${k}" = $${args.length}`);
    }
    if (!sets.length) return;
    await this.m.query(
      `UPDATE "product_hub_opportunities" SET ${sets.join(', ')}, "updatedAt" = now() WHERE "id" = $1`,
      args,
    );
  }

  async event(
    opportunityId: string,
    kind: OpportunityEventKind,
    actorUserId: number | null,
    detail: Record<string, unknown>,
  ): Promise<void> {
    await this.m.query(
      `INSERT INTO "product_hub_opportunity_events" ("opportunityId", "kind", "actorUserId", "detail")
       VALUES ($1, $2, $3, $4::jsonb)`,
      [opportunityId, kind, actorUserId, JSON.stringify(detail)],
    );
    // Chunk 10c: generated (or returned) in the piece transaction.
    if (kind === 'generated' || kind === 'returned') {
      const [o] = await this.m.query(
        `SELECT "code" FROM "product_hub_opportunities" WHERE "id" = $1`,
        [opportunityId],
      );
      await recordHubEvent(this.m, {
        kind: 'opportunity_generated',
        ideaId: this.ideaId,
        opportunityId,
        actorKind: actorUserId ? 'person' : 'code',
        actorUserId,
        payload: { code: o?.code ?? null, how: kind },
      });
    }
  }

  async setIdeaState(state: IdeaState): Promise<void> {
    const [before] = await this.m.query(
      `SELECT "state" FROM "product_hub_ideas" WHERE "id" = $1`,
      [this.ideaId],
    );
    await this.m.query(
      `UPDATE "product_hub_ideas" SET "state" = $2, "updatedAt" = now() WHERE "id" = $1`,
      [this.ideaId, state],
    );
    if (before && before.state !== state) {
      await recordHubEvent(this.m, {
        kind: 'idea_state_changed',
        ideaId: this.ideaId,
        actorKind: 'code',
        payload: { from: before.state, to: state },
      });
    }
  }

  async ideaTitle(): Promise<string> {
    const [row] = await this.m.query(
      `SELECT "title" FROM "product_hub_ideas" WHERE "id" = $1`,
      [this.ideaId],
    );
    return (row?.title as string) ?? '';
  }

  async withdrawOutCards() {
    return this.withdraw('', 'The idea became an Opportunity.');
  }

  async withdrawLockedPieceCards() {
    return this.withdraw(
      `AND "ideaPieceId" IN (SELECT "id" FROM "product_hub_idea_pieces"
                               WHERE "ideaId" = $1 AND "state" = 'locked')`,
      'Its piece is complete.',
    );
  }

  private async withdraw(where: string, note: string) {
    // Lock the cards first: a holder may be answering or passing one at this moment (chunk 07's
    // conditional updates then find it withdrawn and refuse).
    const cards: {
      id: string;
      status: string;
      holderUserId: number | null;
      ideaPieceId: string;
    }[] = await this.m.query(
      `SELECT "id", "status", "holderUserId", "ideaPieceId" FROM "product_hub_interview_questions"
        WHERE "ideaId" = $1 AND "status" IN ('asked', 'passed') ${where} FOR UPDATE`,
      [this.ideaId],
    );
    if (!cards.length) return [];
    await this.m.query(
      `UPDATE "product_hub_interview_questions"
          SET "status" = 'withdrawn', "holderUserId" = NULL
        WHERE "id" = ANY($1::uuid[])`,
      [cards.map((c) => c.id)],
    );
    const out: {
      questionId: string;
      holderUserId: number;
      ideaPieceId: string;
    }[] = [];
    for (const c of cards) {
      if (c.status !== 'passed' || c.holderUserId == null) continue;
      await this.m.query(
        `INSERT INTO "product_hub_question_moves" ("questionId", "ideaId", "kind", "fromUserId", "toUserId", "note")
         VALUES ($1, $2, 'withdrawn', $3, NULL, $4)`,
        [c.id, this.ideaId, c.holderUserId, note],
      );
      out.push({
        questionId: c.id,
        holderUserId: Number(c.holderUserId),
        ideaPieceId: c.ideaPieceId,
      });
    }
    return out;
  }

  async notify(row: NewNotification): Promise<void> {
    await insertNotification(this.m, row);
  }
}

const insertNotification = async (
  m: EntityManager,
  row: NewNotification,
): Promise<void> => {
  await m.query(
    `INSERT INTO "product_hub_notifications"
       ("userId", "kind", "ideaId", "questionId", "actorUserId", "opportunityId", "text")
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      row.userId,
      row.kind,
      row.ideaId,
      row.questionId,
      row.actorUserId,
      row.opportunityId ?? null,
      row.text.slice(0, OPPORTUNITY_LIMITS.TEXT_MAX),
    ],
  );
};

/**
 * Reads for chunk 08 and the leader's write. The feed counts only pieces an agent interviews
 * (`INTERVIEW_AGENTS`): a piece nothing can write yet is not shown or counted anywhere. Reads only Hub tables and `users` (names); writes
 * only `product_hub_opportunities`, `_opportunity_events` and `_notifications`.
 */
@Injectable()
export class OpportunityStore implements OpportunityStorePort {
  constructor(private readonly db: DataSource) {}

  async feed(limit: number): Promise<FeedRow[]> {
    const rows = await this.db.query(
      `SELECT o."id", o."ideaId", o."code", i."title", t."name" AS "typeName", i."area",
              o."status", o."leaderUserId", lu."name" AS "leaderName", o."becameAt",
              i."ownerUserId", ou."name" AS "ownerName",
              COALESCE(o."code" = i."oldRoadmapCode", false) AS "imported",
              ${LIFECYCLE_COLUMNS},
              GREATEST(o."updatedAt", o."lockedAt") AS "updatedAt",
              GREATEST(o."becameAt", o."updatedAt", o."lockedAt", o."leaderChosenAt",
                       (SELECT MAX(GREATEST(q."createdAt", COALESCE(q."answeredAt", q."createdAt")))
                 FROM "product_hub_interview_questions" q WHERE q."ideaId" = o."ideaId")) AS "activityAt",
              COALESCE(p."needed", 0)::int AS "needed", COALESCE(p."locked", 0)::int AS "locked"
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId" AND i."archivedAt" IS NULL
         LEFT JOIN "product_hub_types" t ON t."id" = i."typeId"
         LEFT JOIN "users" lu ON lu."id" = o."leaderUserId"
         LEFT JOIN "users" ou ON ou."id" = i."ownerUserId"
         LEFT JOIN (
           SELECT ip."ideaId", COUNT(*) FILTER (WHERE ip."needed") AS "needed",
                  COUNT(*) FILTER (WHERE ip."needed" AND ip."state" = 'locked') AS "locked"
             FROM "product_hub_idea_pieces" ip
             JOIN "product_hub_pieces" pc ON pc."id" = ip."pieceId"
            WHERE pc."agent" = ANY($2)
            GROUP BY ip."ideaId"
         ) p ON p."ideaId" = o."ideaId"
        ORDER BY o."becameAt" DESC, o."code" DESC
        LIMIT $1`,
      [limit, [...INTERVIEW_AGENTS]],
    );
    return rows;
  }

  /**
   * The board's idea columns (revamp R4b), team-wide: every idea in interview with who raised it
   * and since when, and how many have not started. Archived ideas are left out.
   */
  async boardIdeas(limit: number): Promise<{
    inInterview: BoardIdeaRow[];
    notStarted: number;
  }> {
    const [inInterview, [counts]] = await Promise.all([
      this.db.query(
        `SELECT i."id", i."title", i."ownerUserId", u."name" AS "ownerName",
                COALESCE(i."readyForInterviewAt", i."createdAt") AS "since"
           FROM "product_hub_ideas" i
           LEFT JOIN "users" u ON u."id" = i."ownerUserId"
          WHERE i."state" = 'in_interview' AND i."archivedAt" IS NULL
          ORDER BY COALESCE(i."readyForInterviewAt", i."createdAt") ASC
          LIMIT $1`,
        [limit],
      ),
      this.db.query(
        `SELECT COUNT(*)::int AS "notStarted" FROM "product_hub_ideas"
          WHERE "state" = 'not_started' AND "archivedAt" IS NULL`,
      ),
    ]);
    return { inInterview, notStarted: Number(counts?.notStarted ?? 0) };
  }

  async byCode(code: string): Promise<OpportunityFacts | null> {
    const [row] = await this.db.query(
      `SELECT ${OPP_COLUMNS}, ${LIFECYCLE_COLUMNS}, i."title", i."words", t."name" AS "typeName", i."area",
              i."ownerUserId", i."createdAt" AS "ideaCreatedAt", i."state" AS "ideaState",
              COALESCE(o."code" = i."oldRoadmapCode", false) AS "imported", g."name" AS "goalName"
         FROM "product_hub_opportunities" o
         JOIN "product_hub_ideas" i ON i."id" = o."ideaId" AND i."archivedAt" IS NULL
         LEFT JOIN "product_hub_types" t ON t."id" = i."typeId"
         LEFT JOIN "roadmap_product_goals" g ON g."id" = o."goalId"
        WHERE upper(o."code") = upper($1)`,
      [code],
    );
    return row ?? null;
  }

  async answers(ideaId: string): Promise<AnswerRow[]> {
    return this.db.query(
      `SELECT q."id" AS "questionId", q."text", q."answer", q."answeredByUserId" AS "userId",
              u."name", p."name" AS "pieceName", p."agent" AS "pieceAgent", COALESCE(q."answeredAt", q."createdAt") AS "at",
              q."answerVia", q."sources" AS "cardSources", q."options"
         FROM "product_hub_interview_questions" q
         JOIN "product_hub_idea_pieces" ip ON ip."id" = q."ideaPieceId"
         JOIN "product_hub_pieces" p ON p."id" = ip."pieceId"
         LEFT JOIN "users" u ON u."id" = q."answeredByUserId"
        WHERE q."ideaId" = $1 AND q."status" = 'answered' AND q."answer" IS NOT NULL
        ORDER BY COALESCE(q."answeredAt", q."createdAt") DESC`,
      [ideaId],
    );
  }

  async events(opportunityId: string): Promise<OpportunityEventRow[]> {
    return this.db.query(
      `SELECT e."kind", e."actorUserId", u."name" AS "actorName", e."detail", e."createdAt"
         FROM "product_hub_opportunity_events" e
         LEFT JOIN "users" u ON u."id" = e."actorUserId"
        WHERE e."opportunityId" = $1
        ORDER BY e."createdAt" DESC`,
      [opportunityId],
    );
  }

  async prdSummary(ideaId: string): Promise<string | null> {
    const [row] = (await this.db.query(
      `SELECT COALESCE(v."body"->'edits'->'summary'->>'markdown',
                       v."body"->'content'->'summary'->>'text') AS "text"
         FROM "product_hub_prd_versions" v
        WHERE v."ideaId" = $1 AND v."status" = 'written' AND v."version" IS NOT NULL
        ORDER BY v."version" DESC
        LIMIT 1`,
      [ideaId],
    )) as { text: string | null }[];
    const text = row?.text?.trim();
    return text ? text : null;
  }

  async linkedIdeaOwners(ideaId: string): Promise<number[]> {
    const rows: { ownerUserId: number }[] = await this.db.query(
      `SELECT i."ownerUserId" FROM "product_hub_idea_links" l
         JOIN "product_hub_ideas" i ON i."id" = l."linkedId" AND i."archivedAt" IS NULL
        WHERE l."ideaId" = $1`,
      [ideaId],
    );
    return rows.map((r) => Number(r.ownerUserId));
  }

  /** Chunk 13g: the Hub agent's draft this Opportunity was accepted from, if any. */
  async generatedDraftOf(opportunityId: string): Promise<string | null> {
    const [row]: { id: string }[] = await this.db.query(
      `SELECT "id" FROM "product_hub_generated_drafts" WHERE "opportunityId" = $1 LIMIT 1`,
      [opportunityId],
    );
    return row?.id ?? null;
  }

  async leaderSettings(): Promise<LeaderSettings | null> {
    const [row] = await this.db.query(
      `SELECT d."holderKind", d."holderRole", d."holderUserId", d."backupKind", d."backupRole",
              d."backupUserId", s."productOwnerUserId", s."ownerAssignsLeaders",
              s."reminderWorkingDays", s."buildWatcherUserIds"
         FROM "product_hub_decisions" d
         CROSS JOIN "product_hub_settings" s
        WHERE d."key" = 'assign_leader' AND s."id" = 1`,
    );
    return row ?? null;
  }

  async names(userIds: number[]): Promise<Map<number, string | null>> {
    const ids = [...new Set(userIds.filter((x) => x != null))];
    const out = new Map<number, string | null>();
    if (!ids.length) return out;
    const rows: { id: number; name: string | null }[] = await this.db.query(
      `SELECT "id", "name" FROM "users" WHERE "id" = ANY($1::int[])`,
      [ids],
    );
    for (const r of rows) out.set(Number(r.id), (r.name ?? '').trim() || null);
    return out;
  }

  async setLeader(input: {
    opportunityId: string;
    expectedLeader: number | null;
    leaderUserId: number;
    by: number;
  }): Promise<boolean> {
    return this.db.transaction(async (m) => {
      const rows = await m.query(
        `UPDATE "product_hub_opportunities"
            SET "leaderUserId" = $2, "leaderChosenBy" = $3, "leaderChosenAt" = now(),
                "updatedAt" = now()
          WHERE "id" = $1 AND "leaderUserId" IS NOT DISTINCT FROM $4
          RETURNING "id"`,
        [
          input.opportunityId,
          input.leaderUserId,
          input.by,
          input.expectedLeader,
        ],
      );
      if (!first(rows)) return false;
      await m.query(
        `INSERT INTO "product_hub_opportunity_events" ("opportunityId", "kind", "actorUserId", "detail")
         VALUES ($1, $2, $3, $4::jsonb)`,
        [
          input.opportunityId,
          input.expectedLeader == null ? 'leader_chosen' : 'leader_changed',
          input.by,
          JSON.stringify({
            from: input.expectedLeader,
            to: input.leaderUserId,
          }),
        ],
      );
      const [o] = await m.query(
        `SELECT "ideaId", "code" FROM "product_hub_opportunities" WHERE "id" = $1`,
        [input.opportunityId],
      );
      await recordHubEvent(m, {
        kind: 'leader_chosen',
        ideaId: o?.ideaId ?? null,
        opportunityId: input.opportunityId,
        actorKind: 'person',
        actorUserId: input.by,
        payload: {
          code: o?.code ?? null,
          leaderUserId: input.leaderUserId,
          changed: input.expectedLeader != null,
        },
      });
      return true;
    });
  }

  async createManual(input: {
    ownerUserId: number;
    title: string;
    words: string;
    leaderUserId: number | null;
  }): Promise<{ code: string; ideaId: string; opportunityId: string }> {
    return this.db.transaction(async (m) => {
      const ideas = await m.query(
        `INSERT INTO "product_hub_ideas"
           ("kind", "status", "words", "source", "title", "ownerUserId", "state", "readyForInterviewAt")
         VALUES ('idea', 'ready_for_interview', $1, 'typed', $2, $3, 'opportunity', now())
         RETURNING "id"`,
        [input.words, input.title, input.ownerUserId],
      );
      const ideaId = first<{ id: string }>(ideas)!.id;
      const tx = new SqlOpportunityTx(m, ideaId);
      const code = await tx.nextCode();
      const row = await tx.insert(code, new Date());
      await tx.event(row.id, 'generated', input.ownerUserId, {
        pieces: [],
        manual: true,
      });
      if (input.leaderUserId != null) {
        await m.query(
          `UPDATE "product_hub_opportunities"
              SET "leaderUserId" = $2, "leaderChosenBy" = $3, "leaderChosenAt" = now()
            WHERE "id" = $1`,
          [row.id, input.leaderUserId, input.ownerUserId],
        );
        await m.query(
          `INSERT INTO "product_hub_opportunity_events" ("opportunityId", "kind", "actorUserId", "detail")
           VALUES ($1, 'leader_chosen', $2, $3::jsonb)`,
          [
            row.id,
            input.ownerUserId,
            JSON.stringify({ from: null, to: input.leaderUserId }),
          ],
        );
      }
      return { code, ideaId, opportunityId: row.id };
    });
  }

  async applyChange(input: {
    opportunityId: string;
    ideaId: string;
    by: number;
    patch: LifecycleColumns & { leaderUserId?: number | null };
    title?: string;
    expectedLeader?: number | null;
    /** 12-15: only while no Builder session is linked yet (two Send to Builder presses race). */
    unlinkedBuilder?: boolean;
    event: { kind: OpportunityEventKind; detail: Record<string, unknown> };
  }): Promise<boolean> {
    const keys = Object.keys(input.patch).filter((k) =>
      [...LIFECYCLE_KEYS, 'leaderUserId'].includes(k as keyof LifecycleColumns),
    ) as (keyof typeof input.patch)[];
    return this.db.transaction(async (m) => {
      const sets = keys.map((k, i) => `"${String(k)}" = $${i + 2}`);
      const params: unknown[] = [
        input.opportunityId,
        ...keys.map((k) => input.patch[k] ?? null),
      ];
      if (keys.includes('leaderUserId')) {
        sets.push(
          `"leaderChosenBy" = $${params.length + 1}`,
          '"leaderChosenAt" = now()',
        );
        params.push(input.by);
      }
      let guard = '';
      if (input.expectedLeader !== undefined) {
        params.push(input.expectedLeader);
        guard = ` AND "leaderUserId" IS NOT DISTINCT FROM $${params.length}`;
      }
      if (input.unlinkedBuilder) guard += ' AND "builderSessionId" IS NULL';
      const rows = await m.query(
        `UPDATE "product_hub_opportunities"
            SET ${[...sets, '"updatedAt" = now()'].join(', ')}
          WHERE "id" = $1${guard}
          RETURNING "id"`,
        params,
      );
      if (!first(rows)) return false;
      if (input.title !== undefined) {
        await m.query(
          `UPDATE "product_hub_ideas" SET "title" = $2, "updatedAt" = now() WHERE "id" = $1`,
          [input.ideaId, input.title],
        );
      }
      await m.query(
        `INSERT INTO "product_hub_opportunity_events" ("opportunityId", "kind", "actorUserId", "detail")
         VALUES ($1, $2, $3, $4::jsonb)`,
        [
          input.opportunityId,
          input.event.kind,
          input.by,
          JSON.stringify(input.event.detail),
        ],
      );
      return true;
    });
  }

  async comments(opportunityId: string): Promise<CommentRow[]> {
    const rows: CommentRow[] = await this.db.query(
      `SELECT c."id", c."userId", u."name", c."body", c."mentionUserIds", c."createdAt"
         FROM "product_hub_opportunity_comments" c
         LEFT JOIN "users" u ON u."id" = c."userId"
        WHERE c."opportunityId" = $1 AND c."deletedAt" IS NULL
        ORDER BY c."createdAt" ASC
        LIMIT ${OPPORTUNITY_LIMITS.COMMENTS_MAX}`,
      [opportunityId],
    );
    return rows.map((r) => ({
      ...r,
      userId: r.userId == null ? null : Number(r.userId),
      mentionUserIds: (r.mentionUserIds ?? []).map(Number),
    }));
  }

  async addComment(input: {
    opportunityId: string;
    userId: number;
    body: string;
    mentionUserIds: number[];
  }): Promise<CommentRow> {
    const rows = await this.db.query(
      `INSERT INTO "product_hub_opportunity_comments" ("opportunityId", "userId", "body", "mentionUserIds")
       VALUES ($1, $2, $3, $4::int[])
       RETURNING "id", "userId", "body", "mentionUserIds", "createdAt"`,
      [input.opportunityId, input.userId, input.body, input.mentionUserIds],
    );
    const row = first<CommentRow>(rows)!;
    const names = await this.names([input.userId]);
    return {
      ...row,
      userId: input.userId,
      name: names.get(input.userId) ?? null,
      mentionUserIds: input.mentionUserIds,
    };
  }

  async goals(): Promise<{ id: string; name: string }[]> {
    return this.db.query(
      `SELECT "id", "name" FROM "roadmap_product_goals" ORDER BY "position" ASC, "name" ASC`,
    );
  }

  async notify(row: NewNotification): Promise<void> {
    await insertNotification(this.db.manager, row);
  }
}
