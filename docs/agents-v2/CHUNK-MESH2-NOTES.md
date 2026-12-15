# MESH2 notes: wallet, caps, usage report, the builder's own key and AI settings

Brief: `chunk-mesh2.md`. Step 0: `MESH2-STEP0.md`. Plan: `MODEL-MESH-PLAN.md`.

Started from `origin/master` @ `4112eb3e8` (15 Dec 2026), with MESH1 in it.

## Decisions

### 15 Dec 2026: Step 0 approved by Shehbaz

1. **Crisis and safety checks always run on Ally's key, paid by Ally**, whatever the builder's key. That covers the three crisis jobs, `output-screen`, `apply-safety-judge` and `safety-rule-judge`.
2. **The own-key option is hidden** wherever `MODEL_ROUTER_ENABLED` is off.
3. **Voice notes and embeddings are taken from credits**, like WhatsApp fees, and shown as "Voice and search" in usage. An own key covers model calls only; the own-key card says so.
4. **ally-be's uncharged calls are charged** behind the switch: exact answers, output screen, practice, knowledge conflict and campaign drafts. The output screen and crisis are never refused for money.
5. **The budget pot stays exactly as it is.** The monthly cap is a separate, optional limit.
6. **Dollars, as Credits shows today.** The currency lives in one place so ₹ can be added later.
7. **The §7 defaults are approved.**
8. **Fix the OpenRouter overcharge and add the shared call id** as planned.
9. **The production query** (`mesh2/prod-readonly.sql`): Shehbaz runs it. Don't wait on it. Use a placeholder ceiling hint and flag it.

### 15 Dec 2026: texts approved

`TEXTS-MESH2.md` approved as written (Stop 2). Nothing in MESH2 changes a crisis reply or when it is sent (Stop 3 not reached): at every limit and on a refused key people get FX2's T41 with the pack's crisis lines, and the crisis check runs first, on Ally's key.

### Defaults taken (small choices, listed for review)

- **The emergency switch** sends own-key jobs direct on Ally's vendor key, charged from credits (the builder's key is never used off OpenRouter).
- **Price per reply** assumes 3,000 tokens in and 300 out, at the model's OpenRouter price plus the fee.
- **AI settings are the creator's**: privacy, models and the bot's limits are changed by the creator only, on the screen and through the copilot. Other owners see statuses (Enough, Running low, Used up); Editors see nothing.
- **A job paused** at an account limit or on a failing key shows the existing "waiting for credits" pause.
- **Usage reads `usage_events`** (the ledger: what was charged), grouped into the eight builder groups, with what the own key paid shown on its own line.
- **A bot's narrower model list** applies only while the account pays with its own key.
- **The smallest limit is $0.05** (W23): one reply holds $0.02 before it runs, so a lower limit would stop even the first reply. The largest is $100,000.
- **Copilot changes on a live bot wait for Apply**, as every setting outside the working copy already does (`accessMode`, `safetyPack`); the AI and costs screen applies at once. Documented in `ally-be/docs/good-bots-what-waits-for-apply.md`.
- **The copilot can't choose Open**: a card can't tick the Open warning, so the write is refused with W17 and the person sets it on the screen. It never takes a key, and never sets account limits (it works per bot).
- **The two limits are `secret` in the registry**: the History, which every builder reads, says only that a limit changed. The copilot's snapshot shows their amounts to the creator only.
- **The conversation hint is a placeholder**: `CONVERSATION_CAP_HINT_USD = 0.5` in `wallet.service.ts`, shown in S8. Replace it with the 95th percentile from `mesh2/prod-readonly.sql` when Shehbaz sends the result.

## Code map

