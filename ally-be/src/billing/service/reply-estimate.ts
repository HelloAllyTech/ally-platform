import type { DataSource, EntityManager } from 'typeorm';
import { runEstimateMicros } from '../constants/credits.constants';
import { UsageKind } from '../enum/billing.enum';

/** FX20 G2: the reply hold's floor, how much above the recent average it holds, and the runs needed. */
export const REPLY_ESTIMATE = {
  floorMicros: 3_000,
  margin: 1.5,
  minRuns: 3,
} as const;

/** FX20 G2: the hold for one reply from the bot's recent average cost per run. */
export function replyEstimateFrom(avgMicros: number, runs: number): number {
  const ceiling = runEstimateMicros(UsageKind.CUSTOMER_REPLY);
  if (runs < REPLY_ESTIMATE.minRuns || !(avgMicros > 0)) return ceiling;
  return Math.min(
    ceiling,
    Math.max(
      REPLY_ESTIMATE.floorMicros,
      Math.ceil(avgMicros * REPLY_ESTIMATE.margin),
    ),
  );
}

/**
 * FX20 G2 (T20-9, M12-12): what to hold for one customer reply on this bot. The bot's real recent
 * cost per reply (its last 20 runs in 30 days, every event of each run: the agent, the crisis
 * check, memory and summary), charged as the caps charge it, with half again for a longer reply,
 * between a floor and the old flat estimate as a ceiling. Before, every reply held the flat $0.02,
 * so a $0.05 conversation limit refused at $0.024 spent. A new bot holds the ceiling. The limit
 * check and the card's "Paused" both read this, so they can't disagree.
 */
export async function replyEstimateMicros(
  db: DataSource | EntityManager,
  chatbotId: string | null | undefined,
): Promise<number> {
  if (!chatbotId) return runEstimateMicros(UsageKind.CUSTOMER_REPLY);
  const [row] = await db.query(
    `SELECT avg(run_cost)::float AS avg, count(*)::int AS runs FROM (
       SELECT sum(CASE WHEN funding = 'ally' THEN 0
                       WHEN "keySource" = 'own' THEN coalesce("costMicros", 0)
                       ELSE coalesce("chargedMicros", "costMicros", 0) END) AS run_cost
         FROM usage_events
        WHERE "chatbotId" = $1 AND "createdAt" > now() - interval '30 days'
          AND "runId" IN (SELECT "runId" FROM usage_events
                           WHERE "chatbotId" = $1 AND kind = 'customer_reply'
                             AND "createdAt" > now() - interval '30 days'
                           ORDER BY "createdAt" DESC LIMIT 20)
        GROUP BY "runId") runs`,
    [chatbotId],
  );
  return replyEstimateFrom(Number(row?.avg ?? 0), Number(row?.runs ?? 0));
}
