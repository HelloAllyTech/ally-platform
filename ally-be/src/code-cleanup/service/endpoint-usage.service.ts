import {
  BeforeApplicationShutdown,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';

const FLUSH_EVERY_MS = 60_000;

interface Tally {
  day: string;
  method: string;
  route: string;
  hits: number;
  refused: number;
}

/**
 * Counts calls per route in memory and adds them to `endpoint_usage_daily` once a minute, so a
 * request costs one map update and no query. Replicas add to the same rows. A failed write is
 * kept for the next minute and never reaches a request; a crash loses at most a minute of counts.
 */
@Injectable()
export class EndpointUsageService
  implements OnModuleInit, OnModuleDestroy, BeforeApplicationShutdown
{
  private readonly logger = LoggerService.getInstance(
    EndpointUsageService.name,
  );
  private tallies = new Map<string, Tally>();
  private timer?: NodeJS.Timeout;

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flush(), FLUSH_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.flush();
  }

  record(method: string, route: string, status: number): void {
    this.add({
      day: new Date().toISOString().slice(0, 10),
      method,
      route: route.slice(0, 300),
      hits: 1,
      refused: status >= 400 ? 1 : 0,
    });
  }

  async flush(): Promise<void> {
    if (!this.tallies.size) return;
    const batch = [...this.tallies.values()];
    this.tallies = new Map();
    try {
      // Sorted, so two replicas writing at once lock the rows in the same order.
      batch.sort((a, b) => (this.key(a) < this.key(b) ? -1 : 1));
      await this.dataSource.query(
        `INSERT INTO "endpoint_usage_daily" ("day", "method", "route", "hits", "refused")
         SELECT * FROM unnest($1::date[], $2::varchar[], $3::varchar[], $4::int[], $5::int[])
         ON CONFLICT ("day", "method", "route") DO UPDATE
           SET "hits" = "endpoint_usage_daily"."hits" + EXCLUDED."hits",
               "refused" = "endpoint_usage_daily"."refused" + EXCLUDED."refused"`,
        [
          batch.map((t) => t.day),
          batch.map((t) => t.method),
          batch.map((t) => t.route),
          batch.map((t) => t.hits),
          batch.map((t) => t.refused),
        ],
      );
    } catch (error) {
      batch.forEach((t) => this.add(t));
      this.logger.warn(
        `Endpoint usage was not saved, will retry: ${String(error)}`,
      );
    }
  }

  private key(t: Tally): string {
    return `${t.day} ${t.method} ${t.route}`;
  }

  private add(t: Tally): void {
    const existing = this.tallies.get(this.key(t));
    if (existing) {
      existing.hits += t.hits;
      existing.refused += t.refused;
    } else {
      this.tallies.set(this.key(t), { ...t });
    }
  }
}
