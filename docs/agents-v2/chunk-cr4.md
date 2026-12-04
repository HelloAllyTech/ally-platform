# Chunk CR4 — Credits only: no seats, plans or assistant limits (4 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, `CHUNK-CR1-NOTES.md`, `CHUNK-CR3-NOTES.md`, `CHUNK-FX2-NOTES.md` (D1–D4 as built), the SB1 ledger notes, `REPORT-TF3.md`, then this file. <!-- docs-path-lint: planned -->
> **Where:** a new worktree from up-to-date master, branch `feat/agents-v2-cr4`, own database and ports, off Docker. Tag commits `[CR4]`.
> **Stops:** (1) the plan and the migration (what's hidden, what's removed, what existing accounts, assistants, seats and per-person limits become) with a dry run, before writing it; (2) every new or changed text in `TEXTS-CR4.md`; (3) anything that changes a crisis reply or when it's sent.
> **Never relaxed:** crisis replies at every limit (FX2's M2 stays); the books balance to the micro; access control; "no write without a yes".

## Decided (Shehbaz, 4 Dec): replaces FX2's D1 and the plan limits

1. **Credits are the only limit.** Remove seats, seat types, plans, the publish limit ("Free publishes up to 3 assistants"), packages and every plan counter from the builder and from Ally admin. Everything consumes credits: building and testing from the builder's free balance, people chatting from the assistant's budget (as today).
2. **Each assistant's budget is split equally among its invited people.** $50 on an assistant with 10 invited people gives each $5. Adding or removing someone re-splits it at once (a removed person's unspent share returns to the pool). People on the list are those the owner invited to chat ("Who can use it"), not the team.
3. **Public chat-page and WhatsApp visitors** draw from the assistant's pool (what isn't shared out), with an **optional per-person cap** the owner sets.
4. **Everyone sees their own limit:** the builder sees their free balance and each assistant's budget (dollars, as D2: creator only); each invited person sees **their own share** on the chat page; co-owners keep "Enough / Running low / Used up" (D2).

D3 (reverse a grant, suspend, monthly renewal) and D4 (only the creator moves money) stay as built.

## 1. Remove (hide first, delete data later)

- Stop every check that isn't credits: seats and seat limits, plan publish limits, customer allowances, owner-side run limits, the CR3 cap. Remove their screens, nav items, copy and API routes (admin Plans & seats, the owner's Plan and usage, seat assignment). Keep the tables and data; mark them unused in `DATA_SCHEMA`. List every route and screen removed.
- Undo FX2's D1 deploy step (extra seats at deploy) if it hasn't run in production; say which.

## 2. The split

- Build on what exists: per-person limits (`settings.userLimits`), `end_persons`, `end_person_spend`, the reservation check.
- **Invited person's share** = (assistant budget not reserved for the pool) ÷ invited people, per month (the budget's period). Re-split on add or remove, in the same transaction as the list change; never below what a person has already spent this period (say how a negative share is handled).
- **Pool:** the owner chooses how much of the budget is kept for public and WhatsApp visitors (default: all of it if nobody is invited; otherwise a share the owner sets, e.g. 20%). Optional per-visitor cap (per day or month).
- At a person's limit: their own polite message, with the pack's crisis lines (M2's rules apply: the classifier still runs, crisis replies always go out).
- Alerts to the creator at 80% and 100% of the assistant's budget (already built in D3; keep), and a one-line note when a person reaches their share.

## 3. Screens

- **Builder:** Plan and credits becomes **Credits**: free balance, each assistant's budget, the pool and per-person share, who has used how much this month (names, not dollars, for people; dollars for totals). Set the budget, the pool share and the per-visitor cap in one place per assistant.
- **Invited person, on the chat page:** a small line or bar: "This month: 60% of your share left" and, when used up, the limit message. Plain words; no dollars (Stop 2 if you think dollars are better).
- **Ally admin:** Credits only (grants, reversals, suspend, renewal, Costs). No plans, seats or packages.

## Tests

- $50 and 10 invited people: each can spend $5; an 11th added → each $4.545…; one removed → shares grow; a removed person's unspent share returns.
- Public and WhatsApp visitors draw from the pool and stop at the per-visitor cap; invited people never draw from the pool.
- No seat, plan or publish-limit check anywhere (a route walk proves the old routes are gone or refused).
- At every limit, crisis replies still go out (M2's tests stay green).
- TF3's reconciliation script: the books still balance to the micro.

## Done when

- [ ] Plan, migration dry run and texts approved
- [ ] Seats, plans and limits gone from every screen and check; the split, pool and caps built; everyone sees their own limit
- [ ] `CHUNK-CR4-NOTES.md`, `PR-CR4.md`, the Progress row; PR opened with `gh`, CI green. Never merge
