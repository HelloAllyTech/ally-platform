# Chunk 07 notes: Passing questions and Needs you

A question the owner can't answer now travels to the person who can. The owner passes a card ("Pass
to…"); the person it goes to sees it in **Needs you**, opened on the question itself, with why it came
to them, about how long it takes and what the owner will see. They answer it, pass it on, send it back
or say Not sure, then move to the next card or see "You're all clear". Their answer counts only where
Settings says they may answer that check. One reminder per card and at most one email a day keep cards
from waiting forever.

Landed on `master` in small commits (no PR; the coordinating session cuts releases):

- ally-be: passing, Needs you, reminders and the daily email. **Has a migration**:
  `1994670000000-AddProductHubPassing` (additive).
- admin: the Needs you page, the header count, passing on the idea page.
- this file, the chunk 08 brief, CONTEXT and the concept card.

**Release order:** ally-be (with its migration), then the admin dashboard. No ally-ai change. No env
var is required: the email uses the existing SES sender and `ADMIN_APP_BASE_URL` for its link. Two
optional, local-only overrides exist (below). On an older ally-be the admin's Needs you page fails to
load and the count stays 0 (owner-only either way).

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees, receives or is sent anything new. Propose a Manual page for the Hub at
cut-over (chunk 10).

## Code map

