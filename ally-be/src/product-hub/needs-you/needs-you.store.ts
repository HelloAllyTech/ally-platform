import type { CheckAsk } from '../roles/hub-roles.rules';
import { loadHubJobs } from '../roles/hub-roles.store';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { IdeaState } from '../capture/capture.constants';
import { recordHubEvent, type HubEventKind } from '../front-door/hub-events';
import type { QuestionStatus } from '../interview/interview.constants';
import type { HubNotificationKind, MoveKind } from './needs-you.constants';
import type { MoveFacts } from './needs-you.rules';

export interface HeldCard {
  id: string;
  ideaId: string;
  ideaPieceId: string;
  criterionKeys: string[];
  text: string;
  why: string;
  researchNote: string | null;
  format: string;
  options: { label: string; consequence?: string }[];
  status: QuestionStatus;
  holderUserId: number | null;
  heldSince: Date | null;
  remindedAt: Date | null;
  createdAt: Date;
  ownerUserId: number;
  ownerName: string | null;
  ideaTitle: string;
  ideaState: IdeaState;
}

export interface MoveRow extends MoveFacts {
  questionId: string;
}

export interface NotificationRow {
  id: string;
  kind: HubNotificationKind;
  ideaId: string | null;
  questionId: string | null;
  actorUserId: number | null;
  actorName: string | null;
  /** The Opportunity an Opportunity update names, and its code; null on other updates. */
  opportunityId: string | null;
  opportunityCode: string | null;
  /** Its leader now, once chosen: an old "Choose its leader." reads "Led by …" instead. */
  leaderUserId?: number | null;
  leaderName?: string | null;
  text: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface NewNotification {
  userId: number;
  kind: HubNotificationKind;
  ideaId: string | null;
  questionId: string | null;
  actorUserId: number | null;
  /** Opportunity updates name their Opportunity; omitted elsewhere. */
  opportunityId?: string | null;
  text: string;
}

/**
 * Passing and Needs you (chunk 07). Writes go only to the Hub's own tables: the question cards'
 * holder columns, `product_hub_question_moves`, `product_hub_notifications` and
 * `product_hub_daily_emails`. Every state change is a conditional UPDATE, so two people acting on
 * one card at once can't both win.
 */
export interface NeedsYouStorePort {
  card(questionId: string): Promise<HeldCard | null>;
  /** Cards held by this person, on ideas they don't own, oldest first. */
  held(userId: number): Promise<HeldCard[]>;
  heldCount(userId: number): Promise<number>;
  moves(questionIds: string[]): Promise<MoveRow[]>;
  /** Moves a card to `toUserId` if it is still `from` (status and holder). False otherwise. */
  passCard(
    questionId: string,
    from: { status: 'asked' | 'passed'; holderUserId: number | null },
    toUserId: number,
  ): Promise<boolean>;
  /** A new `passed` card with the same question as a settled one (a check asked enough). */
  insertPassedCopy(
    fromQuestionId: string,
    toUserId: number,
  ): Promise<string | null>;
  /** Settles a passed card held by `holderUserId`. False when it isn't theirs any more. */
  settleHeld(
    questionId: string,
    holderUserId: number,
    status: 'answered' | 'not_sure' | 'skipped',
    answer: string | null,
  ): Promise<boolean>;
  insertMove(row: {
    questionId: string;
    ideaId: string;
    kind: MoveKind;
    fromUserId: number | null;
    toUserId: number | null;
    note: string | null;
  }): Promise<void>;
  notify(row: NewNotification): Promise<void>;
  updates(userId: number, limit: number): Promise<NotificationRow[]>;
  markRead(userId: number): Promise<void>;
  names(userIds: number[]): Promise<Map<number, string | null>>;
  emails(
    userIds: number[],
  ): Promise<Map<number, { email: string | null; name: string | null }>>;
  /** Who Settings lists to answer for this card's piece, in the order they are asked. */
  answererIds(card: HeldCard): Promise<number[]>;
  /** Passed cards on ideas their holder doesn't own, whoever holds them, longest held first. */
  waiting(): Promise<HeldCard[]>;
  /** Passed cards held by these people on ideas they don't own, not yet reminded. */
  unreminded(holderIds: number[]): Promise<HeldCard[]>;
  /** True for the one caller that marks it (the reminder goes once). */
  markReminded(questionId: string, holderUserId: number): Promise<boolean>;
  /** True for the one caller that claims today's email for this person. */
  claimDailyEmail(userId: number, day: string, items: number): Promise<boolean>;
  releaseDailyEmail(userId: number, day: string): Promise<void>;
  reminderWorkingDays(): Promise<number>;
  /** Chunk 08: unread updates of these kinds the daily email hasn't carried yet, oldest first. */
  unemailedUpdates(
    userId: number,
    kinds: readonly HubNotificationKind[],
  ): Promise<NotificationRow[]>;
  markEmailed(ids: string[]): Promise<void>;
}

export const NEEDS_YOU_STORE = Symbol('NEEDS_YOU_STORE');

const CARD_SELECT = `SELECT q."id", q."ideaId", q."ideaPieceId", q."criterionKeys", q."text", q."why",
    q."researchNote", q."format", q."options", q."status", q."holderUserId", q."heldSince",
    q."remindedAt", q."createdAt", i."ownerUserId", o."name" AS "ownerName", i."title" AS "ideaTitle",
    i."state" AS "ideaState"
  FROM "product_hub_interview_questions" q
  JOIN "product_hub_ideas" i ON i."id" = q."ideaId" AND i."archivedAt" IS NULL
  LEFT JOIN "users" o ON o."id" = i."ownerUserId"`;

/**
 * Audit #6: a card on a piece that has locked waits on nobody. The after-write hook withdraws it;
 * until it runs (or for a card left over from before), Needs you, its count and reminders skip it.
 */
const ON_OPEN_PIECE = `AND NOT EXISTS (
    SELECT 1 FROM "product_hub_idea_pieces" lp WHERE lp."id" = q."ideaPieceId" AND lp."state" = 'locked')`;

/** Chunk 10c: which question moves the inbox records, and as what. */
const MOVE_EVENT: Partial<Record<MoveKind, HubEventKind>> = {
  pass: 'question_passed',
  pass_on: 'question_passed',
  send_back: 'question_sent_back',
  answered: 'question_answered',
  not_sure: 'question_answered',
  skipped: 'question_answered',
};

const affected = (rows: unknown): number => {
  const list = Array.isArray((rows as unknown[])?.[0])
    ? (rows as unknown[][])[0]
    : (rows as unknown[]);
  return Array.isArray(list) ? list.length : 0;
};

@Injectable()
export class NeedsYouStore implements NeedsYouStorePort {
  constructor(private readonly db: DataSource) {}

