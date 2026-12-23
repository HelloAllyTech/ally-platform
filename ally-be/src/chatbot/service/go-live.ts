import type { LedgerService } from '../../billing/service/ledger.service';
import type { GoLiveGateService } from '../safety/go-live-gate.service';

/** What going live needs; each is optional so the specs that build a service without it still run. */
export interface GoLiveParts {
  gate?: GoLiveGateService | null;
  ledger?: LedgerService | null;
  logger?: { warn: (message: string) => void };
}

/**
 * FX2 R4: one go-live for every path that makes an assistant live: publishing a setup, setting its
 * status to live, and turning its page on. Before anything is written: the go-live gate (Stage 4).
 * CR4: no publish limit (credits are the only limit). Call `afterGoLive` once the assistant is live.
 */
export async function assertMayGoLive(
  parts: GoLiveParts,
  chatbotId: string,
  gateInput: {
    purpose?: string | null;
    /** FX21 TA-14: the purpose note it will write. */
    purposeNote?: string | null;
    languages?: string[] | null;
    /** MD1: the page access publishing is about to write (a care-team assistant's G2). */
    pageAccess?: string | null;
  } = {},
): Promise<void> {
  await parts.gate?.assertCanGoLive(chatbotId, gateInput);
}

/**
 * FX2 R4: what a live assistant needs: with credits on, its starting budget (without one it
 * answers nobody). CR4: no seats. A failure doesn't undo going live; it is logged.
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
  return (
    (await parts.ledger
      ?.ensureStartingBudget(chatbotId, actor)
      .catch((error: unknown) => {
        warn('Starting budget not set', error);
        return null;
      })) ?? null
  );
}
