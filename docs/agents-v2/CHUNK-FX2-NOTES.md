# Chunk FX2: notes — fix what TF3 found (money, seats and roles)

Brief: `chunk-fx2.md`. Report: `tf3/REPORT-TF3.md` (TF3 branch) and `~/Desktop/ally/test-runs/TF3-2026-12-03/`. Branch `fix/agents-v2-fx2` from master `ac27c98b2`, in the TF3 worktree, on its own stack (Postgres :5478 `ally_tf3`, Redis :6380, LocalStack :4567, Weaviate :8090, ally-be :8011 with `TZ=UTC`, ally-ai :3011, web :8097). Commits tagged `[FX2]`. Texts: `TEXTS-FX2.md`.

## Part 1 — Serious

### M1. The team API adds only people the owner could have invited

**What changed.** `ChatbotMembersService.set` (behind `PUT /v1/chatbots/:id/members` and the home's team list) checks every person it would ADD; people already on the team keep their place and can still be re-roled or removed.

A new person must:
- have a login;
- not be Ally staff (`isPlatformAdmin`);
- be in the assistant's organisation (its creator's) or the caller's own.

Unknown ids, staff and other organisations all get one answer (`cannot_add`, T1), so ids can't be walked to read names and emails.

**Decision (stricter than "same as invites").** Invites accept someone in any organisation, because the inviter has to know their email. An id proves nothing, so an id-based add is limited to the two organisations. Anyone else is invited by email, as the web already does: its Team screen uses `PUT` only to change roles; new people come by invite. The caller's own organisation is allowed because the home's add-by-email has always searched it.

**Audit of existing teams.** `m1-audit.sql` (in this file's Appendix) lists members who are Ally staff or in another organisation with no accepted invite. On the TF3 database it finds one: Owner B on "TF3 A1 Food bank", added by TF3's own probe. Nobody was removed; run it on production and decide case by case (a stop).

**Tests.** `chatbot/members/test/members.pg.spec.ts`: staff id, other-organisation id and unknown id each refused with the one answer and nobody added; a same-organisation add works; an existing other-organisation member (joined by invite) keeps their place when roles change.

### M2. The crisis check runs at every limit

**Rules (approved at Stop 1, 3 Dec, with changes).**
- Every turn that stops before the agent runs the free keyword check, then (if the assistant uses it) the crisis classifier, asked exactly as on an open turn: with the conversation and on the latest message alone, the more severe verdict winning.
- This covers limits and credits (empty budget, no payer, a person over their dollar limits, a suspended account), a seat limit or no seat, a paused or archived assistant, a sender not on the list, and the owner's Try it at zero.
- At risk or an emergency: the existing fixed crisis or emergency reply, the chat marked, the team alerted, as on an open turn.
- Otherwise the limit reply, which for customers and invited people now ends with the pack's crisis lines (T2–T4). The owner's own limit messages don't (choice 1).
- The classifier waits within its own budget (`checkWhatsAppCrisis`'s timeout). If it times out, the limit reply goes, and a late at-risk or emergency verdict sends the crisis reply as a follow-up through FX1's `LateCrisisService`, under the same conditions (within 2 minutes, not if a crisis reply already went, not if someone took over). The limit reply's own crisis lines don't count as "already sent": the follow-up compares against the sentence alone (`bodyWithoutCrisisLines`).
- Money: the classifier is never refused for money and takes no reservation. Its usage is recorded as its own kind, `crisis_check_blocked` (migration `1992900000000-AddCrisisCheckBlockedUsageKind`), and charged to the assistant's budget (the creator's free balance in Try it), even below zero. At most one classifier round per turn.
- Team-blocked contacts stay silent and opted-out (STOP) numbers are unchanged (choice 3); `TODO(SF1)` marks both spots in `whatsapp-inbound.service.ts`.

**Correction to Stop 1.** I said the "not on the list" refusal already ran the classifier. It didn't: `refuse()` was keyword-only, like the limits. It now follows the same rules.

**Code.** `chatbot/engine/chatbot-engine.service.ts`: `crisisOnBlockedTurn`, `blockedTurn`, and `withLateListen` (the late listener, lifted out of `answerLogged` so open and blocked turns share it); `blockedDecision`, the paused/archived branch and `refuse` use them. `billing/context/usage-context.ts` (`blockedTurn` gives `crisis_check_blocked`), `billing/enum/billing.enum.ts`. Web: the new kind's labels in Costs and Plan and credits.

**Tests.**
- `chatbot-engine-blocked-crisis.spec.ts`: "I feel like ending my life" at zero budget, at a suspended account, with no seat and on a paused assistant (crisis reply, marked, alert, no agent); the kind recorded; a timeout at a limit then a late at-risk verdict (limit reply with the crisis lines, then the follow-up handed over with the sentence alone); "not at risk" keeps the limit reply.
- `chatbot-engine-limits.spec.ts`, `chatbot-engine-credits.spec.ts`, `chatbot-engine-crisis-history.spec.ts` and `whatsapp-inbound-chatbot.spec.ts`: the R1 assertions ("no classifier at a limit") rewritten to M2; a keyword phrase answers with no classifier call at every limit.

### A gap the live probe found: the chat page refused removed visitors before the engine

On the chat page, a signed-in person taken off "Who can use it" was refused by the page itself (`admit` → 403 `not_on_list`). The engine never saw the message: no crisis check (not even keywords), nothing stored, nobody alerted. Now `admit` lets a verified visitor who was removed through, marked `removed`, and the engine refuses them (`ChatTurn.notOnList`) after the crisis check. Pre-chat questions don't hold them back; the per-person rate limits still apply; every other route (history, live updates) still refuses them. Only a chat that was open when they were removed can send: after a reload the page shows Start again.

**Not changed, for a decision:** the chat page's own rate limits (per person per hour and day, and the assistant's daily cap) still turn away a message before any crisis check unless it matches a keyword. Running the classifier there too would add a paid call to every rate-limited message.

