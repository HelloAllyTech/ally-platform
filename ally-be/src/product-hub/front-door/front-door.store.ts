import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { IdeaState } from '../capture/capture.constants';
import {
  FRONT_DOOR_LIMITS,
  type AgentMode,
  type AgentRunStatus,
  type ClassifierKind,
  type DecisionLabel,
  type DecisionOutcome,
  type HubAgentAction,
} from './front-door.constants';
import type { HubEventActor } from './hub-events';
import { LIFECYCLE_ACTIVITY_KINDS, type ActivityKind } from './activity.rules';
import { returnedRows } from './hub-events';
import { visibleIdeaSql, type SearchCandidate } from './front-door.rules';

export interface SightIdeaRow {
  id: string;
  title: string;
  words: string;
  state: IdeaState;
  ownerUserId: number;
  ownerName: string | null;
  area: string | null;
  typeName: string | null;
  oldRoadmapCode: string | null;
  opportunityCode: string | null;
  askerOnCard: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface DecisionRow {
  id: string;
  kind: ClassifierKind;
  askerUserId: number | null;
  label: DecisionLabel;
  inputHash: string;
  outcome: DecisionOutcome | null;
  /** The failure, `picked` (the person chose the kind) or `auto` (Home's one box read it). */
  error?: string | null;
}

export interface AgentRunRow {
  id: string;
  askerUserId: number;
  decisionId: string | null;
  mode: AgentMode;
  status: AgentRunStatus;
  words: string;
  capUsd: number;
  costUsd: number;
  answer: Record<string, unknown> | null;
  toolCalls: Record<string, unknown>[];
  createdAt: Date;
  /** 12-15: the chat's first run, on a later run in it; null on a chat's first run. */
  chatId?: string | null;
  /** 12-15: on a chat's first run, the idea the chat became. */
  ideaId?: string | null;
}

/** 12-15: a question chat in Recent chats: its first run, and when it last moved. */
export interface QuestionChatRow {
  id: string;
  words: string;
  activityAt: Date;
}

export interface AgentActionRow {
  id: string;
  runId: string;
  askerUserId: number;
  action: HubAgentAction;
  input: Record<string, unknown>;
  result: Record<string, unknown>;
  undoable: boolean;
  undoneAt: Date | null;
  createdAt: Date;
}

export interface ActivityRow {
  id: string;
  kind: ActivityKind;
  actorKind: HubEventActor;
  actorUserId: number | null;
  actorName: string | null;
  ideaId: string | null;
  opportunityId: string | null;
  payload: Record<string, unknown>;
  createdAt: Date;
}

/**
 * A question the Hub's interview is asking on one of the asker's own ideas (hub-qa 12-11). Needs
 * you never counts these (it holds cards passed to you on other people's ideas); they wait on the
 * idea's own page.
 */
export interface OwnIdeaQuestionRow {
  id: string;
  ideaId: string;
  ideaTitle: string;
  text: string;
  since: Date;
}

/** Every read and write the front door makes. Writes go only to its four chunk 10c tables. */
export interface FrontDoorStorePort {
  productOwnerUserId(): Promise<number | null>;
  idea(id: string, askerUserId: number): Promise<SightIdeaRow | null>;
  ideaByOldCode(
    code: string,
    askerUserId: number,
  ): Promise<SightIdeaRow | null>;
  opportunityIdea(code: string): Promise<{ id: string; ideaId: string } | null>;
  searchCandidates(
    askerUserId: number,
    isProductOwner: boolean,
    tokens: string[],
    code: string | null,
  ): Promise<(SearchCandidate & { ideaId: string })[]>;
  activity(
    where: { ideaId?: string; opportunityId?: string },
    limit: number,
  ): Promise<ActivityRow[]>;
  /**
   * Hub-fixes 12-10: an Opportunity's lifecycle events and its written PRD versions, as activity
   * rows (newest first). The Opportunity's activity log merges them with `activity`.
   */
  lifecycleActivity(
    where: { ideaId: string; opportunityId: string },
    limit: number,
  ): Promise<ActivityRow[]>;
  ownIdeaQuestions(userId: number): Promise<OwnIdeaQuestionRow[]>;

