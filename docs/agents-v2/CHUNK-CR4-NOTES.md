# Chunk CR4 notes: credits are the only limit

Brief: `chunk-cr4.md`. Branch `feat/agents-v2-cr4` from master `c647a1697`, worktree `../ally-platform-cr4`. Database `ally_cr4` (a copy of `ally_local`) on the :5477 server, with `ally_cr4_test` for the Postgres specs; off the Docker stack. Commits tagged `[CR4]`. Texts: `TEXTS-CR4.md`, approved 4 Dec with one change.

## Decisions

### At Stop 1 (Shehbaz, 4 Dec)

1. **The share period.** A person's share is their part of the budget for as long as that budget lasts. It never resets monthly, and a top-up re-splits it. The chat page reads "X% of your share left". (The brief said "per month", but the budget is a pot that is topped up by hand with no period. That mismatch was raised at the stop.)
2. **The default pool.**
   - 100% when nobody is invited by name.
   - 0% only when there is no way in except named people: no public page, WhatsApp set to listed, and no organisation entries.
   - 20% otherwise, including whenever the list has an organisation entry.
   - The owner can change it.
3. **Who draws from the pool.** Organisation entries and recognised workers draw from the pool, with the visitor cap.
4. **Credits fail closed.** A missing `assistant_credits` row means enforcement ON in every environment, production included. CR4 must not deploy with credits off.
5. **FX2 was never deployed,** so `billing:seats-fx2` never ran in production. It is deleted.
6. **Budget alerts** go at 50, 80, 95 and 100%.

### At Stop 2 (texts)

- **Approved, with one change to C1:** "You've used your share for this assistant. Please ask {organisation} to add more."
- **E2:** at most one email a day per assistant, with the names batched.
- **The chat-page bar** is amber under 20%, always with the percentage beside it.

**Made while building:**
- **B3 with one person** reads "1 invited person has {x}; …". The approved text is plural only.
- **The Pricing purpose line** in Ally admin drops "and plans".
- **The `seat_renewal` alert label** stays, for alerts raised before CR4.

### Stop 3 (crisis)

Nothing changed in a crisis reply or in when one is sent. Every refusal still goes through FX2's `blockedDecision`: the keywords, then the classifier, then the reply with crisis lines. Only the sentence before the crisis lines differs: C1 to C3 now, where every refusal used to get T41.

## How the split works (`billing/service/budget-split.ts`)

Nothing about a share is stored. On every customer turn the ledger works it out inside the reservation's transaction, from "Who can use it" and `budget_split_spend`.

- **Invited people:**
  - Who they are: `chatbot_audience` email, phone and user entries, plus the page's email list, minus the team.
  - They are matched to end persons by email or phone. A person reached by both counts once.
  - Organisation entries are not people.
- **The money split:**
  - splittable = set aside − spend by anyone no longer taking part. That covers removed people and spend from before CR4.
  - pool = max(what the pool has used, splittable × pool %). It is the whole amount when nobody is invited.
  - invited part = splittable − pool, shared equally with `waterFill`.
  - Anyone who has already used more than an equal part keeps exactly what they used, and the others share the rest. A share is never below what someone used. When nothing is left, a person's extra share is $0. There is no negative share.
