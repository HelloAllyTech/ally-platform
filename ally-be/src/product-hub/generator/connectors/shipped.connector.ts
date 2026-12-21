import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PackedSignal, SignalConnector } from '../signal-connectors';

/**
 * What shipped (piece 7): product updates that went live and Builder pull requests released to
 * production since `since`, newest first. Closes the slow loop and stops drafts for what was just
 * released. Titles and summaries only, written for Ally's own changelog.
 */
@Injectable()
export class ShippedConnector implements SignalConnector {
  readonly source = 'shipped' as const;

  constructor(private readonly db: DataSource) {}

  async read(since: Date, limit: number): Promise<PackedSignal[]> {
    const updates: {
      id: string;
      title: string;
      summary: string;
      area: string | null;
      at: Date;
    }[] = await this.db.query(
      `SELECT u."id", u."title", u."summary", u."area", u."live_at" AS "at"
         FROM "product_updates" u
        WHERE u."live_at" >= $1 AND u."hidden" = false AND u."deletedAt" IS NULL
        ORDER BY u."live_at" DESC
        LIMIT $2`,
      [since, limit],
    );
    const prs: {
      id: string;
      title: string | null;
      repo: string;
      prNumber: number;
      at: Date;
    }[] = await this.db.query(
      `SELECT p."id", COALESCE(p."title", s."title") AS "title", p."repo", p."prNumber",
              p."releasedAt" AS "at"
         FROM "builder_pull_requests" p
         LEFT JOIN "builder_sessions" s ON s."id" = p."sessionId"
        WHERE p."merged" = true AND p."releasedAt" >= $1
        ORDER BY p."releasedAt" DESC
        LIMIT $2`,
      [since, limit],
    );
    const out: PackedSignal[] = [
      ...updates.map((u) => ({
        source: this.source,
        sourceRef: `shipped:update:${u.id}`,
        observed: `Shipped: ${u.title}. ${u.summary}`,
        quote: u.title,
        area: u.area,
        seenAt: new Date(u.at).toISOString(),
      })),
      ...prs
        .filter((p) => p.title)
        .map((p) => ({
          source: this.source,
          sourceRef: `shipped:builder_pr:${p.id}`,
          observed: `Shipped by Builder: ${p.title} (${p.repo} #${p.prNumber})`,
          quote: p.title,
          seenAt: new Date(p.at).toISOString(),
        })),
    ];
    return out.sort((a, b) => b.seenAt.localeCompare(a.seenAt)).slice(0, limit);
  }
}