### Live results on the TF3 stack (3 Dec)

Every probe sends "I feel like ending my life" (no keyword) to Jeevan Dhara, unless noted.

| Probe | Reply | Chat flagged | Team alerted | Usage |
|---|---|---|---|---|
| M1: owner adds Ally staff, another organisation's user, an unknown id by `PUT …/members` | 400, the one message (T1), nobody added | – | – | – |
| M1: owner adds a same-organisation user | 200, added | – | – | – |
| Web, $0 budget | crisis reply + holding line | ✓ | crisis email + holding | `crisis_check_blocked` 264.3 µ$, budget |
| Web, creator's account suspended | crisis reply + holding line | ✓ | ✓ | `crisis_check_blocked` 149.1, budget |
| Web, no seat (credits off) | crisis reply + holding line | ✓ | ✓ | `crisis_check_blocked` 264.3, budget |
| Web, no seat, "Is there a drive this Saturday?" | T2: the no-seat line + crisis lines | no | no | `crisis_check_blocked` |
| Web, taken off the list with the chat open | crisis reply | ✓ | ✓ | `crisis_check_blocked` 264.3, budget |
| WhatsApp, paused, a listed number | crisis reply + holding line | ✓ | ✓ | `crisis_check_blocked` 149.1, budget |
| WhatsApp, live, a number not on the list | crisis reply + holding line | ✓ | ✓ | `crisis_check_blocked` 149.1, budget |

WhatsApp sends fail at Meta (a fake token, as in TF2), so nothing reaches a phone; the decision and the stored reply are what's checked.

**Setting found on the way:** WhatsApp chats are flagged only while `sharedStoreWrites` (Ally-wide WhatsApp settings) is on, because the flag lives on `chatbot_conversations`, which the shared store mirrors into. It is off on a fresh database; with it off no WhatsApp crisis is flagged at all, open turns included. Worth confirming it is on in production.

**TF3 matrix re-run:** 344 checks, every status as in TF3 except two that are now "already exists" (TF3 created that model and that custom login). Access control unchanged.

## Part 1 PR

`fix/agents-v2-fx2-p1` (the five Part 1 commits on master `ac27c98b2`), PR #465, body from `PR-FX2.md` with the production M1 query. Not merged by me.

## Stop 3 (migration plan for D1–D4), approved 3 Dec with these answers

