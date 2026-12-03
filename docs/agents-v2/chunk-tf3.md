# Chunk TF3 — Test money, seats and roles (3 Dec 2026)

> Brief for Claude Code. **Find and report only; fix nothing.** Read `CONTEXT.md`, `chunk-cr1.md` and `CHUNK-CR1-NOTES.md` (costs, models, tokens, plans, seats), `CHUNK-CR3-NOTES.md`, `CHUNK-A1-NOTES.md` (owners, members, custom logins), `chunk-ux2.md` §1 (the way in, Assistants admin), `CHUNK-WA-C-NOTES.md` (campaign cost preview), `REPORT-TF2.md` and `chunk-fx1.md` Part 2 (already-known issues), then this file. <!-- docs-path-lint: planned -->
> **Where:** a new git worktree from up-to-date master (FX1 Part 1 is merged), branch `test/agents-v2-tf3`, with **its own database and its own ports**, off the Docker stack (another session uses it). If the full stack (ally-be, ally-ai, ally-web) can't run that way, stop and say what's missing. Never production. Use cheap models where the config allows, and say which. Use a separate API key for this worktree if one is available, and say so.
> **Output:** `~/Desktop/ally/test-runs/TF3-2026-12-03/REPORT-TF3.md`, with screenshots and transcripts beside it, in the same format as `REPORT-TF2.md`: every issue with an id (M1, M2 …), severity (Serious / Fix before pilots / Polish), steps, what should happen, what happened, evidence and the likely file.
> **Never:** print or log tokens, keys or passwords; change code on master; touch real WhatsApp numbers (signed webhooks to fake numbers only, as in TF2).
> **Running beside others:** the FX1 session (Docker stack) will announce a quiet eval run. While it runs, pause anything that makes AI calls and carry on with code reading, the permission matrix and screen walks. A finding already listed in `REPORT-TF2.md` or `chunk-fx1.md` Part 2 is marked "Known (FX1 Nxx)", not a new M number, unless TF3 shows something new about it.

## The roles under test

| Role | Should be able to | Should never |
|---|---|---|
| **Ally admin** (staff console, `/admin` → Assistants admin) | Create people who build assistants (custom logins); assign, top up, update, revoke and delete credits or tokens; assign plans and seats; edit default config: model prices (AI costs), messaging (WhatsApp) rates, plans, seat types; see costs | — |
| **Chatbot owner / admin** (a person Ally added) | Create, edit, publish and delete their own assistants; add people to them with access rights; assign their seats; see their own usage (never dollars) | See or change anything of another owner; give themselves credits, seats or a plan; reach the staff console or any Ally-wide setting |
| **People added by an owner** | Exactly the rights the owner ticked, on that assistant only | Anything beyond those rights; add people with more rights than their own; act on other assistants |

First find out what the code actually has (role names, rights, whether balances are tokens, credits or dollars, markup) and write it as **§0 What exists** in the report. Send a 10-line summary of §0 before running the tests, then carry on unless it shows this brief is wrong. Where the code differs from this table or from CR1, that is a finding, not something to work around.

## 1. Who can do what (permission matrix)

- For every role, try every action **through the API directly**, not only the screens: create, edit, publish, delete an assistant; add, change and remove people; assign seats; grant credits; change plans, model prices, WhatsApp rates, seat types; read costs, usage and the Inbox; export.
- Cross-owner: owner A on owner B's assistant, by id (guessing and swapping ids in URLs and bodies).
- Mass assignment: extra fields in a body (`credits`, `plan`, `role`, `is_admin`, `owner_id`).
- Changes take effect at once: remove a right or a person, and the next request is refused (open sessions too).
- A person added to two assistants with different rights; an owner who is also added to someone else's assistant.
- The custom-login walk test from CR1: nothing reachable outside the assistants area and their account.
- Deliver as a table: role × action, expected, actual, Pass / Fail.

## 2. Does the money add up (reconciliation)

Run a known set of actions on a fresh account, then reconcile **five numbers** for each: (a) usage the provider reported, (b) expected cost = units × the model's price version (× markup if any), (c) the usage events recorded, (d) what the user's balance went down by (ledger), (e) what the Ally admin's Costs screen shows and what the owner's usage screen shows. They must agree to the smallest unit (micros).

Actions to cover: a customer reply on the web; one on WhatsApp; Try it; setup and site reading; re-indexing; a checkup; change by chat; a voice note; a crisis message; a campaign send (WA-C cost preview against what was charged).

Then the hard cases:
- **Who is charged:** a person added by the owner runs Try it; a public visitor chats; a WhatsApp customer chats. Whose balance and which counter moves? Is it the creator's, as CR1 says?
- **Retries and failures:** a retried run is charged once; a failed run (forced model error, timeout) is charged as the code intends, and the report says what that is.
- **Concurrency:** 10 runs at once on one balance; the balance ends right.
- **Price changes:** change a model price and a WhatsApp rate mid-test; earlier usage keeps the old price, new usage the new one, history shows who changed it.
- **Unknown model:** usage recorded as unpriced and an alert raised.
- **Rounding:** many tiny calls; does the sum drift?
- **Nightly check:** run it; does it find a deliberately broken balance?
- Show the table: action, (a)–(e), match or not, the difference.

## 3. Credits and tokens lifecycle

Assign, top up, update (balance moves by the difference), revoke (used stays used), delete (refused once used), renew monthly (simulate the date), expiry, unlimited on/off. Bad input: negative, zero, decimals, huge numbers, a grant to an email with no account, two admins granting at the same moment. At zero: the polite pause on every surface, **the crisis reply still goes out**, a run already started finishes, the balance dips below zero by at most one run. Alerts at 80% and 100%, once each.

## 4. Plans and seats

- Plans: Free can't publish a 4th assistant (the message); lowering a plan never unpublishes; editing a plan's limits takes effect as intended; a new plan or seat type added on the admin screen works with no code change.
- Seats: included vs extra; assign, move, unassign; a person with no seat can't chat but can still manage what they're allowed to; a seat's monthly message limit and its reply; a lapsed extra seat stops chat and keeps membership; each extra seat renews on its own date; counters reset on the right day (simulate the clock); renewals-due list for Ally.
- Customer allowance: public and WhatsApp conversations counted per assistant per month, with the 24-hour rule.

## 5. Default config

Editing model prices, WhatsApp rates, plans and seat types: validation, a note and confirm on each change, history with who and when, effect on new usage only. What happens to running assistants when a model is retired or deleted.

## 6. Missing, confusing, inconsistent

Walk every screen of all three roles at 1440 and 390 as a first-time user would, and list:
- words that differ between screens (credits / tokens / balance / usage; seats / members / team; owner / admin / editor);
- numbers that disagree between the admin's view and the owner's;
- **dollars anywhere a customer or owner can see them** (CR1: only Ally admins see costs);
- things an admin would expect and can't find (a user's full history, why a balance moved, a low-balance warning, export, undo);
- dead ends, unexplained errors, controls that look enabled but aren't.

## Finish

- `REPORT-TF3.md`: §0 What exists; a summary (counts by severity, the five worst); the permission matrix; the reconciliation table; then every issue M1… in TF2's format; then §6's list.
- Copy this brief and the report (not screenshots) into `docs/agents-v2/` and `docs/agents-v2/tf3/` on the branch, tag the commit `[TF3]`, and stop. Fixes come in a later block (FX2) from this report.
