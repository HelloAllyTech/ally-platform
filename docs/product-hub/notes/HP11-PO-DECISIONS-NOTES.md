# HP11: the product owner decides; Decisions replaces Needs you (2026-12-15)

Decision: `plan.md` §2 HP11. It supersedes HP10's ending (the person no longer makes it an
Opportunity), chunk 10s (the owner accepts in the chat), and the 12-11 rule that the draft PRD page
has no chat panel.

Manual: proposal c1fb4828-e649-4f5d-a58a-aa0dbde020bd

## What changed

**The interview writes a draft PRD at once, beside the chat.** While an idea is In interview and not
yet an Opportunity, `PrdDocumentService.ensure` runs a draft pass ("Draft from research and
answers") on research and answers so far, including open pieces (`isDraftPhase`, `draftBasisOf`,
`lockedNeeded(pieces, includeOpen)`). The idea page (`home/IdeaPage.tsx`, `split` mode) shows the
draft on the left (`IdeaDraftDocument`, which reuses `PrdDocumentView` without restyling) and the chat
on the right. On a phone the draft opens over the chat. The chat drops the "what I checked"
narration (Lookups, ResearchStrip, WorkedOut are hidden in this layout) and asks one question at a
time. When no question waits, the composer takes a change in the creator's own words
(`POST ideas/:id/draft/changes`). The opportunity-chat suggester picks the section, and
`PrdDocumentService.editIdeaFromChat` writes it as a person's edit. The reply shows as a turn
(`DraftChangeTurns`). The registry row `product_hub_opportunity_chat` now names this use.
`MAX_PASSES_PER_DAY` went from 12 to 24, because draft passes run during the interview.

**Settled ideas go to the product owners by themselves.** After a piece write commits,
`PieceStateService` calls `OWNER_DECISION_HOOK.afterPieceWrite`, and `OwnerDecisionsService.autoSubmit`
sends an In interview, settled idea (`generator.pending`) whose creator holds the Hub. It is
automatic only when the idea was never sent, or its last round was withdrawn (closed while waiting,
then reopened). The creator's read (`GET ideas/:id/owner-decision`) makes the same send, so the chat
can never say "Sending…" for ever when an idea settled by a path that skips the hook.
`POST ideas/:id/opportunity` (chunk 10s) now answers 409 "It goes to the product owner…".