  classifyCallsSince(userId: number, since: Date): Promise<number>;
  insertDecision(row: {
    kind: ClassifierKind;
    askerUserId: number;
    inputHash: string;
    label: DecisionLabel;
    modelLabel: DecisionLabel | null;
    confidence: number | null;
    model: string | null;
    error: string | null;
  }): Promise<string>;
  decision(id: string): Promise<DecisionRow | null>;
  setOutcome(
    id: string,
    outcome: DecisionOutcome,
    switchedTo: DecisionLabel | null,
  ): Promise<boolean>;

  spentSince(since: Date, userId?: number): Promise<number>;
  reapStaleRuns(before: Date): Promise<void>;
  insertRun(row: {
    askerUserId: number;
    decisionId: string | null;
    mode: AgentMode;
    words: string;
    capUsd: number;
    chatId?: string | null;
  }): Promise<string>;
  run(id: string): Promise<AgentRunRow | null>;
  /** 12-15: the run a composer decision started, if any. */
  runOfDecision(decisionId: string): Promise<AgentRunRow | null>;
  /** 12-15: one chat's runs, oldest first: its first run, then the ones asked in it. */
  chatRuns(chatId: string): Promise<AgentRunRow[]>;
  /** 12-15: the asker's question chats that are not an idea yet, newest activity first. */
  questionChats(askerUserId: number, limit: number): Promise<QuestionChatRow[]>;
  /** 12-15: the chat became this idea (set on its first run, once). */
  linkChatIdea(chatId: string, ideaId: string): Promise<void>;
  finishRun(
    id: string,
    patch: {
      status: Exclude<AgentRunStatus, 'running'>;
      costUsd: number;
      answer: Record<string, unknown> | null;
      steps: unknown[];
      error: string | null;
    },
  ): Promise<void>;
  appendToolCall(runId: string, call: Record<string, unknown>): Promise<void>;

  insertAction(row: {
    runId: string;
    askerUserId: number;
    action: HubAgentAction;
    input: Record<string, unknown>;
    result: Record<string, unknown>;
    undoable: boolean;
  }): Promise<string>;
  actions(runId: string): Promise<AgentActionRow[]>;
  action(id: string): Promise<AgentActionRow | null>;
  markUndone(id: string): Promise<boolean>;
  /**
   * "This was a question": the capture the composer just saved is archived (hidden from every
   * list), only when it is the asker's own and still Not started.
   */
  archiveCapture(ideaId: string, ownerUserId: number): Promise<boolean>;
}

export const FRONT_DOOR_STORE = Symbol('FRONT_DOOR_STORE');

const IDEA_SIGHT = (asker: string) => `
  SELECT i."id", i."title", i."words", i."state", i."ownerUserId", u."name" AS "ownerName",
         i."area", t."name" AS "typeName", i."oldRoadmapCode", o."code" AS "opportunityCode",
         EXISTS (SELECT 1 FROM "product_hub_interview_questions" q
                  WHERE q."ideaId" = i."id"
                    AND (q."holderUserId" = ${asker} OR q."answeredByUserId" = ${asker})) AS "askerOnCard",
         i."createdAt", i."updatedAt"
    FROM "product_hub_ideas" i
    LEFT JOIN "users" u ON u."id" = i."ownerUserId"
    LEFT JOIN "product_hub_types" t ON t."id" = i."typeId"
    LEFT JOIN "product_hub_opportunities" o ON o."ideaId" = i."id"`;

const num = (v: unknown) => Number(v ?? 0);

const RUN_COLS = `"id", "askerUserId", "decisionId", "mode", "status", "words", "capUsd", "costUsd",
  "answer", "toolCalls", "createdAt", "chatId", "ideaId"`;
const runRow = (row: Record<string, unknown>): AgentRunRow =>
  ({
    ...row,
    capUsd: num(row.capUsd),
    costUsd: num(row.costUsd),
  }) as AgentRunRow;

@Injectable()
export class FrontDoorStore implements FrontDoorStorePort {
  constructor(private readonly db: DataSource) {}

