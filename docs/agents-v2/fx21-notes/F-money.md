# FX21 cause F: money (TA-28, TA-29)

TA-19 (Copilot core metering) was fixed by someone else; not touched here.

## TA-28 · Budget card and ledger line

**What was wrong**
- Settings → Budget and sharing (`BudgetLimits.tsx`) formatted each figure on its own with `money()`:
  two decimals at a cent or more, two significant figures below a cent. On a $0.02 budget, Used
  ($0.0145) showed as "$0.01" and Left as "$0.0043".
- What replies in progress held showed only from half a cent (`reservedUsd >= 0.005`), so a smaller
  held amount was in Left's sum but nowhere on the card: Set aside − Used ≠ Left.
- Ally admin → Credits → Open ledger showed the account as four bare amounts
  ("$5.00 · $0.00 · $0.00 · $5.00": granted, all use, set aside, free balance), and its Budgets table
  had no column headers. "All use" includes customer spend paid from what is set aside, so the four
  didn't add up even with labels.

**Fix**
- `Credits/format.ts` (the one money formatter) gains:
  - `groupDecimals(values)`: 2, or 4 when any non-zero figure is under a cent.
  - `moneyAt(n, decimals)`: fixed decimals; a non-zero amount too small for them reads "under $0.0001".
  - `moneyBreakdown(total, parts, left)`: every figure at the group's decimals, and Left = total −
    parts as rounded (kept at $0 when the server says nothing is left, e.g. after an overspend), so
    the card adds up as shown.
- Budget card: Set aside, Used, Held, Left through `moneyBreakdown`; Held shows whenever it is > 0.
  The test's card now reads Set aside $0.0200 · Used $0.0145 · Held $0.0012 · Left $0.0043.
  Free balance stays on `money()` (a different pot).
