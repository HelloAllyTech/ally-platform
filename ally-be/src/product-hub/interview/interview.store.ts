import type { CheckAsk } from '../roles/hub-roles.rules';
import { loadHubJobs } from '../roles/hub-roles.store';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { IdeaState } from '../capture/capture.constants';
import { hubAgentSettings } from '../generator/generator.rules';
import type { QuestionLimits } from './short-interview.rules';
import { recordHubEvent, returnedRows } from '../front-door/hub-events';
import { YOUR_WORDS, quotesAnswer, yourWords } from './interview.rules';
import type {
  InterviewPass,
  InterviewRunStatus,
  InterviewTrigger,
  QuestionStatus,
  StrategyConflictStatus,
} from './interview.constants';
import type {
  ConflictFacts,
  QuestionFacts,
  ResearchFinding,
  SeenHit,
  TakeBackFacts,
} from './interview.rules';
import type { AnswerVia, HubOption } from './answer-first.rules';
import { RESEARCH_STEPS_MAX, type ResearchStep } from './research-steps';

export interface InterviewIdea {
  id: string;
  ownerUserId: number;
  state: IdeaState;
  title: string;
  words: string;
  /** Chunk 10q: when the person wrote it ("Your words, <date>"). */
  createdAt?: Date;
}

export interface QuestionRow extends QuestionFacts {
  ideaPieceId: string;
  runId: string | null;
  why: string;
  researchNote: string | null;
  format: string;
  options: HubOption[];
  holderName?: string | null;
  heldSince?: Date | null;
  /** Chunk 10q: several options may be picked. */
  multi?: boolean;
  /** Chunk 10q: a confirm card's source chips. */
  sources?: string[];
  /** Chunk 10q: why a free-text card proposes nothing. */
  noOptionsReason?: string | null;
  /** Chunk 10q: how it was answered (option, confirm, own_words, mixed) and how long it took. */
  answerVia?: string | null;
  answerMs?: number | null;
}

export interface RunRow {
  id: string;
  ideaId: string;
  ideaPieceId: string;
  pass: InterviewPass;
  trigger: InterviewTrigger;
  status: InterviewRunStatus;
  startedByUserId: number | null;
  capUsd: number;
  costUsd: number;
  outcome: Record<string, unknown> | null;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
  /** Board I: the run's research steps (null on runs from before it existed). */
  researchSteps?: ResearchStep[] | null;
}

export interface NewRun {
  ideaId: string;
  ideaPieceId: string;
  pass: InterviewPass;
  trigger: InterviewTrigger;
  startedByUserId: number;
  capUsd: number;
}

export interface NewQuestion {
  ideaId: string;
  ideaPieceId: string;
  runId: string;
  criterionKeys: string[];
  text: string;
  why: string;
  researchNote: string | null;
  format: string;
  options: HubOption[];
  multi?: boolean;
  sources?: string[];
  noOptionsReason?: string | null;
  /** 12-25: Settings names who answers this check: it goes to them, never to the idea's owner. */
  passTo?: number | null;
}

/** How an answer was given (chunk 10q's measure). */
export interface AnswerHow {
  via?: AnswerVia | null;
  ms?: number | null;
}

/** A Strategy fit conflict (chunk 09), as the interview reads it. */
export interface ConflictRow extends ConflictFacts {
  ideaId: string;
  runId: string | null;
  sectionTitle: string;
  reason: string;
  status: StrategyConflictStatus;
  strategyQuestionId: string | null;
  strategyOwnerUserId: number | null;
  strategyOwnerName?: string | null;
  answeredAt: Date | null;
  createdAt: Date;
}

export interface NewConflict {
  ideaId: string;
  ideaPieceId: string;
  runId: string;
  criterionKey: string;
  elementId: string;
  sectionTitle: string;
  statement: string;
  reason: string;
}

/**
 * Interview state (HP4). Writes go only to `product_hub_interview_runs`, `_questions` and (chunk
 * 09) `product_hub_strategy_conflicts`, plus (chunk 10m) `take_back` rows in
 * `product_hub_question_moves`.
 */