  async productOwnerUserId(): Promise<number | null> {
    const [row] = await this.db.query(
      `SELECT "productOwnerUserId" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return row?.productOwnerUserId ?? null;
  }

  async idea(id: string, askerUserId: number): Promise<SightIdeaRow | null> {
    const [row] = await this.db.query(
      `${IDEA_SIGHT('$2')} WHERE i."id" = $1 AND i."archivedAt" IS NULL`,
      [id, askerUserId],
    );
    return row ?? null;
  }

  async ideaByOldCode(
    code: string,
    askerUserId: number,
  ): Promise<SightIdeaRow | null> {
    const [row] = await this.db.query(
      `${IDEA_SIGHT('$2')} WHERE upper(i."oldRoadmapCode") = upper($1) AND i."archivedAt" IS NULL LIMIT 1`,
      [code, askerUserId],
    );
    return row ?? null;
  }

  async opportunityIdea(code: string) {
    const [row] = await this.db.query(
      `SELECT "id", "ideaId" FROM "product_hub_opportunities" WHERE upper("code") = upper($1)`,
      [code],
    );
    return row ?? null;
  }

  /**
   * Candidates for search, already limited to ideas the asker may see (the same rule is checked
   * again in code on every result). Ideas, Opportunities (code, title) and the old Roadmap copy
   * (Hub ideas with an old code); text includes the locked pieces' evidence quotes.
   */
  async searchCandidates(
    askerUserId: number,
    isProductOwner: boolean,
    tokens: string[],
    code: string | null,
  ) {
    const patterns = tokens.slice(0, 8).map((t) => `%${t}%`);
    const rows: {
      ideaId: string;
      title: string;
      words: string;
      oldRoadmapCode: string | null;
      oppId: string | null;
      code: string | null;
      locked: string | null;
      bugReportId: string | null;
    }[] = await this.db.query(
      `SELECT i."id" AS "ideaId", i."title", left(i."words", 1500) AS "words",
              i."oldRoadmapCode", o."id" AS "oppId", o."code",
              (SELECT r."id" FROM "product_hub_old_roadmap_imports" m
                 JOIN "roadmap_opportunities" r ON r."id" = m."oldItemId"
                WHERE m."ideaId" = i."id" AND r."type" = 'bug'
                LIMIT 1) AS "bugReportId",
              (SELECT left(string_agg(e."quote", ' '), 2000)
                 FROM "product_hub_criterion_evidence" e
                 JOIN "product_hub_idea_pieces" ip ON ip."id" = e."ideaPieceId"
                WHERE e."ideaId" = i."id" AND ip."state" = 'locked'
                  AND e."withdrawnAt" IS NULL AND e."quote" IS NOT NULL) AS "locked"
         FROM "product_hub_ideas" i
         LEFT JOIN "product_hub_opportunities" o ON o."ideaId" = i."id"
        WHERE i."archivedAt" IS NULL AND ${visibleIdeaSql('$1', '$2::boolean')}
          AND (i."title" ILIKE ANY($3::text[]) OR i."words" ILIKE ANY($3::text[])
               OR upper(o."code") = $4 OR upper(i."oldRoadmapCode") = $4)
        ORDER BY i."updatedAt" DESC
        LIMIT $5`,
      [
        askerUserId,
        isProductOwner,
        patterns.length ? patterns : ['%%'],
        code ?? '',
        FRONT_DOOR_LIMITS.SEARCH_SCAN,
      ],
    );
    return rows.map((r) => ({
      kind: r.oppId
        ? ('opportunity' as const)
        : r.oldRoadmapCode
          ? ('old_roadmap' as const)
          : ('idea' as const),
      id: r.oppId ? r.code! : r.ideaId,
      ideaId: r.ideaId,
      title: r.title,
      text: `${r.words} ${r.locked ?? ''}`,
      code: r.code ?? r.oldRoadmapCode ?? null,
      bugReportId: r.bugReportId ?? null,
    }));
  }

  async activity(
    where: { ideaId?: string; opportunityId?: string },
    limit: number,
  ) {
    const rows: ActivityRow[] = await this.db.query(
      `SELECT e."id", e."kind", e."actorKind", e."actorUserId", u."name" AS "actorName",
              e."ideaId", e."opportunityId", e."payload", e."createdAt"
         FROM "product_hub_events" e
         LEFT JOIN "users" u ON u."id" = e."actorUserId"
        WHERE ($1::uuid IS NOT NULL AND e."ideaId" = $1::uuid)
           OR ($2::uuid IS NOT NULL AND e."opportunityId" = $2::uuid)
        ORDER BY e."createdAt" DESC
        LIMIT $3`,
      [where.ideaId ?? null, where.opportunityId ?? null, limit],
    );
    return rows;
  }

  async lifecycleActivity(
    where: { ideaId: string; opportunityId: string },
    limit: number,
  ) {
    const rows: ActivityRow[] = await this.db.query(
      `SELECT * FROM (
         SELECT e."id", e."kind", 'person' AS "actorKind", e."actorUserId",
                u."name" AS "actorName", $2::uuid AS "ideaId", e."opportunityId",
                CASE WHEN e."kind" = 'handed_over'
                     THEN e."detail" || jsonb_build_object('toName', t."name")
                     ELSE e."detail" END AS "payload",
                e."createdAt"
           FROM "product_hub_opportunity_events" e
           LEFT JOIN "users" u ON u."id" = e."actorUserId"
           LEFT JOIN "users" t ON e."kind" = 'handed_over'
                              AND t."id" = (e."detail"->>'to')::int
          WHERE e."opportunityId" = $1::uuid AND e."kind" = ANY($3::text[])
         UNION ALL
         SELECT v."id", 'prd_version',
                CASE WHEN v."author" = 'person' THEN 'person' ELSE 'agent' END,
                v."authorUserId", u."name", v."ideaId", $1::uuid,
                jsonb_build_object('version', v."version", 'author', v."author",
                                   'label', v."label"),
                COALESCE(v."writtenAt", v."createdAt")
           FROM "product_hub_prd_versions" v
           LEFT JOIN "users" u ON u."id" = v."authorUserId"
          WHERE v."ideaId" = $2::uuid AND v."status" = 'written'
       ) a
       ORDER BY a."createdAt" DESC
       LIMIT $4`,
      [where.opportunityId, where.ideaId, [...LIFECYCLE_ACTIVITY_KINDS], limit],
    );
    // A lifecycle event with no recorded actor (moved back by code) is the Hub's.
    return rows.map((r) =>
      r.actorKind === 'person' && r.actorUserId == null
        ? { ...r, actorKind: 'code' as const }
        : r,
    );
  }

  async ownIdeaQuestions(userId: number): Promise<OwnIdeaQuestionRow[]> {
    // The open questions on the asker's own live ideas, on a piece that is not locked (the same
    // open-piece rule Needs you applies to held cards).
    return this.db.query(
      `SELECT q."id", q."ideaId", i."title" AS "ideaTitle", left(q."text", 300) AS "text",
              q."createdAt" AS "since"
         FROM "product_hub_interview_questions" q
         JOIN "product_hub_ideas" i ON i."id" = q."ideaId" AND i."archivedAt" IS NULL
        WHERE q."status" = 'asked' AND i."ownerUserId" = $1
          AND NOT EXISTS (SELECT 1 FROM "product_hub_idea_pieces" lp
                           WHERE lp."id" = q."ideaPieceId" AND lp."state" = 'locked')
        ORDER BY q."createdAt" ASC LIMIT 50`,
      [userId],
    );
  }

  async classifyCallsSince(userId: number, since: Date): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COUNT(*)::int AS "n" FROM "product_hub_classifier_decisions"
        WHERE "askerUserId" = $1 AND "createdAt" >= $2 AND "model" IS NOT NULL`,
      [userId, since],
    );
    return num(row?.n);
  }

