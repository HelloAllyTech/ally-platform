# MESH2 Step 0: wallet, budgets, the builder's own key and AI settings

Brief: `chunk-mesh2.md`. Plan: `MODEL-MESH-PLAN.md`. Session prompt: `PROMPT-MESH2.md`.
Worktree `../ally-platform-mesh2`, branch `feat/agents-v2-mesh2` from `origin/master` @ `4112eb3e8` (15 Dec 2026). MESH1 is in it (22 `[MESH1]` commits). Read-only so far: no code changed. Own Postgres on :5493 (`ally_mesh2`, master's 949 migrations), not the Docker stack.

**Short version.** Caps, alerts, the usage report and the screens fit on top of CR4's ledger with one counter table shaped like `end_person_spend`. Existing accounts change in nothing: the dry run proves it. Four things in the code don't match the brief, and **seven decisions** in §6 change what builders see, what things cost or how safety works.

---

## 1. Where CR4 stores and checks money, and where the caps fit

**Today (facts):**

| What | Table | Has a period? |
|---|---|---|
| Account (one per builder, not per organisation) | `billing_accounts`: granted, set aside, builder spent, reserved. Free balance = granted − set aside − spent − reserved | No: a pot. The only recurrence is `credit_renewals` (monthly top-up of the free balance) |
| Bot budget | `chatbot_budgets`: set aside, spent, reserved, epoch | **No: a pot topped up by hand** (`budget-split.ts:17`) |
| Split and pool (CR4) | `budget_split_spend` per person or `pool` | No |
| Per-visitor cap (CR4) | `end_person_spend` (day, week, month rows; a new period is a new row) | **Yes**, the only per-period store |
| Holds | `credit_reservations` (run id, funding free/budget, `periods` jsonb) | No conversation id |
| Charges | `usage_events` (`costMicros`, `chargedMicros`, payer, funding, task, conversation) | — |
| Alerts | `credit_warnings` (once per subject, epoch and %) → email only; the builder's in-app sign is the client-side `LowBudgetBanner` | — |

`reserve()` checks, in one transaction: account active → budget pot (`budget_empty`) or free balance → split share or pool → per-visitor cap. Each check is a conditional UPDATE. Any refusal becomes the bot's existing out-of-credits message (T41, or C1 to C3) after FX2's M2 crisis check (keywords, then the classifier, never refused for money).

**The plan: no second system.**
- **One new counter table, `cap_spend`**, the same shape as `end_person_spend`: `(subject: account | bot | conversation, id, period: month | quarter | all, start)`, with spent and reserved. It's charged in `onUsageRecorded` and held in `reserve()` exactly like the per-visitor cap. The holds go in the same `periods` jsonb (new kind `cap`), and `releaseRow` gives them back.
- **One caps table, `spend_caps`**: account month, account quarter, bot month, bot conversation ceiling. No row means no cap.
- **Order in `reserve()`:** account active → **account month → account quarter → bot month → conversation ceiling** → (on Ally credits) budget pot → split → visitor cap. A cap refusal is a new reason (`account_cap`, `bot_cap`, `conversation_cap`), and each one maps to the same customer text as an empty budget (T41) with the pack's crisis lines. M2 runs first, as today.
- **Periods** use the bot's time zone for bot caps, as `credit-periods.ts` does. Accounts have no time zone, so account caps use Asia/Kolkata (the same default). Quarters are calendar quarters.
- **What counts:**
  - Account caps count every charge on the account: builder side (building, testing, copilot) and every bot's customers.
  - A bot cap counts the bot's customer spend, which is what its budget pays.
  - Both count the **cost**, whoever pays it (Ally credits or the builder's key), so caps still work on an own key.
  - Ally-paid work (pack suite, bench, judge) never counts.
- **Drift:** `ledgerDrift` and the nightly `rebuild` gain the `cap_spend` rows, as they did for the split. `cr4/reconcile.sql` gains a check that cap counters equal their events.
- **Alerts at 50, 80 and 100%** of account month, account quarter and bot month: `credit_warnings` rows with new subject types, with epoch = the period. That gives once per threshold per period. They go out by email (the existing SES path) and to the builder's **notification bell** (`in_app_notifications`, which already exists). They also emit `billing.cap.alert`, the hook the manager's "needs you" will use. The pot's existing 50/80/95/100 warnings stay as they are.

## 2. How MESH1's call log maps to what a builder sees

- `model_calls` holds 45 jobs, grouped in code by stage (`router-stages.ts`). The builder sees **seven groups**, named in plain words and never with a model or job name:

| Builder sees | Jobs |
|---|---|
| Answering | `whatsapp-agent-step`, `whatsapp-answer`, `exact-answers-match`, `session-library-suggest`, `practice-step-*`, memory check, summary, voice notes, search embedding |
| Safety checks | the 3 crisis jobs, `output-screen`, `apply-safety-judge`, `safety-rule-judge` |
| Translation | `whatsapp-translate-query` |
| Building and copilot (the manager later) | `assistant-copilot-*` (9), `onboarding-*` (9), `whatsapp-campaign-draft` |
| Reading your knowledge | `knowledge-*` (index embedding, chaptering, personal-data scan, conflict judge) |
| Testing | `checkup-questions`, `checkup-judge` |
| WhatsApp message fees | usage kind `whatsapp` (not a model call) |

`model-call-judge` and `copilot-eval-judge` are Ally-paid and never shown.

**The report reads the ledger (`usage_events`), not the call log.** Four facts found:
1. **The two tables can't be matched to the micro today.**
   - They share no per-call id, since the call log has no step or seq.
   - They price from different sources: the call log uses a code price list or OpenRouter's reported cost; the ledger uses the `billing_models` tables.
   - The ledger is what's charged, so the report reads it, grouped by its `task` column.
   - To meet "totals match the call log and the ledger to the micro", MESH2 adds `usage_events.modelCallId`, which ally-ai and ally-be fill from the same attempt. The call log also gets one cost field taken from the ledger's price. A test then checks the sums per bot, job and day.
2. **Routed calls would be charged the fallback price.**
   - ally-ai records a routed call with provider `openrouter`, and no `billing_models` row exists for it.
   - So the moment the router goes on, every routed call is "unpriced", charged the pessimistic fallback, and alerts staff.
   - MESH2 fixes this: a routed call's ledger cost = OpenRouter's reported `usage.cost`, and the charge on Ally credits = that × 1.055 (the fee, Decision 2).
   - **This affects MESH1's Key day even without MESH2.**
3. **ally-be's own model calls aren't charged at all.**
   - `LlmCompletionService` (exact answers, output screen, practice steps, knowledge conflict, campaign drafts) writes the call log and `llm_usage`, but not `usage_events`.
   - These calls cost builders nothing today, and no cap or report would see them. The copilot is the exception: it is charged as `change_by_chat`.
   - Decision 5.
4. **The call log names the creator's user id, not the paying account.** That's fine to join (`billing_accounts.owner_user_id` is unique), but the report should go by the payer.

## 3. Keys: how they're stored, and how a per-account key reaches the router

- **Storage:** copy MESH1's pattern exactly.
  - `CryptoService` encrypts with AES-256-GCM (`MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY`, else the WhatsApp key), and stores `{enc, last4, set by, set at}`.
  - `test()` calls OpenRouter `GET /api/v1/key` and returns the credit left.
  - WA-G2's Gupshup keys use a different cipher and show no last 4, so MESH1's is the template.
  - New table `account_model_keys`, one per account, which also holds the builder's own model allowlist.
  - Saving refuses when no encryption key is configured.
- **ally-be:** `ModelRouterSettingsService.openRouter()` becomes `openRouterFor(bot)`: the account's own key when it pays with its own key, else Ally's. The two in-process call sites already pass `{apiKey}` explicitly, so only the lookup changes.
- **ally-ai never receives a key in the ticket** (MESH1 rule). Instead:
  - The ticket gets `keyRef`, an opaque reference to the paying account.
  - ally-ai fetches that account's key from the same internal endpoint (`GET /internal/model-router/key?ref=…`, service key, `no-store`) and caches it per account for 5 minutes.
  - The single global OpenRouter client becomes a small per-key client cache.
  - A key never appears in a log line. The new redaction helper masks `sk-or-…` values, and ally-ai's three places that log exception text pass through it.
- **A refused own key (401, 402, 403) is not retried with the same key.** Today 401 and 403 count as retryable, so a refused own key is special-cased. The account is marked `failing_since`, the builder is alerted at once, and the turn gets the out-of-credits message. Crisis: Decision 1.
- **Router off:** the direct path only uses Ally's vendor keys (confirmed in both services), so an own key can only be used through OpenRouter. Decision 3.
- **Tests never use a real key.** OpenRouter is faked in tests, and a test searches logs, the call log, API responses and prompts for the fake key.

## 4. The screens (smallest change to the edit screen; FX15 is reworking it)

- **Per bot, Settings → a new "AI and costs" card**, placed directly under CR4's "Budget and sharing". It's a one-line insertion in `Settings.tsx`, with no change to sections, routes or layout. It holds:
  - **Spending limits:** a monthly limit for this bot, and the most one conversation may cost. Creator only, like the budget (D4); co-owners see "Enough / Running low / Used up".
  - **Privacy:** Strict, Standard or Open, with the pack's default named ("Mental health bots start at Strict"). Open needs a plain warning ticked first.
  - **AI models:** "Standard (Ally picks)" or "Choose my own". The second shows one row per choosable job group with the allowlist's models and a price per typical reply. Safety checks are never listed.
  - **This bot's usage:** this month by job group, and the biggest one.
- **Account, on Credits** (`/account/credits`, also the Builder home Credits tab): three new cards in `MyCreditsBody`.
  - **Account limits:** monthly and quarterly.
  - **Usage:** by bot, by job group and by day, with one line on top: "Most of this month went to {bot}: {job group}, {amount}."
  - **Your own OpenRouter key:** paste, Test key, Save, Remove, "Key ending …4f2a". Then "Pay with: Ally credits / My own key", with its own confirm. With a key, an optional "Models my bots may use" list.
- **Copilot (OX1 change cards):**
  - New fields `privacyLevel` and `modelChoice` (confirm, cost note), plus `botMonthlyCap` and `conversationCap`.
  - The caps and the payment switch "reach money". A new field flag, `ownCard`, keeps them out of every batch, so each gets its own confirm card. The copilot can only describe a cap and propose that exact number, never set one on its own.
  - The key itself is never taken in chat (the copilot opens the screen), and neither are account limits (the copilot is per bot).
- **The switch `MESH_WALLET_ENABLED`** (opt-in, off) hides every new screen and copilot field, and turns off every new check, so off means exactly today.

All new texts go to `TEXTS-MESH2.md` for Stop 2.

## 5. The migration, and what existing accounts become

Draft and dry run: `docs/agents-v2/mesh2/dry-run-migration.sql`.

- **What the draft does:**
  - `billing_accounts.funding_mode` (default `ally_credits`).
  - `spend_caps`, `cap_spend` and `account_model_keys`.
  - `credit_reservations` gets funding `own_key` and `conversation_id`.
  - `usage_events.modelCallId`, `model_calls.key_source` (ally or own) and new `credit_warnings` subject types.
  - A backfill of this month's and quarter's counters from `usage_events`.
- **How it was run:** in one transaction that rolls back, on `ally_mesh2` (master's schema) with synthetic accounts and usage like production's shapes:
  - 3 accounts, one of them suspended;
  - 3 budgets, one used up;
  - 200 customer turns this month across 7 conversations;
  - 50 copilot turns last quarter;
  - one Ally-paid row.
- **Results:**
  - **C1:** no account's money changed, and all are on Ally credits.
  - **C2:** 0 budgets and 0 bots changed.
  - **C3:** 0 caps, so nobody is limited.
  - **C4:** the backfilled counters equal the ledger rows to the micro (0 mismatches).
  - **C6:** Ally-paid rows stay out of every counter.
- **What existing accounts become:** nothing changes. There are no caps until a builder sets one, everyone stays on Ally credits, budgets stay pots, and privacy and model choice stay as MESH1 set them. The prompt forbids `ally_local`, so no copy of it was made. **Production check for you:** `docs/agents-v2/mesh2/prod-readonly.sql` (read-only; it ran clean here). It gives accounts by state, what the backfill would hold, cost per conversation (p50, p95, p99, max, to set a sensible ceiling suggestion), this month by job group, and whether any routed row is unpriced.

## 6. Decisions for you

1. **Crisis on an own key.** Your default is: when the builder's key fails, crisis checks and replies run on Ally's key. **I'd go one step further: on an own key, crisis and safety checks *always* run on Ally's key, paid by Ally.**
   - A failing key costs a round trip, inside a 6 s crisis budget that is already tight for Kannada (`MESH1-FINDING-CRISIS-TIMEOUT.md`).
   - The cost is about $0.0003 a turn.
   - Agree, or only on failure?
2. **The 5.5% fee:** passed on at cost (your default). A routed call on Ally credits is charged OpenRouter's cost × 1.055, with no margin. Confirmed as the build unless you say otherwise.
3. **Own key with the router off.**
   - An own key can only work through OpenRouter.
   - Where `MODEL_ROUTER_ENABLED` is off (today, everywhere, until DPDP is signed), I'd hide "Pay with my own key" and show nothing about it.
   - It's built and tested with the router on and a fake key.
   - Alternative: let a builder's own key route even where Ally's router is off, since it's their contract with OpenRouter. **Your call: that's a DPDP question.**
4. **What an own key can't pay for.** OpenRouter can't carry voice notes (Sarvam or Whisper) or, today, embeddings (direct in MESH1). WhatsApp message fees aren't model calls. "No Ally credits drawn" can't be literal. I'd have:
   - **voice notes and embeddings paid by Ally** (tiny, recorded as Ally-paid);
   - **WhatsApp fees still from Ally credits** as today, so an own-key account still needs credit for WhatsApp.
   - Or should the screen say up front "WhatsApp fees still come from your credits"?
5. **ally-be's uncharged calls** (exact answers, output screen, practice, knowledge conflict, campaign drafts) aren't on the ledger today.
   - Charge them from MESH2 on: builders start paying a little more, and caps and the report see them.
   - Or leave them free and out of the report.
   - I'd charge them, behind the switch. (The output screen is a safety check: never refused for money, like the crisis classifier.)
6. **"CR4's budget becomes the bot's monthly cap, unchanged in behaviour"** can't both hold: the budget is a pot with no period. I'd keep the budget pot exactly as it is and **add** the monthly cap as a separate, optional limit. The alternative is to turn the budget into a monthly allowance refilled from the free balance, which changes every existing bot.
7. **Currency.** There's no account currency. Everything is USD micros, and the only INR rate is the staff-set WhatsApp one. The brief's "₹420" needs either:
   - **dollars, as Credits shows today** (my default for MESH2);
   - or ₹ at the staff-set rate, labelled "about".

## 7. Defaults I took (small; overrule any)

- **The conversation ceiling** is set per bot (one number for all its conversations). It's off by default, and §5's query suggests a value to show as a hint.
- **Bot caps count customer spend only.** Building and testing on that bot count toward the account caps, so a builder can always test a bot that hit its cap.
- **Account periods use Asia/Kolkata.** Bot periods use the bot's time zone. Quarters are Jan, Apr, Jul and Oct.
- **A cap refusal gets T41's text** ("isn't available right now, please contact…"), the same as an empty budget, with the crisis lines. No new customer text.
- **The builder's own allowlist** applies to every bot on the account. Empty means every model Ally allows. It can only narrow Ally's list, never widen it.
- **Switching back from own key to Ally credits** keeps the key saved (it can be removed separately). A failing key stays marked until a passing Test key.
- **Only the creator (D4)** sees and sets money, caps, the key and the payment switch. Co-owners see statuses. Editors and below see nothing. Same gates as `my-credits.controller.ts`.
- **"Needs you"** doesn't exist yet: alerts use the bell and email, and emit `billing.cap.alert` for the manager.

## 8. Build order after approval

1. Migration, `cap_spend` in `reserve()`, settle, release, drift and rebuild, and caps with alerts, behind `MESH_WALLET_ENABLED`, with Postgres specs: each cap stops the bot, and crisis still gets through at each one.
2. Ledger pricing for routed calls, `modelCallId` on both sides, and ally-be's in-process calls if Decision 5 says so.
3. Own key: storage, test, per-account routing in both services, failure handling, the key search test.
4. Usage report API, then screens and copilot fields.
5. `TEXTS-MESH2.md`: **Stop 2.**
6. Tests and lint, notes, PR.