**Owners.** Settings › People › Product owners (`decisionOwnerUserIds int[]`, at least 1, at most 10,
each one checked with `assertPerson`, audited). When empty it falls back to `[productOwnerUserId]`, so
on release the current product owner (#1) is the list. Only listed owners who hold `PRODUCT_HUB` see
anything.

**First decision wins.** `product_hub_owner_decisions` has one row per round, and a partial unique
index allows one `waiting` row per idea. `OwnerDecisionStore.decide` takes the idea's advisory lock,
then `UPDATE … WHERE status='waiting' RETURNING`. Only one claim updates a row; the loser gets 409
"{who} already accepted it / sent it back". The claim and its effects (generate, set the idea
Closed, notices) run in one transaction, so a failure rolls the claim back.

- **Accept** needs `assignee`: `person` (with the Hub) or `builder`. It runs
  `generator.afterWrite(tx, {acceptedBy, assign:{leaderUserId}})`. With a person, the Opportunity
  gets them as leader and `stageOverride='accepted'` (Accepted for building), and they get a
  `leading` notice plus an Assigned card in Decisions until they open it (`/seen`). With Builder,
  the decider leads it and the page calls today's Send to Builder.
- **Reject** needs feedback (3–2,000 characters, kept on the row for the weekly agent). The idea
  becomes Closed, its out-cards are withdrawn, and the creator gets a `set_aside` notice. Reopen
  (`CaptureService.reopen` → `resumeAfterReject`) puts it back In interview, and the creator sends it
  again as round 2. The owner's page shows the earlier feedback.
- Closing an idea while it waits withdraws its round (`CaptureService.close` → `withdraw`).

**Decisions** (`needs-you/DecisionsList.tsx`) replaces Needs you's list. It is one list,
oldest-first, with a kind label per row: product owner decision, assigned to you, question, decision,
edit to review, reply, ready to send again, stuck, bug. A `?kind=` filter narrows it. It renders
inside `NeedsOverview`, so answering a question in place still folds to "Answered · Undo" and the
updates still follow. `?q=`/`?d=` links open their item as before. The tab label and page title are
"Decisions", and the second row of lists shows only on a `?show=` list. The decide page is
`/product-hub/needs-you/decide/:id` (`OwnerDecisionPage`).

**Removed:** the board's New Opportunity button and dialog (`roadmap/NewOpportunity.tsx` deleted),  <!-- docs-path-lint: ignore -->
`POST /product-hub/roadmap`, and `useCreateHubOpportunityMutation`. `OpportunitiesService.createManual`
stays, because pg specs use it to make fixtures. The draft panel's Make button is hidden
(`OWNER_DECIDES`).

## Hand-off to the weekly Opportunity generator (12-15)

These are the shapes the generator design ("Data and hand-off contracts") asks of owner decisions. They are built now so that wiring the generator up later is a small step.

- **Migration `1995920000000-AddProductHubOwnerDecisionOrigin`** (additive):
  - `origin` (`manual` by default, or `agent`) and a nullable `generatedDraftId`. There is no FK until `product_hub_generated_drafts` exists.
  - `ideaId` is no longer NOT NULL. A CHECK ties `manual` to `ideaId` and `agent` to `generatedDraftId`.
  - At most one waiting row per draft.
  - A partial index on rejected rows, for the feedback read.
- **Store:**
  - `LIST_SQL` LEFT JOINs the idea, so an `agent` row reads back with null idea fields.
  - `decideGenerated` gives an `agent` row the same first-decision-wins claim, locked on the draft id.
  - `rejectionFeedbackSince(since, limit)` returns `decisionId`, `origin`, `ideaId`/`generatedDraftId`, `round`, `feedback`, `decidedBy` and `decidedAt`, oldest first, for both origins.
- **Service:**
  - Accept and Reject branch on `origin`. An `agent` row goes through the optional `GENERATED_DRAFT_DECISIONS` port (`owner-decisions.hook.ts`), which the generator registers:
    - `accept` writes the Opportunity and links it to the draft;
    - `reject` marks the draft rejected.
  - Neither path assumes a creator: no notice, no idea state, nothing to reopen. Until the port is registered, deciding an `agent` row returns 409.
  - `rejectionFeedbackSince(since, limit ≤ 500)` is the packer's read. It takes no user, so the caller checks the Hub is on.
- **Decisions kinds:**
  - `DecisionsList` already keys tone, action and label off a `Kind` union. Adding "Question on a generated draft" and "Generated draft" means one union member plus three map entries each.
  - The API now returns `origin` on owner and assigned rows. `decisionsFor` lists only `manual` owner rows until the generator adds its kind, its title and its page.
  - Assigned `agent` rows link by Opportunity code.

## Code map

- ally-be: `src/product-hub/owner-decisions/` (constants, hook, store, service),
  `controller/product-hub-owner-decisions.controller.ts` (class-level `PRODUCT_HUB` toggle),
  `dto/product-hub-owner-decisions.dto.ts`, `entity/product-hub-owner-decision.entity.ts`, migration
  `1995900000000-AddProductHubOwnerDecisions.ts` (additive: two tables and one column), and changes in
  `opportunity-generator.ts` (assign), `piece-state.service.ts`, `capture.service.ts`/`capture.store.ts`,
  `needs-you.service.ts`, `prd-document/*`, the settings entity/service/DTO, and `DATA_SCHEMA.md`.
- ally-web admin: `api/productHubOwnerDecisions.ts`, `home/OwnerDecision.tsx`,
  `needs-you/DecisionsList.tsx`, `needs-you/OwnerDecisionPage.tsx`, `settings/PeopleSettings.tsx`
  (Product owners row), `ownerDecisionCopy` in `copy.ts`, `hubPath.ownerDecision`, the route in
  `ProductHub.tsx`, and small edits in `IdeaInterview.tsx`, `IdeaPage.tsx`, `HubTabs.tsx`,
  `HubHeader.tsx`, `NeedsOverview.tsx`, `NeedsYouPage.tsx`, `NeedsWork.tsx`, `HomeNeeds.tsx`,
  `PrdDocument.tsx` (footer link only with a code) and `RoadmapBoard.tsx` (button removed).

## Toggle off

Every new route sits behind the controller's `@RequireFeatureToggle(PRODUCT_HUB)`.
`product-hub-toggle-off.spec.ts` lists the new controller. `owner-decisions.spec.ts` "toggle off"
checks that every read and decision refuses and that nothing is sent. `decisionsFor` returns nothing
without the Hub, and owners without the Hub are dropped from the list (rule 9). With the toggle off
nothing changes for anyone. The migration is additive.

## Tests

- `owner-decisions.spec.ts` (15, fakes): auto-send once; nothing while unsettled or without the Hub;
  every owner sees it; accept for a person or Builder; first decision wins; refusals; claim undone
  when not ready; reject needs feedback; reopen → send again (round 2); closed idea leaves the queue;
  withdrawn → reopened → round 2; the creator's read sends a stuck one; toggle off; hidden from
  others.
- `owner-decisions.pg.spec.ts` (6, `PRODUCT_HUB_TEST_DB`): submit/firstOnly SQL, rounds, **two owners
  deciding at once: exactly one wins**, assigned until seen, withdrawn → automatic round 2, draft
  changes reaped.
- `opportunities.spec.ts`: the generator's assign (leader + Accepted for building).
- Admin vitest: `ownerDecision.test.tsx` (decide page), plus updates to `ideaChat`, `needsYou`,
  `needsWork`, `home`, `ideaDraft`, `hubTabs`, `shell`, `bugs`, `betDecisions`, `roadmap`;
  `__tests__/ownerDecisionsMock.ts` is the shared mock.
- Results 12-15: ally-be product-hub 40 suites / 731 passed (5 suites skipped: pg without the env).
  Owner-decision specs pass 21/21 against local Postgres, and typecheck is clean. ally-web
  ProductHub 545 passed. Admin tsc and eslint are clean.

## Local E2E (12-15): done

Setup:
- ally-ai ran from `ally-ai/docker-compose.local.yml`. Localstack had lost its queues, so the two `sqs-ai-transcription-*` queues were recreated.
- ally-be ran on the host with `AI_SERVICE_API_URL=http://localhost:3001` and `PUBLIC_API_BASE_URL=http://host.docker.internal:8001`. Without the second one, ally-ai's callbacks to the gateway point at the container itself.
- The admin was signed in on `127.0.0.1:8081` with the seed admin and the seed code.
- The screenshots are in the session notes folder, not in the repo.

What ran:
1. **Interview:** a new idea from Home ran real research. The draft PRD showed beside the chat before any answer. One question came at a time, each with recommended answers and a free answer.
2. **Sending:** with the remaining sections locked by hand to save time, the idea went to the owners by itself ("It's gone to the product owner. Admin User or Arjun Rao…").
3. **Decisions:** the product owner's decision is first in the list, labelled.
4. **Accept for a person:** created OPP-0045 at Accepted for building, and an "Assigned to you" card showed in Decisions.
5. **Reject → reopen → resend:** reject with feedback closed the idea, and the chat shows the feedback with Reopen and refine. After reopening, a change asked for in words rewrote Scope (version 6), Send it again made round 2, and the owner's page shows "Sent again (round 2)" with the earlier feedback.
6. **Accept for Builder:** created OPP-0046 and opened its Builder session with the PRD in the hand-off. Builder's own scoping turn was stopped; nothing was built.

Fixed during the run:
- **Draft from research:** the draft pass now also uses what research found only partly (`partly_met`) on an open section. Before, the draft stayed empty until someone answered. Locked sections, and the PRD after the interview, still use met evidence only.
- **No "what I checked" list:** beside the draft, research is one line with a timer (`ResearchLive compact`).
- **Applied change reply:** a change made at once now says only "Updated <section>.". The suggester's own reply ("here's the edit I'd make") was written for suggestions.
- **Closed by an owner:** the chat no longer also says "You closed this.".
- **Decisions loading:** Decisions waits for the owner rows before it shows, so the count and order don't jump.

## Context Library

[FP-1469]: submitted work gets structured feedback. This is why Reject requires feedback, shown to
the creator in their chat.

## Release steps (after Gopi's go)

1. Release ally-be first (migration `1995900000000`), then admin.
2. On prod, Settings › People › Product owners: Sandeep is the current product owner (#1), so the
   list shows him by fallback. Add anyone else who should decide. Each owner needs `PRODUCT_HUB`.
3. Ideas already sitting settled and In interview are sent automatically the next time their
   creator opens them.
