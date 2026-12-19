import type { CreditBlockReason } from '../service/ledger.service';

/**
 * FX17 F4 (M12-18, CL-12): why an owner's work was refused before any model call, one name per
 * thing the owner can do about it. The Copilot, Try it and the owner gate all take their words from
 * `whyBlocked` and `WHY_BLOCKED_TEXT`, so a limit is never called "out of credits" again.
 *
 *   balance             the free balance (or the bot's budget) is used up: Ally adds credits.
 *   account_limit       the account's monthly or quarterly limit: raise it in Credits.
 *   bot_limit           this bot's monthly limit: raise it in the bot's AI and costs.
 *   conversation_limit  one conversation's limit: a new conversation starts from zero.
 *   own_key_failing     OpenRouter refused the account's own key.
 *   feed_off, no_payer, ledger_unavailable: as `CreditPauseKind` (nothing the owner did).
 *
 * Customers never see these: a blocked customer turn always gets the fixed notification with its
 * crisis information, whatever the reason.
 */
export type WhyBlocked =
  | 'balance'
  | 'account_limit'
  | 'bot_limit'
  | 'conversation_limit'
  | 'own_key_failing'
  | 'feed_off'
  | 'no_payer'
  | 'ledger_unavailable';

export function whyBlocked(
  reason: CreditBlockReason | string | null | undefined,
): WhyBlocked {
  switch (reason) {
    // Already one of ours (the gate's `why`).
    case 'balance':
    case 'account_limit':
    case 'bot_limit':
    case 'conversation_limit':
      return reason;
    case 'account_cap':
      return 'account_limit';
    case 'bot_cap':
      return 'bot_limit';
    case 'conversation_cap':
      return 'conversation_limit';
    case 'own_key_failing':
    case 'feed_off':
    case 'no_payer':
    case 'ledger_unavailable':
      return reason;
    default:
      return 'balance';
  }
}

/** Whether more credits are what it needs (the screens offer "Add credits" only then). */
export const needsCredits = (why: WhyBlocked): boolean => why === 'balance';

/**
 * The owner's words for each reason, where the work is the owner's own (the Copilot, a site
 * reading, a checkup). Try it says "the test chatbot cannot answer" in the same places
 * (`OWNER_CREDITS_TEXTS`).
 */
// COPY: approved by Shehbaz 17 Dec (TEXTS-FX17 F7–F8 new; the rest unchanged from FX2 M19 and MESH2 W12–W13)
export const WHY_BLOCKED_TEXT: Record<WhyBlocked, string> = {
  balance:
    'Your free balance is too low for this. Contact Ally to add credits.',
  account_limit:
    'Your account has reached its spending limit for this period. Raise it in Credits → Account limits to carry on.',
  bot_limit:
    "This bot has reached its monthly limit. Raise it in the bot's AI and costs to carry on.",
  conversation_limit:
    'This conversation has reached its limit. Start a new conversation to carry on.',
  own_key_failing:
    'OpenRouter refused your own key, so this cannot run. Check the key in Credits → Your own OpenRouter key.',
  feed_off:
    'Usage tracking is temporarily unavailable, so this cannot run right now. Try again in a few minutes.',
  no_payer:
    'This good bot has no billing account yet, so this cannot run. Ally will set one up.',
  ledger_unavailable:
    'Credits could not be checked just now. Try again in a few minutes.',
};
