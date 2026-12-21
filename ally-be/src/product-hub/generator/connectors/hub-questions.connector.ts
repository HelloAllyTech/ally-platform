import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PackedSignal, SignalConnector } from '../signal-connectors';

/**
 * Questions Ally staff ask the Hub (piece 7): the first message of each Home answer chat since
 * `since`, newest first. A question that keeps coming back points to something missing. Only
 * Hub holders (Ally staff) can ask; test messages marked [TEST] are left out.
 */
@Injectable()
export class HubQuestionsConnector implements SignalConnector {
  readonly source = 'hub_questions' as const;

  constructor(private readonly db: DataSource) {}

  async read(since: Date, limit: number): Promise<PackedSignal[]> {
    const rows: {
      id: string;
      words: string;
      askerUserId: number;
      at: Date;
    }[] = await this.db.query(
      `SELECT r."id", r."words", r."askerUserId", r."createdAt" AS "at"
         FROM "product_hub_agent_runs" r
        WHERE r."mode" = 'answer'
          AND r."createdAt" >= $1
          AND r."words" NOT ILIKE '%[TEST]%'
        ORDER BY r."createdAt" DESC
        LIMIT $2`,
      [since, limit],
    );
    return rows.map((r) => ({
      source: this.source,
      sourceRef: `hub_question:${r.id}`,
      observed: `Staff asked the Hub: ${r.words}`,
      quote: r.words,
      authorUserId: r.askerUserId,
      seenAt: new Date(r.at).toISOString(),
    }));
  }
}
