import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PackedSignal, SignalConnector } from '../signal-connectors';

/**
 * Open Strategy questions (piece 7): where the company is unsure. A theme that would settle one
 * ranks higher, so every question still open is a signal, whatever its age (it is current state,
 * not news): the highest-scored first, then the newest.
 */
@Injectable()
export class StrategyQuestionsConnector implements SignalConnector {
  readonly source = 'strategy_questions' as const;

  constructor(private readonly db: DataSource) {}

  async read(_since: Date, limit: number): Promise<PackedSignal[]> {
    const rows: {
      id: string;
      text: string;
      why: string | null;
      topic: string | null;
      at: Date;
    }[] = await this.db.query(
      `SELECT q."id", q."text", q."why", q."topic",
              COALESCE(q."liveAt", q."createdAt") AS "at"
         FROM "strategy_questions" q
        WHERE q."status" IN ('bench', 'live')
        ORDER BY q."score" DESC NULLS LAST, q."createdAt" DESC
        LIMIT $1`,
      [limit],
    );
    return rows.map((q) => ({
      source: this.source,
      sourceRef: `strategy_question:${q.id}`,
      observed: `Open Strategy question: ${q.text}${q.why ? ` (why it matters: ${q.why})` : ''}`,
      quote: q.text,
      area: q.topic,
      seenAt: new Date(q.at).toISOString(),
    }));
  }
}