  async card(questionId: string): Promise<HeldCard | null> {
    const [row] = await this.db.query(`${CARD_SELECT} WHERE q."id" = $1`, [
      questionId,
    ]);
    return row ?? null;
  }

  async held(userId: number): Promise<HeldCard[]> {
    return this.db.query(
      `${CARD_SELECT}
        WHERE q."status" = 'passed' AND q."holderUserId" = $1 AND i."ownerUserId" <> $1
          ${ON_OPEN_PIECE}
        ORDER BY q."heldSince" ASC NULLS LAST, q."createdAt" ASC`,
      [userId],
    );
  }

  async heldCount(userId: number): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COUNT(*)::int AS n
         FROM "product_hub_interview_questions" q
         JOIN "product_hub_ideas" i ON i."id" = q."ideaId" AND i."archivedAt" IS NULL
        WHERE q."status" = 'passed' AND q."holderUserId" = $1 AND i."ownerUserId" <> $1
          ${ON_OPEN_PIECE}`,
      [userId],
    );
    return Number(row?.n ?? 0);
  }

  async moves(questionIds: string[]): Promise<MoveRow[]> {
    if (!questionIds.length) return [];
    return this.db.query(
      `SELECT "questionId", "kind", "fromUserId", "toUserId", "note", "createdAt"
         FROM "product_hub_question_moves"
        WHERE "questionId" = ANY($1::uuid[])
        ORDER BY "createdAt", "id"`,
      [questionIds],
    );
  }

  async passCard(
    questionId: string,
    from: { status: 'asked' | 'passed'; holderUserId: number | null },
    toUserId: number,
  ): Promise<boolean> {
    const rows = await this.db.query(
      `UPDATE "product_hub_interview_questions"
          SET "status" = 'passed', "holderUserId" = $4, "heldSince" = now(), "remindedAt" = NULL
        WHERE "id" = $1 AND "status" = $2 AND "holderUserId" IS NOT DISTINCT FROM $3
        RETURNING "id"`,
      [questionId, from.status, from.holderUserId, toUserId],
    );
    return affected(rows) > 0;
  }

  async insertPassedCopy(
    fromQuestionId: string,
    toUserId: number,
  ): Promise<string | null> {
    const [row] = await this.db.query(
      `INSERT INTO "product_hub_interview_questions"
         ("ideaId", "ideaPieceId", "runId", "criterionKeys", "text", "why", "researchNote", "format",
          "options", "status", "holderUserId", "heldSince")
       SELECT "ideaId", "ideaPieceId", "runId", "criterionKeys", "text", "why", "researchNote", "format",
              "options", 'passed', $2, now()
         FROM "product_hub_interview_questions"
        WHERE "id" = $1 AND "status" IN ('answered', 'not_sure', 'skipped')
       RETURNING "id"`,
      [fromQuestionId, toUserId],
    );
    return row?.id ?? null;
  }

  async settleHeld(
    questionId: string,
    holderUserId: number,
    status: 'answered' | 'not_sure' | 'skipped',
    answer: string | null,
  ): Promise<boolean> {
    const rows = await this.db.query(
      `UPDATE "product_hub_interview_questions"
          SET "status" = $3, "answer" = $4, "answeredByUserId" = $2, "answeredAt" = now(),
              "holderUserId" = NULL
        WHERE "id" = $1 AND "status" = 'passed' AND "holderUserId" = $2
        RETURNING "id"`,
      [questionId, holderUserId, status, answer],
    );
    return affected(rows) > 0;
  }

  async insertMove(row: Parameters<NeedsYouStorePort['insertMove']>[0]) {
    const kind = MOVE_EVENT[row.kind];
    if (!kind) return this.insertMoveOnly(this.db, row);
    // Chunk 10c: the move and its inbox row, in one transaction.
    await this.db.transaction(async (m) => {
      await this.insertMoveOnly(m, row);
      await recordHubEvent(m, {
        kind,
        ideaId: row.ideaId,
        actorKind: row.fromUserId ? 'person' : 'code',
        actorUserId: row.fromUserId,
        payload: {
          questionId: row.questionId,
          move: row.kind,
          toUserId: row.toUserId,
        },
      });
    });
  }

  private async insertMoveOnly(
    q: { query: DataSource['query'] },
    row: Parameters<NeedsYouStorePort['insertMove']>[0],
  ) {
    await q.query(
      `INSERT INTO "product_hub_question_moves"
         ("questionId", "ideaId", "kind", "fromUserId", "toUserId", "note")
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        row.questionId,
        row.ideaId,
        row.kind,
        row.fromUserId,
        row.toUserId,
        row.note,
      ],
    );
  }

  async notify(row: NewNotification): Promise<void> {
    await this.db.query(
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
        row.text,
      ],
    );
  }

  async updates(userId: number, limit: number): Promise<NotificationRow[]> {
    return this.db.query(
      `SELECT n."id", n."kind", n."ideaId", n."questionId", n."actorUserId", u."name" AS "actorName",
              n."opportunityId", o."code" AS "opportunityCode",
              o."leaderUserId", lu."name" AS "leaderName",
              n."text", n."readAt", n."createdAt"
         FROM "product_hub_notifications" n
         LEFT JOIN "users" u ON u."id" = n."actorUserId"
         LEFT JOIN "product_hub_opportunities" o
           ON o."id" = n."opportunityId"
           -- Updates written before the column: an idea has at most one Opportunity.
           OR (n."opportunityId" IS NULL AND n."kind" = 'opportunity' AND o."ideaId" = n."ideaId")
         LEFT JOIN "users" lu ON lu."id" = o."leaderUserId"
        WHERE n."userId" = $1
        ORDER BY n."createdAt" DESC
        LIMIT $2`,
      [userId, limit],
    );
  }

  async markRead(userId: number): Promise<void> {
    await this.db.query(
      `UPDATE "product_hub_notifications" SET "readAt" = now()
        WHERE "userId" = $1 AND "readAt" IS NULL`,
      [userId],
    );
  }

  async names(userIds: number[]): Promise<Map<number, string | null>> {
    const ids = [...new Set(userIds.filter((x) => x != null))];
    if (!ids.length) return new Map();
    const rows: { id: number; name: string | null }[] = await this.db.query(
      `SELECT "id", "name" FROM "users" WHERE "id" = ANY($1::int[])`,
      [ids],
    );
    return new Map(
      rows.map((r) => [Number(r.id), (r.name ?? '').trim() || null]),
    );
  }

  async emails(userIds: number[]) {
    const ids = [...new Set(userIds)];
    if (!ids.length) return new Map();
    const rows: { id: number; email: string | null; name: string | null }[] =
      await this.db.query(
        `SELECT "id", "email", "name" FROM "users" WHERE "id" = ANY($1::int[])`,
        [ids],
      );
    return new Map(
      rows.map((r) => [
        Number(r.id),
        { email: r.email ?? null, name: (r.name ?? '').trim() || null },
      ]),
    );
  }

  async answererIds(card: HeldCard): Promise<number[]> {
    const [row] = await this.db.query(
      `SELECT p."key", i."ownerUserId",
              (SELECT o."leaderUserId" FROM "product_hub_opportunities" o
                WHERE o."ideaId" = i."id" LIMIT 1) AS "leaderUserId"
         FROM "product_hub_idea_pieces" ip
         JOIN "product_hub_pieces" p ON p."id" = ip."pieceId"
         JOIN "product_hub_ideas" i ON i."id" = ip."ideaId"
        WHERE ip."id" = $1`,
      [card.ideaPieceId],
    );
    if (!row) return [];
    const jobs = await loadHubJobs(this.db);
    // Whoever one of its checks names comes before the piece's list (12-25).
    const asks: CheckAsk[] = await this.db.query(
      `SELECT c."askRoleId", c."askUserId"
         FROM "product_hub_idea_pieces" ip
         JOIN "product_hub_criteria" c ON c."criteriaSetId" = ip."criteriaSetId"
        WHERE ip."id" = $1 AND c."key" = ANY($2::text[]) ORDER BY c."position"`,
      [card.ideaPieceId, card.criterionKeys],
    );
    return [
      ...new Set([
        ...asks.flatMap((c) => jobs.asked(c)),
        ...jobs.answerers(row.key, {
          ideaOwnerId: row.ownerUserId,
          leaderUserId: row.leaderUserId,
        }),
      ]),
    ];
  }

  async waiting(): Promise<HeldCard[]> {
    return this.db.query(
      `${CARD_SELECT}
        WHERE q."status" = 'passed' AND q."holderUserId" IS NOT NULL
          AND i."ownerUserId" <> q."holderUserId"
          AND i."state" IN ('in_interview', 'opportunity')
          ${ON_OPEN_PIECE}
        ORDER BY q."heldSince" ASC`,
    );
  }

  async unreminded(holderIds: number[]): Promise<HeldCard[]> {
    if (!holderIds.length) return [];
    return this.db.query(
      `${CARD_SELECT}
        WHERE q."status" = 'passed' AND q."remindedAt" IS NULL
          AND q."holderUserId" = ANY($1::int[]) AND i."ownerUserId" <> q."holderUserId"
          ${ON_OPEN_PIECE}
        ORDER BY q."heldSince" ASC`,
      [holderIds],
    );
  }

  async markReminded(questionId: string, holderUserId: number) {
    const rows = await this.db.query(
      `UPDATE "product_hub_interview_questions" SET "remindedAt" = now()
        WHERE "id" = $1 AND "status" = 'passed' AND "holderUserId" = $2 AND "remindedAt" IS NULL
        RETURNING "id"`,
      [questionId, holderUserId],
    );
    return affected(rows) > 0;
  }

  async claimDailyEmail(userId: number, day: string, items: number) {
    const rows = await this.db.query(
      `INSERT INTO "product_hub_daily_emails" ("userId", "day", "items")
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING "userId"`,
      [userId, day, items],
    );
    return affected(rows) > 0;
  }

  async releaseDailyEmail(userId: number, day: string) {
    await this.db.query(
      `DELETE FROM "product_hub_daily_emails" WHERE "userId" = $1 AND "day" = $2`,
      [userId, day],
    );
  }

  async reminderWorkingDays(): Promise<number> {
    const [row] = await this.db.query(
      `SELECT "reminderWorkingDays" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const n = Number(row?.reminderWorkingDays);
    return Number.isFinite(n) && n > 0 ? n : 2;
  }

  async unemailedUpdates(
    userId: number,
    kinds: readonly HubNotificationKind[],
  ): Promise<NotificationRow[]> {
    return this.db.query(
      `SELECT n."id", n."kind", n."ideaId", n."questionId", n."actorUserId", u."name" AS "actorName",
              n."opportunityId", o."code" AS "opportunityCode",
              n."text", n."readAt", n."createdAt"
         FROM "product_hub_notifications" n
         LEFT JOIN "users" u ON u."id" = n."actorUserId"
         LEFT JOIN "product_hub_opportunities" o ON o."id" = n."opportunityId"
        WHERE n."userId" = $1 AND n."kind" = ANY($2::varchar[])
          AND n."readAt" IS NULL AND n."emailedAt" IS NULL
        ORDER BY n."createdAt" ASC
        LIMIT 20`,
      [userId, [...kinds]],
    );
  }

  async markEmailed(ids: string[]): Promise<void> {
    if (!ids.length) return;
    await this.db.query(
      `UPDATE "product_hub_notifications" SET "emailedAt" = now() WHERE "id" = ANY($1::uuid[])`,
      [ids],
    );
  }
}
