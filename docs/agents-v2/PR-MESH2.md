# MESH2: spending limits, usage, the builder's own OpenRouter key and AI settings

Brief `chunk-mesh2.md`; Step 0 `MESH2-STEP0.md` (approved 15 Dec); texts `TEXTS-MESH2.md` (approved 15 Dec); notes `CHUNK-MESH2-NOTES.md`.

**Ships off.** `MESH_WALLET_ENABLED` is opt-in and unset everywhere. Off:
- every new route is 404;
- no new card shows;
- the copilot's prompt and fields are today's;
- the ledger is exactly CR4's.

The own key also needs `MODEL_ROUTER_ENABLED`, which is off too. Nothing here waits on the OpenRouter key. It was built and tested with the router off (direct) and on (with a fake key in tests).

## What it does

- **Spending limits**, separate from the budget pot, which is unchanged. Each is optional:
  - an account's monthly and quarterly limit;
  - a bot's monthly limit;
  - a limit per conversation.

  How they work:
  - They are checked in the ledger's `reserve()`, in the same transaction as the credits hold: one conditional update per capped period. Every charge counts toward them, and the nightly rebuild sets the counters from their rows.
  - The creator is emailed at 50%, 80% and 100% (W1–W4).
  - At a limit, people get FX2's T41 notice with the crisis lines.
  - At the account limit, building and testing pause (W12, W14).
- **Usage**, shown in dollars: by bot, by kind of work (8 groups, G1–G8) and by day. One line names the bot and the kind of work that used the most (S28).
- **The builder's own OpenRouter key**, one per account:
  - **Saving:** it's saved only after OpenRouter accepts it. It's encrypted with MESH1's encryption and never shown again; screens show its last 4 characters. It is never logged, and ally-ai's log formatter masks keys in every line.
  - **How ally-ai gets it:** the route ticket names the account (`keyRef`), never the key. ally-ai fetches the key from ally-be with the service key and keeps it 5 minutes.
  - **What it pays for:** only the jobs a builder may choose (`ownJobs`), never crisis or safety. "Pay with" is its own confirmed switch.
  - **When OpenRouter refuses it (401, 402, 403):** the call is never retried and never moved to Ally's key. The bot gives T41 with the crisis lines, the key is marked failing, and the creator is emailed (W5). Test key clears the failing mark.
- **AI settings per bot**, on Settings → AI and costs (creator only):
  - privacy: Strict, Standard or Open. Open only after a warning is ticked, and the pack's default is shown;
  - models: Standard, or one model per part from the allowed list, each with its price per reply. Safety checks are never choosable.
- **The copilot** gets four fields (privacy, models, monthly limit, per-conversation limit) as confirm cards:
  - a limit is never on a batch card (`ownCard`);
  - only the creator can confirm;
  - History shows only that a limit changed, not the amount;
  - Open, account limits and the key are set only on the screens.
- **Billing fixes:**
  - Calls through OpenRouter are now charged at OpenRouter's reported cost × 1.055 on credits, and 0 on an own key. This fixes the overcharge.
  - A call's `model_calls` row and its `usage_events` row share one id.
  - ally-be's own model calls are now charged: exact answers, the output screen, practice, knowledge conflicts and campaign drafts. The output screen and crisis are never refused for money.

## Safety (never relaxed)

- **Crisis and safety:** these checks always run on Ally's key, paid by Ally, at every limit and whatever the builder's key does.
- **Crisis replies:** no crisis reply, and nothing about when one is sent, changed (Stop 3 was not reached).
- **The key:** a builder's key is never shown after saving, never logged and never sent to a model.
- **Caps:** code decides every cap. The copilot only proposes the exact amount the person named, and the creator confirms it.
- **Who sees money:** only the people CR4 lets see money:
  - the creator sees amounts;
  - other owners see statuses;
  - Editors see nothing, in the copilot's snapshot and in History too.

## Migration

`1995830000000-MeshWallet`:
- new tables `spend_caps`, `cap_spend` and `account_model_keys`;
- `billing_accounts.funding_mode`;
- `usage_events.modelCallId` and `keySource`;
- `model_calls.key_source`;
- `credit_reservations.conversation_id`;
- three more `credit_warnings` subject types;
- a backfill of this month's and this quarter's counters.

It was dry-run in `mesh2/dry-run-migration.sql`. `DATA_SCHEMA.md` §3.24 is updated. `mesh2/reconcile.sql` checks the counters against their rows (a test keeps its copy of the query equal to the code).

## For review

- **Route counts:** two snapshots went up by 12 (`custom-login.spec.ts`, `assistant-owner-walk.spec.ts`). These are the new Credits and own-key routes, open to any signed-in user with the payer or creator check inside the handler, like the existing Credits routes:
  - `GET`/`PUT v1/me/credits/limits`
  - `GET v1/me/credits/usage`
  - `GET v1/me/credits/chatbots/:id/ai-costs`
  - `PUT v1/me/credits/chatbots/:id/limits`
  - `PUT v1/me/credits/chatbots/:id/ai-settings`
  - `GET`/`PUT`/`DELETE v1/me/credits/own-key`
  - `POST v1/me/credits/own-key/test`
  - `PUT v1/me/credits/own-key/funding`
  - `PUT v1/me/credits/own-key/models`
- **A placeholder:** the conversation hint (S8) is $0.50 until the `prod-readonly.sql` result arrives.
- **Defaults I took** are listed in the notes. One for a decision: a copilot-confirmed limit on a live bot waits for Apply, like every setting outside the working copy.
- **Staff-facing wording** (lever catalogue entries, the copilot's field guide) is not in `TEXTS-MESH2.md`. It's written from the approved texts.

## Tests

Run on the merge with origin/master (15 Dec):

- **ally-be:** 1,890 suites, 29,368 tests passed and 628 skipped. The skipped ones are the Postgres-only suites, which ran on MESH2's own scratch database (`mesh2-wallet.pg.spec.ts`, 13).
  - One test failed once: `handbook-reader.controller.spec.ts` › "counts a reader against their own limit". It's a timing flake: it passed 39 of 39 on rerun, twice, and the same on a clean master. Nothing in `src/handbook` changed.
  - Typecheck is clean; eslint has 0 errors.
  - MESH2's own tests: `mesh2-wallet.pg.spec.ts` (13), `mesh2-units.spec.ts` (14), `chatbot-engine-own-key.spec.ts` (2), `mesh2-wallet-fields.spec.ts` (10), `mesh2-reconcile-sql.spec.ts` (1).
- **ally-web:** every test passed: admin dashboard 977 files, helpline 363, ui-shared 55. MESH2's own are 18 tests: `wallet.mesh2.test.tsx` and `aiAndCosts.mesh2.test.tsx`.
  - The admin typecheck is clean, and the new files pass eslint and prettier.
  - Whole-repo `npm run lint` (5 errors) and `format:check` (49 files) fail on files identical to master. None are MESH2's.
- **ally-ai:** 3,965 passed and 71 skipped, including `test_own_key.py` (16). flake8 is clean.
- **concepts-lint:** ok.
- **`mesh2/reconcile.sql`:** ran on the scratch database (read-only).

## Not run

- Anything through a real OpenRouter key (none yet).
- The emails against a real mail server. They're covered by tests with a stub mailer.
- Playwright.

Manual: proposal 24c41b13-bdec-4f73-8a15-80801d71df2d

🤖 Generated with [Claude Code](https://claude.com/claude-code)
