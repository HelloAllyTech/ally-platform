/**
 * MESH2: every builder-facing sentence ally-be writes for caps, alerts and the own key. Ids match
 * `docs/agents-v2/TEXTS-MESH2.md` (Stop 2). COPY: needs approval.
 */
export const WALLET_COPY = {
  /** W1: account month or quarter cap, 50 or 80%. */
  accountCapWarnSubject: (pct: number, period: string) =>
    `Your Ally account has used ${pct}% of its ${period} limit`,
  accountCapWarnBody: (
    pct: number,
    period: string,
    used: string,
    cap: string,
  ) =>
    `Your bots and your building have used ${pct}% of this ${period}'s limit (${used} of ${cap}). ` +
    `When it's reached, your bots give their out-of-credits notice, with crisis information, until the ${period} ends. ` +
    `You can change the limit in Credits → Account limits.`,
  /** W2: account cap reached. */
  accountCapFullSubject: (period: string) =>
    `Your Ally account has reached its ${period} limit`,
  accountCapFullBody: (period: string, cap: string) =>
    `Your account has used its ${period} limit of ${cap}. ` +
    `Your bots now give their out-of-credits notice, with crisis information, until the ${period} ends, and building and testing are paused. ` +
    `Raise the limit in Credits → Account limits to start again now.`,
  /** W3: a bot's monthly cap, 50 or 80%. */
  botCapWarnSubject: (name: string, pct: number) =>
    `"${name}" has used ${pct}% of this month's limit`,
  botCapWarnBody: (name: string, pct: number, used: string, cap: string) =>
    `"${name}" has used ${pct}% of its monthly limit (${used} of ${cap}). ` +
    `When it's reached, people who message it get a short notice with crisis information until next month. ` +
    `You can change it in the bot's Settings → AI and costs.`,
  /** W4: a bot's monthly cap reached. */
  botCapFullSubject: (name: string) =>
    `"${name}" has reached this month's limit`,
  botCapFullBody: (name: string, cap: string) =>
    `"${name}" has used its monthly limit of ${cap}. ` +
    `People who message it now get a short notice with crisis information instead of an answer, until next month. ` +
    `Raise the limit in its Settings → AI and costs to start again now.`,
  /** W5: the builder's own key was refused mid-conversation. */
  ownKeyFailedSubject: 'OpenRouter refused your key: your bots have stopped',
  ownKeyFailedBody: (last4: string) =>
    `OpenRouter refused your key ending …${last4}. Until it works again, your bots give their out-of-credits notice, with crisis information. ` +
    `Crisis checks still run, on Ally. Check the key in OpenRouter (credit left, not revoked), then use Test key in Credits → Your own OpenRouter key, ` +
    `or switch back to paying with Ally credits.`,
  /** Period words. */
  month: 'month',
  quarter: 'quarter',
} as const;

/**
 * MESH2: the builder's own-key screen's refusals (W6–W11). Ids match `TEXTS-MESH2.md`.
 * COPY: needs approval.
 */
export const OWN_KEY_COPY = {
  /** W6 */
  notAvailable:
    "Paying with your own OpenRouter key isn't available on your account yet.",
  /** W7 */
  testFirst: 'Save a key that passes Test key first, then you can pay with it.',
  /** W8 */
  removeWhilePaying:
    'Your bots are paying with this key. Switch back to Ally credits first, then remove it.',
  /** W9 */
  noKey: 'No key is saved yet. Paste your OpenRouter key and press Test key.',
  /** W10 */
  modelsNotAllowed: (models: string) =>
    `These models aren't on Ally's list, so your bots can't use them: ${models}.`,
  /** W11: OpenRouter's answer, added to the test's reason. */
  refusedPrefix: "OpenRouter didn't accept this key:",
} as const;

/**
 * MESH2 W14, W15: an owner-side run (building, the copilot, Try it, re-indexing) refused at the
 * account limit or on a failing own key. COPY: needs approval.
 */
export const OWNER_WALLET_MESSAGES: Partial<Record<string, string>> = {
  account_cap:
    'Your account has reached its spending limit for this period. Raise it in Credits → Account limits to carry on.',
  own_key_failing:
    'OpenRouter refused your own key, so this cannot run. Check the key in Credits → Your own OpenRouter key.',
};

/** MESH2 W16–W22: refusals on the bot's AI and costs card and the limits. COPY: needs approval. */
export const AI_SETTINGS_COPY = {
  /** W16 */
  choosePrivacy: 'Choose Strict, Standard or Open.',
  /** W17 */
  openWarning: 'Tick the warning to choose Open.',
  /** W18 */
  chooseMode: 'Choose Standard or Choose my own.',
  /** W19 */
  notChoosable: 'That part of the bot always uses the models Ally picks.',
  /** W20 */
  modelNotAllowed: "That model isn't on the list your bots may use.",
  /** W21 */
  capAboveZero: 'Set a limit above $0, or clear it.',
  /** W22 */
  capTooHigh: (max: string) => `Set a limit of at most ${max}.`,
  /** W23 */
  capTooLow: (min: string) =>
    `Set a limit of at least ${min}: a lower one would stop even one reply.`,
  /**
   * FX17 A4 (T17-5, TEXTS-FX17 A4, approved by Shehbaz 17 Dec): a limit at or below this period's spend.
   */
  limitBelowSpend: (
    subject: 'account' | 'bot',
    period: 'month' | 'quarter',
    spent: string,
    limit: string,
  ) =>
    `This ${period}'s spend is already ${spent}. With a ${limit} limit, ` +
    (subject === 'account' ? "this account's bots stop" : 'this bot stops') +
    ' answering now, except crisis replies.',
  /** MESH3-FX C (approved, TEXTS-MESH3 §7): models live on each part while the recipe is on. */
  modelsPerPart: "Each part's model is set in its own AI and cost block.",
} as const;

/** MESH2 S4 (approved): someone other than the creator changing a bot's AI and costs (copilot). */
export const AI_COSTS_CREATOR_ONLY = 'Only the creator can change these.';