  async insertDecision(
    row: Parameters<FrontDoorStorePort['insertDecision']>[0],
  ) {
    const [out] = await this.db.query(
      `INSERT INTO "product_hub_classifier_decisions"
         ("kind", "askerUserId", "inputHash", "label", "modelLabel", "confidence", "model", "error")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING "id"`,
      [
        row.kind,
        row.askerUserId,
        row.inputHash,
        row.label,
        row.modelLabel,
        row.confidence,
        row.model,
        row.error ? row.error.slice(0, 200) : null,
      ],
    );
    return out.id as string;
  }

  async decision(id: string): Promise<DecisionRow | null> {
    const [row] = await this.db.query(
      `SELECT "id", "kind", "askerUserId", "label", "inputHash", "outcome", "error"
         FROM "product_hub_classifier_decisions" WHERE "id" = $1`,
      [id],
    );
    return row ?? null;
  }

  async setOutcome(
    id: string,
    outcome: DecisionOutcome,
    switchedTo: DecisionLabel | null,
  ) {
    const rows = returnedRows(
      await this.db.query(
        `UPDATE "product_hub_classifier_decisions"
            SET "outcome" = $2, "switchedTo" = $3, "outcomeAt" = now()
          WHERE "id" = $1 AND "outcome" IS NULL
          RETURNING "id"`,
        [id, outcome, switchedTo],
      ),
    );
    return rows.length > 0;
  }

