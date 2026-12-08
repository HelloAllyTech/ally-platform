# Chunk 10: Cut-over

> **Waits for Gopi's go.** Don't start this chunk, and don't write anything to the old Roadmap or switch
> the toggle, until the owner says so in words. Until then the Hub stays Dark and owner-only, and the
> old Roadmap stays live and unchanged (CONTEXT rule 7, plan HP7).

**Needs on `master` first:** chunk 08 (Opportunities, codes on the `OPP-` sequence) and chunk 09
(Strategy fit and PRD interviews), and the owner's answers to the questions under "Before you start".

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–9 above all); `docs/product-hub/plan.md` (HP1,
HP7, HP9, HP10 and the chunk table); `notes/CHUNK-03-NOTES.md` (the Old Roadmap dry run, its mapping
gaps 1, 3 and 9, what chunk 10 reads); `notes/CHUNK-05-NOTES.md` (code-check evidence, reopen holders
for imported ideas); `notes/CHUNK-07-NOTES.md` (people options and the email opt-out at Live);
`notes/CHUNK-08-NOTES.md` (imported Opportunities keep their codes); `notes/CHUNK-09-NOTES.md` (open
questions on conflicts); `notes/CHUNK-01-NOTES.md` (the Builder capability entry).

## Before you start: ask the owner

1. Which dry-run run to bring over (Hub Settings › Old Roadmap), and is its review finished?
2. CHUNK-03 gap 1: bring designs over by hand, or leave the Design doc missing on imported ideas?
3. CHUNK-03 gap 3: old ideas all map to Feature. Keep that, or let owners retype on first open?
4. CHUNK-03 gap 9: PM-agent items' `createdBy` is the accepter. Who owns them as ideas?
5. CHUNK-05 question 2: who may reopen an imported idea whose owner has left (the product owner?).
6. CHUNK-07 question 1: the daily email's opt-out before anyone but the owner receives it.
7. Who goes Live first: the toggle for the product team only, or everyone with a Roadmap role?

## Goal

The Hub replaces the old Roadmap. The dry run is written for real: each old item lands as an idea (Not
started, or Closed when it was archived or declined; HP10) or as an Opportunity with its old `OPP-` code.
Imported ideas land quietly and ask nothing until someone starts them (HP9). The old Roadmap screens are
retired and the `PRODUCT_HUB` toggle goes Live for the people the owner names.

## Build

1. **Bring them over.** Read `product_hub_assessment_items` of the run the owner picks, with
   `COALESCE("overrideLanding", "landing")` and `"leftOut" = false`, and enable **Bring them over**.
   One transaction per item, idempotent (an item already brought over is skipped). Never write the old
   tables (HP1).
2. **Ideas land quietly (HP9).** An imported idea gets its pieces pinned and the criteria the dry run
   found met filled in as `code_check` evidence (`old_roadmap_import`, through `recordFromCheck`).
   No question is raised, released or scheduled; no run starts; nobody is told. Its interview,
   Strategy fit and PRD included, begins only when its person or the product owner starts it.
3. **Opportunities keep their codes.** Imported Opportunities get `product_hub_opportunities` rows
   with their old `OPP-` codes (insert the existing code; don't call `nextval`).
4. **Retire the old screens.** Old Roadmap routes redirect to their Hub counterparts; the Tools menu
   and sidebar point at the Hub. Keep the old tables (read-only) until a later clean-up chunk.
5. **Go Live.** `PRODUCT_HUB` gets the default or role grant the owner chose. People options widen from
   toggle holders to Settings' people (CHUNK-07). Give the Hub a Builder capability entry and drop
   `product-hub` from `BUILDER_CAPABILITY_EXEMPT_MODULES` (CHUNK-01).
6. **The Product Manual.** Propose the Hub's Manual page (every chunk deferred it to here); the PR's
   `Manual:` line carries the proposal id.

## Not in this chunk

Design and Engineering docs (11), routes (12), the proactive Hub (13). Changing the interview engine
(agree first with anyone working on chunk 11).

## Done when

- Locally, on a copy of the dry run: every item lands as the review says, Opportunities with their old
  codes, imported ideas with their met criteria filled in and nothing asked or sent.
- Bringing over twice changes nothing the second time; a failed item doesn't stop the rest.
- With the toggle off for someone, they see the old Roadmap redirected only once the owner switches it.
- Tests for landing, idempotency, codes and quietness; ally-be and admin tests, lint, typecheck and
  build pass; any migration additive, run up, down and up.
- `docs/product-hub/notes/CHUNK-10-NOTES.md` <!-- docs-path-lint: planned --> with the code map,
  decisions, Context Library codes, how to try it, the `Manual:` line, chunk 11's brief, and the
  "Current chunk" line in CONTEXT.
