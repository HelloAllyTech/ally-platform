import type { PrivacyLevel, UsageGroup } from "@api";

/**
 * MESH2: the wording of the bot's "AI and costs" card and the Credits page's limits, usage and
 * own-key cards. Ids (G, S, P) match `docs/agents-v2/TEXTS-MESH2.md`, approved 15 Dec 2026.
 */

/** G1–G8: what each kind of spend is called. */
export const USAGE_GROUP_LABELS: Record<UsageGroup, string> = {
  answering: "Answering",
  safety: "Safety checks",
  translation: "Translation",
  building: "Building and copilot",
  knowledge: "Reading your knowledge",
  testing: "Testing",
  whatsapp: "WhatsApp message fees",
  voice_and_search: "Voice and search",
};

export const AI_COSTS_COPY = {
  title: "AI and costs", // S1
  intro: "What this bot spends on AI this month, and how much it may spend.", // S2
  thisMonth: "This month: {amount}", // S3, first half
  perReply: " · about {perReply} a reply", // S3, second half
  // TEXTS-FX20 G3.1: draft, waiting for approval.
  limitCounts: "Conversations with people: {amount}. Only these count towards the monthly limit.",
  creatorOnly: "Only the creator can change these.", // S4
  monthLabel: "Monthly limit for this bot", // S5
  monthHelp:
    "Optional. When it's reached, people get a short notice with crisis information until next month. Leave empty for no limit.", // S6
  conversationLabel: "Limit per conversation", // S7
  conversationHelp:
    "Optional. Most conversations cost under {hint}. When one reaches its limit, the person gets a short notice with crisis information.", // S8 ({hint} is a placeholder figure until production's numbers arrive)
  privacyLabel: "Privacy", // S9
  privacy: {
    strict: "Strict: only models that don't keep or train on what people say.", // S10
    standard: "Standard: models with standard data terms.", // S11
    open: "Open: any model on Ally's list, including ones that may keep what people say.", // S12
  } as Record<PrivacyLevel, string>,
  packDefault: "Mental health bots start at Strict.", // S13
  openWarning: "I understand some models may keep or learn from what people tell this bot.", // S14
  modelsLabel: "Models", // S15
  modelsStandard: "Standard: Ally picks the models.", // S16
  modelsOwn: "Choose my own", // S17
  modelsOwnHelp: "Safety checks always use the models Ally picks.", // S18
  modelsPerPart: "Each part's model is set in its own AI and cost block.", // MESH3-FX ai.modelsPerPart
  pausedAtLimit: "Paused: this month's limit is reached.", // S19
  pausedKeyFailing: "Paused: OpenRouter refused your key.", // S20
};

export const ACCOUNT_LIMITS_COPY = {
  title: "Account limits", // S21
  intro:
    "A ceiling on everything your account spends: your bots, building and testing. Separate from each bot's budget.", // S22
  month: "Monthly limit", // S23
  quarter: "Quarterly limit", // S24
  help: "Optional. We email you at 50% and 80%. When a limit is reached, your bots give their out-of-credits notice, with crisis information, until the period ends.", // S25
  progress: "{used} of {cap} this {period}", // S26
  periods: { month: "month", quarter: "quarter" },
};

export const USAGE_COPY = {
  title: "Usage", // S27
  biggest: "Most of this month went to {bot}: {group}, {amount}.", // S28
  empty: "Nothing used yet this month.", // S29
  ownKey: "Paid with your own key: {amount} (not taken from credits).", // S30
};

export const OWN_KEY_CARD_COPY = {
  title: "Your own OpenRouter key", // S31
  intro:
    "Pay for your bots' model calls with your own OpenRouter account. Crisis and safety checks, voice notes, search and WhatsApp fees still come from your Ally credits.", // S32
  field: "OpenRouter key", // S33
  saved: "Key ending …{last4}, saved {date}. We never show it again.", // S34
  test: "Test key", // S35
  save: "Save", // S35
  remove: "Remove key", // S35
  passed: "This key works.", // S36
  payWith: "Pay with:", // S37
  payAlly: "Ally credits", // S37
  payOwn: "My OpenRouter key", // S37
  confirm:
    "Your bots will use your OpenRouter key for model calls from now on. If OpenRouter refuses it, your bots give their out-of-credits notice until you fix it or switch back. Continue?", // S38
  failing: "OpenRouter refused this key on {date}. Your bots are paused until it works again.", // S39
  models: "Models your bots may use (optional)", // S40
};
