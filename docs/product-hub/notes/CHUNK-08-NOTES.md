# Chunk 08 notes: Opportunities, the Roadmap feed and documents

When the last needed piece of an idea locks, ally-be turns the idea into an **Opportunity** in the same
transaction: it takes the next `OPP-` code, withdraws any cards still out with someone (and tells their
holders), tells the idea's owner, and tells whoever chooses the leader. The Hub's Roadmap tab lists
Opportunities; opening one shows the case for it first (the case paragraph, three evidence numbers, who
shaped it), then the leader choice, then the documents. Each document can be read, downloaded as
Markdown, or copied for Claude Code. Reopening a piece moves the idea back In interview; when it locks
again it is the same Opportunity with the same code.

Landed on `master` in small commits (no PR; the coordinating session cuts releases):

- ally-be: generation on lock, the Roadmap feed, an Opportunity, its documents, choosing a leader,
  the three new update kinds in Needs you and the daily email. **Has a migration**:
  `1994690000000-CreateProductHubOpportunities` (additive).
- admin: the Roadmap feed with its preview, an Opportunity's page, a document's page.
- this file, the chunk 09 brief, CONTEXT and the concept card.

**Release order:** ally-be (with its migration), then the admin dashboard. No ally-ai change. **No env
var.** On an older ally-be the admin's Roadmap tab fails to load ("The Roadmap didn't load"), owner-only
either way.

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees, receives or is sent anything new, and the old Roadmap is unchanged. Propose a
Manual page for the Hub at cut-over (chunk 10).

## Code map