  async spentSince(since: Date, userId?: number): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM("costUsd"), 0) AS "usd" FROM "product_hub_agent_runs"
        WHERE "createdAt" >= $1 AND ($2::int IS NULL OR "askerUserId" = $2::int)`,
      [since, userId ?? null],
    );
    return num(row?.usd);
  }

  async reapStaleRuns(before: Date): Promise<void> {
    await this.db.query(
      `UPDATE "product_hub_agent_runs"
          SET "status" = 'failed', "error" = 'Stopped without finishing.', "finishedAt" = now()
        WHERE "status" = 'running' AND "createdAt" < $1`,
      [before],
    );
  }

  async insertRun(row: Parameters<FrontDoorStorePort['insertRun']>[0]) {
    const [out] = await this.db.query(
      `INSERT INTO "product_hub_agent_runs"
         ("askerUserId", "decisionId", "mode", "words", "capUsd", "chatId")
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING "id"`,
      [
        row.askerUserId,
        row.decisionId,
        row.mode,
        row.words,
        row.capUsd,
        row.chatId ?? null,
      ],
    );
    return out.id as string;
  }

  async run(id: string): Promise<AgentRunRow | null> {
    const [row] = await this.db.query(
      `SELECT ${RUN_COLS} FROM "product_hub_agent_runs" WHERE "id" = $1`,
      [id],
    );
    return row ? runRow(row) : null;
  }

  async runOfDecision(decisionId: string): Promise<AgentRunRow | null> {
    const [row] = await this.db.query(
      `SELECT ${RUN_COLS} FROM "product_hub_agent_runs"
        WHERE "decisionId" = $1 ORDER BY "createdAt" DESC LIMIT 1`,
      [decisionId],
    );
    return row ? runRow(row) : null;
  }

  async chatRuns(chatId: string): Promise<AgentRunRow[]> {
    const rows = await this.db.query(
      `SELECT ${RUN_COLS} FROM "product_hub_agent_runs"
        WHERE "id" = $1 OR "chatId" = $1
        ORDER BY "createdAt" ASC, "id" ASC`,
      [chatId],
    );
    return rows.map(runRow);
  }

  async questionChats(
    askerUserId: number,
    limit: number,
  ): Promise<QuestionChatRow[]> {
    return this.db.query(
      `SELECT r."id", r."words",
              GREATEST(r."createdAt",
                       COALESCE((SELECT max(f."createdAt") FROM "product_hub_agent_runs" f
                                  WHERE f."chatId" = r."id"), r."createdAt")) AS "activityAt"
         FROM "product_hub_agent_runs" r
        WHERE r."askerUserId" = $1 AND r."chatId" IS NULL AND r."ideaId" IS NULL
          AND r."decisionId" IS NOT NULL
        ORDER BY "activityAt" DESC
        LIMIT $2`,
      [askerUserId, limit],
    );
  }

  async linkChatIdea(chatId: string, ideaId: string): Promise<void> {
    await this.db.query(
      `UPDATE "product_hub_agent_runs" SET "ideaId" = $2
        WHERE "id" = $1 AND "chatId" IS NULL AND "ideaId" IS NULL`,
      [chatId, ideaId],
    );
  }

  async finishRun(
    id: string,
    patch: Parameters<FrontDoorStorePort['finishRun']>[1],
  ) {
    await this.db.query(
      `UPDATE "product_hub_agent_runs"
          SET "status" = $2, "costUsd" = $3, "answer" = $4::jsonb, "steps" = $5::jsonb,
              "error" = $6, "finishedAt" = now()
        WHERE "id" = $1 AND "status" = 'running'`,
      [
        id,
        patch.status,
        Math.round(patch.costUsd * 10_000) / 10_000,
        patch.answer ? JSON.stringify(patch.answer) : null,
        JSON.stringify(patch.steps ?? []),
        patch.error ? patch.error.slice(0, 500) : null,
      ],
    );
  }

  async appendToolCall(runId: string, call: Record<string, unknown>) {
    await this.db.query(
      `UPDATE "product_hub_agent_runs" SET "toolCalls" = "toolCalls" || $2::jsonb WHERE "id" = $1`,
      [runId, JSON.stringify([call])],
    );
  }

  async insertAction(row: Parameters<FrontDoorStorePort['insertAction']>[0]) {
    const [out] = await this.db.query(
      `INSERT INTO "product_hub_agent_actions"
         ("runId", "askerUserId", "action", "input", "result", "undoable")
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6) RETURNING "id"`,
      [
        row.runId,
        row.askerUserId,
        row.action,
        JSON.stringify(row.input),
        JSON.stringify(row.result),
        row.undoable,
      ],
    );
    return out.id as string;
  }

  async actions(runId: string): Promise<AgentActionRow[]> {
    return this.db.query(
      `SELECT * FROM "product_hub_agent_actions" WHERE "runId" = $1 ORDER BY "createdAt"`,
      [runId],
    );
  }

  async action(id: string): Promise<AgentActionRow | null> {
    const [row] = await this.db.query(
      `SELECT * FROM "product_hub_agent_actions" WHERE "id" = $1`,
      [id],
    );
    return row ?? null;
  }

  async markUndone(id: string): Promise<boolean> {
    const rows = returnedRows(
      await this.db.query(
        `UPDATE "product_hub_agent_actions" SET "undoneAt" = now()
          WHERE "id" = $1 AND "undoneAt" IS NULL AND "undoable" RETURNING "id"`,
        [id],
      ),
    );
    return rows.length > 0;
  }

  async archiveCapture(ideaId: string, ownerUserId: number) {
    const rows = returnedRows(
      await this.db.query(
        `UPDATE "product_hub_ideas" SET "archivedAt" = now(), "updatedAt" = now()
          WHERE "id" = $1 AND "ownerUserId" = $2 AND "state" = 'not_started'
            AND "archivedAt" IS NULL
          RETURNING "id"`,
        [ideaId, ownerUserId],
      ),
    );
    return rows.length > 0;
  }
}