export interface InterviewStorePort {
  idea(ideaId: string): Promise<InterviewIdea | null>;
  linked(
    ideaId: string,
  ): Promise<{ id: string; title: string; words: string }[]>;
  questions(ideaId: string): Promise<QuestionRow[]>;
  /** 12-25: Settings' least and most questions per Opportunity (absent in older specs: none). */
  questionLimits?(): Promise<QuestionLimits>;
  research(ideaId: string): Promise<ResearchFinding[]>;
  runs(ideaId: string, limit: number): Promise<RunRow[]>;
  run(runId: string): Promise<RunRow | null>;
  /**
   * Ideas In interview or an Opportunity whose latest run failed and that have no card waiting,
   * with how many runs in a row have failed (the tick's restart cap).
   */
  /** Every run still `running` past `before`, on any idea, marked failed (the tick's sweep). */
  reapAllStale?(before: Date): Promise<number>;
  failedLastRunIdeas?(): Promise<
    { ideaId: string; ownerUserId: number; failedInRow: number }[]
  >;
  /** Null when another run is running on the idea (one writer per idea). */
  insertRun(row: NewRun): Promise<string | null>;
  finishRun(
    runId: string,
    patch: {
      status: Exclude<InterviewRunStatus, 'running' | 'researching'>;
      costUsd: number;
      steps: Record<string, unknown>[];
      outcome: Record<string, unknown> | null;
      error: string | null;
    },
  ): Promise<void>;
  /** Marks runs still `running` past `before` as failed (their process died). */
  reapStale(ideaId: string, before: Date): Promise<number>;
  /** Appends findings to the run's research. */
  appendResearch(runId: string, findings: ResearchFinding[]): Promise<void>;
  researchCount(runId: string): Promise<number>;
  appendToolCall(runId: string, call: Record<string, unknown>): Promise<void>;
  /** Board I: a research step starts on a running run (capped per run). */
  startStep?(runId: string, step: ResearchStep): Promise<void>;
  /** Board I: how that step ended. */
  endStep?(
    runId: string,
    stepId: string,
    patch: Pick<ResearchStep, 'status' | 'label' | 'detail' | 'endedAt'>,
  ): Promise<void>;
  /** Board I: the latest run on the idea that has research steps, for the finished trail. */
  latestTrail?(ideaId: string): Promise<RunRow | null>;
  /** The sources the run's lookups returned (rows the read tools wrote as `seen`). */
  /** 12-23: how the idea doesn't fit the definitions, or null (absent in older specs). */
  setFitRemark?(ideaId: string, remark: string | null): Promise<void>;
  seenSources(runId: string): Promise<SeenHit[]>;
  /** Chunk 10q: when the piece was last graded, from the runs' `graded` marks; null if never. */
  lastGradedAt?(ideaId: string, pieceId: string): Promise<Date | null>;
  /** Chunk 10q: what the owner typed to the Hub about the idea, outside any card. */
  composerWords?(
    ideaId: string,
    ownerUserId?: number,
  ): Promise<{ id: string; words: string; createdAt: Date }[]>;
  /** Null when the insert lost a race (the batch rules live in the gateway, chunk 10q). */
  insertQuestion(row: NewQuestion): Promise<string | null>;
  /** 12-25: each of a piece's checks that Settings asks someone other than the owner, in order. */
  askedOf?(ideaPieceId: string): Promise<Map<string, number[]>>;
  /** 12-23: its question is asked; it stops holding the idea and only looks things up. */
  keepLooking?(runId: string): Promise<void>;
  /** Only an `asked` card can be answered; false otherwise. */
  settleQuestion(
    ideaId: string,
    questionId: string,
    status: Exclude<QuestionStatus, 'asked' | 'withdrawn'>,
    answer: string | null,
    userId: number,
    how?: AnswerHow,
  ): Promise<boolean>;
  /** Chunk 10q: "Not quite" on a settled check (the agent asks it again). */
  recordReopen?(row: {
    ideaId: string;
    ideaPieceId: string;
    criterionKey: string;
    userId: number;
  }): Promise<void>;
  /** Chunk 10q: each check's latest "Not quite", per piece. */
  reopens?(
    ideaId: string,
  ): Promise<{ ideaPieceId: string; criterionKey: string; createdAt: Date }[]>;
  /** Chunk 10f: replaces an answered card's answer, for the person who answered it. */
  correctAnswer(
    ideaId: string,
    questionId: string,
    answer: string,
    userId: number,
  ): Promise<boolean>;
  /**
   * Puts away the waiting card and any card out with someone (chunk 07): the piece locked. Chunk
   * 09: only that piece's cards when `ideaPieceId` is given.
   */
  withdrawAsked(ideaId: string, ideaPieceId?: string): Promise<void>;
  /** Chunk 09: the idea's Strategy fit conflicts, oldest first. */
  conflicts(ideaId: string): Promise<ConflictRow[]>;
  /** Null when this statement was already raised for this piece. */
  insertConflict(row: NewConflict): Promise<string | null>;
  updateConflict(
    id: string,
    patch: {
      status: StrategyConflictStatus;
      strategyQuestionId?: string | null;
      strategyOwnerUserId?: number | null;
      answer?: string | null;
      answerId?: string | null;
      answeredAt?: Date | null;
    },
  ): Promise<void>;
  /** Ideas with a conflict card still out on the strategy owner's feed. */
  ideasWithOpenConflicts(): Promise<{ ideaId: string; ownerUserId: number }[]>;
  /** USD this person's interview runs spent since `since`, counting running runs at their cap. */
  spentSince(userId: number, since: Date): Promise<number>;
  /**
   * Ideas In interview with no run running, for the tick's Opportunity check. Optional: older
   * in-memory stores in specs don't have it.
   */
  idleInterviewIdeas?(): Promise<{ ideaId: string; ownerUserId: number }[]>;
  /**
   * Chunk 10m: the checks the idea's owner took back to answer themselves (`take_back` moves).
   * Optional: older in-memory stores in specs don't have it (none taken back).
   */
  takeBacks?(ideaId: string): Promise<TakeBackFacts[]>;
  /** Chunk 10m: records that the owner took a check back, on its last card. */
  insertTakeBack?(row: {
    ideaId: string;
    questionId: string;
    criterionKey: string;
    userId: number;
  }): Promise<void>;
}