| Where | What |
|---|---|
| `ally-be/src/database/migrations/1994690000000-CreateProductHubOpportunities.ts` | `product_hub_opportunities` (one per idea, unique `code` from `roadmap_opportunity_code_seq`, status `active`/`revisiting`, leader and who chose them), `product_hub_opportunity_events` (generated, moved back, returned, leader chosen/changed, with who), notifications gain kinds `opportunity`, `leading`, `choose_leader` and a nullable `emailedAt`. DATA_SCHEMA §3.30 |
| `ally-be/src/product-hub/opportunities/opportunities.constants.ts` | Statuses, event kinds, feed statuses, the code SQL (`nextval` only), limits (feed 200, case 900 characters, decisions page 20) |
| `ally-be/src/product-hub/opportunities/opportunities.rules.ts` | Pure rules: ready (every needed piece locked), the move (generate, return, move back), feed status, who decides the leader and when the backup may, the case paragraph, the three evidence numbers, "Shaped by", the document and its Markdown, the file name |
| `ally-be/src/product-hub/opportunities/opportunity-generator.ts` | `OpportunityGenerator`: the hook chunk 05's piece writes call after every write, inside the idea's transaction and lock. Logs `[PRODUCT_HUB_OPPORTUNITY]` |
| `ally-be/src/product-hub/opportunities/opportunities.store.ts` | Raw SQL: the in-transaction part (`SqlOpportunityTx`: find, next code, insert, events, idea state, withdraw cards still out, notify) and the read side (feed, by code, answers, events, linked ideas' owners, leader settings, names, the conditional leader write) |
| `ally-be/src/product-hub/opportunities/opportunities.service.ts` | `OpportunitiesService`: feed, detail, document, Markdown, leader options, choose leader. Every call checks `PRODUCT_HUB` |
| `ally-be/src/product-hub/controller/product-hub-roadmap.controller.ts` | `GET /v1/product-hub/roadmap`, `GET /:code`, `GET /:code/documents/:pieceKey`, `GET /:code/documents/:pieceKey/markdown` (text/markdown, no-store), `GET /:code/leader/options`, `POST /:code/leader` `{ leaderUserId }`; all `PRODUCT_HUB` |
| `ally-be/src/product-hub/pieces/piece-state.service.ts`, `pieces.store.ts` | Every piece write goes through one `write()` that calls the Opportunity hook (optional, so older wiring is unaffected); `PieceTx.opportunity()` |
| `ally-be/src/product-hub/needs-you/*` | The three new update kinds; the daily email carries unread, not-yet-emailed updates once (`unemailedUpdates`, `markEmailed`), and goes out on a day with updates but no cards ("An update from the Product Hub") |
| `ally-web/apps/ally-admin-dashboard/src/api/productHubRoadmap.ts` | The RTK slice; shares the ideas' cache tag, so a lock or reopen refreshes the Roadmap |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/roadmap/` | `RoadmapPage` (feed, filters, preview beside it via `?open=OPP-…`; the old empty page when there are none), `OpportunityPage`, `DocumentPage`, `OpportunityParts` (case block, leader choice, documents, decisions, status chip, piece squares) |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/ProductHub.tsx`, `hubRoutes.ts`, `copy.ts` | Two routes (`roadmap/:code`, `roadmap/:code/documents/:pieceKey`), `hubPath.opportunity`/`opportunityDocument`, `roadmapCopy` (additive) |

## How it works

1. **Generation.** (Since chunk 10s, 2026-12-11, a new Opportunity is made only when the idea's owner
   accepts in its chat, `POST ideas/:id/opportunity`; a ready idea waits In interview. Returning
   after a reopen is still automatic. See `docs/product-hub/chunks/chunk-10s.md`.) After every piece write, under the idea's advisory lock: if the idea is In interview,
   its owner holds `PRODUCT_HUB` and every needed piece is locked, it becomes an Opportunity. New → next
   `OPP-` code; one it was before → the same code, status back to active ("returned"). Cards still
   `asked` or `passed` are withdrawn (a `withdrawn` move for passed ones) and each holder with the
   toggle gets "No longer needed: … became an Opportunity (OPP-…)". The owner gets "Your idea … is an
   Opportunity: OPP-…" (with "Choose its leader." when they choose), and a different decider gets
   `choose_leader`.
2. **Moving back.** A reopen leaves a needed piece open: status `revisiting`, idea back In interview, a
   `moved_back` event naming the open pieces. The feed shows it as "Being revisited".
3. **Who chooses the leader.** Settings' `assign_leader` through `effectiveHolder()`, so "Product owner
   picks leaders" (`ownerAssignsLeaders`) hands it to the product owner. The backup may choose once
   Settings' reminder working days (IST) have passed since it became an Opportunity. People offered are
   platform admins who hold `PRODUCT_HUB` (as for passing); suggested are those who raised it or
   answered. The write is conditional on the leader not having changed since you looked (409 otherwise).
   Every choice or change is an event with who made it; the new leader gets "You lead OPP-…".
4. **The case and its numbers, in code.** The case paragraph joins the Opportunity case's required
   checks' best evidence, answers before sources, cut at 900 characters. The three numbers: sources
   behind the case, similar ideas linked, people who raised it (the owner plus owners of linked ideas).
   "Shaped by" is the owner and everyone who answered; "N days" runs from the idea's first message to
   the case locking.
5. **Documents.** One per needed piece: each criterion's label, check, verdict and the evidence that
   counts, with who and when. The Markdown is the same content; download saves it in the browser;
   "Copy for Claude Code" puts the document and one line of instruction on the clipboard. Nothing is
   written to the repo or a PR.

## Decisions taken here

- **The case first, then the ask** [FP-3498]: the preview and the page lead with the case, its numbers
  and who shaped it; the leader choice comes after; documents last, "read only if you need the detail"
  [FP-2356] (one-page summary, full documents behind it).
- **No model call.** The case paragraph and documents are assembled in code from Hub rows. The brief
  allows a model to word them later through the Skills Store; not needed for a first useful version.
- **No new toggle.** The "product-owner toggle" in the plan is Settings' existing `ownerAssignsLeaders`
  switch ("Product owner picks leaders"), read through `effectiveHolder()`; no `FeatureToggleKey` was
  added.
- **Same code on return.** A reopened Opportunity keeps its row and code; codes are never reissued, and
  a consumed sequence value is never given back (gaps are expected).
- **Copy for Claude Code, not a link.** An authenticated Markdown endpoint exists
  (`…/documents/:pieceKey/markdown`), but a Claude Code session has no admin token, so the button copies
  the document itself. A link-based handoff can use that endpoint once there is a token story.
- **Updates are emailed once**: the daily email now includes the new update kinds (`emailedAt`), and
  may go out on a day with only updates (still at most one a day).
- **"Shipped" and "Route" are left out of the feed** until chunk 12 gives them data.

## How to test

1. ally-be: `NODE_OPTIONS=--max-old-space-size=12288 npx jest src/product-hub src/app.module.spec.ts
   src/scheduler src/database/migrations` (42 suites, 1428 tests at commit: rules, generation through the
   piece service with withdrawn cards and notifications, the product owner deciding, reopen and return
   with the same code, consecutive codes, nothing without the toggle, feed, detail, documents, leader
   options and choosing with the 400/403/409 cases, the email carrying updates once, toggle-off routes).
2. admin: `npx vitest run --config apps/ally-admin-dashboard/vite.config.ts
   apps/ally-admin-dashboard/src/pages/ProductHub` (95 tests; empty page kept, feed and filters, preview
   order, one-click leader, choosing someone else and a refused choice, waiting on someone else,
   document and Copy for Claude Code).
3. Migration up, down and up on local Docker Postgres (`ally_local`, run `npm run build` first: the data
   source reads `dist/`); typecheck and lint for both apps.

## How to try it locally

Run the migration, hold `PRODUCT_HUB`, start an interview and get every needed piece locked (the
Engineering doc's checks need an expertise tag, so lend yourself the tag Settings names, or set its
piece not needed for the type). The idea becomes an Opportunity; open Product Hub › Roadmap, open it,
make yourself (or a second toggle holder) the leader, open a document and download it. Reopen a piece on
the idea page to see "Being revisited", lock it again to see the same code return.

Verified against real SQL on local Docker with a throwaway script (generation, a card withdrawn and its
holder told, leader chosen, moved back, returned with the same code; trial rows removed afterwards). The
admin screens were checked with the suites above, not clicked through in a browser.

## Spend

None: no model calls in this chunk.

## Open questions for the owner

1. Evidence numbers are counts the Hub has (sources, linked ideas, people). The canvas shows usage
   numbers such as "41 export attempts"; those need research to record a number, not just a quote.
   Add a numeric fact to research evidence (chunk 09 or 11)?
2. Should the leader suggestions use expertise tags as well as who raised it and who answered?
3. Updates written after the day's email wait until the next day's. Is that fine for "you lead this",
   or should leading send at once?
4. Chunk 07's question 3 is answered for Opportunities (holders are told), but a card withdrawn
   because a single piece locked (before the idea is an Opportunity) still tells nobody.

## For later chunks

- Chunk 09: Strategy fit and PRD become needed pieces for some types, so Opportunities will wait for
  them; the case block and documents need no change.
- Chunk 10: imported Opportunities need `product_hub_opportunities` rows with their old `OPP-` codes
  (insert with the existing code; don't call `nextval`).
- Chunk 12: routes and "Shipped" in the feed; the leader picks the route.
- Needs you updates link to the idea's page; a link straight to the Opportunity needs its code on the
  notification (an additive column) if wanted.
