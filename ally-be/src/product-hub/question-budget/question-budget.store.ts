import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { questionKey, type OpenQuestion } from './question-budget.rules';

export interface BudgetSettings {
  /** Who decides opportunities: the people the limit is for. */
  ownerIds: number[];
  hubAgent: unknown;
}

export const QUESTION_BUDGET_STORE = Symbol('QUESTION_BUDGET_STORE');

export interface QuestionBudgetStorePort {
  settings(): Promise<BudgetSettings>;
  /**
   * Fills the person's day from `best` (best first) up to `limit`, and returns every question put
   * in front of them that day. Two reads at once can never pass the limit between them.
   */
  fill(
    userId: number,
    day: string,
    best: readonly OpenQuestion[],
    limit: number,
  ): Promise<Set<string>>;
  /** Puts one in the day whatever the limit: they asked for it back themselves. */
  keep(userId: number, day: string, question: OpenQuestion): Promise<void>;
}

/** Advisory lock space for one person's day (`pg_advisory_xact_lock(space, userId)`). */
const LOCK_SPACE = 1996751;

@Injectable()
export class QuestionBudgetStore implements QuestionBudgetStorePort {
  constructor(private readonly db: DataSource) {}

  async settings(): Promise<BudgetSettings> {
    const [row] = await this.db.query(
      `SELECT "decisionOwnerUserIds", "productOwnerUserId", "hubAgent"
         FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const list = ((row?.decisionOwnerUserIds as number[] | null) ?? []).map(
      Number,
    );
    return {
      ownerIds:
        list.length || !row?.productOwnerUserId
          ? list
          : [Number(row.productOwnerUserId)],
      hubAgent: row?.hubAgent ?? {},
    };
  }

  async fill(
    userId: number,
    day: string,
    best: readonly OpenQuestion[],
    limit: number,
  ): Promise<Set<string>> {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1, $2)', [
        LOCK_SPACE,
        userId,
      ]);
      const rows: { kind: OpenQuestion['kind']; questionId: string }[] =
        await m.query(
          `SELECT "kind", "questionId" FROM "product_hub_asked_questions"
            WHERE "userId" = $1 AND "day" = $2::date`,
          [userId, day],
        );
      const asked = new Set(
        rows.map((r) => questionKey({ kind: r.kind, id: r.questionId })),
      );
      const next = best
        .filter((q) => !asked.has(questionKey(q)))
        .slice(0, Math.max(0, limit - asked.size));
      if (next.length)
        await m.query(
          `INSERT INTO "product_hub_asked_questions" ("userId", "day", "kind", "questionId")
           SELECT $1, $2::date, x."kind", x."id"
             FROM unnest($3::text[], $4::text[]) AS x("kind", "id")
           ON CONFLICT DO NOTHING`,
          [userId, day, next.map((q) => q.kind), next.map((q) => q.id)],
        );
      next.forEach((q) => asked.add(questionKey(q)));
      return asked;
    });
  }

  async keep(userId: number, day: string, q: OpenQuestion): Promise<void> {
    await this.db.query(
      `INSERT INTO "product_hub_asked_questions" ("userId", "day", "kind", "questionId")
       VALUES ($1, $2::date, $3, $4) ON CONFLICT DO NOTHING`,
      [userId, day, q.kind, q.id],
    );
  }
}
