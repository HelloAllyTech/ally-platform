import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  DecisionAnswer,
  DecisionOption,
} from '../decision-cards/decision-cards.rules';
import {
  type AskAbout,
  type EarlierQuestion,
  GENERAL,
  PRD_QUESTION_SOURCE,
  PRD_QUESTIONS,
} from './prd-questions.rules';

export interface SaidCard {
  title: string;
  options: DecisionOption[];
  answer: DecisionAnswer | null;
  answeredAt: Date | null;
}

export const PRD_QUESTION_STORE = Symbol('PRD_QUESTION_STORE');

export interface PrdQuestionStorePort {
  /** The PRDs that wait, then the ideas next in line, strongest first. No tests. */
  askAbout(): Promise<AskAbout[]>;
  /** What people were asked lately, by any agent, newest first. */
  earlier(): Promise<(EarlierQuestion | SaidCard)[]>;
  /** Answered cards about one idea, or about none (null), newest first. */
  answered(draftId: string | null, limit: number): Promise<SaidCard[]>;
  /** Open cards about an idea that was decided, dropped or written off. */
  stale(): Promise<string[]>;
  /** The decision a PRD waits on. */
  waitingDecision(draftId: string): Promise<string | null>;
}

/** An answer still changes what is written while an idea is in one of these. */
export const STILL_WRITTEN = [
  'candidate',
  'waiting',
  'asking',
  'with_owner',
] as const;
const LIVE = STILL_WRITTEN.map((s) => `'${s}'`).join(', ');

@Injectable()
export class PrdQuestionStore implements PrdQuestionStorePort {
  constructor(private readonly db: DataSource) {}

  async askAbout(): Promise<AskAbout[]> {
    const columns = `g."id", g."title", g."summary", g."state", g."card"->>'problem' AS "problem",
              g."onePage", g."doubts"`;
    const [prds, ideas] = await Promise.all([
      this.db.query(
        `SELECT ${columns} FROM "product_hub_generated_drafts" g
          WHERE g."state" IN ('asking', 'with_owner') AND g."onePage" IS NOT NULL
            AND g."title" NOT ILIKE '%[TEST]%'
          ORDER BY g."createdAt" DESC LIMIT $1`,
        [PRD_QUESTIONS.PRDS],
      ),
      this.db.query(
        `SELECT ${columns} FROM "product_hub_generated_drafts" g
          WHERE g."state" IN ('candidate', 'waiting') AND g."reaction" IS DISTINCT FROM 'down'
            AND g."title" NOT ILIKE '%[TEST]%'
          ORDER BY g."reaction" = 'up' DESC NULLS LAST,
                   (g."rank"->>'score')::float DESC NULLS LAST,
                   COALESCE((g."card"->>'score')::float, 0) DESC, g."createdAt" DESC
          LIMIT $1`,
        [PRD_QUESTIONS.IDEAS],
      ),
    ]);
    return [...prds, ...ideas];
  }

  async earlier(): Promise<(EarlierQuestion | SaidCard)[]> {
    const [cards, asked] = await Promise.all([
      this.db.query(
        `SELECT "title", "options", "answer", "answeredAt" FROM "product_hub_decision_cards"
          WHERE "source" IN ('${PRD_QUESTION_SOURCE}', 'strategy')
          ORDER BY "createdAt" DESC LIMIT $1`,
        [PRD_QUESTIONS.EARLIER],
      ),
      this.db.query(
        `SELECT q->>'text' AS "text", q->'answer'->>'text' AS "answer"
           FROM "product_hub_generated_drafts" d, jsonb_array_elements(d."questions") q
          ORDER BY q->>'askedAt' DESC NULLS LAST LIMIT $1`,
        [PRD_QUESTIONS.EARLIER],
      ),
    ]);
    return [...cards, ...asked];
  }

  answered(draftId: string | null, limit: number): Promise<SaidCard[]> {
    return this.db.query(
      `SELECT "title", "options", "answer", "answeredAt" FROM "product_hub_decision_cards"
        WHERE "source" = '${PRD_QUESTION_SOURCE}' AND "status" = 'answered'
          AND split_part("externalRef", ':', 1) = $1
        ORDER BY "answeredAt" DESC LIMIT $2`,
      [draftId ?? GENERAL, limit],
    );
  }

  async stale(): Promise<string[]> {
    const rows: { externalRef: string }[] = await this.db.query(
      `SELECT c."externalRef" FROM "product_hub_decision_cards" c
        WHERE c."source" = '${PRD_QUESTION_SOURCE}' AND c."status" = 'open'
          AND split_part(c."externalRef", ':', 1) <> '${GENERAL}'
          AND NOT EXISTS (SELECT 1 FROM "product_hub_generated_drafts" g
                           WHERE g."id"::text = split_part(c."externalRef", ':', 1)
                             AND g."state" IN (${LIVE}))`,
    );
    return rows.map((r) => r.externalRef);
  }

  async waitingDecision(draftId: string): Promise<string | null> {
    const [row] = await this.db.query(
      `SELECT "id" FROM "product_hub_owner_decisions"
        WHERE "generatedDraftId" = $1 AND "status" = 'waiting' LIMIT 1`,
      [draftId],
    );
    return row?.id ?? null;
  }
}
