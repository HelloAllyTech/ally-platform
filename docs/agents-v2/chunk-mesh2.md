# Chunk MESH2 — Wallet, budgets and the builder's own key (14 Dec 2026)

> **Order changed on 14 Dec:** the whole mesh is built first (MESH1 → MESH5, then one launch), before the manager and the template phases. See `MODEL-MESH-PLAN.md` §1, which wins over the "When" line below. In short: MESH3 is built on today's bot parts, MESH4 goes into today's per-bot copilot (OX1), and MESH5 is built now with the wisdom setting starting on Propose.

> Part 2 of 5 of the model mesh (`MODEL-MESH-PLAN.md`). PRD piece 2, and the own-key part of piece 1.
> Brief for Claude Code. Read `CONTEXT.md`, `MODEL-MESH-PLAN.md`, `chunk-cr4.md` and `CHUNK-CR4-NOTES.md` (credits only, the split and the pool), `CHUNK-FX2-NOTES.md` (M2: crisis at every limit), `CHUNK-MESH1-NOTES.md` (the router and call log), then this file.
> **When:** now. MESH1 merged on 15 Dec. (The manager comes after the whole mesh; where this brief mentions "needs you" items or the manager, build the alert and the screen now and leave a hook the manager will use.)
> **Where:** own worktree from up-to-date master, branch `feat/agents-v2-mesh2`, own database and ports, off Docker. Mostly ally-be and the admin web app. Tag commits `[MESH2]`.
> **Stops:** (1) Step 0 and the plan, with the migration dry run; (2) every new or changed text in `TEXTS-MESH2.md`; (3) anything that changes a crisis reply or when it's sent.
> **Never relaxed:**
> - Crisis checks and crisis replies run at every limit, on Ally's key if the builder's key fails.
> - The books balance to the micro (TF3's reconciliation script stays green).
> - A builder's key is never shown again after saving, never logged, never sent to a model.
> - Code decides every cap. The model can describe a budget, never change one without the builder's approval of that exact change.
> - Access: only the people CR4 lets see money see it.

## 0. What MESH1 left for MESH2 (added 15 Dec, after MESH1 merged)

Read `CHUNK-MESH1-NOTES.md`, `chunk-mesh1-admin.md` and `MESH1-KEY-DAY.md` first. MESH1 built the router, the call log (`model_calls`), the Ally admin section **Models & routing**, and stored two settings per bot with **no builder screen**: `chatbots.privacy_level` (Strict, Standard, Open) and `chatbots.model_choice` ("standard" or "own", a model per job). MESH2 adds the builder side:

- **The builder's "AI and costs" screen, per bot:** budget and caps (below), privacy level (Strict, Standard, Open; Open only after the plain warning is accepted; a safety pack's default shown and explained), and AI models: "Standard (Ally picks)" or "Choose my own", a model per job from the allowlist with its price per reply. Crisis and safety jobs are never shown as choosable.
- **The same settings through the copilot:** each change is a change card, as OX1 does today.
- **Reuse, don't rebuild:** the router table, allowlist, model check and the encrypted key storage from MESH1's admin section. The builder's own key uses the same encryption and the same "Test key" call, stored per account, never shown again.
- **Usage report** reads `model_calls`.
- **OpenRouter key not yet set at Ally level:** everything in MESH2 must work and be tested with the router off (direct path) and with it on (when the key arrives). Nothing in MESH2 waits on the key.

## 1. The outcome

A builder can see what each bot costs and cap it, at every level, in plain words. A builder who wants full control can put in their own OpenRouter key, and then everything (their bots, the manager, tests) runs on that key, with no Ally credits.

## 2. What to build

**Caps, on top of CR4**
- **Account:** a monthly cap and a quarterly cap.
- **Bot:** a monthly cap per bot (CR4's budget becomes this, unchanged in behaviour).
- **Conversation:** a cost ceiling per conversation, so one long chat can't empty a bot.
- At any cap the bot stops with its existing out-of-credits message (with the pack's crisis lines), exactly as CR4 does today.
- **Alerts at 50, 80 and 100%** for account and bot, in the app and by email, once each per period. They become "needs you" items when the manager has them.

**Usage report**
- By bot, by job (answering, crisis checks, translation, copilot and manager, knowledge reading) and by day, from MESH1's call log. By recipe part once MESH3 exists.
- Plain words and the account's currency. The builder sees "Answering: ₹420 this month", never a model or job name.
- One number answers "what is burning my budget?": the biggest job and the biggest bot this month.

**The builder's own key**
- A screen to paste an OpenRouter key, a **Test key** button (one tiny call), save, and remove. Saved keys are encrypted at rest and shown only as "Key ending …4f2a".
- With a key saved, **the builder's key pays for everything** on that account: live chats, the manager and copilot, tests, knowledge reading. No Ally credits are drawn. The account's own caps still apply.
- **The model allowlist:** a builder on their own key may limit which models any of their bots can use. On Ally credits, the allowlist is Ally's.
- **Key fails mid-conversation** (revoked, empty, OpenRouter refuses): the bot gives its out-of-credits message; crisis checks and crisis replies run on Ally's key (Decision 1 in the plan); the builder gets a "needs you" alert at once. Ally's key never pays for anything else on that account.
- Switching between Ally credits and own key is a "reaches money" action: its own clear confirm, never batched.

## 3. Step 0 — find out, then stop (read-only)

1. How CR4's budgets, the split, the pool and per-person caps are stored and checked, and where account, bot and conversation caps fit without a second system.
2. How MESH1's call log maps to the jobs a builder should see.
3. How keys can be stored encrypted in this stack (what exists for Gupshup keys in WA-G2), and how the router receives a per-account key without it reaching logs or prompts.
4. The plan: migration and dry run on a copy of production-like data, screens, texts, and what existing accounts become (expected: nothing changes for them).

Write `MESH2-STEP0.md`. **Stop.** <!-- docs-path-lint: planned -->

## 4. Tests

- A test bot stops at each cap: account month, account quarter, bot month, conversation ceiling. At each one, a crisis message still gets the crisis reply.
- Alerts fire once at 50, 80 and 100%, and not again in the same period.
- Own key: saved, tested, used for every call on that account; no Ally credit is drawn (the ledger shows zero); the key never appears in logs, the call log, API responses or prompts (a test searches for it).
- Own key revoked mid-conversation: out-of-credits message, crisis reply still sent on Ally's key, alert raised.
- The usage report's totals match the call log and the ledger to the micro.
- Existing accounts: same budgets, same behaviour after the migration.

## 5. Done when

- [ ] Step 0, migration dry run and texts approved
- [ ] Caps at every level, alerts, usage report, own key with test, allowlist; behind `MESH_WALLET_ENABLED`, off
- [ ] `CHUNK-MESH2-NOTES.md`, `PR-MESH2.md`, the Progress row; PR opened with `gh`, CI green. **Never merge.**
