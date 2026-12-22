# Decisions as the single inbox: plan

Owner request (2026-12-18): the Product Hub **Decisions** tab is the one place for every decision
any agent needs from the owner. One card at a time, no list. Strategy Agent, Hub agent and
generator, PM Agent, Bug Hunter, and Agents v2 all post there through one generic mechanism.

Answers given: cards only (no list); all existing kinds become cards in the same stream; a generic
card whose answer goes back to the agent; first round covers all five agent families plus a generic API.

## What exists today (verified in code)

- `NeedsYouService.list()` (`ally-be/src/product-hub/needs-you/needs-you.service.ts:153`) returns
  many separate arrays: questions, bets, leader choices, edits, replies, ready, stuck, owner decisions,
  assigned, draft questions, candidates. The web page (`NeedsYouPage`, `DecisionsList`,
  `NeedsOverview`) splits them into rows client-side. Bugs come from a separate client feed.
- Every agent has its own entity and answer route. There is no generic card table.
- Resume patterns differ: Strategy queues a run after the answer; PM uses an outbox; the interview
  calls `continueFor` in-process; Bug Hunter writes a verdict row; Agents v2 approvals are not built in ally-be.
- The shared `DecisionCard` component already supports options, one recommended, free text, moves.

## Design

### 1. Backend: a generic card, plus adapters for the old kinds
- New table `product_hub_decision_cards`: `id`, `source` (strategy | pm_agent | bug_hunter | hub_agent | agents_v2 | other),
  `externalRef` (unique with `source`, so reposting is idempotent), `title`, `context`, `options`
  (JSON: key, label, consequence, recommended), `allowFreeText`, `priority`, `status`
  (open | answered | skipped | expired | withdrawn), `answer` (JSON), `answeredBy`, `answeredAt`,
  `link`, `createdAt`. Additive migration, Hub tables only. Update `DATA_SCHEMA.md`.
- `DecisionCardsService`: `post()` (idempotent, toggle-checked), `answer()` (one transaction, first answer wins, 409 after),
  `skip()`, `withdraw()` (an agent retracts a card that no longer matters).
- **Resume contract:** a `DecisionCardResumePort` registry, the same idea as `GeneratedDraftDecisionPort`.
  Each source registers a handler called after the answer commits: Strategy requests a run, PM writes its
  memory fact and outbox row, Bug Hunter records the verdict, Hub agent continues the interview,
  and generic/Agents v2 callers get a signed webhook or poll `GET .../cards/:id`.
- **Stream endpoint** `GET v1/product-hub/decisions/next` and `/count`: merges generic cards with the existing kinds
  into one ordered list (urgency, then oldest first). Existing kinds are mapped by adapters that
  produce the same card shape and keep calling their current answer routes, so nothing existing changes.
- **Agent-facing API:** `POST /internal/agent/decision-cards` with the existing API-key pattern for services (Agents v2 and
  any future agent), and an in-process `DecisionCardsService.post()` for the others.
- Every route and job checks `PRODUCT_HUB`; with it off, behaviour is unchanged (test required).

### 2. Frontend: one card at a time
- Decisions route renders a single `DecisionCard` with "Card 1 of N", the source label, the
  agent's recommendation, a free-text box and "Open full context" (the existing page).
  Decide moves straight to the next card; Skip/Later parks it to the end; Undo keeps the existing fold-and-undo behaviour.
- The list (`DecisionsList`) and the overview are removed from this route; deep links
  (`?d=`, `?q=`, `decide/:id`, `drafts/:id`) keep working and open that card first.
- Empty state: "Nothing waits on you" (reuse the existing all-clear copy). Header badge uses the new count.
- Copy goes in `copy.ts`; Context Library search for labels, empty and failure states before writing them.

### 3. Agent wiring (slices)
1. Generic table, service, API, stream endpoint, single-card UI, with existing kinds mapped through adapters. (Core.)
2. Strategy Agent: its ranked questions and bet decisions post as cards; the answer triggers its existing run.
3. Hub agent and generator: owner decisions, draft questions, candidates, proposals.
4. PM Agent cards and Bug Hunter verdicts.
5. Agents v2 approvals via the internal endpoint (ally-ai side is outside this repo; here we ship the endpoint and the docs).

Each slice is a small commit behind the Dark `PRODUCT_HUB` toggle, with tests that the toggle-off
behaviour is unchanged and existing tests untouched.

### 4. Also required by repo rules
- AI task registry: no new model calls, so no registry row.
- Concepts card in `helloallytech.github.io/wiki/platform/concepts.md`; the wiki page for Decisions.
- Product Manual: `propose_manual_change` and the `Manual:` line in the PR (needs the Ally MCP key; not available in this session unless configured).
- Chunk notes file `docs/product-hub/notes/` at the end.
- Hub content (real ideas, answers) never goes in the repo or the tests; fixtures are generic.

## Settled with the owner (2026-12-18, round 2)
- **Required on every card:** a recommended option with a one-line reason, a consequence line on each option, and at least one source link. `post()` rejects a card missing any of these, so agents can't send vague asks.
- **No expiry.** A card stays until answered. No default action is taken on the owner's behalf.
- **Flood control: a per-source cap only** (a Settings value, `product_hub_*` naming); extras wait behind the cap, no duplicate merging in this round. Reposting the same `externalRef` stays idempotent.
- **Reversal:** 10-second undo as today, plus a small "Decided" history from which a card can be reopened. Owner only, no sharing with other product owners.
- A reopened card re-runs the source's resume handler, so each handler must be safe to run twice (or say it can't be reopened).