export const INTERVIEW_STORE = Symbol('INTERVIEW_STORE');

const RUN_SELECT = `SELECT "id", "ideaId", "ideaPieceId", "pass", "trigger", "status", "startedByUserId",
  "capUsd"::float AS "capUsd", "costUsd"::float AS "costUsd", "outcome", "error", "createdAt", "finishedAt",
  "researchSteps"
  FROM "product_hub_interview_runs"`;

const isUniqueViolation = (e: unknown): boolean =>
  (e as { code?: string })?.code === '23505';

/** Chunk 10q + 10p: a corrected answer's "Your words, <date>" label carries the new date. */
function redateYourWords(label: string | null): string | null {
  if (!label || !label.startsWith(YOUR_WORDS)) return label;
  const i = label.indexOf(':');
  return i < 0 ? label : `${yourWords(new Date())}${label.slice(i)}`;
}

/**
 * 12-25: which of the checks a card may cover, and who it goes to. Settings may name someone for a
 * check; a card never mixes that check with one asked of anyone else. `to` null: the idea's owner,
 * also when nobody named can open the Hub.
 */
export async function routeCard(
  store: InterviewStorePort,
  hasHub: (userId: number) => Promise<boolean>,
  input: { ideaPieceId: string; ownerUserId: number; keys: string[] },
): Promise<{ keys: string[]; to: number | null }> {
  const asked = (await store.askedOf?.(input.ideaPieceId)) ?? new Map();
  const who = async (key: string): Promise<number | null> => {
    for (const id of asked.get(key) ?? [])
      if (await hasHub(id)) return id === input.ownerUserId ? null : id;
    return null;
  };
  if (!asked.size || !input.keys.length) return { keys: input.keys, to: null };
  const to = await who(input.keys[0]);
  const keys: string[] = [];
  for (const k of input.keys) if ((await who(k)) === to) keys.push(k);
  return { keys, to };
}

@Injectable()
export class InterviewStore implements InterviewStorePort {
  constructor(private readonly db: DataSource) {}

  async idea(ideaId: string): Promise<InterviewIdea | null> {
    const [row] = await this.db.query(
      `SELECT "id", "ownerUserId", "state", "title", "words", "createdAt" FROM "product_hub_ideas"
        WHERE "id" = $1 AND "archivedAt" IS NULL`,
      [ideaId],
    );
    return row ?? null;
  }

  async linked(ideaId: string) {
    return this.db.query(
      `SELECT i."id", i."title", i."words"
         FROM "product_hub_idea_links" l
         JOIN "product_hub_ideas" i ON i."id" = l."linkedId" AND i."archivedAt" IS NULL
        WHERE l."ideaId" = $1
        ORDER BY i."createdAt"`,
      [ideaId],
    );
  }

