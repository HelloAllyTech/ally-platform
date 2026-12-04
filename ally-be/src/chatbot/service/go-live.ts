import type { LedgerService } from '../../billing/service/ledger.service';
import type { PlanService } from '../../billing/service/plan.service';
import type { GoLiveGateService } from '../safety/go-live-gate.service';

/** What going live needs; each is optional so the specs that build a service without it still run. */
export interface GoLiveParts {
  gate?: GoLiveGateService | null;
  plans?: PlanService | null;
  ledger?: LedgerService | null;
  logger?: { warn: (message: string) => void };
}

/**
 * FX2 R4: one go-live for every path that makes an assistant live: publishing a setup, setting its
 * status to live, and turning its page on. Before anything is written: the go-live gate (Stage 4)
 * and the plan's publish limit (CR1). Call `afterGoLive` once the assistant is live.
 */
export async function assertMayGoLive(
  parts: GoLiveParts,
  chatbotId: string,
  gateInput: { purpose?: string | null; languages?: string[] | null } = {},
): Promise<void> {
  await parts.gate?.assertCanGoLive(chatbotId, gateInput);
  await parts.plans?.assertCanPublish(chatbotId);
}

/**
 * FX2 R4: what a live assistant needs: its included seats (owners, then editors, then invited
 * people) and, with credits on, its starting budget (without one it answers nobody). Neither
 * failure undoes going live; both are logged.
 */
export async function afterGoLive(
  parts: GoLiveParts,
  chatbotId: string,
  actor: number | null,
): Promise<{ setAsideUsd: number; added: boolean } | null> {
  const warn = (what: string, error: unknown) =>
    parts.logger?.warn(
      `${what} for chatbot ${chatbotId}: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
  await parts.plans
    ?.ensureIncludedSeats(chatbotId, undefined, actor)
    .catch((error: unknown) => warn('Included seats not created', error));
  return (
    (await parts.ledger
      ?.ensureStartingBudget(chatbotId, actor)
      .catch((error: unknown) => {
        warn('Starting budget not set', error);
        return null;
      })) ?? null
  );
}
