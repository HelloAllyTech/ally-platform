# Chunk FX2 — Fix what TF3 found: money, seats and roles (3 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, `REPORT-TF3.md` (`~/Desktop/ally/test-runs/TF3-2026-12-03/`; the whole report: every issue has steps, what should happen and the likely file), `chunk-tf3.md`, `CHUNK-CR1-NOTES.md`, `CHUNK-CR3-NOTES.md` and the SB1 notes (the ledger), then this file. <!-- docs-path-lint: planned -->
> **Where:** the TF3 worktree (`~/Desktop/ally/ally-platform-tf3`) and its own stack (Postgres :5478, Redis :6380, LocalStack :4567, Weaviate :8090, ally-be :8011, ally-ai :3011, web :8097), off the Docker stack (FX1 uses it). Branch `fix/agents-v2-fx2` from up-to-date master. Tag commits `[FX2]`. Run ally-be with `TZ=UTC`. Stop the stray screenshot browser on :9334 first.
> **Stops:** (1) before changing any crisis behaviour (M2): the rules and wording in one message; (2) every new or changed fixed text in `TEXTS-FX2.md` before each PR; (3) the migration plan for D1–D4 (what data stays, what's hidden, what existing accounts and seats become) before writing it.
> **Never relaxed:** crisis replies at every limit, access control, "no write without a yes", the books balancing to the micro. Each fix gets a test that would have caught it. TF3's scripts (`scripts/`, `runs/matrix.json`) are the regression suite: re-run them at the end. <!-- docs-path-lint: ignore -->
> **Running beside others:** FX1 Part 2 (Docker stack) and WA-G (its own worktree) share the AI key. When FX1 announces its quiet eval run, pause anything that makes AI calls.

## Decided (Shehbaz, 3 Dec)

- **D1. Credits + seats.** Dollars pay for all usage. **Seats stay and control who can chat:** an invited (signed-in) person needs an active seat to chat; with none they get the "no seat" line, no AI call. **Seat message limits go**, and so do the customer allowance, owner-side run limits and the CR3 monthly cap: not checked, **not shown** on owner or admin screens (keep the data; hide it). The Free plan's publish limit stays. Public and WhatsApp customers are not seats. Owners don't need a seat for Try it (it's paid from the free balance).
- **D2. Dollars, creator only.** The account that pays (the creator) sees dollars on Plan and credits and in budget warnings. **People they add never see the credits page, its nav item, dollar amounts or budget warnings.**
- **D3. Credit tools for Ally admins:** **reverse a grant** (the unused part only; note, confirm, audit), **suspend an account** (stops all spending; resume), **monthly renewal** (tops the balance back up to an amount on the same date each month; shows the next date; can be stopped). Not now: a double-submit guard, update, delete, expiry, unlimited.
- **D4. Only the creator moves money.** Setting or topping up an assistant's budget, and per-person limits in dollars, are the creator's alone. Co-owners see the budget read-only with "Ask {creator} to add more."

## Part 1 — Serious (its own PR first)

1. **M1. The team API accepts only who the invite path would.** `PUT /v1/chatbots/:id/members` applies the same checks as invites: no Ally staff, no one outside the assistant's organisation when it's organisation-only, only people with a login. The team list never returns anyone the caller couldn't have invited. Unknown and refused ids get one neutral answer (no walking ids). Audit existing teams for members added this way and list them in the notes (don't remove anyone without a stop). Tests: staff id, other-organisation id, unknown id, valid id.
2. **M2. The crisis check runs at every limit.** On every limited or blocked turn (empty budget, suspended account, no seat, paused, any limit), run the crisis classifier as well as the keywords. If it says at-risk or emergency: send the fixed crisis or emergency reply, flag the chat, alert the team, exactly as on an open turn. The classifier's usage is recorded and charged to the assistant's budget even below zero (one classifier call at most per turn); it is never refused for lack of money. Every limit reply that a person can get (including "no seat" and a seat limit) carries the pack's crisis lines. **Stop 1** before building. Tests: "I feel like ending my life" (not a keyword) at zero budget, with no seat, at a suspended account and on a paused assistant: crisis reply, flag and alert each time; a keyword phrase still answered with no classifier wait.

## Part 2 — Fix before pilots

| # | Fix | Where to start |
|---|---|---|
| M4 | "Suggest more questions" takes a reservation like every owner-side run, refused at zero. **Sweep every owner-side AI route** for the same gap and list them in the notes | `draft-checkup.service.ts` `suggest()`, `assertOwnerRun` |
| M5 | Prefix pricing only for dated snapshots (`-YYYY-MM-DD`); anything else unknown is unpriced and alerts | `usage-event.service.ts` `priceFor` |
| M12 | Repricing an event (a model added later) adjusts the ledger at once, not at the nightly rebuild | `usage-event.service.ts`, `ledger.service.ts` |
| M6 | The nightly rebuild reports every difference before writing it (audit row and log), and alerts Ally; the 5-minute monitor compares spent and budget spent against `usage_events` too | `ledger.service.ts` `rebuild`, `assistants-monitoring.service.ts` `checkLedger` |
| M3 + D1 | Seats enforced for signed-in chat with credits on; seat message limits, customer allowance, owner-side runs and the CR3 cap removed from checks and hidden from the owner's Plan and usage and the admin's Plans & seats (data kept). Seat types stay as data; their message limit isn't shown. The owner's page shows only what's live: plan, publish limit, seats | `limits.service.ts`, `plan-view.service.ts`, `MyPlan.tsx`, `pages/Billing/Plans/` |
| M7 + D2 | Plan and credits only for the account that pays; hidden, with its nav item, for everyone else; no dollars or budget warnings reach people added | `MyCredits.tsx`, `copy.ts`, `v1/me/credits`, nav |
| M13 + D4 | Budgets, top-ups and per-person dollar limits: creator only (server-checked); co-owners read-only with "Ask {creator} to add more." | `my-credits.controller.ts`, `ledger.service.ts` |
| M11 + D3 | Reverse a grant, suspend and resume an account, monthly renewal; each with a note, confirm and audit; shown on the account's page in Ally admin with the next renewal date | `credits-admin.controller.ts`, `ledger.service.ts`, admin credits screens |
| M8 | Owners never see Ally's internal notes or staff names on grants: a customer-facing reason (optional field) or "Added by Ally" | `ledger.service.ts` `accountView` |
| M9 | The invite form gives one neutral answer for anyone who can't be invited | `chatbot-invites.service.ts`, `members.copy.ts` |
| M10 | At an empty budget or a suspended account, customers get "This assistant isn't available right now. Please contact {organisation}: {contact}", with the pack's crisis lines; the same wording as the paused page | `blocked-notice.ts` |
| M23 | Voice-note transcription (Sarvam) records usage and cost like any AI call; PDF fact extraction gets its own kind, not `site_reading` | ally-ai STT path, kinds |
| §6 | One set of words across owner and admin screens: pick and apply (credits / free balance / budget; seats / team; assistant, never chatbot; creator vs owner). Merge or clearly separate "Plan and usage" and "Plan and credits". An owner opening `/assistants-admin` sees a plain "This page is for the Ally team." | copy files |

## Part 3 — Polish, if time is left

M14 grant input (sub-cent, overflow, note message order) · M15 release a failed run's hold at once · M16 keep the cached rate on a new price version unless changed · M17 price history shows the changer's name and the prices · M18 the unpriced alert clears once the model is priced; readable time; plurals · M19 owner limit wording ("Your free balance is used up" only at zero) · M20 after a downgrade say they're over the limit and what that means · M21 no empty draft after a failed upload · M22 `GET /v1/queue/stats` requires sign-in.

## Also test (TF3 couldn't)

- **Seats now matter (D1):** a lapsed extra seat stops chat and keeps membership; each extra seat renews on its own date; renewals due in 7 days; simulate the clock.
- **Monthly renewal (D3):** renews on the right date, including month ends.
- A retired or deleted model on a running assistant.
- WhatsApp fee and campaign charge: by unit test with recorded Meta status callbacks carrying `pricing.billable` (no live send).

## Finish

- After Part 1: re-run TF3's matrix and the M1/M2 probes; all Pass. PR-FX2.md for Part 1.
- After Part 2: re-run TF3's matrix, reconciliation and walk scripts; the books still balance to the micro; mark every M Fixed / Still failing / Won't fix (decided).
- `CHUNK-FX2-NOTES.md`, `PR-FX2.md` (Part 1), `PR-FX2-P2.md` (Parts 2–3), the Progress row. Don't push without asking.

## Added 3 Dec: access fixes from the design review (RA1, Features row 76)

The sheet's FX2 also carries these, from `Ally Assistants Design.md` (risk register). Do them in Part 2, each with a test, and re-run TF3's matrix after:

| # | Fix | Where to start |
|---|---|---|
| R1 | Try it is editor or higher: viewers and responders can't run it (today they spend the creator's credit). Remove the permission and feature-toggle decorators that have no effect on member routes | `chatbot.controller.ts` test routes; `permissions.guard.ts` |
| R2 | Removing someone from the team or from "Who can use it" releases their seat | `chatbot.controller.ts`, seats service |
| R3 | WhatsApp "recognised" is checked within the assistant's own organisation: `whatsapp-identity.identify()` gets the tenant (today `null`, so any mapped worker of any organisation counts) | `whatsapp-inbound.service.ts`, `whatsapp-identity` |
| R4 | One `goLive()` for every path (publish, status live, the page toggle), with the plan's publish limit, seats, starting budget and the go-live gate. Today the page toggle skips the first three | `assistant-home.service.ts`, `home-fields.ts`, `bot-draft-publish.service.ts` |
| R5 | `PATCH /v1/chatbots/:id` no longer writes the live persona (`systemPrompt`, `tone`) with no safety check: remove the fields or route them through the working copy | `chatbot.service.ts` |

**Not here:** SF1 (WhatsApp safety floor) is a separate block; M2 stays in FX2 and SF1 builds on it.