  async questionLimits(): Promise<QuestionLimits> {
    const [row] = await this.db.query(
      `SELECT "hubAgent" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const s = hubAgentSettings(row?.hubAgent);
    return { min: s.questionsMin, max: s.questionsMax };
  }

  async questions(ideaId: string): Promise<QuestionRow[]> {
    return this.db.query(
      `SELECT q."id", q."ideaPieceId", q."runId", q."criterionKeys", q."text", q."why", q."researchNote",
              q."format", q."options", q."status", q."answer", q."createdAt", q."answeredAt",
              q."answeredByUserId", a."name" AS "answeredByName",
              q."holderUserId", h."name" AS "holderName", q."heldSince",
              q."multi", q."sources", q."noOptionsReason", q."answerVia", q."answerMs"
         FROM "product_hub_interview_questions" q
         LEFT JOIN "users" a ON a."id" = q."answeredByUserId"
         LEFT JOIN "users" h ON h."id" = q."holderUserId"
        WHERE q."ideaId" = $1 ORDER BY q."createdAt"`,
      [ideaId],
    );
  }

  async research(ideaId: string): Promise<ResearchFinding[]> {
    const rows: { research: ResearchFinding[] }[] = await this.db.query(
      `SELECT "research" FROM "product_hub_interview_runs"
        WHERE "ideaId" = $1 ORDER BY "createdAt"`,
      [ideaId],
    );
    return rows.flatMap((r) => (Array.isArray(r.research) ? r.research : []));
  }

  async runs(ideaId: string, limit: number): Promise<RunRow[]> {
    return this.db.query(
      `${RUN_SELECT} WHERE "ideaId" = $1 ORDER BY "createdAt" DESC LIMIT $2`,
      [ideaId, limit],
    );
  }

  async run(runId: string): Promise<RunRow | null> {
    const [row] = await this.db.query(`${RUN_SELECT} WHERE "id" = $1`, [runId]);
    return row ?? null;
  }

  async insertRun(row: NewRun): Promise<string | null> {
    try {
      return await this.db.transaction(async (m) => {
        const [out] = await m.query(
          `INSERT INTO "product_hub_interview_runs"
             ("ideaId", "ideaPieceId", "pass", "trigger", "startedByUserId", "capUsd")
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING "id"`,
          [
            row.ideaId,
            row.ideaPieceId,
            row.pass,
            row.trigger,
            row.startedByUserId,
            row.capUsd,
          ],
        );
        await recordHubEvent(m, {
          kind: 'interview_started',
          ideaId: row.ideaId,
          actorKind: row.startedByUserId ? 'person' : 'code',
          actorUserId: row.startedByUserId,
          payload: {
            runId: out.id,
            ideaPieceId: row.ideaPieceId,
            pass: row.pass,
            trigger: row.trigger,
          },
        });
        return out.id as string;
      });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  async finishRun(
    runId: string,
    patch: Parameters<InterviewStorePort['finishRun']>[1],
  ): Promise<void> {
    await this.db.transaction(async (m) => {
      // Research cut short behind a question already asked is not a failed interview.
      const done = returnedRows<{
        ideaId: string;
        ideaPieceId: string;
        status: string;
      }>(
        await m.query(
          `UPDATE "product_hub_interview_runs"
          SET "status" = CASE WHEN "status" = 'researching' THEN 'finished' ELSE $2 END,
              "costUsd" = $3, "steps" = $4::jsonb, "outcome" = $5::jsonb,
              "error" = $6, "finishedAt" = now()
        WHERE "id" = $1 AND "status" IN ('running', 'researching')
        RETURNING "ideaId", "ideaPieceId", "status"`,
          [
            runId,
            patch.status,
            patch.costUsd,
            JSON.stringify(patch.steps),
            patch.outcome ? JSON.stringify(patch.outcome) : null,
            patch.error,
          ],
        ),
      );
      for (const r of done) {
        await recordHubEvent(m, {
          kind:
            r.status === 'failed' ? 'interview_failed' : 'interview_finished',
          ideaId: r.ideaId,
          actorKind: 'agent',
          payload: { runId, ideaPieceId: r.ideaPieceId, status: r.status },
        });
      }
    });
  }

  async reapStale(ideaId: string, before: Date): Promise<number> {
    return this.db.transaction(async (m) => {
      const rows = returnedRows<{ id: string; status: string }>(
        await m.query(
          `UPDATE "product_hub_interview_runs"
              SET "status" = CASE WHEN "status" = 'researching' THEN 'finished' ELSE 'failed' END,
                  "error" = 'Stopped without finishing.', "finishedAt" = now()
            WHERE "ideaId" = $1 AND "status" IN ('running', 'researching') AND "createdAt" < $2
            RETURNING "id", "status"`,
          [ideaId, before],
        ),
      );
      for (const r of rows.filter((x) => x.status === 'failed')) {
        await recordHubEvent(m, {
          kind: 'interview_failed',
          ideaId,
          actorKind: 'code',
          payload: { runId: r.id, status: 'stale' },
        });
      }
      return rows.length;
    });
  }

  async keepLooking(runId: string): Promise<void> {
    await this.db.query(
      `UPDATE "product_hub_interview_runs" SET "status" = 'researching'
        WHERE "id" = $1 AND "status" = 'running'`,
      [runId],
    );
  }

  async researchCount(runId: string): Promise<number> {
    const [row] = await this.db.query(
      `SELECT jsonb_array_length("research") AS n FROM "product_hub_interview_runs" WHERE "id" = $1`,
      [runId],
    );
    return Number(row?.n ?? 0);
  }

  async appendResearch(runId: string, findings: ResearchFinding[]) {
    if (!findings.length) return;
    await this.db.query(
      `UPDATE "product_hub_interview_runs" SET "research" = "research" || $2::jsonb WHERE "id" = $1`,
      [runId, JSON.stringify(findings)],
    );
  }

  async appendToolCall(runId: string, call: Record<string, unknown>) {
    await this.db.query(
      `UPDATE "product_hub_interview_runs" SET "toolCalls" = "toolCalls" || $2::jsonb WHERE "id" = $1`,
      [runId, JSON.stringify([call])],
    );
  }

  async startStep(runId: string, step: ResearchStep) {
    await this.db.query(
      `UPDATE "product_hub_interview_runs"
          SET "researchSteps" = COALESCE("researchSteps", '[]'::jsonb) || $2::jsonb
        WHERE "id" = $1 AND "status" IN ('running', 'researching')
          AND jsonb_array_length(COALESCE("researchSteps", '[]'::jsonb)) < $3`,
      [runId, JSON.stringify([step]), RESEARCH_STEPS_MAX],
    );
  }

  async endStep(
    runId: string,
    stepId: string,
    patch: Pick<ResearchStep, 'status' | 'label' | 'detail' | 'endedAt'>,
  ) {
    await this.db.query(
      `UPDATE "product_hub_interview_runs" r
          SET "researchSteps" = (
            SELECT jsonb_agg(CASE WHEN e->>'id' = $2 THEN e || $3::jsonb ELSE e END ORDER BY n)
              FROM jsonb_array_elements(r."researchSteps") WITH ORDINALITY AS t(e, n))
        WHERE r."id" = $1 AND jsonb_typeof(r."researchSteps") = 'array'
          AND jsonb_array_length(r."researchSteps") > 0`,
      [runId, stepId, JSON.stringify(patch)],
    );
  }

  async latestTrail(ideaId: string): Promise<RunRow | null> {
    const [row] = await this.db.query(
      `${RUN_SELECT} WHERE "ideaId" = $1 AND jsonb_typeof("researchSteps") = 'array'
          AND jsonb_array_length("researchSteps") > 0
        ORDER BY "createdAt" DESC LIMIT 1`,
      [ideaId],
    );
    return row ?? null;
  }

  async composerWords(
    ideaId: string,
    ownerUserId?: number,
  ): Promise<{ id: string; words: string; createdAt: Date }[]> {
    return this.db.query(
      `SELECT "id", "words", "createdAt" FROM "product_hub_composer_turns"
        WHERE "ideaId" = $1 AND "questionId" IS NULL AND ($2::int IS NULL OR "askerUserId" = $2)
        ORDER BY "createdAt" LIMIT 20`,
      [ideaId, ownerUserId ?? null],
    );
  }

  async lastGradedAt(ideaId: string, pieceId: string): Promise<Date | null> {
    const [row]: { at: Date | null }[] = await this.db.query(
      `SELECT max((c->>'at')::timestamptz) AS at
         FROM "product_hub_interview_runs" r, jsonb_array_elements(r."toolCalls") c
        WHERE r."ideaId" = $1 AND c->>'tool' = 'graded' AND c->>'pieceId' = $2`,
      [ideaId, pieceId],
    );
    return row?.at ? new Date(row.at) : null;
  }

  async setFitRemark(ideaId: string, remark: string | null): Promise<void> {
    await this.db.query(
      `UPDATE "product_hub_ideas" SET "fitRemark" = $2 WHERE "id" = $1`,
      [ideaId, remark],
    );
  }

  async seenSources(runId: string): Promise<SeenHit[]> {
    const rows: { hit: SeenHit }[] = await this.db.query(
      `SELECT jsonb_array_elements(c->'hits') AS hit
         FROM "product_hub_interview_runs" r, jsonb_array_elements(r."toolCalls") c
        WHERE r."id" = $1 AND c->>'tool' = 'seen'`,
      [runId],
    );
    return rows.map((r) => r.hit);
  }

  async askedOf(ideaPieceId: string): Promise<Map<string, number[]>> {
    const rows: (CheckAsk & { key: string })[] = await this.db.query(
      `SELECT c."key", c."askRoleId", c."askUserId"
         FROM "product_hub_idea_pieces" ip
         JOIN "product_hub_criteria" c ON c."criteriaSetId" = ip."criteriaSetId"
        WHERE ip."id" = $1 AND c."who" = 'person'
          AND (c."askRoleId" IS NOT NULL OR c."askUserId" IS NOT NULL)`,
      [ideaPieceId],
    );
    if (!rows.length) return new Map();
    const jobs = await loadHubJobs(this.db);
    return new Map(rows.map((r) => [r.key, jobs.asked(r)]));
  }

  async insertQuestion(row: NewQuestion): Promise<string | null> {
    try {
      return await this.db.transaction(async (m) => {
        const [out] = await m.query(
          `INSERT INTO "product_hub_interview_questions"
             ("ideaId", "ideaPieceId", "runId", "criterionKeys", "text", "why", "researchNote",
              "format", "options", "multi", "sources", "noOptionsReason", "status",
              "holderUserId", "heldSince")
           VALUES ($1, $2, $3, $4::text[], $5, $6, $7, $8, $9::jsonb, $10, $11::jsonb, $12,
                   $13, $14::int, CASE WHEN $14::int IS NULL THEN NULL ELSE now() END)
           RETURNING "id"`,
          [
            row.ideaId,
            row.ideaPieceId,
            row.runId,
            row.criterionKeys,
            row.text,
            row.why,
            row.researchNote,
            row.format,
            JSON.stringify(row.options),
            row.multi ?? false,
            JSON.stringify(row.sources ?? []),
            row.noOptionsReason ?? null,
            row.passTo ? 'passed' : 'asked',
            row.passTo ?? null,
          ],
        );
        if (row.passTo) {
          await m.query(
            `INSERT INTO "product_hub_question_moves"
               ("questionId", "ideaId", "kind", "fromUserId", "toUserId")
             VALUES ($1, $2, 'pass', NULL, $3)`,
            [out.id, row.ideaId, row.passTo],
          );
          await m.query(
            `INSERT INTO "product_hub_notifications"
               ("userId", "kind", "ideaId", "questionId", "text")
             SELECT $1, 'passed_to_you', i."id", $2,
                    left('A question on "' || i."title" || '" is yours to answer.', 300)
               FROM "product_hub_ideas" i WHERE i."id" = $3`,
            [row.passTo, out.id, row.ideaId],
          );
        }
        await recordHubEvent(m, {
          kind: 'question_asked',
          ideaId: row.ideaId,
          actorKind: 'agent',
          payload: {
            questionId: out.id,
            ideaPieceId: row.ideaPieceId,
            criterionKeys: row.criterionKeys,
          },
        });
        return out.id as string;
      });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  async settleQuestion(
    ideaId: string,
    questionId: string,
    status: Exclude<QuestionStatus, 'asked' | 'withdrawn'>,
    answer: string | null,
    userId: number,
    how: AnswerHow = {},
  ): Promise<boolean> {
    return this.db.transaction(async (m) => {
      const list = returnedRows(
        await m.query(
          `UPDATE "product_hub_interview_questions"
              SET "status" = $3, "answer" = $4, "answeredByUserId" = $5, "answeredAt" = now(),
                  "answerVia" = $6, "answerMs" = $7
            WHERE "id" = $2 AND "ideaId" = $1 AND "status" = 'asked'
            RETURNING "id"`,
          [
            ideaId,
            questionId,
            status,
            answer,
            userId,
            how.via ?? null,
            how.ms ?? null,
          ],
        ),
      );
      if (!list.length) return false;
      await recordHubEvent(m, {
        kind: 'question_answered',
        ideaId,
        actorKind: 'person',
        actorUserId: userId,
        payload: { questionId, status },
      });
      return true;
    });
  }

  async recordReopen(row: {
    ideaId: string;
    ideaPieceId: string;
    criterionKey: string;
    userId: number;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO "product_hub_check_reopens" ("ideaId", "ideaPieceId", "criterionKey", "userId")
       VALUES ($1, $2, $3, $4)`,
      [row.ideaId, row.ideaPieceId, row.criterionKey, row.userId],
    );
  }

