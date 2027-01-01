import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  StrategyQuestionFormat,
  StrategyQuestionOrigin,
} from 'src/strategy-agent/enum/strategy-agent.enum';
import { StrategyFeedService } from 'src/strategy-agent/service/strategy-feed.service';
import { INTERVIEW_LIMITS, STRATEGY_CARD_SCORE } from './interview.constants';
import type { StrategyStatement } from './interview.rules';

/** How a conflict's card on the strategy owner's feed stands. */
export interface StrategyCardOutcome {
  status: 'bench' | 'live' | 'answered' | 'not_sure' | 'skipped' | 'superseded';
  /** The owner's choice, in words, and anything they wrote. */
  answer: string | null;
  answerId: string | null;
  at: Date | null;
}

export interface StrategyCardInput {
  ideaTitle: string;
  statement: string;
  reason: string;
  elementId: string;
  conflictId: string;
}

/**
 * The Hub's one link to the Strategy Agent (chunk 09). Reads are read-only SQL over the Strategy
 * Agent's model; the one write is a question card on its owner's feed, through the feed's own
 * bench (`StrategyFeedService.addToBench`, then `refill`), so the feed's rules (ten live cards,
 * refilled in the answer's transaction) stay the Strategy Agent's.
 */
export interface StrategyLinkPort {
  /** The current model: every statement not retired, in an active section. */
  statements(): Promise<{
    version: number | null;
    statements: StrategyStatement[];
  }>;
  element(
    id: string,
  ): Promise<(StrategyStatement & { retired: boolean }) | null>;
  /** The Strategy Agent's owner (whose feed it is), if one is set. */
  owner(): Promise<{ userId: number; name: string | null } | null>;
  /** Files the card on the owner's bench; returns its id. */
  fileCard(input: StrategyCardInput): Promise<string>;
  /**
   * Piece 10 (12-18): a Hub agent card for the owner (a theme that could be a bet, a quiet lane):
   * its own words and choices; the owner's answer stays the Strategy Agent's to act on.
   */
  fileNote?(input: StrategyNoteInput): Promise<string>;
  cardOutcome(questionId: string): Promise<StrategyCardOutcome | null>;
}

export interface StrategyNoteInput {
  text: string;
  why: string;
  /** The Hub record it came from (a `product_hub_agent_proposals` id). */
  refId: string;
  /** Statements it is about (a quiet lane's), if any. */
  affects: string[];
  options: { id: string; label: string; consequence: string }[];
}

export const STRATEGY_LINK = Symbol('STRATEGY_LINK');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The card's three choices: the owner decides; the Hub only records it. */
export const CONFLICT_OPTIONS = [
  {
    id: 'hold',
    label: 'Hold to the strategy: this idea does not fit',
    consequence: 'The idea stays out of Strategy fit as it stands.',
  },
  {
    id: 'exception',
    label: 'Make an exception for this idea',
    consequence: 'The idea goes ahead; the statement stays as it is.',
  },
  {
    id: 'change',
    label: 'The strategy should change',
    consequence: 'The idea goes ahead, and the statement needs another look.',
    contrarian: true,
  },
];

export function conflictCardText(input: StrategyCardInput): {
  text: string;
  why: string;
} {
  const clip = (s: string, n: number) =>
    s.length > n ? `${s.slice(0, n - 1)}…` : s;
  return {
    text: clip(
      `A Product Hub idea, "${clip(input.ideaTitle, 90)}", seems to go against a decided statement: "${clip(input.statement, 220)}". Should it go ahead?`,
      INTERVIEW_LIMITS.TEXT_MAX,
    ),
    why: clip(
      `${input.reason} The idea's Strategy fit waits for your call; the Hub won't argue it.`,
      600,
    ),
  };
}

@Injectable()
export class StrategyLink implements StrategyLinkPort {
  constructor(
    private readonly db: DataSource,
    private readonly feed: StrategyFeedService,
  ) {}

