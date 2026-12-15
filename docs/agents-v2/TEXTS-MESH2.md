# MESH2 texts: every new or changed fixed text

Stop 2 of `chunk-mesh2.md`. Each row gives an id, where the text shows, who sees it, and the text. Section 1 is already in code (marked `COPY: needs approval`); sections 2–4 are drafts for the screens, which are built only after this is approved.

**Approved (Shehbaz, 15 Dec 2026) as written.** The conversation hint (S8) stays a placeholder until the production figures arrive.

Words follow FX2 §6 and CR4: good bot, credits, budget, creator and owner. Two words are new:

- **Limit:** a spending cap a builder sets: on the account (per month or per quarter), on a bot (per month), or on one conversation. A limit is separate from the budget pot, which stays exactly as CR4 left it.
- **Own key:** the builder's OpenRouter key. It pays for model calls only. Crisis and safety checks, voice notes, search and WhatsApp fees are always on Ally.

Money is shown in dollars, as Credits shows today. Amounts are written by one formatter so ₹ can be added later. Only people CR4 lets see money see any amount here.

**Nothing in this file changes a crisis reply or when it is sent (Stop 3).** At every limit and on a refused key, people chatting get the existing T41 notice with the pack's crisis lines, and the crisis check still runs first, on Ally's key.

## 1. Already in code

### 1a. Emails to the creator (`wallet.copy.ts`, sent by `CapAlertService`)

Sent once per limit, per period, per threshold. `{used}`, `{cap}` are dollar amounts; `{period}` is "month" or "quarter".

| Id | When | Subject | Body |
|---|---|---|---|
| W1 | Account limit at 50% or 80% | Your Ally account has used {pct}% of its {period} limit | Your bots and your building have used {pct}% of this {period}'s limit ({used} of {cap}). When it's reached, your bots give their out-of-credits notice, with crisis information, until the {period} ends. You can change the limit in Credits → Account limits. |
| W2 | Account limit reached | Your Ally account has reached its {period} limit | Your account has used its {period} limit of {cap}. Your bots now give their out-of-credits notice, with crisis information, until the {period} ends, and building and testing are paused. Raise the limit in Credits → Account limits to start again now. |
| W3 | A bot's monthly limit at 50% or 80% | "{name}" has used {pct}% of this month's limit | "{name}" has used {pct}% of its monthly limit ({used} of {cap}). When it's reached, people who message it get a short notice with crisis information until next month. You can change it in the bot's Settings → AI and costs. |
| W4 | A bot's monthly limit reached | "{name}" has reached this month's limit | "{name}" has used its monthly limit of {cap}. People who message it now get a short notice with crisis information instead of an answer, until next month. Raise the limit in its Settings → AI and costs to start again now. |
| W5 | OpenRouter refused the own key (401, 402, 403) mid-conversation | OpenRouter refused your key: your bots have stopped | OpenRouter refused your key ending …{last4}. Until it works again, your bots give their out-of-credits notice, with crisis information. Crisis checks still run, on Ally. Check the key in OpenRouter (credit left, not revoked), then use Test key in Credits → Your own OpenRouter key, or switch back to paying with Ally credits. |

### 1b. Own-key card refusals (`OWN_KEY_COPY`, `model-router-key.service.ts`)

| Id | When | Text |
|---|---|---|
| W6 | The own key is off for this account (router switch off) | Paying with your own OpenRouter key isn't available on your account yet. |
| W7 | "Pay with my key" before a key has passed Test key | Save a key that passes Test key first, then you can pay with it. |
| W8 | Remove key while paying with it | Your bots are paying with this key. Switch back to Ally credits first, then remove it. |
| W9 | Test key with nothing saved or pasted | No key is saved yet. Paste your OpenRouter key and press Test key. |
| W10 | The builder's model list names models not on Ally's list | These models aren't on Ally's list, so your bots can't use them: {models}. |
| W11 | Prefix to OpenRouter's reason when a test fails | OpenRouter didn't accept this key: {reason} |
| W11a | Test: OpenRouter answers 402 | This key has no credit left on OpenRouter. |
| W11b | Test: the key's limit left is 0 | This key has reached its spending limit on OpenRouter. |

### 1c. Owner-side refusals

| Id | Where | When | Text |
|---|---|---|---|
| W12 | Try it pane (`blocked-notice.ts`) | Account limit reached | Your account has reached its spending limit for this period. Raise it in Credits → Account limits to keep testing. |
| W13 | Try it pane | Own key refused | OpenRouter refused your own key, so the test chatbot cannot answer. Check the key in Credits → Your own OpenRouter key. |
| W14 | Building, copilot, re-indexing (`OWNER_WALLET_MESSAGES`) | Account limit reached | Your account has reached its spending limit for this period. Raise it in Credits → Account limits to carry on. |
| W15 | Same | Own key refused | OpenRouter refused your own key, so this cannot run. Check the key in Credits → Your own OpenRouter key. |

### 1d. AI and costs card, and limits: refusals (`AI_SETTINGS_COPY`)

