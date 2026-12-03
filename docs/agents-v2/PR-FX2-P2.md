# [FX2] Parts 2–3: credits and seats, money for the creator only, and what TF3 found

Parts 2 and 3 of `chunk-fx2.md`, with the Stop 3 answers (3 Dec). Every finding from `REPORT-TF3.md` is marked Fixed, Still failing or Won't fix in `CHUNK-FX2-NOTES.md` ("Results"). Every new or changed text is in `TEXTS-FX2.md` (T5–T54).

**This branch also carries Part 1** (M1, M2), which is its own PR, #465. Review Part 2 from `cde309d8f` on, or merge #465 first.

## Decisions built

**D1. Credits plus seats.**
- Seats now decide signed-in chat with credits on: no usable seat gives `no_seat`, which gets M2's crisis check.
- Owner and admin screens no longer show what isn't checked: the monthly cap, setup runs, customer conversations and seat message counts. The data is kept, and turning credits off brings the CR1 view and checks back together.
- The cap no longer emails "your assistants stopped" when nothing stopped.

**D2, D4. Money is the creator's.**
- Only the creator sees dollars and sets budgets and per-person limits.
- Co-owners see "Enough / Running low / Used up" and "Ask {creator} to add more."
- Editors, responders, viewers and non-payers get 403, and the web draws nothing.

**D3. Ally's credit tools.** Reverse a grant (its unused part), suspend and resume an account, and monthly top-ups of the free balance (an hourly job, idempotent per month, month ends handled).

**Stop 3 answer 3.** The creator's assistants list warns when a budget is under a fifth or used up. The 50/80/95% emails already went.

## Fixes

- **M4:** every owner-side AI call reserves and is gated, so "Suggest more questions" went from unlimited to gated.
- **M5:** an unlisted model is unpriced and alerts, never priced as a prefix.
- **M6:** the nightly rebuild reports what it corrected, and the monitor sees drift.
- **M12:** repricing fixes the books at once.
- **M7, M8, M9, M10, M11, M13:** see the notes.
- **R1:** Try it is editor or higher.
- **R2:** removing someone frees their seat, through an event plus a backstop when a seat is next needed.
- **R3:** "recognised" means the assistant's own organisation.
- **R4:** one `goLive()` for publish, the status switch and the page toggle. The toggle had skipped the publish limit, seats and budget.
- **R5:** `PATCH` refuses `systemPrompt` and `tone`.
- **M23:** voice notes (Sarvam or Whisper) are recorded as `voice_note` on the assistant's budget, and an uploaded document is `document_reading`.
- **§6:** "assistant", never "chatbot", on these screens; "Credits" and "Plan and seats"; `/assistants-admin` tells an owner "This page is for the Ally team."
- **Part 3:** M14–M20 and M22.

**Found while testing.** With `sharedStoreWrites` off, **campaign and reminder WhatsApp fees were never charged**: the fee lookup read only the shared store. It now falls back to WhatsApp's own tables.

## Migrations

| Migration | What it does |
|---|---|
| `1992900000000-CreditToolsReverseSuspendRenew` | grant owner note and reversal link, account suspension, renewals |
| `1993000000000-AddLedgerDriftAlertKind` | the `ledger_drift` alert kind |
| `1993100000000-AddVoiceNoteAndDocumentReadingUsageKinds` | two usage kinds (CHECK constraint only) |

All three are additive; each `down` folds new rows back first.

## Deploy order

1. Migrations.
2. `npm run build && npm run billing:seats-fx2 -- --dry-run`. Check the list: assistant, creator, seats before → after, and extra seats noted "FX2 deploy". On TF3's data it lists 4 assistants and 3 extra seats.
3. The same without `--dry-run`.
4. Then credits on.
5. Confirm `sharedStoreWrites` is on in production.
6. Add `sarvam / saarika` with a per-minute price in Models.

## How it was tested

- Unit and Postgres specs for every fix. Each fix's test fails without it, checked for M15 and R2. ally-ai `test_voice_notes.py`. Web tests for each screen.
- TF3's scripts re-run on the TF3 stack:
  - Permission matrix with FX2's expectations: 368 checks, all as designed.
  - Route walk over 322 routes: 4 changes, all intended.
  - Reconciliation: no drift; charges equal builder plus budget spending to the micro.
  - Screen walk of the changed screens.

## Not in this PR

- **M21** (a stray empty draft after a failed upload) needs a repro.
- **R1's decorator clean-up:** no behaviour change, and the decorators carry the JWT guard.
- **The chat page's own rate limits** still turn a non-keyword crisis message away before the engine. Proposed: the classifier there, at one call per person per hour. Waiting for a yes.
- `dashboard-parity.pg.spec.ts` fails 3 tests on this branch before these changes too; it's unrelated.

Manual: proposal 0bb69d8b-cce7-465f-93cf-8d3e60151d1a

Two more proposals cover the other pages: Try it for editors (4450e588-d12a-4f8d-acce-e3b051b702c0) and Ally admin's credit tools (2e428a83-7d0b-4cb3-8a05-343d126e53b3).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