## Settled with the owner (round 3)
- **Order:** agent priority (blocking, normal, low), then oldest first.
- **Skip:** moves to the back of the queue. Nothing is hidden or snoozed.
- **Email and reminders:** generic cards are included from slice 1, owner only while the Hub is Dark.
- **Branching:** this session's `claude/` branch and a draft PR, not master.

## Strategy Agent slice (owner, 2026-12-19)
Owner answers: recommendation optional for every agent; cards for all seven Strategy formats; **one surface**: every Strategy question is answered in Decisions and nowhere else.
- **Rule changes:** a card's recommendation is optional (with one, it needs its reason). A consequence per option is optional too, because Strategy's options often carry none; a source link is still required. A card has a `format` (pick_one, yes_no, this_vs_that, pick_several, rank, scale, allocate) and an optional "Not sure" answer.
- **Bridge:** the Strategy owner's live questions are mirrored as cards (`source: strategy`, `externalRef` = the question id) whenever Decisions is read; a card whose question is no longer live is withdrawn. Answering a card calls `StrategyFeedService.answer` and requests the same fast and deep runs the old endpoint did. Strategy's own page stops answering for people who hold `PRODUCT_HUB` (as the Hub already replaces other Roadmap surfaces for holders); without the toggle nothing changes.
- **Known cost:** Strategy's separate "Skip" (a topic cool-down) has no card equivalent; Later only moves the card back. A Strategy owner without `PRODUCT_HUB` gets no cards, so they keep the Strategy page.
- Existing kinds follow in the next slice.

## Risks
- Six answer paths to map without changing behaviour: adapters must be tested one by one.
- Agents v2 approvals are not built in ally-be; only the endpoint ships now.
- Removing the list is a visible change for the owner only (Dark toggle), but breaks `hubTabs`/`needs-you` tests that assert the list; these are updated deliberately and noted.

## Existing kinds slice (owner, 2026-12-19)

Decisions no longer shows a list. `needs-you/decisionRows.tsx` (`useDecisionRows`) builds the same rows
the old `DecisionsList` did; `needs-you/NeedsHead.tsx` shows the first as one card ("Card 1 of N"):
questions, outside-the-bets decisions and leader choices are answered in place, every other kind shows
what it is with an Open link. Later sends a card to the back (local to the page). Generic cards come
first (`DecisionStream`); when none waits the existing queue shows. Known gap: the count in
"Card 1 of N" counts generic cards and the existing queue separately; `CandidateCards` and
`ProposalCards` still show as sections above the head card.
Tests changed on purpose: `needsYou.test.tsx` (5), `betDecisions.test.tsx` (1) and `hubAgent.test.tsx`
(rows read through a probe of the hook) — they asserted the list.

## Agent endpoint and email (owner, 2026-12-19)

- `POST /v1/internal/agent/decision-cards` (platform `x-api-key`, `ApiAuthGuard`): body is a card plus
  `recipientUserId`; `source` defaults to `agents_v2` and may be `pm_agent`, `bug_hunter`, `hub_agent`
  or `other` (never `strategy`: its bridge owns those). Safe to repeat. `GET …/:source/:externalRef`
  returns `{ id, status, answer, answeredAt }` for the agent to poll; `DELETE` takes a card back.
  The ally-ai side that calls it is outside this repo.
- The daily Product Hub email lists waiting cards (priority then oldest) and goes out on a day only
  cards wait. No separate reminder was built for cards: the daily email is their reminder.
- Hub agent (owner decisions, draft questions, generated drafts) and Bug Hunter (bugs) already reach
  Decisions through the existing kinds, shown one at a time; PM Agent has nothing waiting on the owner
  beyond what it files as signals, so it needs no card until it asks a question (it can post through
  the endpoint or `DecisionCardsService.post`).

## PM Agent (owner, 2026-12-19)

Owner chose: both the PM Agent's questions and its ideas (accept or reject) show in Decisions.
`PmDecisionBridge` (`decision-cards/pm-decision-bridge.ts`) mirrors every open PM Agent card for the
first product owner who holds the Hub and passes the PM Agent's review check, and withdraws cards no
longer open. Answers go through `PmAgentCardService` (`answer`, `accept`, `reject`). Gaps: a recommendation written before cards were filed
to the roadmap has nothing to file and is not mirrored; only the first product owner receives the
cards (a card has one recipient); a PM card answered on the PM Agent page is withdrawn at the next read.

## Strategy Agent and PM Agent folded into the Hub

For `PRODUCT_HUB` holders both agents are Hub tools (`/product-hub/strategy`, `/product-hub/pm-agent`). The old Roadmap's Strategy and Suggested tabs are hidden for them, and `/roadmap/strategy` and `/roadmap/suggested` redirect to the Hub pages (query and hash kept). Others see no change. Code: `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/pm-agent/` and `utils/hubTakeover.ts` (`hubHoldsAgents`).

## Follow-ups landed (owner, 2026-12-20)

- **One count.** "Card 1 of N" counts everything that waits: the cards agents posted, what Needs you always
  listed, the Hub agent's ideas and its suggestions (`useOtherWaitingCount` in `needs-you/decisionRows.tsx`).
- **Ideas and suggestions are cards.** The Hub agent's candidate ideas and proposals are rows of the same one-card
  view (`useCandidateCards`, `useProposalCards`), no longer sections above it. Reactions and choices are unchanged.
- **PM Agent feedback.** A PM recommendation has a third option, *Ask for changes*; the words typed are the feedback
  and are required (without them the card comes back). It is sent to `PmAgentCardService.feedback` (the revised card
  comes in the next run, no revise-now). Chips and revise-now stay on the PM Agent page.
- **ally-ai caller.** `ally-ai/app/core/decision_cards/client.py` (`DecisionCardsClient`: `post`, `get`, `withdraw`;
  `decision_card()` builds the body). No agent calls it yet: the first agent that needs the owner uses it.
