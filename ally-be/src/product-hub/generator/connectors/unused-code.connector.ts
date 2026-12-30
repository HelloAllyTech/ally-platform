import { Injectable } from '@nestjs/common';
import {
  DEAD_CODE_SIGNAL_FRESH_DAYS,
  DEAD_CODE_SIGNAL_SOURCE,
} from 'src/pm-agent/constants/pm-agent.constants';
import { DataSource } from 'typeorm';
import { PackedSignal, SignalConnector } from '../signal-connectors';

/** A part of the code is sent only with this many unused items. */
const MIN_ITEMS = 10;

/**
 * Unused code (12-30, from the PM Agent's code lane): the weekly report's biggest parts, one signal
 * each. Only parts nobody has decided on (`new`), seen in the last report; cleaned-up code drops
 * out by itself.
 */
@Injectable()
export class UnusedCodeConnector implements SignalConnector {
  readonly source = 'unused_code' as const;

  constructor(private readonly db: DataSource) {}

  async read(
    _since: Date,
    limit: number,
    now = new Date(),
  ): Promise<PackedSignal[]> {
    const rows: { id: string; key: string; count: number; at: Date }[] =
      await this.db.query(
        `SELECT s."id", s."key", (s."metrics"->>'count')::int AS "count", s."lastSeenAt" AS "at"
           FROM "pm_agent_signals" s
          WHERE s."source" = $1 AND s."status" = 'new' AND s."lastSeenAt" >= $2
            AND (s."metrics"->>'count')::int >= $3
          ORDER BY 3 DESC, s."key"
          LIMIT $4`,
        [
          DEAD_CODE_SIGNAL_SOURCE,
          new Date(now.getTime() - DEAD_CODE_SIGNAL_FRESH_DAYS * 86_400_000),
          MIN_ITEMS,
          limit,
        ],
      );
    return rows.map((r) => ({
      source: this.source,
      sourceRef: `unused_code:${r.id}`,
      area: 'Code',
      observed: `Unused code: ${r.count} unused items in ${r.key}, in the weekly report`,
      count: r.count,
      seenAt: new Date(r.at).toISOString(),
    }));
  }
}
