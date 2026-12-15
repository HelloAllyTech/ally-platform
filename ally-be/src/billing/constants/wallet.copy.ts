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
