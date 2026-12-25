import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PackedSignal, SignalConnector } from '../signal-connectors';

/**
 * Answers to draft questions, and interviews (piece 7): Ally staff's own words about a problem,
 * given since `since`, newest first. A generated draft's answered question, and a Hub interview
 * question its idea's owner or a passed-to person answered. Each answer counts once per person.
 */
@Injectable()
export class DraftAnswersConnector implements SignalConnector {
  readonly source = 'draft_answers' as const;

  constructor(private readonly db: DataSource) {}

  async read(since: Date, limit: number): Promise<PackedSignal[]> {
    const drafts: {
      draftId: string;
      questionId: string;
      title: string;
      question: string;
      answer: string;
      userId: number | null;
      at: string;
    }[] = await this.db.query(
      `SELECT d."id" AS "draftId", q->>'id' AS "questionId", d."title",
              q->>'text' AS "question", q->'answer'->>'text' AS "answer",
              (q->'answer'->>'userId')::int AS "userId", q->'answer'->>'at' AS "at"
         FROM "product_hub_generated_drafts" d,
              jsonb_array_elements(d."questions") q
        WHERE q->>'status' = 'answered'
          -- 12-25: an answer about an idea not written up yet belongs to that idea.
          AND d."state" NOT IN ('waiting', 'candidate', 'lapsed', 'dropped')
          AND COALESCE(q->'answer'->>'text', '') <> ''
          AND (q->'answer'->>'at')::timestamptz >= $1
        ORDER BY (q->'answer'->>'at')::timestamptz DESC
        LIMIT $2`,
      [since, limit],
    );
    const interviews: {
      id: string;
      question: string;
      answer: string;
      userId: number | null;
      at: Date;
    }[] = await this.db.query(
      `SELECT q."id", q."text" AS "question", q."answer",
              q."answeredByUserId" AS "userId", q."answeredAt" AS "at"
         FROM "product_hub_interview_questions" q
        WHERE q."status" = 'answered'
          AND COALESCE(q."answer", '') <> ''
          AND q."answeredAt" >= $1
        ORDER BY q."answeredAt" DESC
        LIMIT $2`,
      [since, limit],
    );
    const out: PackedSignal[] = [
      ...drafts.map((d) => ({
        source: this.source,
        sourceRef: `draft_answer:${d.draftId}:${d.questionId}`,
        observed: `Answer to a question on the draft "${d.title}": ${d.question} → ${d.answer}`,
        quote: d.answer,
        authorUserId: d.userId,
        seenAt: new Date(d.at).toISOString(),
      })),
      ...interviews.map((q) => ({
        source: this.source,
        sourceRef: `draft_answer:interview:${q.id}`,
        observed: `Interview answer: ${q.question} → ${q.answer}`,
        quote: q.answer,
        authorUserId: q.userId,
        seenAt: new Date(q.at).toISOString(),
      })),
    ];
    return out.sort((a, b) => b.seenAt.localeCompare(a.seenAt)).slice(0, limit);
  }
}