  async reopens(
    ideaId: string,
  ): Promise<{ ideaPieceId: string; criterionKey: string; createdAt: Date }[]> {
    return this.db.query(
      `SELECT DISTINCT ON ("ideaPieceId", "criterionKey") "ideaPieceId", "criterionKey", "createdAt"
         FROM "product_hub_check_reopens" WHERE "ideaId" = $1
        ORDER BY "ideaPieceId", "criterionKey", "createdAt" DESC`,
      [ideaId],
    );
  }

  /**
   * Chunk 10f: a correction in the person's own words replaces an earlier answer of theirs. Only
   * an answered card this person answered; logged as an answer event marked corrected.
   */
  async correctAnswer(
    ideaId: string,
    questionId: string,
    answer: string,
    userId: number,
  ): Promise<boolean> {
    return this.db.transaction(async (m) => {
      const [before] = (await m.query(
        `SELECT "answer", "ideaPieceId", "text" FROM "product_hub_interview_questions"
          WHERE "id" = $2 AND "ideaId" = $1 FOR UPDATE`,
        [ideaId, questionId],
      )) as { answer: string | null; ideaPieceId: string; text?: string }[];
      const list = returnedRows(
        await m.query(
          `UPDATE "product_hub_interview_questions"
              SET "answer" = $3, "answeredAt" = now()
            WHERE "id" = $2 AND "ideaId" = $1 AND "status" = 'answered'
              AND "answeredByUserId" = $4
            RETURNING "id"`,
          [ideaId, questionId, answer, userId],
        ),
      );
      if (!list.length) return false;
      // 12-10: the evidence taken from the old words goes with them. Each row is withdrawn
      // (evidence is never edited) and recorded again with the corrected words, so the check
      // stays met and the PRD writer reads what the person says now.
      // Chunk 10q reads every answer against every open check on every piece, so the evidence
      // may sit on another piece: there it is taken only when its source label names this card.
      if (before?.answer) {
        const rows = (await m.query(
          `SELECT "id", "ideaPieceId", "criterionKey", "criteriaSetId", "grade", "quote", "counts",
                  "sourceRef", "sourceLabel", "linkedIdeaId"
             FROM "product_hub_criterion_evidence"
            WHERE "ideaId" = $1 AND "kind" = 'answer'
              AND "withdrawnAt" IS NULL AND "quote" IS NOT NULL`,
          [ideaId],
        )) as {
          id: string;
          ideaPieceId: string;
          criterionKey: string;
          criteriaSetId: string;
          grade: string;
          quote: string;
          counts: boolean;
          sourceRef?: string | null;
          sourceLabel?: string | null;
          linkedIdeaId?: string | null;
        }[];
        const card = (before.text ?? '').trim().slice(0, 40);
        const taken = rows.filter(
          (r) =>
            quotesAnswer(r.quote, before.answer!) &&
            (r.ideaPieceId === before.ideaPieceId ||
              (!!card &&
                String(r.sourceLabel ?? '').includes(`answer to "${card}`))),
        );
        if (taken.length) {
          await m.query(
            `UPDATE "product_hub_criterion_evidence"
                SET "withdrawnAt" = now(), "withdrawnBy" = $1,
                    "withdrawnReason" = 'The answer was corrected.'
              WHERE "id" = ANY($2::uuid[]) AND "withdrawnAt" IS NULL`,
            [userId, taken.map((r) => r.id)],
          );
          for (const r of taken) {
            await m.query(
              `INSERT INTO "product_hub_criterion_evidence"
                 ("ideaId", "ideaPieceId", "criterionKey", "criteriaSetId", "kind", "grade",
                  "quote", "recordedBy", "recordedByUserId", "counts", "sourceRef",
                  "sourceLabel", "linkedIdeaId")
               VALUES ($1, $2, $3, $4, 'answer', $5, $6, 'person', $7, $8, $9, $10, $11)`,
              [
                ideaId,
                r.ideaPieceId,
                r.criterionKey,
                r.criteriaSetId,
                r.grade,
                answer,
                userId,
                r.counts,
                // Chunk 10q: the source stays the same card ("Your words, <date>" now dated
                // the correction, as the card's answeredAt is), so the chips read the same.
                r.sourceRef ?? null,
                redateYourWords(r.sourceLabel ?? null),
                r.linkedIdeaId ?? null,
              ],
            );
          }
        }
      }
      await recordHubEvent(m, {
        kind: 'question_answered',
        ideaId,
        actorKind: 'person',
        actorUserId: userId,
        payload: { questionId, status: 'answered', corrected: true },
      });
      return true;
    });
  }

