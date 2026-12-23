import type { CopilotCoreDeps } from '../gateway/copilot-deps';
import type { CopilotRunClaims } from '../gateway/copilot-run-token.service';
import type { ScopedBot } from './cross-bot-scope';
import { pickBots } from './my-bots-tool';
import { openLink } from './open-links';

/** One thing the Copilot did on a bot: a change (with its Undo, where there is one) or an analysis. */
export type ActionLogEntry =
  | {
      kind: 'change';
      bot: string;
      at: string;
      by: string;
      summary: string;
      state: string;
      undone: boolean;
      /** Undo is on the change's own row in that bot's History (the newest change to a part). */
      can_undo: boolean;
      open: string;
    }
  | {
      kind: 'analysis';
      bot: string;
      at: string;
      by: string;
      /** The bots it read, the datasets, their rows and what it gave: the receipt, without code. */
      read_bots: string[];
      datasets: { name: string; rows: number }[];
      gave: { numbers: string[]; tables: string[]; charts: string[] };
      ok: boolean;
      run: string;
      code_sha256: string;
      open: string;
    };

/** How many entries one look gives, newest first. */
export const ACTION_LOG_LIMIT = 30;

/** AF3-M: where the action log reads from (the History's own reads, and the threads' receipts). */
export interface CopilotActionLogDeps {
  actionLog(
    userId: number,
    bots: ScopedBot[],
    limit: number,
  ): Promise<ActionLogEntry[]>;
}

/**
 * AF3-M `action_log`: every change the Copilot made, and every analysis it ran, across the scope's
 * bots (one organisation), newest first, each with an Open link to that bot's History, where its
 * Undo is. Counts and words only: never a conversation's text.
 */
export async function actionLogTool(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
): Promise<Record<string, unknown>> {
  await deps.access.assertMember(claims.chatbotId, claims.userId);
  const across = deps.across;
  if (!across?.actionLog)
    return { ok: false, refused: 'across_off', code: 'off' };
  const scope = await across.scope(claims.userId, claims.chatbotId);
  const { bots, notFound } = pickBots(scope, args.bots);
  const entries = bots.length
    ? await across.actionLog(claims.userId, bots, ACTION_LOG_LIMIT)
    : [];
  return {
    ok: true,
    total: entries.length,
    ...(notFound ? { not_found: notFound } : {}),
    entries,
    bots: bots.map((b) => ({ bot: b.name, open: openLink(b.id, 'history') })),
    where: 'History',
  };
}
