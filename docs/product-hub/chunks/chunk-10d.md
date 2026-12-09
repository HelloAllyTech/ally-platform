# Chunk 10d: Opportunity parity with the old Roadmap

**Needs on `master` first:** chunk 08 (Opportunities), chunk 10a (the old Roadmap copy), the one-list
Roadmap and the imported-Opportunity fix of 2026-12-09.

**Read first:** `docs/product-hub/CONTEXT.md` (rules 7–9 above all); `plan.md` (HP1, HP6, HP9, HP10);
`notes/CHUNK-08-NOTES.md` (Opportunities, the feed, choosing a leader) and `notes/CHUNK-10A-NOTES.md`
(how old items were copied). The owner's design board for this chunk is `HubOppParity` (with
`HubListAll` for the list's views) on the owner's design canvas, outside this repo.

## Goal

An Opportunity in the Hub can do what an idea on the old Roadmap can: show and change its stage,
be marked released, be edited in place, be handed over, be put aside as Not pursuing or archived,
carry comments, and show its pull requests and releases. And the 482 Opportunities the copy brought
in from released old items stop saying "Needs a leader".

**Reuse, don't rebuild (HP6; owner, 2026-12-09).** The old Roadmap already does all of this. The
Hub calls its services and endpoints and reuses its admin components. It writes no second copy.

## The data link

### Imported Opportunities: the old row is the one source of truth