- **Adding or removing someone:** the next turn sees the new list, so there is nothing to recompute. A removed person's spend leaves the split. What they hadn't used goes back to the people still invited, so their shares grow.
- **Holding and settling:**
  - `reserve()` with `split: true` holds the estimate on the person's row, or on the pool's, with a conditional UPDATE (`spent + held + estimate ≤ limit`).
  - A refused hold is `person_share` or `pool_empty`.
  - The reservation's `periods` records `{kind: 'split', start: bucket, budgetId}`. `releaseRow` gives back the leftover, and settlement adds the charge.
  - A charge with no reservation (a blocked turn's crisis check, which is never refused) goes to the person's share when they are invited, otherwise to the pool.
- **The books:** `usage_events.splitBucket` records the bucket. FX2's `ledgerDrift` gains a `split` subject, and the nightly rebuild sets `budget_split_spend` from its rows.
- **The per-visitor cap:**
  - It is `settings.creditSplit.visitorCapMicros` with a period of day or month.
  - It is passed to the ledger as the per-person limit, on `end_person_spend`, which already existed.
  - It applies only when the person draws from the pool.
  - An anonymous chat-page visitor is counted by their browser visitor id (end-person identity kind `visitor`), and only when a cap is set. Clearing cookies resets it.
- **The budget itself** stays checked first. An empty budget is `budget_empty` (T41) before any share is looked at.

## Code map

**ally-be**
- **Migration `1993910000000-CreditsOnlySplit`** (additive):
  - `budget_split_spend`
  - `usage_events.splitBucket`
  - end-person identity kind `visitor`
  - `credit_warnings.subject_type` gains `share`
- **New:** `billing/service/budget-split.ts`, `billing/entity/budget-split-spend.entity.ts`.
- **`ledger.service.ts`:**
  - Credits fail closed: `switches()` defaults to ON.
  - `holdSplit` in `reserve`, and the split in `releaseRow` and `onUsageRecorded`.
  - `splitView`, `sharingView`, `setSharing`, `shareFor` and `noteShareUsedUp`.
  - `isCreator`, moved from `PlanService`.
  - `budgetView.sharing`, and `sharing` on each budget in `accountView`.
  - The split in the drift check and the rebuild.
  - Removed: `setUserLimits` and `limitsInUsd`.
- **`limits.service.ts`** is credits only:
  - Gone: `legacyCheckTurn`, `seatVerdict`, the counters, owner-run counting and the plan emails.
  - With credits off, nothing is limited.
  - It resolves the sender's end person, passes the visitor cap, and notes a used-up share.
- **`credit-warning.service.ts`:**
  - 100% (E1).
  - The hourly `credits-share-notes` job (E2): at most one email a day per assistant, claimed with a `share` / `mail:<assistant>` row.
- **`my-credits.controller.ts`:** `PUT v1/me/credits/chatbots/:id/sharing`, creator only (D4).
- **The engine:**
  - `limit-reply.ts`: C1 to C3, and `limitReasonFor`.
  - `chatbot-engine.service.ts` passes `creditSplit` and an anonymous visitor's id, and picks the sentence from `creditBlockReason`.
- **The chat page** (`bot-page-public.service.ts`):
  - The session's `share`.
  - The page passes a phone-signed-in visitor's phone to the engine, so someone invited by phone has a share.
- **Go-live** (`go-live.ts`) has no publish limit and no seats. The starting budget stays.
- **The copilot's `userLimits` field** is removed, with its `ledger` source.

**Removed (routes now answer 404):**
- `v1/admin/billing/plans` (GET, POST, PUT) and `seat-types` (POST, PUT).
- `v1/admin/billing/assistants/:id/seats` and `seats/:id/{renew,cancel,type}`.
- `v1/admin/billing/users/:id/plan` (GET, PUT), `users/:id/spend` and `users/:id/spend/cap`.
- `v1/admin/billing/costs/plans`.
- `v1/me/plan`.
- `v1/chatbots/:id/seats`, `:id/publish-use` and `:id/seats/:seatId/assignee`.
- `v1/me/credits/chatbots/:id/user-limits` (GET, PUT).

**Removed services and controllers:**
- `PlanService`, `PlanViewService`, `SpendCapService`.
- The controllers `BillingPlans`, `BillingUsers`, `MyPlan` and `AssistantSeats`.
- The scripts `billing:seats-fx2` and `billing:backfill`. The CR1 backfill only seeded plans and seats.
- The daily `billing-seat-renewals` and `billing-spend-reconcile` tasks.
- The Strategy Agent's `business_numbers` no longer offers a "plans" view.

**Kept, unread** (`DATA_SCHEMA.md` §3.24): `plans`, `seat_types`, `subscriptions`, `seats`, `usage_counters`, `usage_counter_hits`, `customer_activity`, `spend_periods`, `token_grants`, `token_balances`, and `chatbots.settings.userLimits`.

**ally-web** (`apps/ally-admin-dashboard/src`)
- **Removed screens:**
  - `pages/Plan/` (Plan and seats, `/account/plan`), with its nav item (`PlanMenuItem`), the corner-drawer tab and the builder home's plan alerts.
  - Onboarding's publish-use line and refusal (`ShareWithPlan`).
  - Seats in Settings → Team and in Who can use it.
  - Ally admin: Plans & seats, plan margins on Costs, and a user's Plan and Spend tabs.
- **Removed code:** `api/plans.ts`. The custom-login endpoints moved to `api/customLogins.ts`.
- **Built:**
  - Settings → **Budget and sharing** (`sections/BudgetLimits.tsx`, B4 to B18).
  - The **chat-page share line** (`botPage/screens/Chat.tsx` `ShareLine`, C5 to C7). It refreshes after each reply.
  - **Credits** has B2 and B3.
  - Who can use it has B19.
  - The Launch panel's credits switch has A2 and A3.

**Docs:** `DATA_SCHEMA.md` §3.24; the wiki concept card "Costs and credits" and `repos/ally-be.md`.

## How to test

**ally-be:**
- `npm test -- --forceExit --detectOpenHandles` and `npm run lint`.
- `NODE_OPTIONS=--max-old-space-size=8192 npm run typecheck`.
- **Postgres specs.** Make a scratch copy with the migrations applied, ending in `_test`, then run:
  `CHATBOT_STORE_TEST_DB=postgres://postgres:<DB_PASSWORD>@localhost:5477/ally_cr4_test npx jest src/billing`
  - `budget-split.pg.spec.ts` covers the brief's tests:
    - $50 and 10 people gives $5 each, and not a cent more.
    - An 11th person makes it $4.545… each; removing one grows the shares, and their unspent share returns.
    - Nobody drops below what they used.
    - Visitors stop at the cap and at an empty pool; invited people never draw from the pool.
    - Nobody invited means the whole budget is the pool. An organisation entry means a 20% pool.
    - E1 and E2.
    - The rebuild, and no drift.
- **Unit specs:**
  - `credits-switches.spec.ts`: fails closed in production.
  - `limits-credits.spec.ts`: no seats; the cap; credits off.
  - `chatbot-engine-limits.spec.ts`: M2 at every CR4 refusal (budget, pool, share, daily or monthly cap, suspended): crisis reply, classifier, keywords, timeout. Also C1 to C3, and Hindi.
  - `limit-reply.cr4.spec.ts`.
- **Route walk:** `src/billing/test/cr4-route-walk.spec.ts`. Every controller on disk; every removed route is absent; no code calls a seat, plan or publish-limit check.

**ally-web (Node 22):**
- `npx nx test ally-admin-dashboard`
- `npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json`

**Books:** `docs/agents-v2/cr4/reconcile.sql` is read-only. It checks that events equal builder spend plus budget spend, that no counter differs from its rows, and that the split rows equal their events and are never more than the budget spent.

**Dry run:** `docs/agents-v2/cr4/dry-run.sql` (read-only) lists what each live assistant becomes.

## Results

See `PR-CR4.md` → "Results" for the numbers from this branch.

## Open questions and follow-ups

1. **Production check before deploy.** Run the `assistant_credits` query in `PR-CR4.md`. A row with `enforcement: false` must be changed first. Credits off now means nothing limits spending.
2. **The per-visitor cap for anonymous visitors** is per browser, so clearing cookies resets it. A real cap needs sign-in or WhatsApp.
3. **Reservations hold an estimate ($0.02 a reply), not the real cost.** A share or cap can be passed by at most one reply's real cost minus that estimate, as with the budget itself today.
4. **The chat page's own rate limits** still turn away a non-keyword crisis message before the engine (FX2 open question 1, unchanged).
5. **The Context Library MCP** isn't declared at the monorepo root and wasn't connected in this session. The product wording follows the approved texts, uncited.
6. **The old tables** (plans, seats, spend periods, tokens) can be dropped once nobody needs the history.