  async withdrawAsked(ideaId: string, ideaPieceId?: string): Promise<void> {
    await this.db.query(
      `UPDATE "product_hub_interview_questions"
          SET "status" = 'withdrawn', "holderUserId" = NULL
        WHERE "ideaId" = $1 AND "status" IN ('asked', 'passed')
          AND ($2::uuid IS NULL OR "ideaPieceId" = $2::uuid)`,
      [ideaId, ideaPieceId ?? null],
    );
  }

  async conflicts(ideaId: string): Promise<ConflictRow[]> {
    return this.db.query(
      `SELECT c."id", c."ideaId", c."ideaPieceId", c."runId", c."criterionKey", c."elementId",
              c."sectionTitle", c."statement", c."reason", c."status", c."strategyQuestionId",
              c."strategyOwnerUserId", u."name" AS "strategyOwnerName", c."answer", c."answerId",
              c."answeredAt", c."createdAt"
         FROM "product_hub_strategy_conflicts" c
         LEFT JOIN "users" u ON u."id" = c."strategyOwnerUserId"
        WHERE c."ideaId" = $1 ORDER BY c."createdAt"`,
      [ideaId],
    );
  }

  async insertConflict(row: NewConflict): Promise<string | null> {
    try {
      const [out] = await this.db.query(
        `INSERT INTO "product_hub_strategy_conflicts"
           ("ideaId", "ideaPieceId", "runId", "criterionKey", "elementId", "sectionTitle",
            "statement", "reason")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING "id"`,
        [
          row.ideaId,
          row.ideaPieceId,
          row.runId,
          row.criterionKey,
          row.elementId,
          row.sectionTitle.slice(0, 120),
          row.statement,
          row.reason,
        ],
      );
      return out.id;
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  async updateConflict(
    id: string,
    patch: Parameters<InterviewStorePort['updateConflict']>[1],
  ): Promise<void> {
    await this.db.query(
      `UPDATE "product_hub_strategy_conflicts"
          SET "status" = $2,
              "strategyQuestionId" = COALESCE($3::uuid, "strategyQuestionId"),
              "strategyOwnerUserId" = COALESCE($4::int, "strategyOwnerUserId"),
              "answer" = COALESCE($5, "answer"),
              "answerId" = COALESCE($6::uuid, "answerId"),
              "answeredAt" = COALESCE($7::timestamptz, "answeredAt"),
              "updatedAt" = now()
        WHERE "id" = $1`,
      [
        id,
        patch.status,
        patch.strategyQuestionId ?? null,
        patch.strategyOwnerUserId ?? null,
        patch.answer ?? null,
        patch.answerId ?? null,
        patch.answeredAt ?? null,
      ],
    );
  }

  async ideasWithOpenConflicts() {
    const rows: { ideaId: string; ownerUserId: number }[] = await this.db.query(
      `SELECT DISTINCT c."ideaId", i."ownerUserId"
         FROM "product_hub_strategy_conflicts" c
         JOIN "product_hub_ideas" i ON i."id" = c."ideaId" AND i."archivedAt" IS NULL
        WHERE c."status" = 'open' AND c."strategyQuestionId" IS NOT NULL
        LIMIT 200`,
    );
    return rows.map((r) => ({
      ideaId: r.ideaId,
      ownerUserId: Number(r.ownerUserId),
    }));
  }

  async idleInterviewIdeas() {
    const rows: { ideaId: string; ownerUserId: number }[] = await this.db.query(
      `SELECT i."id" AS "ideaId", i."ownerUserId"
         FROM "product_hub_ideas" i
        WHERE i."state" = 'in_interview' AND i."archivedAt" IS NULL
          AND NOT EXISTS (SELECT 1 FROM "product_hub_interview_runs" r
                           WHERE r."ideaId" = i."id" AND r."status" IN ('running', 'researching'))
        ORDER BY i."updatedAt" DESC
        LIMIT 200`,
    );
    return rows.map((r) => ({
      ideaId: r.ideaId,
      ownerUserId: Number(r.ownerUserId),
    }));
  }

  async reapAllStale(before: Date): Promise<number> {
    const rows = await this.db.query(
      `UPDATE "product_hub_interview_runs"
          SET "status" = CASE WHEN "status" = 'researching' THEN 'finished' ELSE 'failed' END,
              "error" = 'Stopped without finishing.', "finishedAt" = now()
        WHERE "status" IN ('running', 'researching') AND "createdAt" < $1
        RETURNING "id"`,
      [before],
    );
    return Array.isArray(rows?.[0]) ? rows[0].length : (rows?.length ?? 0);
  }

  async failedLastRunIdeas() {
    const rows: {
      ideaId: string;
      ownerUserId: number;
      failedInRow: number;
    }[] = await this.db.query(
      `WITH last AS (
         SELECT DISTINCT ON (r."ideaId") r."ideaId", r."status"
           FROM "product_hub_interview_runs" r
          ORDER BY r."ideaId", r."createdAt" DESC
       )
       SELECT i."id" AS "ideaId", i."ownerUserId",
              (SELECT COUNT(*) FROM "product_hub_interview_runs" f
                WHERE f."ideaId" = i."id" AND f."status" = 'failed'
                  AND f."createdAt" > COALESCE((SELECT MAX(o."createdAt") FROM "product_hub_interview_runs" o
                                                 WHERE o."ideaId" = i."id" AND o."status" <> 'failed'),
                                                '-infinity'::timestamptz))::int AS "failedInRow"
         FROM "product_hub_ideas" i
         JOIN last ON last."ideaId" = i."id" AND last."status" = 'failed'
        WHERE i."state" IN ('in_interview', 'opportunity') AND i."archivedAt" IS NULL
          AND NOT EXISTS (SELECT 1 FROM "product_hub_interview_questions" q
                           WHERE q."ideaId" = i."id" AND q."status" = 'asked')
        ORDER BY i."updatedAt" DESC
        LIMIT 100`,
    );
    return rows.map((r) => ({
      ideaId: r.ideaId,
      ownerUserId: Number(r.ownerUserId),
      failedInRow: Number(r.failedInRow),
    }));
  }

  async spentSince(userId: number, since: Date): Promise<number> {
    const [row] = await this.db.query(
      `SELECT COALESCE(SUM(CASE WHEN "status" IN ('running', 'researching') THEN "capUsd" ELSE "costUsd" END), 0)::float AS usd
         FROM "product_hub_interview_runs"
        WHERE "startedByUserId" = $1 AND "createdAt" >= $2`,
      [userId, since],
    );
    return Number(row?.usd ?? 0);
  }

  async takeBacks(ideaId: string): Promise<TakeBackFacts[]> {
    return this.db.query(
      `SELECT q."ideaPieceId", m."note" AS "criterionKey", m."createdAt" AS "at"
         FROM "product_hub_question_moves" m
         JOIN "product_hub_interview_questions" q ON q."id" = m."questionId"
        WHERE m."ideaId" = $1 AND m."kind" = 'take_back' AND m."note" IS NOT NULL
        ORDER BY m."createdAt"`,
      [ideaId],
    );
  }

  /** The check's key goes in the move's note: the card may serve more than one check. */
  async insertTakeBack(row: {
    ideaId: string;
    questionId: string;
    criterionKey: string;
    userId: number;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO "product_hub_question_moves"
         ("questionId", "ideaId", "kind", "fromUserId", "toUserId", "note")
       VALUES ($1, $2, 'take_back', $3, $3, $4)`,
      [row.questionId, row.ideaId, row.userId, row.criterionKey],
    );
  }
}
