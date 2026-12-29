import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PackedSignal, SignalConnector } from '../signal-connectors';

/**
 * The watch list (12-30): what changed at the organisations and places the agent follows, and what
 * it found when it looked closer. Context, never evidence (`CONTEXT_SOURCES`): that someone else
 * built a thing doesn't show that Ally's users need it.
 */
@Injectable()
export class WatchListConnector implements SignalConnector {
  readonly source = 'watch_list' as const;

  constructor(private readonly db: DataSource) {}

  async read(since: Date, limit: number): Promise<PackedSignal[]> {
    const rows: {
      id: string;
      name: string;
      itemKind: string;
      kind: 'change' | 'dive';
      question: string | null;
      text: string;
      day: string | null;
      at: Date;
    }[] = await this.db.query(
      `SELECT f."id", i."name", i."kind" AS "itemKind", f."kind", f."question", f."text",
              to_char(f."day", 'YYYY-MM-DD') AS "day",
              COALESCE(f."day"::timestamptz, f."createdAt") AS "at"
         FROM "product_hub_watch_findings" f
         JOIN "product_hub_watch_items" i ON i."id" = f."itemId" AND i."removedAt" IS NULL
        WHERE f."status" = 'done' AND f."createdAt" >= $1
        ORDER BY f."big" DESC, 8 DESC, f."id"
        LIMIT $2`,
      [since, limit],
    );
    return rows.map((r) => ({
      source: this.source,
      sourceRef: `watch:${r.id}`,
      area: 'Outside Ally',
      observed:
        r.kind === 'change'
          ? `Outside Ally, ${r.name} (${r.itemKind}), ${r.day}: ${r.text}`
          : `Outside Ally, ${r.name} (${r.itemKind}), looked into "${r.question}": ${r.text}`,
      seenAt: new Date(r.at).toISOString(),
    }));
  }
}