| Id | When | Text |
|---|---|---|
| W16 | Privacy value not one of the three | Choose Strict, Standard or Open. |
| W17 | Open chosen without ticking the warning | Tick the warning to choose Open. |
| W18 | Model choice mode not one of the two | Choose Standard or Choose my own. |
| W19 | A model picked for a part the builder can't choose (crisis, safety) | That part of the bot always uses the models Ally picks. |
| W20 | Model not on the allowed list | That model isn't on the list your bots may use. |
| W21 | Limit of $0 or less | Set a limit above $0, or clear it. |
| W22 | Limit above $100,000 | Set a limit of at most {max}. |
| W23 | Limit below $0.05 (one reply reserves $0.02) | Set a limit of at least {min}: a lower one would stop even one reply. |

## 2. Usage groups (Credits → Usage, and the bot's AI and costs card)

| Id | Group | Label |
|---|---|---|
| G1 | answering | Answering |
| G2 | safety | Safety checks |
| G3 | translation | Translation |
| G4 | building | Building and copilot |
| G5 | knowledge | Reading your knowledge |
| G6 | testing | Testing |
| G7 | whatsapp | WhatsApp message fees |
| G8 | voice_and_search | Voice and search |

## 3. Screen drafts

### 3a. Bot Settings → "AI and costs" card (under Budget and limits; creator edits, other owners see statuses only)

| Id | Element | Text |
|---|---|---|
| S1 | Card title | AI and costs |
| S2 | Card line | What this bot spends on AI this month, and how much it may spend. |
| S3 | This month | This month: {amount} · about {perReply} a reply |
| S4 | Owner (non-creator) status | Only the creator can change these. |
| S5 | Monthly limit label | Monthly limit for this bot |
| S6 | Monthly limit help | Optional. When it's reached, people get a short notice with crisis information until next month. Leave empty for no limit. |
| S7 | Conversation limit label | Limit per conversation |
| S8 | Conversation limit help **(placeholder, flagged)** | Optional. Most conversations cost under {hint}. When one reaches its limit, the person gets a short notice with crisis information. |
| S9 | Privacy label | Privacy |
| S10 | Strict | Strict: only models that don't keep or train on what people say. |
| S11 | Standard | Standard: models with standard data terms. |
| S12 | Open | Open: any model on Ally's list, including ones that may keep what people say. |
| S13 | Pack default line | Mental health bots start at Strict. |
| S14 | Open warning (checkbox) | I understand some models may keep or learn from what people tell this bot. |
| S15 | Models label | Models |
| S16 | Standard option | Standard: Ally picks the models. |
| S17 | Choose my own option | Choose my own |
| S18 | Choose my own help | Safety checks always use the models Ally picks. |
| S19 | Status at limit | Paused: this month's limit is reached. |
| S20 | Status on failing key | Paused: OpenRouter refused your key. |

**{hint}** is the conversation ceiling hint: **$0.50, a placeholder** (`CONVERSATION_CAP_HINT_USD`) until `mesh2/prod-readonly.sql` returns production's real figures. I'll replace it with the 95th percentile from that result.

### 3b. Credits → "Account limits" card (payers only)

| Id | Element | Text |
|---|---|---|
| S21 | Card title | Account limits |
| S22 | Card line | A ceiling on everything your account spends: your bots, building and testing. Separate from each bot's budget. |
| S23 | Monthly label | Monthly limit |
| S24 | Quarterly label | Quarterly limit |
| S25 | Help | Optional. We email you at 50% and 80%. When a limit is reached, your bots give their out-of-credits notice, with crisis information, until the period ends. |
| S26 | Progress | {used} of {cap} this {period} |

### 3c. Credits → "Usage" card

| Id | Element | Text |
|---|---|---|
| S27 | Card title | Usage |
| S28 | Summary | Most of this month went to {bot}: {group}, {amount}. |
| S29 | Empty | Nothing used yet this month. |
| S30 | Own-key note | Paid with your own key: {amount} (not taken from credits). |

### 3d. Credits → "Your own OpenRouter key" card (payers only; hidden while MODEL_ROUTER_ENABLED is off)

| Id | Element | Text |
|---|---|---|
| S31 | Card title | Your own OpenRouter key |
| S32 | Card line | Pay for your bots' model calls with your own OpenRouter account. Crisis and safety checks, voice notes, search and WhatsApp fees still come from your Ally credits. |
| S33 | Field label | OpenRouter key |
| S34 | Saved state | Key ending …{last4}, saved {date}. We never show it again. |
| S35 | Buttons | Test key · Save · Remove key |
| S36 | Test passed | This key works. |
| S37 | Pay with | Pay with: Ally credits · My OpenRouter key |
| S38 | Pay-with confirm | Your bots will use your OpenRouter key for model calls from now on. If OpenRouter refuses it, your bots give their out-of-credits notice until you fix it or switch back. Continue? |
| S39 | Failing status | OpenRouter refused this key on {date}. Your bots are paused until it works again. |
| S40 | Models label | Models your bots may use (optional) |

## 4. Copilot fields (the copilot can describe, never change a limit without approval of that exact change)

| Id | Field | Label in the change card |
|---|---|---|
| P1 | privacyLevel | Privacy |
| P2 | modelChoice | Models |
| P3 | botMonthlyCap | Monthly limit for this bot |
| P4 | conversationCap | Limit per conversation |
| P5 | Change card line | Change {field} from {before} to {after}? |
| P6 | Own-key card (copilot can't set it) | Your own OpenRouter key is set in Credits. I can't add or change it. |