| Where | What |
|---|---|
| `ally-be/src/database/migrations/1994670000000-AddProductHubPassing.ts` | Questions gain `holderUserId`, `heldSince`, `remindedAt` and the `passed` status; runs gain the `pass` trigger; new `product_hub_question_moves`, `product_hub_notifications`, `product_hub_daily_emails`. DATA_SCHEMA §3.30 |
| `ally-be/src/product-hub/needs-you/needs-you.constants.ts` | Move and notification kinds, limits (chain of 4 people, note and reason lengths, 30 seconds a card), the tick, the 09:00 IST email hour |
| `ally-be/src/product-hub/needs-you/needs-you.rules.ts` | Pure rules: chain length and whether a pass is allowed, who a send-back goes to, the counts rule per person, the "Why you" line, the credit line, IST days and hours, working days, when a reminder is due |
| `ally-be/src/product-hub/needs-you/needs-you.store.ts` | Raw-SQL store: held cards (never your own ideas'), moves, conditional pass (status and holder must still match), the passed copy of a settled card, notifications, the daily email claim |
| `ally-be/src/product-hub/needs-you/needs-you.service.ts` | `NeedsYouService`: list, count, people, pass, send back, answer, Not sure, Skip, read updates. Every call checks `PRODUCT_HUB`; people offered are toggle holders only; answering starts the idea's fast pass |
| `ally-be/src/product-hub/needs-you/needs-you-reminders.service.ts`, `needs-you.mailer.ts` | The 15-minute tick: one reminder per card, the daily email (plain text, through SES) |
| `ally-be/src/product-hub/controller/product-hub-needs-you.controller.ts` | `GET /v1/product-hub/needs-you`, `/count`, `POST /updates/read`, `GET /questions/:qid/people`, `POST /questions/:qid/(pass|send-back|answer|not-sure|skip)`, all `PRODUCT_HUB` |
| `ally-be/src/product-hub/interview/*` | The owner's view gains `passed`, `stuck`, `current.passFirst` and `answeredBy`; a passed card is left out of the askable gaps; another person's answer is labelled as theirs in the judge's sources |
| `ally-be/src/product-hub/pieces/piece-state.service.ts` | `answerCounts`: an answer from someone other than the owner is checked against the criterion's `answeredBy` before it counts |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/needs-you/` | `NeedsYouPage` (queue, Updates, the card, the card so far), `PassPanels` (Pass and Send back) |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/home/IdeaInterview.tsx` | Pass to… on the current card, cards out with someone, a card sent back, checks asked twice, Answered by |
| `ally-web/apps/ally-admin-dashboard/src/api/productHubNeedsYou.ts` | The RTK slice; shares the ideas' cache tag so the idea page refreshes too |

## Admin files touched on the idea page (for the Ideas / Home / idea page rebuild)

A separate session rebuilds the Ideas list, Home and the idea page to the canvas after this chunk. What
chunk 07 added there, so it carries over:

| File | What chunk 07 changed |
|---|---|
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/home/IdeaInterview.tsx` | The question card gained **Pass to…** (a link beside Skip; a yellow "asked before" strip with the button when `current.passFirst`), and new sections: `Passed` (cards out with someone, "With X · ago"), `SentBack` (a card sent back to the owner, answered through the Needs you endpoints, with Not sure and "Pass to someone else"), `Stuck` ("Asked twice, still open", a Pass to… per check), and "Answered by X" in Earlier |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/needs-you/PassPanels.tsx` | `PassPanel` (people grouped Suggested / Everyone else, tags, whether their answer counts, a note) and `SendBackPanel`; reused by the idea page and Needs you |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/ProductHub.tsx` | Needs you route now renders `NeedsYouPage`; the header gets `needsYouCount` from `useGetHubNeedsYouCountQuery` (polled every 2 min) |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/HubPages.tsx` | The Needs you empty placeholder was removed |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/copy.ts` | `needsYouCopy`, including `needsYouCopy.idea` (the idea page's passing strings) |
| `ally-web/apps/ally-admin-dashboard/src/api/productHubInterview.ts` | `passed`, `stuck`, `current.passFirst`, `answeredBy` on the interview view |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/__tests__/interview.test.tsx` | "passing (chunk 07)" tests; mocks `@api/productHubNeedsYou` |

The rebuild keeps these behaviours: the owner can pass the waiting card, sees cards that are out, answers
a sent-back card and passes stuck checks. The data comes from the interview view and the Needs you
mutations (they share the ideas' cache tag, so the idea page refreshes after a pass or answer).

## How it works

1. **Passing.** The owner passes the waiting card (or, from "Asked twice, still open", the last card of
   a check that was asked enough). The card becomes `passed` with a holder; the owner's interview goes
   on with its next card, so the "one waiting card per idea" rule still holds. Every move is recorded.
2. **The holder.** Needs you lists cards held by me, oldest first, never my own ideas' (those stay in
   the idea's own conversation). A card shows: i of n only you can answer, about 30 seconds, the
   passer's note, **Why you** (the tag or role that matched), the question, why it's asked and what was
   looked up first, quick picks, and **what the owner will see** once I answer. The card so far shows
   the piece's checks with mine marked, and earlier answers on the same checks.
3. **Moves.** Answer (counts by Settings' `answeredBy`), Not sure (with an optional note), Pass on (to
   a chain of 4 people at most), Send back (to whoever passed it to me, with an optional reason). A card
   sent all the way back sits on the owner's idea page, where they answer it or pass it again.
4. **Counting.** The judge's sources label another person's answer as theirs. Code then checks it
   against the criterion's `answeredBy`: on the Opportunity case's `idea_owner` checks a colleague's
   answer is evidence but doesn't count by itself (the credit line says "you confirm").
5. **Reminders and the email.** On the shared 15-minute tick: one reminder per card after Settings'
   reminder working days (IST, weekends skipped), as a Hub update; and from 09:00 IST, at most one
   email a day per person, only on days something waits for them, only to toggle holders.

## Decisions taken here

- **Reminders are Hub updates, not extra emails.** The daily email carries them, so a person gets at
  most one email a day, and only on days something waits [FP-1059].
- **Needs you excludes your own ideas.** A question about your own idea lives in that idea's
  conversation (the brief's rule; also why the header count can be 0 while your own card waits).
- **Only `PRODUCT_HUB` holders can be passed to** while the Hub is Dark (rule: nothing reaches anyone
  else). Today that is only the owner, so passing is testable with a second local account only.
- **Skip for a holder** exists in the API; the page's "Skip to the next" only moves to the next card,
  as the design shows. A holder who can't help says Not sure or sends it back.
- **A colleague's answer on an `idea_owner` check doesn't count by itself** (Settings decides; the
  Opportunity case's checks are all `idea_owner` today), so the owner confirms it.
- **Passing a stuck check copies its last card** as a new passed card; the settled card is untouched.
- **The gateway needs no change:** passed checks are merged into the context's `askedEnough`, so the
  Idea agent doesn't ask the owner the same thing while it is out.

## How to test

1. ally-be: `NODE_OPTIONS=--max-old-space-size=12288 npx jest src/product-hub src/app.module.spec.ts
   src/scheduler src/database/migrations` (41 suites, 1399 tests at commit; passing, chains, send back,
   the counts rule, reminders on working days and the short cadence, the email once a day, nobody
   without the toggle, toggle-off routes and the scheduled-job allowlist).
2. admin: `npx vitest run --root apps/ally-admin-dashboard src/pages/ProductHub` (86 tests; lands on
   the question, Why you, credit, next and all clear, pass and send back, passing on the idea page).
3. Migration up, down and up on local Docker Postgres (`ally_local`); typecheck, lint and build for
   both apps.

## How to try it locally

Not run end to end with two people in a browser in this chunk (the suites above exercise the service
with an in-memory store). To try it: run the migration; give `PRODUCT_HUB` to yourself and a second
local account; set `PRODUCT_HUB_REMINDER_AFTER_MINUTES=2` (reminders after minutes, not working days)
and, to see the email at once, `PRODUCT_HUB_DAILY_EMAIL_HOUR_IST=0`; restart ally-be. Start an
interview, press "Pass to…" on the card, pick the second account, then sign in as them and open Needs
you. Both overrides are for local use only; unset, production uses Settings and 09:00 IST.

## Spend

No model calls of its own. Answering starts the interview's existing fast pass (chunk 06), under its
caps.

## Open questions for the owner

1. The design mentions turning the daily email off in your profile; no such setting exists yet. Add it
   before the Hub goes Live (chunk 10)?
2. How does the owner "confirm" a colleague's answer on an `idea_owner` check? Today it is evidence the
   critic reads on the next pass; an explicit Confirm on the idea page would be clearer.
3. When a piece locks, waiting passed cards are withdrawn, but the holder isn't told. Add a "withdrawn"
   update (the kind exists)?

## For later chunks

- Chunk 08: an Opportunity generated on lock withdraws any cards still out; the leader choice uses
  the same people options and toggle check.
- Chunk 10: when the Hub goes Live, people options widen from toggle holders to Settings' people, and
  the email needs the profile opt-out (question 1).

## 2026-12-09: bet decisions and failed runs on the tick

- `NeedsYouRemindersService.tick` now also calls `InterviewService.restartFailedRuns()` (reaps
  stale runs on every idea, then restarts ideas whose last run failed; cap 3 failed in a row) and
  `remindBets()` (one reminder per open bet decision, `product_hub_bet_decisions.remindedAt`).
- The daily email lists open bet decisions from `BetDecisionStore.heldBy`, oldest first, with the
  owner's reason; the subject counts them ("1 decision is waiting on you…").
- Tests: `test/needs-you.spec.ts` (bet reminder + email), `test/interview.spec.ts` ("restarting
  failed runs on the tick").