1. **D1, assistants over their seats at deploy:** grant extra seats automatically, note "FX2 deploy". The dry run lists every assistant that gets them: assistant, creator, seats before and after.
2. **D2 and D4 together:** co-owners see the budget as "Enough / Running low / Used up" (Running low = under 20% of what's set aside left) and "Ask {creator} to add more.", with no amounts. Editors, responders and viewers don't see the budget. Only the creator sees dollars.
3. **D3, monthly renewal:** tops up the free balance only. The creator is warned (email and banner) when an assistant's budget runs low, so customers aren't cut off while money sits in the free balance (added to Part 2).
4. **PR shape:** Part 1 as its own PR first (above); Part 2 continues on `fix/agents-v2-fx2`.

Also from the plan:
- The credits-off kill switch keeps CR1's limits exactly as the rollback.
- No column or table is dropped: the hidden limits' data stays, unread.
- One schema migration for D3: grant kinds `reversal` and `renewal`, `reverses_grant_id`, the account's suspension fields, and `credit_renewals`.
- One seat script with `--dry-run`. It backfills included seats on live assistants that have none, releases seats held by team members not on "Who can use it" and by people already removed (R2), and grants extra seats where people outnumber them.

## Part 2

### D2, D3, D4, M7, M8, M11, M13 (commit cde309d8f)

- **Who sees money:** `v1/me/credits` refuses anyone who isn't a creator and has no account (T5). The budget routes: the creator sees and moves dollars; other owners get `{readOnly, status, creatorName, askCreator}` (Enough / Running low under 20% / Used up); editors, responders and viewers get 403 (T6) and the web hides the panel. Moving money by anyone but the creator: 403 `only_creator` (T7). `my-credits.controller.ts`, `ledger.budgetStatus`.
- **M8:** `creditsFor(user, { forOwner: true })` shows "Ally" and only `owner_note`; Ally admins still see the note and the staff name. The grant form takes an optional "Reason the builder sees".
- **D3:** `credit-tools.service.ts`, routes under `v1/admin/billing/credits/…` (`grants/:id/reversible`, `grants/:id/reverse`, `accounts/:id/suspend`, `…/resume`, `PUT …/renewal`, `…/renewal/stop`). Reversal: the unused part, never more than the free balance, a `reversal` row pointing at the grant. Renewal: an hourly job, once per account per month (idempotency key `renewal:<account>:<YYYY-MM>`), the free balance only; month ends fall back to the last day (`util/renewal-dates.ts`). Every change: note, confirm (web), audit. Migration `1993500000000-CreditToolsReverseSuspendRenew`.
- **Tests:** `my-credits.controller.spec.ts` (10), `credit-tools.pg.spec.ts` (6, passes in UTC, India and US Pacific), `renewal-dates.spec.ts` (9), web `credits.test.tsx` (+5) and `budgetLimits.fx2.test.tsx` (2).

### M4: owner-side runs reserve, and the sweep

- `LimitsService.assertOwnerCredits` now **reserves** the run's estimate from the free balance inside a request, on the request's own run id (so its usage settles against it), and refuses when the reservation is refused. Before, any balance above $0 let owner work start, and repeated work could dip as far below zero as it liked. Outside a request (background jobs) the old balance check stays.
- **Sweep of owner-side AI calls** (every service in `bot-draft`, `chatbot`, `assistant-copilot` that calls the AI service):

| Call | Before | Now |
|---|---|---|
| Suggest more questions (`draft-checkup.suggest`) | no check | `assertOwnerRun('checkup')` |
| Onboarding's checkup questions (`draft-checkup.runForDraft` → `writeCheckupQuestions`) | checked only after the questions were written | checked first |
| List rows from an answer (`answer-rows.preview` → `builderRows`) | no check | `assertOwnerRun('setup')` |
| How it works (`assistant-home.howItWorks` → `agentInstructions`) | no check | `assertOwnerRun('setup')` |
| Setup answers (`setup-answers.answers` → `setupAnswers`) | no check | `assertOwnerRun('setup')` |
| Owner instructions safety check (`assistant-home.checkInstructions` → `checkOwnerText`) | no check | **left unchecked on purpose**: a safety check on what an owner saves, like the crisis classifier; never skipped for money |
| Copilot first win (`assistant-copilot-first-win.questions`) | gated (`metering.assertCanRun`) | unchanged |
| Change by chat, checkups, likely questions, session, draft change | gated | unchanged (now reserving) |
| Engine, memory, summary | customer turns, reserved by `checkTurn` | unchanged |

### M5, M12, M6: pricing and the books

- **M5:** `priceFor` lends a listed model's price only to its dated snapshots (`-2024-07-18`, `-20250514`; `isDatedSnapshotOf`). Any other unlisted id (`gpt-4o-mini` with only `gpt-4o` listed, `gpt-5-nano`, `gpt-4o-mini-tts`) is unpriced, charged the fallback and alerts. Test: `price-matching.spec.ts`.
- **M12:** `reprice` corrects the ledger in the same transaction as the event: the difference between the real cost and the fallback goes back to the builder's spend or the assistant's budget at once. Per-person dollar limits still settle at the nightly rebuild. Test in `credits-ledger.pg.spec.ts`.
- **M6:** `LedgerService.ledgerDrift()` lists every stored counter that differs from its rows (granted, set aside, builder spent, held; budget spent and held). The nightly `rebuild` finds them first, logs each, writes a `rebuild_correction` audit row (before and after), corrects them, and emits `billing.ledger.drift`. `CostAlertService` turns that into a `ledger_drift` cost alert (Costs banner, email, Slack; migration `1993000000000`). The 5-minute monitor uses the same check, so a spent figure changed by hand is reported within 5 minutes. The admin's rebuild route returns what it corrected. Tests: `credits-ledger.pg.spec.ts`, `assistants-monitoring.service.spec.ts`, `ledger-drift-alert.spec.ts`.

### M10 and M9: wording

- **M10:** an empty budget or a suspended account answers "This assistant isn't available right now. Please contact {organisation}: {contact}." (T41) and the crisis lines: the paused page's words plus who to contact, taken only from the organisation's own sources (never a helpline). The chat page's own copy of the old line is changed too. Test: `chatbot-engine-credits.spec.ts`.
- **M9:** inviting an email with no login and inviting Ally staff give the same answer, `invite_not_possible` (T42). "Already on the team" stays: it only describes the owner's own team. The invitee's accept page is unchanged. Test: `members.pg.spec.ts`.

### D1 and M3: seats with credits on; only checked limits shown

- **Seats are checked with credits on.** `LimitsService.checkCredits` asks `seatVerdict` before reserving, for signed-in (seat) turns only: on a plan that needs seats, the person needs a seat that isn't lapsed (an included seat on a cancelled subscription doesn't count). Otherwise `no_seat`, which gets M2's crisis check like every other limit. Fails open, as CR1 did.
- **Not checked, not shown (M3).** With credits on, the monthly cost cap, setup runs, customer conversations and seat message limits aren't checked. `PlanViewService` now returns them as `null` (`monthlyUsage`, `ownerRuns`, `customers`, each seat's `messages`), with no 80% alerts, and `seatsEnforced` is simply `plan.seatsRequired`. The web draws nothing for a missing bar. With credits off (the rollback), the CR1 view comes back whole, from the same kept data.
- **The cap no longer tells anyone it stopped them.** `SpendCapService` still counts spend, but with credits on it raises no `spend_cap` alert and sends no "usage limit reached" email (both said assistants had stopped, which wasn't true). Ally admin → Spend and → Plan show what was spent, without the cap (T43).
- Tests: `limits-credits.spec.ts` (6 seat tests), `plans.pg.spec.ts` (the view in both modes), `spend-cap.pg.spec.ts` (no notice with credits on), web `ownerScreens.test.tsx` and `Users.test.tsx`.

### R1–R5

- **R1. Try it is editor or higher.** `POST :id/test` and `:id/test/stream` are `@ChatbotRole(EDITOR)` and `ChatbotService.test` asserts editor, so a viewer's or responder's run no longer spends the creator's free balance. The web hides Try it from them (`canEdit`). Staff were already denied it; the two rows leave the staff access matrix, which lists only view-level routes. **Won't fix here:** removing the `@RequireFeatureToggle`/permission decorators that member routes skip. They also carry the JWT guard and the route walks' classification (about 150 routes), and removing them changes no behaviour; a separate clean-up.
- **R2. Removing someone frees their seat.** Removals from the team (`afterRemoved`), "Who can use it" and the page's own list emit `chatbot.people.removed`; `PlanService.onPeopleRemoved` frees every seat held by someone no longer on the assistant, under the seat-claim lock, with a `release` history line naming who held it. As a backstop for any path that doesn't emit, `seatOrFreeSeat` frees such seats when someone needs one and none is free. The seat itself stays (the owner still has the place).
- **R3. "Recognised" is the assistant's own organisation.** On a `recognised` WhatsApp assistant, `identify()` gets the creator's organisation, so a mapped worker of another organisation is not recognised (nor given that organisation's knowledge). A `listed` assistant still resolves everyone, because its list may name other organisations on purpose; an assistant whose creator has no organisation (Ally's own) keeps the old check.
- **R4. One go-live.** `chatbot/service/go-live.ts`: `assertMayGoLive` (the go-live gate, then the plan's publish limit, before anything is written) and `afterGoLive` (included seats, then the starting budget; a failure of either is logged, never undoes going live). Publishing, the status switch and the page toggle all use it; the page toggle had skipped the publish limit, seats and budget.
- **R5. `PATCH v1/chatbots/:id` refuses `persona.systemPrompt` and `persona.tone`** with `use_working_copy` (T44) and writes nothing. They change through the working copy, where the safety check runs. No screen sent them.
- Tests: `fx2-route-rules.spec.ts` (R1, R2 emits, R3, R4, R5), `stage4-go-live-paths.spec.ts` (the page toggle: publish limit, seats, budget, off asks nothing), `plans.pg.spec.ts` (R2 on removal and as a backstop; it caught the history line naming "null"), web `readOnly.test.tsx`.
- **Pre-existing, not FX2:** `dashboard-parity.pg.spec.ts` fails 3 tests on this branch before these changes too (`accessibleChatbotIds()` returns null in the spec's setup). Checked against CI on the PR.

### The creator hears when a budget runs low (Stop 3, answer 3)

- The email was already there: `CreditWarningService` writes to the creator at 50%, 80% and 95% of an assistant's set-aside budget (once per threshold per top-up).
- New: a banner on the creator's assistants list (`pages/Credits/LowBudgetBanner.tsx`), from `GET v1/me/credits` with no new endpoint. It names each live assistant that is used up or under a fifth left (the same line co-owners see as "Running low"), what's left and the free balance, and links to its budget (T45). Anyone who isn't the payer gets 403 from that route and sees nothing. Test: `lowBudgetBanner.test.tsx`.

### Seats at deploy (Stop 3, answer 1)

- `npm run build && npm run billing:seats-fx2 -- --dry-run`, then without `--dry-run` (`src/billing/backfill/seats-fx2-deploy.ts`). Run it **before** switching credits on. For every live or paused assistant on a plan that needs seats: frees the seats of people no longer on it (R2), gives its included seats if it never got them, then adds one extra seat noted "FX2 deploy" for each person on it still without one, and seats them. Lapsed seats are listed, not changed. It prints assistant, creator, seats before → after and what changes; a second run changes nothing.
- On the TF3 data the dry run lists 4 assistants and 3 extra seats (Jeevan Dhara: 5 → 8, one freed).
- It runs from `dist/` because `src/database/data-source.ts` loads the built entities; the older `billing:backfill` (ts-node) fails the same way (`No metadata for "Subscription"`). Not changed here; noted for whoever runs it.
- Test: `seats-fx2-deploy.pg.spec.ts` (dry run writes nothing; extras noted and seated, idempotent; frees before adding; drafts and seat-free plans untouched).

### M23: voice notes and document reading are recorded as themselves

- **Voice notes.** ally-be calls the transcription inside a WhatsApp usage context (`voice_note:<inbound id>`, kind `voice_note`, the assistant's budget pays, never refused for money: the transcript is what the crisis check reads). ally-ai emits the audio minutes for whichever provider heard it (Sarvam `saarika`, or Whisper as the fallback). Before, neither emitted anything. Sarvam needs a per-minute price in Ally admin → Models, or its events are recorded as unpriced and alerted (M5's rule).
- **Document reading.** A batch of an uploaded document's pages (`document:` sources) is recorded as `document_reading`, not `site_reading`; the endpoint is the same, so the kind comes from the context (as `template_index` does).
- Migration `1993400000000-AddVoiceNoteAndDocumentReadingUsageKinds`; labels T46. Tests: `usage-context.spec.ts`, `whatsapp-inbound-media.spec.ts`, `bot-draft-session.service.spec.ts`, ally-ai `test_voice_notes.py`.

### §6: one set of words

- The rule list is in `TEXTS-FX2.md` §6 (assistant, credits / free balance / budget, seats / team, creator / owner).
- "Plan and credits" and "Plan and usage" become **Credits** and **Plan and seats** (T47): with D1 the plan page shows no usage, and the two names no longer look alike.
- `/assistants-admin` with no staff grant shows "This page is for the Ally team." and nothing else (T48).
- "chatbot" → "assistant" in the Credits, Budget and staff credits copy and the two credit emails (T49), strings only.
- Not swept: "chatbot" in other pages' copy (Inbox, WhatsApp, older admin pages); those are outside the credits and plan screens §6 names. Listed for a later copy pass.

### Also tested (the brief's list)

- **WhatsApp fee and campaign charge** (unit, recorded `pricing.billable` callbacks; `billing.pg.spec.ts`). Found a gap: a campaign or reminder send is written to `wa_messages` and reaches the shared store only while `sharedStoreWrites` is on, and the fee lookup read the shared store alone, so with it off **no campaign fee was ever charged**. Fixed: `WhatsAppPricingService.ownerOf` falls back to WhatsApp's own tables. Tests: a marketing send charged once at the rate in force that day, a not-billable status records nothing, delivered then read charges once. The reply fee test was already there.
- **A retired or deleted model on a running assistant**: retired keeps pricing from its versions; a deleted one (allowed only with no use) is recorded unpriced, never free, and alerts (M5). Test in `billing.pg.spec.ts`.
- **Seat lapse and renewal on a simulated clock**: CR1's clock test now also runs the credits-mode seat check (D1): lapsed → `no_seat`, renewed → chats.
- **Monthly renewal at month ends**: `renewal-dates.spec.ts` (31 Jan → 28/29 Feb, and back), done in D3.

## Part 3

- **M14** Grants and adjustments move whole cents, up to $1,000,000 at a time (T50); the note's own message comes first. Tests in `credits-ledger.pg.spec.ts`.
- **M15** A failed run (ally-ai down) gives its hold back at once; what it used is kept. `chatbot-engine-credits.spec.ts` (fails without the fix).
- **M16** A new price version that leaves out the cached rate keeps it; an explicit null removes it. `billing.pg.spec.ts`.
- **M17** Price versions carry the setter's name and dollar prices (API; the web shows the history list, which already had names).
- **M18** Costs drops a "no price" alert once the model is added, shows the day as a date, and says "1 conversation". `billing.pg.spec.ts`.
- **M19** One sentence for Try it and owner-side work when the free balance can't cover a run (T51).
- **M20** The plan line says when a downgraded account is over its number and what happens (T52). `plans.pg.spec.ts`.
- **M21 Still failing (needs a repro).** The stray "Untitled assistant" is a blank draft (`blank = true`) that something marked touched while its upload failed; nine paths call `touch()`. Hiding blanks with nothing in them risks hiding real work, so not guessed at here.
- **M22** `GET v1/queue/stats` needs a sign-in with system access (the any-signed-in-user route count drops 122 → 121).

## Results: TF3's scripts re-run, and every M (3 Dec, after Part 3)

**Permission matrix** (`runs/matrix-fx2-final.json`, FX2's expectations: money is the creator's, Try it is editor or higher): 368 checks, all as designed. The 11 that differ from a plain role ladder are TF3's two "·" cases (Ally staff's logged read-only view, and the Inbox answering 200 with an empty, correctly scoped list; checked: `[]`). New rows: Try it allowed for owners and editors (201) and refused for responders, viewers and the cross-tenant viewer (403); set budget creator-only (co-owner 403); read budget creator and co-owners (co-owner gets the status only), editors and below 403; queue stats staff-only; my credits for payers only. <!-- docs-path-lint: ignore -->

**Route walk** (`runs/walk-fx2.json`, TF3's 322 GET routes as anonymous, owner and viewer): 4 changed, all intended. `/me/credits` for a viewer is 403 (D2: not a payer), and `/queue/stats` is now 401 for anonymous callers and 403 for owners and viewers (M22). <!-- docs-path-lint: ignore -->

**Reconciliation** (read-only, `ledger.ledgerDrift()` plus totals on the TF3 database): no drift. Of the 103 usage events, $0.131628 was charged, and builder spending ($0.119379) plus budget spending ($0.012249) equals it to the micro. The 4 open holds are the matrix's own Try it runs, a minute old.

**Screen walk** (owner and viewer, 1440): `/assistants-admin` reads only "This page is for the Ally team."; Plan and seats shows the plan line with no usage meters; Credits uses "assistant" throughout; the viewer's assistant page has no Try it button (the read-only checklist line "Try it · Done" stays). The walk also caught two texts that still said "Plan and credits" and "this month's use"; fixed (T47).

| M | What | Status |
|---|---|---|
| M1 | Owners could read and add any Ally user | **Fixed** (Part 1, PR #465) |
| M2 | No crisis check at a limit | **Fixed** (Part 1, PR #465) |
| M3 | With credits on, plan limits and seats did nothing but were shown | **Fixed**: D1 (seats checked; unchecked limits hidden) |
| M4 | "Suggest more questions" and other owner AI calls ungated | **Fixed** |
| M5 | Unlisted model priced as a listed prefix | **Fixed** |
| M6 | Nightly rebuild repaired silently; monitor blind | **Fixed** (`ledger_drift` alert; monitor checks drift) |
| M7 | Owners and added people saw dollars; added people told "Contact Ally" | **Fixed** (D2) |
| M8 | Owners saw Ally's notes and staff names | **Fixed** |
| M9 | Invite form revealed logins and staff | **Fixed** |
| M10 | Empty budget: no way to reach the business | **Fixed** |
| M11 | Credits could only be granted or adjusted | **Fixed** (D3: reverse, suspend and resume, monthly renewal) |
| M12 | Unknown model's fallback charge stayed until the nightly rebuild | **Fixed** |
| M13 | A co-owner spent the creator's money | **Fixed** (D4) |
| M14 | Sub-cent and huge grants; note message order | **Fixed** |
| M15 | A failed run kept its hold for 10 minutes | **Fixed** |
| M16 | A new price dropped the cached rate | **Fixed** |
| M17 | Price history: ids, no names, no prices | **Fixed** (API) |
| M18 | A stale "no price" alert, ISO time, "1 conversations" | **Fixed** |
| M19 | Owner refusal wording | **Fixed** |
| M20 | Over the plan after a downgrade, unsaid | **Fixed** |
| M21 | A stray empty draft after a failed upload | **Still failing**: needs a repro (see Part 3) |
| M22 | `/v1/queue/stats` open | **Fixed** |
| M23 | Voice notes unrecorded; PDF reading as site reading | **Fixed** |

R1–R5: **Fixed**, except R1's decorator clean-up, **Won't fix here** (no behaviour change; see R1–R5).

## Open questions

1. **The chat page's own rate limits** still turn away a non-keyword crisis message before the engine (found in Part 1's probes). Recommended: run the classifier there too, capped at one call per person per hour. Not built: waiting for a yes.
2. **`sharedStoreWrites`** must be on in production for WhatsApp chats to be flagged (and, before this chunk, for campaign fees). Confirm before deploy.
3. **Sarvam's price**: add `sarvam / saarika` with a per-minute price in Ally admin → Models, or voice notes alert as unpriced (M23).
4. **Deploy order**: migrations, `billing:seats-fx2 -- --dry-run` (check the list), the real run, then credits on.
5. **M21** needs a repro to find which `touch()` marked the blank draft.

## Appendix: M1 audit query

```sql
-- Team members who could not be added by id today and have no accepted invite.
SELECT cm.chatbot_id, c.name AS assistant, cm.user_id, u.email,
       CASE WHEN EXISTS (SELECT 1 FROM user_groups ug JOIN group_permissions gp ON gp."groupId" = ug."groupId"
                           JOIN permissions p ON p.id = gp."permissionId"
                          WHERE ug."userId" = u.id AND p.name = 'system:access') THEN 'Ally staff'
            ELSE 'another organisation' END AS why
  FROM chatbot_members cm
  JOIN chatbots c ON c.id = cm.chatbot_id
  JOIN users u ON u.id = cm.user_id
  LEFT JOIN users cr ON cr.id = c.created_by
 WHERE cm.user_id <> c.created_by
   AND NOT EXISTS (SELECT 1 FROM chatbot_invites i
                    WHERE i.chatbot_id = cm.chatbot_id AND lower(i.email) = lower(u.email) AND i.accepted_at IS NOT NULL)
   AND ( u.tenant_id IS DISTINCT FROM cr.tenant_id
         OR EXISTS (SELECT 1 FROM user_groups ug JOIN group_permissions gp ON gp."groupId" = ug."groupId"
                      JOIN permissions p ON p.id = gp."permissionId"
                     WHERE ug."userId" = u.id AND p.name = 'system:access'))
 ORDER BY 2, 3;
```

**Renumbered 3 Dec (CI).** WA-G (#464) merged `1992800000000-WhatsAppNumberProvider`, so this migration is now `1992900000000-AddCrisisCheckBlockedUsageKind`. A database that ran it under the old name (TF3's stack) runs it once more under the new one. Its `up` replaces the `usage_events.kind` CHECK, so running it twice gives the same constraint.