  async statements() {
    const rows: StrategyStatement[] = await this.db.query(
      `SELECT e."id", s."title" AS "section", e."sectionKey", e."status", e."statement",
              jsonb_array_length(COALESCE(e."sources"->'editIds', '[]'::jsonb)) > 0 AS "ownersOwnEdit"
         FROM "strategy_elements" e
         JOIN "strategy_sections" s ON s."key" = e."sectionKey" AND s."status" = 'active'
        WHERE e."retiredAt" IS NULL
        ORDER BY s."position", e."position", e."createdAt"
        LIMIT $1`,
      [INTERVIEW_LIMITS.STATEMENTS_MAX],
    );
    const [v] = await this.db.query(
      `SELECT MAX("version") AS "version" FROM "strategy_document_versions"`,
    );
    return {
      version: v?.version == null ? null : Number(v.version),
      statements: rows,
    };
  }

  async element(id: string) {
    if (!UUID.test(id)) return null;
    const [row] = await this.db.query(
      `SELECT e."id", COALESCE(s."title", e."sectionKey") AS "section", e."status", e."statement",
              (e."retiredAt" IS NOT NULL) AS "retired"
         FROM "strategy_elements" e
         LEFT JOIN "strategy_sections" s ON s."key" = e."sectionKey"
        WHERE e."id" = $1`,
      [id],
    );
    return row ?? null;
  }

  async owner() {
    const [row] = await this.db.query(
      `SELECT s."ownerUserId" AS "userId", u."name"
         FROM "strategy_agent_settings" s
         LEFT JOIN "users" u ON u."id" = s."ownerUserId"
        WHERE s."id" = 1 AND s."ownerUserId" IS NOT NULL`,
    );
    return row ? { userId: Number(row.userId), name: row.name ?? null } : null;
  }

  async fileCard(input: StrategyCardInput): Promise<string> {
    const { text, why } = conflictCardText(input);
    const [card] = await this.feed.addToBench(
      [
        {
          draft: {
            text,
            why,
            topic: 'product hub idea',
            affects: [input.elementId],
            format: StrategyQuestionFormat.PICK_ONE,
            options: CONFLICT_OPTIONS,
            origin: {
              kind: StrategyQuestionOrigin.PRODUCT_HUB,
              refId: input.conflictId,
            },
            evidenceIds: [],
            impact: 1,
            ownerOnly: 1,
            readiness: 1,
            effort: 0,
          },
          breakdown: {
            impact: 1,
            ownerOnly: 1,
            readiness: 1,
            effort: 0,
            total: STRATEGY_CARD_SCORE,
          },
        },
      ],
      null,
    );
    // A free slot takes it now; otherwise it is first in line for the next one.
    await this.feed.refill();
    return card.id;
  }

  async fileNote(input: StrategyNoteInput): Promise<string> {
    const [card] = await this.feed.addToBench(
      [
        {
          draft: {
            text: input.text.slice(0, INTERVIEW_LIMITS.TEXT_MAX),
            why: input.why.slice(0, 600),
            topic: 'product hub agent',
            affects: input.affects,
            format: StrategyQuestionFormat.PICK_ONE,
            options: input.options,
            origin: {
              kind: StrategyQuestionOrigin.PRODUCT_HUB,
              refId: input.refId,
            },
            evidenceIds: [],
            impact: 1,
            ownerOnly: 1,
            readiness: 1,
            effort: 0,
          },
          breakdown: {
            impact: 1,
            ownerOnly: 1,
            readiness: 1,
            effort: 0,
            total: STRATEGY_CARD_SCORE,
          },
        },
      ],
      null,
    );
    await this.feed.refill();
    return card.id;
  }

  async cardOutcome(questionId: string): Promise<StrategyCardOutcome | null> {
    if (!UUID.test(questionId)) return null;
    const [q] = await this.db.query(
      `SELECT q."status", q."closedAt", a."id" AS "answerId", a."kind", a."freeText",
              a."snapshot"->>'reading' AS "reading"
         FROM "strategy_questions" q
         LEFT JOIN "strategy_answers" a ON a."questionId" = q."id"
        WHERE q."id" = $1
        ORDER BY a."createdAt" DESC NULLS LAST
        LIMIT 1`,
      [questionId],
    );
    if (!q) return null;
    const words = [q.reading, q.freeText]
      .map((x: unknown) => (typeof x === 'string' ? x.trim() : ''))
      .filter((x: string) => x && x !== 'answer');
    return {
      status: q.status,
      answer: words.length ? [...new Set(words)].join(' · ') : null,
      answerId: q.answerId ?? null,
      at: q.closedAt ?? null,
    };
  }
}