**ally-be**
- `billing/service/spend-caps.ts`: the limits inside the ledger: `capsFor`, `countersFor`, the conditional holds in `reserve()`, charges on settle, `releaseCaps`, the nightly `CAP_COMPUTED` rebuild. `walletEnabled()` is the switch.
- `billing/service/wallet.service.ts`: limits, usage report, price per reply, the bot's usage; `cap-alert.service.ts`: the 50/80/100% emails (W1–W4).
- `billing/service/usage-event.service.ts`: routed pricing (OpenRouter's cost, × 1.055 on credits, 0 on an own key), `modelCallId`, `keySource`.
- `billing/service/in-process-usage.listener.ts`: charges ally-be's own model calls (`LLM_IN_PROCESS_USAGE_EVENT`); the copilot is skipped (it charges itself).
- `billing/util/usage-groups.ts`, `billing/util/money-format.ts` (the currency, in one place).
- `billing/controller/my-credits.controller.ts`: `limits`, `usage`, `chatbots/:id/ai-costs`, `chatbots/:id/limits`, `chatbots/:id/ai-settings` (404 while off).
- `billing/service/bot-wallet-fields.service.ts`: the copilot registry's `wallet` source.
- `llm/router/own-key.service.ts`, `own-key.controller.ts` (`v1/me/credits/own-key`), `own-key.constants.ts`, `bot-ai-settings.service.ts`, `route-ticket.service.ts` (`keyRef`, `ownJobs`), `model-router-internal.controller.ts` (`key?ref=`).
- `llm-agent/service/llm-completion.service.ts`: own key in process, no fallback on a refusal, a call id per attempt.
- `chatbot/engine/chatbot-engine.service.ts`, `agent-runtime.ts`, `blocked-notice.ts`: a refused own key gives T41 with the crisis lines; W12/W13 in the test pane.
- `assistant-copilot/config/config-fields.ts` (four fields, `ownCard`, source `wallet`), `grouped-tools.ts` (`set_ai_and_costs`), `capability-guide.ts` (`wallet` feature, only while on), `levers/lever-catalogue.ts` (`ai_privacy`, `ai_models`, `spending_limits`), `history/change-sentence.ts`, `service/config-registry.service.ts`.
- Migration `database/migrations/1995830000000-MeshWallet.ts` (dry run: `docs/agents-v2/mesh2/dry-run-migration.sql`).

**ally-ai**
- `core/llm/router.py` (`key_ref`, `own_jobs`, `key_source`), `core/llm/openrouter_key.py` (`refresh_own`, 5-minute cache), `core/llm/dispatch.py` (own client, no fallback, call id), `exceptions/custom_exceptions.py` (`OwnKeyRefusedException`, 402), `utils/redact.py` (keys masked in every log line).

**ally-web** (admin dashboard)
- `api/wallet.ts`; `pages/Credits/WalletCards.tsx` (Account limits, Usage, own key), `walletCopy.ts`, `format.ts` (`CURRENCY`); `pages/AssistantHome/sections/AiAndCosts.tsx` (one line in `Settings.tsx`, under Budget and sharing).

## How to test

1. Off (default): nothing changes. Every new route is 404, no card shows, the copilot's prompt and fields are today's.
2. `MESH_WALLET_ENABLED=true` in ally-be. Credits shows Account limits and Usage; a bot's Settings shows AI and costs to its creator.
3. Set a bot's monthly limit to $0.05 and chat: the first replies answer, then the T41 notice with crisis lines; a crisis message still gets the crisis reply. W3/W4 emails at 50/80/100%.
4. Own key (also `MODEL_ROUTER_ENABLED=true`): paste a key, Test key, Save, Pay with my OpenRouter key (confirm). A refused key stops the bots with T41 and emails W5; crisis checks still run on Ally.
5. Copilot: "cap this bot at $20 a month" gives one confirm card; only the creator can approve it.
6. `psql "$DATABASE_URL" -f docs/agents-v2/mesh2/reconcile.sql` after the nightly rebuild: sections 4–6 come back empty.

Automated: `billing/test/mesh2-*.spec.ts` (Postgres ones need `CHATBOT_STORE_TEST_DB`), `chatbot/engine/test/chatbot-engine-own-key.spec.ts`, `assistant-copilot/test/mesh2-wallet-fields.spec.ts`, ally-ai `tests/core/llm/test_own_key.py`, ally-web `wallet.mesh2.test.tsx` and `aiAndCosts.mesh2.test.tsx`.

## Open questions

- The conversation hint: waiting on the `prod-readonly.sql` result.
- Should a copilot-confirmed limit apply at once on a live bot instead of waiting for Apply (money, not answers)? Today it follows the existing rule.
- Two route-count snapshots (`custom-login.spec.ts`, `assistant-owner-walk.spec.ts`) went up by 12: the new Credits and own-key routes, open to any signed-in user with the payer or creator check inside the handler, like the existing Credits routes.