An imported Opportunity has a real `roadmap_opportunities` row, joined through
`product_hub_ideas.oldRoadmapCode = roadmap_opportunities.code` (the copy keeps the old code). For
every field both systems hold, the Hub reads that row through the old read model
(`RoadmapItemReadService`) and writes it through the old endpoints, with the old `can.*` rules. A
change made in the Hub is the same change made on the old Roadmap, and the reverse. The Hub's own
copies of these fields (the idea's title and words, written once by the copy) are not shown for an
imported Opportunity.

### Hub-born Opportunities: lifecycle fields on the Hub side

A Hub-born Opportunity (one an interview generated, such as OPP-0994 and OPP-0995) gets **no**
`roadmap_opportunities` row before the cut-over (chunk 10b). A row would show on everyone else's old
Roadmap: the board, search, counts, sweeps, the PM agent and notifications all read that table, and
hiding a row from every one of those queries would mean changing them (rule 7). So the lifecycle
fields live on `product_hub_opportunities`, added by an additive migration, and run through the same
old pure functions and rules where those exist (`IdeaStage`, `MANUAL_IDEA_STAGES`, the S–XXL sizes,
`REVIEW_REASON_MAX`, the month format).

This reuses less for Hub-born Opportunities than a hidden backing row would, but it touches nothing
anyone else sees. What a Hub-born Opportunity can't have yet: pull requests, releases and Builder.
They hang off a `roadmap_opportunities` id (`item_linked_prs`, `item_releases`, the plan session), so
they arrive at the cut-over, when 10b writes the Hub-born Opportunities' rows. Until then their
Build & ship card offers Open in Claude Code (chunk 08's document export) and says so.

### Who owns each field

| Field | Imported Opportunity | Hub-born Opportunity |
|---|---|---|
| Title | Old row. Read: old read model. Write: `PATCH roadmap/items/:code` (`can.editTitle`) | Hub (`product_hub_ideas.title`). Write: Hub `PATCH product-hub/roadmap/:code` |
| Description, problem | Old row. Old summary panel, `PATCH …/items/:code` `summary.problem` | Hub (the case paragraph and pieces, chunk 08) |
| Goal | Old row (`goalId`), goals from `GET product-roadmap/product-goals` | Hub column `goalId`, same goals list |
| Planned month | Old row. `PATCH …/items/:code` `plannedMonth` (`can.editMonth`) | Hub column `plannedMonth` ('YYYY-MM') |
| Size | Old row (`effort`). `PATCH` `size` (`can.editSize`) | Hub column `size` (S–XXL, the old enum) |
| Stage | Old row: `ideaStage` from the facts plus `stageOverride`. Write: `POST …/items/:code/stage` | Hub: `stageOverride`, `releasedAt`, `notPursuingAt`, `archivedAt` columns |
| Mark released | `POST …/items/:code/mark-released` (`can.markReleased`, a person's click only) | Hub `releasedAt`/`releasedBy`, a person's click only |
| Not pursuing, Reopen | `POST …/items/:code/review` decline (reason required) / reopen (`can.decline`, `can.reopen`) | Hub `notPursuingReason`/`At`/`By`; reopen clears them |
| Archive, Un-archive | The stage override `archived` / Auto (`POST …/stage`) | Hub `archivedAt`/`archivedBy` |
| Leader ("who builds it") | Old builder: the plan session's lead. Make/Change: `PATCH` `leadUserId`; Hand over: `POST …/transfer`; Remove: `POST …/lead` hand back. Where the old item has no lead but the row has `ownerUserId`, that person shows as the leader, read-only | Hub `leaderUserId` (chunk 08), plus Hand over and Remove |
| Comments, @mentions | The old plan conversation: `POST builder/sessions/:id/comments` (`can.comment`) | Hub table `product_hub_opportunity_comments` |
| PRs, releases | `item_linked_prs`, `item_releases` through `ItemReleaseService` (`can.linkPr`) | At the cut-over (see above) |
| Builder session, brief | The old `BuildMenu` (`can.startBuild`, `can.exportBrief`) | Open in Claude Code from the PRD (chunk 08); Builder at the cut-over |
| Interview, pieces, PRD, decision log, Needs you | Hub only | Hub only |

### Stage words

The Hub shows three steps, **To build → Building → Released**, plus **Not pursuing** and **Archived**.
They map from the old `IdeaStage`: drafted, planning and planned are To build; building is Building;
released is Released; not_pursuing and archived keep their names. For a Hub-born Opportunity the
order is archived, then not pursuing, then released, then a hand-set stage, else To build.

### Leader rule

"Needs a leader" applies only to an Opportunity that is To build or Building and has no leader. A
Released, Not pursuing or Archived Opportunity never asks for one. That ends the 482 imports'
"Needs a leader": their old items are released, so they read Released, sit in the Released view, and
show "Led by <name>" where the old row names someone. No old leader is copied into
`product_hub_opportunities.leaderUserId`.

### Permissions and the toggle

Actions on an imported Opportunity keep the old `can.*` rules: the old endpoints check them, and the
Hub shows only the controls `can` allows. Every Hub route still checks `PRODUCT_HUB`. A Hub holder
with no old Roadmap role sees an imported Opportunity read-only, from the Hub's copy. Actions on a
Hub-born Opportunity are open to its owner, its leader and the product owner (chunk 08's rule).
Writing to the old row through the old services is the same write the owner makes on the old
Roadmap (rule 9 forbids new writes to existing tables, not the old Roadmap's own actions).

## Build

1. **Feed and detail read the old row (ally-be).** The feed joins the old row for imported
   Opportunities and reads title, stage, leader, goal, month and size from the old read model
   (`rowsFor`), with a plain-SQL fallback for a Hub holder without an old role. Each item gains
   `stage`, `imported` and `oldCode`. The leader rule above sets `status`. Counts add the five
   stages.
2. **Hub-born lifecycle (ally-be).** Additive migration: stage, released, not pursuing, archive,
   month, size and goal columns on `product_hub_opportunities`; a new
   `product_hub_opportunity_comments` table. Hub routes under `product-hub/roadmap/:code`: `PATCH`
   (title, goal, month, size), `stage`, `mark-released`, `not-pursuing`, `reopen`, `archive`,
   `unarchive`, `leader` (hand over, remove), and comments (list, post with @mentions). A mention
   notifies only people who hold `PRODUCT_HUB`. Each refuses an imported Opportunity: those go
   through the old routes.
3. **List views (admin).** The picker's Everyone group adds To build, Building, Released, Not pursuing
   and Archived. All Opportunities leaves out Archived, as the old Roadmap does.
4. **The Opportunity page (admin).** The right column's three cards replace "Thanks to": Stage (the
   strip, the why line, Change, Mark released), Details (Leader with Change, Hand over and Remove;
   Goal; Planned month; Size; Raised by) and Build & ship. The header gets the stage tag, ✎ for the
   title and a ⋯ menu (Copy link, Hand over…, Not pursuing… with a required reason and Reopen,
   Archive and Un-archive). A Comments card goes under the Decision log. For an imported Opportunity
   these are the old Roadmap's components and hooks (`StageMenu`, `MarkReleasedButton`,
   `IdeaBannerControls`, `TransferMenu`, `RemoveBuilderButton`, `DeclineDialog`, `BuildMenu`,
   `LinkPrControl`, `CommentBox`), restyled only where the board needs it. A failed edit rolls back
   and says why, in place [BL-0062]. The page always draws from the one source [FP-3139].

## Tests

- Stage mapping for imports (every `IdeaStage`), and the Hub-born stage order.
- The leader rule: a Released, Not pursuing or Archived Opportunity never needs a leader; the feed's
  counts and `youChoose` agree.
- The old row is the source: a change through the old API (title, stage, leader) shows in the Hub
  feed, and the Hub reads no Hub-side copy for an import.
- Each Hub-born action, its permission and its refusal for an import.
- Toggle off: the Hub routes refuse; the old Roadmap's routes and read model behave as before.
- Migration up and down on local Postgres.

## Later (not this chunk)

- **Prioritisation by the Hub agent.** The agent orders the Opportunities from the signals it already
  has (evidence numbers, strategy fit, linked ideas, size, age, the old score), and the owner
  decides. No voting.
- **Rank and score** shown on the list and the page, from that ordering.
- PRs, releases and Builder for Hub-born Opportunities (at the cut-over, 10b).

Manual: none — Product Hub is behind a toggle for one user.
