## [CR4] Credits are the only limit: no seats, plans or assistant limits

Brief: `docs/agents-v2/chunk-cr4.md`. Notes: `docs/agents-v2/CHUNK-CR4-NOTES.md`. Texts: `docs/agents-v2/TEXTS-CR4.md`. The plan, the migration dry run and the texts were approved by Shehbaz on 4 Dec.

### ⚠️ Before deploying: credits must be on

CR4 removes every limit except credits. Credits now **fail closed**: a missing `assistant_credits` row means enforcement is ON in every environment, production included. A row that says `enforcement: false` means **nothing limits spending**. **Don't deploy CR4 with credits off.** Check production first with this read-only query:

```sql
SELECT name,
       value->'enforcement'   AS enforcement,
       value->'warningEmails' AS warning_emails,
       "updatedAt", "updatedBy"
  FROM global_settings
 WHERE name = 'assistant_credits';
```

- **No row, or `enforcement: true`:** fine.
- **`enforcement: false`:** turn it on (or delete the row) before this ships.

FX2 hasn't been deployed, so its seat script never ran in production. CR4 deletes the script (`billing:seats-fx2`).

### What changes for people

- **Builders (the creator):**
  - One money page, **Credits**.
  - Plan and seats, the publish limit and seats are gone.
  - Each assistant's Settings has **Budget and sharing**:
    - the budget, as before;
    - how much is kept for everyone else (the pool);
    - an optional limit per visitor, per day or month;
    - each invited person's share;
    - who has used how much. People are shown by name with a percentage, never dollars.
  - Emails go at 50, 80, 95 and now **100%** of a budget, plus at most one email a day per assistant naming the people who used up their share.
- **Invited people:** see "{n}% of your share left" on the chat page. When it is used up they get "You've used your share for this assistant. Please ask {organisation} to add more." and the crisis lines.
- **Visitors** (public page, WhatsApp numbers not on the list, people who come in through an organisation) draw from the pool. At the per-visitor cap: "You've reached today's (this month's) limit…".
- **Co-owners:** unchanged (Enough / Running low / Used up).
- **Ally admin:** Credits only. Plans & seats, plan margins and a user's Plan and Spend tabs are gone.
- **Crisis replies at every limit are unchanged** (FX2 M2).

### How the split works

- **Invited people** are the people named on "Who can use it" and the page's email list, not the team. The budget left after the pool is shared equally among them.
- **It is worked out on every turn, never stored.** Adding someone re-splits at once. Removing someone does too: their unused share goes to the people still invited.
- **Nobody's share drops below what they already used.** When someone used more than a new equal part, they keep what they used and the others share the rest. When nothing is left, an extra share is $0, never negative.
- **The default pool:**
  - 100% when nobody is invited.
  - 0% when only named people can reach the assistant.
  - 20% otherwise, including whenever there's an organisation entry.
- **The budget has no period** (Stop 1), so shares last as long as it does, and a top-up re-splits.

### Migration (`1993910000000-CreditsOnlySplit`)

It only adds; nothing is dropped:
- `budget_split_spend`
- `usage_events.splitBucket`
- the end-person identity kind `visitor` (anonymous chat-page visitors, for the per-visitor cap)
- the `credit_warnings` subject `share`

Plans, seat types, subscriptions, seats, usage counters, customer activity, spend periods, the token tables and `settings.userLimits` stay as data, unread (`DATA_SCHEMA.md` §3.24).

Before writing it I ran a dry run on a copy of local data (`docs/agents-v2/cr4/dry-run.sql`):
- 165 live or paused assistants: 135 with invited people, 32 with none, 121 with no budget yet.
- 259 seats left unused.
- Nobody held back by the publish limit.

### Removed routes (404 now)

- Ally admin plans and seat types: `v1/admin/billing/plans` (GET, POST, PUT) and `seat-types` (POST, PUT).
- Ally admin seats: `assistants/:id/seats` and `seats/:id/{renew,cancel,type}`.
- A user's plan and spend: `users/:id/plan` (GET, PUT), `users/:id/spend` and `users/:id/spend/cap`.
- Plan margins: `costs/plans`.
- The owner's plan: `v1/me/plan`.
- Assistant seats: `v1/chatbots/:id/seats`, `:id/publish-use` and `:id/seats/:seatId/assignee`.
- The old per-person limits: `v1/me/credits/chatbots/:id/user-limits` (GET, PUT).

New: `PUT v1/me/credits/chatbots/:id/sharing`, creator only.

### Results

**ally-be:**
- Full suite: 1,532 suites run, of which 1,526 passed and 6 failed. The 6 were route counts, snapshots and tests of the removed seat and publish-limit paths; all were fixed and re-run green.
- Typecheck clean; lint clean on every changed file.
- Postgres billing specs on a copy with the migration applied: all pass, including `budget-split.pg.spec.ts` (the brief's tests).
- Route walk (`cr4-route-walk.spec.ts`): every removed route is absent, and no seat, plan or publish-limit check is left in the code.
- M2: `chatbot-engine-limits.spec.ts` and `chatbot-engine-blocked-crisis.spec.ts` run the crisis check at every CR4 refusal (budget, pool, share, daily or monthly cap, suspended): the crisis reply, the classifier, keywords with no classifier wait, a timeout followed by a late verdict.

**ally-web:**
- `nx test ally-admin-dashboard`: 827 files and 12,650 tests pass.
- Typecheck clean; ESLint and Prettier clean on the changed files.

**Books** (`docs/agents-v2/cr4/reconcile.sql`, read-only):
- On local data: events $14.375249 = builder spend $2.775624 + budget spend $11.599626, to the micro. No counter differs from its rows.
- On the split test data: events $4.08 = budget spend $4.08 = pool $0.98 + invited share $3.10. No drift.

**Migration:** run up, down and up again on the local copy.

### How to test by hand

1. Give a builder $20. Set an assistant's budget to $10 on Settings → Budget and sharing.
2. Add two emails on "Who can use it". The page shows each share as $5 when only named people can reach it, or $4 with a 20% pool when there's a public way in.
3. Sign in on the chat page as one of them. The share line shows 100% and falls as they chat.
4. Set the pool to 0% with only named people invited. Chat until the share is used up: you get C1 with the crisis lines. Send "I feel like ending my life": you get the crisis reply.
5. Add a third person. The shares drop at once.
6. On a public page, set a per-visitor cap of $0.05 a day and chat anonymously until it stops: you get C2.

Manual: proposal ca1d2544-303a-4e34-9569-11974e7f23ba

🤖 Generated with [Claude Code](https://claude.com/claude-code)
