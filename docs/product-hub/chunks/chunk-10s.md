# Chunk 10s: The owner accepts the Opportunity in the chat

**Status:** built 2026-12-11 on branch `hub-fixes-1210b` (not pushed, not released).
**Owner's decision (2026-12-11):** an idea becomes an Opportunity only when the person talking to the
agent, the idea's owner, accepts in the chat. Until then the idea stays In interview and the chat goes
on.

## What changed, and why

Before, when every needed piece of an idea locked, ally-be turned it into an Opportunity by itself
(chunk 08, `OpportunityGenerator.afterWrite`, move `generate`). The owner wants the person who shaped
the idea to say "yes, make it an Opportunity". If they don't, the idea stays as it is and they can keep
talking; the rest of the conversation may change what the Opportunity would be, or lead somewhere
else. Nothing is stored for the proposal: whether an idea is ready is worked out from its pieces each
time, so it always reflects the latest state.

### ally-be

- **A new Opportunity only on accept.** `OpportunityHook.afterWrite(tx, { acceptedBy })`: without
  `acceptedBy` a `generate` move does nothing, quietly. `return` (an Opportunity a reopen moved back,
  locking again) and `move_back` are unchanged: an accepted Opportunity comes back by itself.
- **Nothing else creates one.** `PieceStateService.settleOpportunity` (the "nothing left to ask" check
  in `InterviewService.begin` and `carryOn`, and the 15-minute tick `settleAllOpportunities`) now only
  returns a moved-back Opportunity. A ready idea simply waits: no run starts, nothing is asked again.
  "Start again" on a ready idea answers 409 "Everything this idea needs is agreed. Make it an
  Opportunity in its chat." The failed-run restart tick (plan.md §6) already skips an idea with
  nothing askable, which a ready idea is; a test pins it.
- **The ready signal.** `GET /v1/product-hub/ideas/:id/interview` gains `opportunityReady` (In
  interview, no Opportunity row, `opportunityReady(pieces, INTERVIEW_AGENTS)`) and
  `canAcceptOpportunity` (ready and the reader is the owner). The interview read is owner-only today,
  so the second is true whenever the first is; the UI handles both.
- **Accept:** `POST /v1/product-hub/ideas/:id/opportunity` on `ProductHubIdeasController`
  (`PRODUCT_HUB`, class level). `PieceStateService.acceptOpportunity` runs under the idea's advisory
  lock in one transaction through `OpportunityGenerator.accept`, which calls `afterWrite` with
  `acceptedBy`, so the code, withdrawn cards and their notices, and the leader-choice notice all happen
  as before. Answers `{ code, created, ownerChoosesLeader }`.
  - Not the owner: 403. Owner without `PRODUCT_HUB`: 403. Missing: 404.
  - Not ready (a piece reopened meanwhile, a need unknown, Not started, Closed): 409 "Something this
    idea needs changed since you looked, so it is not ready to be an Opportunity yet."
  - Already an Opportunity: 200 with its code, `created: false` (idempotent).
- **Who accepted** is the `generated` event's actor (`actorUserId`, detail `accepted: true`).
- **Notices.** The owner who just accepted isn't sent "Your idea … is an Opportunity"; the response
  says whether they choose the leader and the chat shows the Opportunity card with Pick a leader. A
  different leader decider still gets `choose_leader`. A return still tells the owner.
- **No migration.** Imported Opportunities (chunk 10a) are inserted directly and never go through the
  generator: unaffected. An imported idea In interview whose needed pieces are all locked now waits for
  its owner's accept, like any other.

### Admin (`ally-web/apps/ally-admin-dashboard/src/pages/ProductHub`)

- `interviewStatus` has a new end-of-chat status, `ready`. The chat ends with a Hub message "Everything
  this idea needs is agreed. Make it an Opportunity?", one **Accept** and a line under it saying what
  happens: it goes on the Roadmap with an OPP code, a leader is chosen, and you can keep talking
  instead [FP-2214, FP-1022]. Anyone but the owner reads that it waits for the owner.
- Accept calls the endpoint and the chat ends with the existing `OpportunityClosing` at once (the code
  the response gave is kept for the page visit, until the idea's own read has it).
- 409: the chat re-reads and a toast says a piece changed. Any other failure says so plainly and keeps
  Accept.
- **The composer stays usable.** On the idea page the owner can keep typing. With "The Hub reads each
  message" on, the composer agent reads it in the chat as before. With it off, the message goes to the
  front door (no question waits) and a line under the chat says what it became ("Saved as a new idea:
  …", the Hub's answer, or a bug filed). On Home the composer is the normal one while it is ready.
- The old "Making it an Opportunity…" wait now shows only for an idea that is already an Opportunity
  whose code the page hasn't read, or with an older ally-be (no `opportunityReady`), which still makes it
  one by itself.
- Files: `home/IdeaInterview.tsx` (`ReadyToAccept`, `FrontDoorOutcome`, `interviewStatus`,
  `noReplyReason`, `InterviewComposer`), `copy.ts` (`interviewCopy.ready`, `noReply.ready*`),
  `api/productHubInterview.ts` (`opportunityReady`, `canAcceptOpportunity`,
  `useAcceptHubOpportunityMutation`).

## Toggle off

Nothing changes. The accept route sits on the `PRODUCT_HUB` controller (a test shows it refuses
without the toggle, admins included) and the service refuses an owner without it. No new job, no
notification to anyone without the toggle.

## Tests

- ally-be `src/product-hub/test/opportunities.spec.ts`: ready waits (no row, no notice, settle
  doesn't make one), accept makes one with the next code and the actor; non-owner 403; not ready 409
  (need unknown, then a reopen); idempotent; Closed 409, missing 404; a moved-back Opportunity returns
  with no accept and tells its owner; owner without the toggle 403.
- ally-be `next-piece.spec.ts`: ready when the case locks (unbuilt pieces don't hold it); the tick and
  a run with nothing left make no Opportunity; Start says to make it one in the chat; the view's ready
  signal; a ready idea's failed run isn't restarted; the tick still returns a moved-back one.
- ally-be `product-hub-toggle-off.spec.ts`: the accept route refuses without `PRODUCT_HUB`.
- admin `ideaChat.test.tsx`: Accept and what happens, accepting ends with the Opportunity card, someone
  else sees the waiting line, 409 re-reads, a failure keeps Accept, the composer stays open and says
  what a message became. `home.test.tsx`: the same on Home's thread.

Existing tests changed because they encoded the old rule (automatic generation): listed in the report
to the coordinating session.

## How to try it

Hold `PRODUCT_HUB`, take an idea's interview until every needed piece locks. The chat ends with "Make it
an Opportunity?". Type something instead: it stays In interview. Press Accept: it becomes `OPP-…` and
the chat ends with the Opportunity card. Reopen a piece on it and lock it again: it returns by itself
with the same code.

## Release order

ally-be first, then the admin dashboard. An older admin with the new ally-be shows "Making it an
Opportunity…" and then "Couldn't open the Opportunity yet" on a ready idea (there is no accept button),
so release the admin soon after. The new admin with an older ally-be keeps the old automatic behaviour.

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees anything new. The Manual has no Hub page yet (cut-over).