- Staff ledger: each figure labelled, at one set of decimals: Granted · Set aside · Used for building ·
  Held (only when > 0) · Free balance, so granted − set aside − used for building − held = free
  balance (the same sum as the builder's own Credits page). It now shows `builderSpentUsd` instead of
  `usedUsd` (customer spend is in the Budgets table below, per bot). The Budgets table gets headers
  (Good bot, Set aside, Used, Left) and each row's figures share decimals.
- Not changed: `money()` itself, so every other place reads as before.

## TA-29 · Embedding rows with tokens and $0

**What was wrong**
- `model_calls.cost_micros` was `bigint`. `ModelCallService.toRow` stored `Math.round(usd × 1e6)`,
  and both ledger syncs (`model-call.service.ts` and `usage-event.service.ts`) wrote
  `round(costMicros)`. A short `embedding_search` (text-embedding-3-small, $0.02 per million tokens:
  8 tokens = 0.16 micros) rounded to 0. `usage_events.costMicros` was already `numeric(20,3)` and kept
  the fraction; only the call log lost it.

**Fix**
- Migration `1996520500000-ModelCallCostFractionalMicros` (written, **not run**): `cost_micros` →
  `numeric(20,3)`, like `usage_events`. Then rows the ledger already priced (`cost_source = 'ledger'`)
  that read 0 take the ledger's fraction back. Down rounds back to bigint.
- Entity: `cost_micros` numeric(20,3).
- `toRow`: `costMicrosText(usd)` stores to a thousandth of a micro. The price is worked out exactly as
  before (same `priceModelCall`); only storage keeps more decimals.
- Ledger syncs: `round($2::numeric, 3)` / no `round()`, so the call log equals the ledger per call.
- Readers checked: every SQL reader sums, averages, casts to `bigint`/`float` or `Number()`s the value;
  pg returns both bigint and numeric as strings, so nothing else changes.

**`whatsapp-crisis-describe` "estimated" rows with 0 output**: expected. FX20 B4 prices a call as
"estimated" only when it **failed** (`ok = false`) and reported no tokens (`ally-ai/app/core/llm/dispatch.py`
sends `estimated_input_tokens` only then; `model-call.service.ts` `estimatedInputOf` requires `!ok`).
A failed call has no output, so input-only pricing with 0 output is by design. Crisis behaviour not touched.

## Files changed
- `ally-web/apps/ally-admin-dashboard/src/pages/Credits/format.ts`
- `ally-web/apps/ally-admin-dashboard/src/pages/Credits/copy.ts`
- `ally-web/apps/ally-admin-dashboard/src/pages/Credits/StaffCredits.tsx`
- `ally-web/apps/ally-admin-dashboard/src/pages/Credits/MyCredits.tsx` (budgets table rows share decimals)
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections/BudgetLimits.tsx`
- `ally-web/apps/ally-admin-dashboard/src/pages/Credits/__tests__/moneyBreakdown.fx21.test.ts` (new)
- `ally-web/apps/ally-admin-dashboard/src/pages/Credits/__tests__/credits.test.tsx`
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/__tests__/budgetAndAccess.test.tsx`
- `ally-be/src/database/migrations/1996520500000-ModelCallCostFractionalMicros.ts` (new)
- `ally-be/src/llm/entity/model-call.entity.ts`
- `ally-be/src/llm/service/model-call.service.ts`
- `ally-be/src/billing/service/usage-event.service.ts`
- `ally-be/src/llm/service/test/model-call-cost-fraction.fx21.spec.ts` (new)
- `ally-be/src/llm/router/test/model-router.pg.spec.ts` (expects `'100.000'`: numeric(20,3))
- `ally-be/src/billing/test/mesh2-wallet.pg.spec.ts` (call log = ledger cost to 3 decimals, no longer `Math.round`)
- `docs/agents-v2/fx21-notes/F-money.md`

## Tests
- ally-web (Node 22): `vitest` on `pages/Credits` (all), `budgetAndAccess.test.tsx`, `budgetLimits.fx2.test.tsx`:
  all passed (Credits folder: 48 tests after the last change; with budgetAndAccess and budgetLimits.fx2: 81+1). New: 5 in `moneyBreakdown.fx21.test.ts`, 2 in `budgetAndAccess`, 3 in `credits`.
  eslint (test files are ignored by config), prettier clean. tsc: still running after 45 min (about 20 tsc processes from parallel agents on this machine); not confirmed. Run `npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json` before committing.
- ally-be: jest `src/llm/service/test`, `call-price.util.spec`, `price-matching.spec`, `attribution.spec`,
  `model-router*`: all passed (new: 4 in `model-call-cost-fraction.fx21.spec.ts`). The `*.pg.spec.ts`
  suites skip without a test database (not run: no DB writes allowed); their two expectations were
  updated by reading. eslint + prettier clean. tsc: still running after 45 min, same reason; not confirmed. Log: `/private/tmp/claude-501/s/673703727807/scratchpad/F-money-tsc.log` (ends with `exit <code>`).

## Texts (need approval)
| id | where | English | Hindi/Hinglish |
|----|-------|---------|----------------|
| F-1 | Ally admin → Credits → Open ledger, account line (`STAFF_CREDITS_COPY.ledger.figures`) | "Granted", "Set aside", "Used for building", "Held", "Free balance" (shown as "Granted $5.00 · Set aside $0.00 · Used for building $0.00 · Free balance $5.00") | none (admin page is English only) |
| F-2 | Same page, Budgets table headers (`ledger.budgetColumns`) | "Good bot", "Set aside", "Used", "Left" | none |

All F-1/F-2 words already exist elsewhere on the Credits pages; the change is that they now label the ledger.
Number display (not words) changes on the builder's Budget card: four decimals for every figure when one is under a cent ("$0.0200").

## For the next fix pass
- The builder's own Credits page totals (Granted/Used/Free/Set aside cards) still use `money()` per figure.
  Its budgets table was fixed here (`MyCredits.tsx`: each row shares decimals).
- Rows written as $0 with `cost_source = 'price_table'` before the migration can't be repriced in SQL (the
  price table is in code); only ledger-priced rows are backfilled.
- The ALTER COLUMN rewrites `model_calls` (a table rewrite under an exclusive lock); on a large production
  table run it in a quiet window.
- The ledger's Budgets table has no Held column, so Set aside − Used ≠ Left there when replies are in progress.

## Open questions
- Is "$5.0000"-style (four decimals on every figure when one is under a cent) acceptable on the staff
  ledger line, or should large figures keep two decimals and only the card use the shared decimals?
