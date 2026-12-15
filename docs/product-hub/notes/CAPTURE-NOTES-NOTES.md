# Capture kinds and notes (12-15)

Home's front door gets a capture control: **Note · Opportunity · Question · Bug**, directly above
the "N things need you today" line. The picked kind decides what happens; the LLM classifier is
skipped. Design: the "Home & capture" page of the "Product Hub · design" canvas (boards Home,
Note-Saved, Note-Open).

Gopi approved the design ("go ahead with all three designs", relayed by Goal engineering). Committed
to local master (my paths only); not pushed or released until Gopi says so.

## What each kind does

| Kind | Path | Changed? |
| --- | --- | --- |
| Note (picked when Home opens) | Saved to `product_hub_notes`; the reply is one line, "Saved", with Open. No chat, no interview. | New |
| Opportunity | Today's capture → research → interview flow (owned by hub-po-decisions). | Only the routing |
| Question | Today's question chat, **answer mode only**. | Requests ("archive OPP-12") no longer run from Home |
| Bug | Today's bug path (bug-reports → Bug Hunter). Files even with "Home reports bugs" off. | Setting no longer gates a picked Bug |

With no `kind` (older clients), the classifier runs as before.

"Start a new idea instead" now sends `kind: "opportunity"` and moves the control to Opportunity.

## Notes

- Stored: `source` (who wrote it: `person`, default, or later `pm_agent`), the author (required for
  a person's note), the words, `input` (typed|spoken), the posted time (milliseconds) and
  `withdrawnAt`. No update endpoint, no edit in the UI. The author can withdraw: the note is
  hidden; its words never change.
- They show in Recent chats tagged **Note**, through the existing question-chats list
  (`GET /v1/product-hub/front-door/chats` now returns `kind: "question" | "note"`). A note opens
  read-only at `/product-hub/notes/:id`, with Withdraw (inline confirm).
- Someone else's note is a 404. A note can't be switched to another reading ("A note stays a note").
- Batch packer contract (Goal engineering's design doc, "Data and hand-off contracts"):
  `NotesService.batch({ at, id? }, limit)` returns `{ notes, next }`: notes posted at or after `at`
  (strictly after (`at`, `id`) when `id` is given), withdrawn left out, oldest first by
  (`createdAt`, `id`), at most 500 a page; `next` is the cursor for the following page, null on the
  last. Each note: id, source, authorUserId, authorName, body, createdAt. No endpoint and no toggle
  check: it is a system read and must never back a person-facing route. No caller yet.
- Why two columns: the contract's `source` (who wrote it) and the composer's typed/spoken (how a
  person's words came in) are different facts, so typed/spoken moved to `input`. A PM Agent note
  has no person as author, so `authorUserId` is nullable, with a CHECK that a person's note has one.
- Why milliseconds: Postgres keeps microseconds, a JavaScript `Date` milliseconds; with microseconds
  a cursor read back into JS would sit before its own row and read it twice.

## Code map

ally-be (`src/product-hub/`):
- Migration `1995910000000-CreateProductHubNotes` (additive: one new table, two indexes).
- `entity/product-hub-note.entity.ts`, `notes/notes.{rules,store,service}.ts`,
  `controller/product-hub-notes.controller.ts` (`GET notes`, `GET notes/:id`, `POST notes/:id/withdraw`).
- `front-door/front-door.{constants,store,service}.ts`: `kind` on the composer, the `note` decision
  label, `PICKED_KIND`, notes in `questionChats`. `dto/product-hub-front-door.dto.ts`: `kind`.
- `product-hub.module.ts`, `DATA_SCHEMA.md`: one line each.

ally-web (`apps/ally-admin-dashboard/src/`):
- `api/productHubNotes.ts`, `api/productHubFrontDoor.ts` (`kind`, `note` reading).
- `pages/ProductHub/home/{captureCopy.ts, CaptureKinds.tsx, NoteReply.tsx, NotePage.tsx}`, `HubHome.tsx`,
  `composerSend.ts`; `RecentChats.tsx`; route in `ProductHub.tsx` + `hubRoutes.ts`; `copy.ts`
  (chat stage "Note"); `constants/common.ts` (two endpoints).

## Toggle off

Everything is behind `PRODUCT_HUB`. The notes controller carries `@RequireFeatureToggle`, and
`NotesService` checks the toggle again; `notes.spec.ts` proves the three routes refuse without it for
SUPER_DUPER_ADMIN, PLATFORM_ADMIN and SUPER_ADMIN. With the toggle off nothing a person sees changes:
the table is new and unread elsewhere, and the composer field is optional.

## Tests

- ally-be: `notes.pg.spec.ts` (3, real Postgres via `PRODUCT_HUB_TEST_DB`, rolled back: defaults and
  withdraw, same-millisecond paging, the person-author CHECK); passes on local `ally_local`.
  `notes.spec.ts` (11: paging, PM Agent note, plus save, refusals, author-only, withdraw keeps words, no edit method,
  routes exactly three, the only UPDATE sets `withdrawnAt`, toggle-off guard, additive migration);
  `front-door.spec.ts` +9 (picked kinds skip the classifier, note label, no switch, Bug with the
  setting off, notes in Recent). product-hub: 40 suites / 742 passed. tsc clean except the sibling's
  `owner-decisions.pg.spec.ts`; eslint clean on these files.
- ally-web: `captureNotes.test.tsx` (8), `home.test.tsx` +1 and 3 updated for `kind`.
  ProductHub: 44 files / 559 passed. Admin tsc and eslint clean.

## Local run (12-15, ally-be :8001, admin :8081)

All four kinds sent from Home; every decision row reads `picked` with no model.
- Note: "Saved · Open", in Recent tagged Note, opened read-only, withdrawn (left Recent, words kept).
- Question: became a question chat (Recent, tagged Question). The answer failed: ally-ai isn't running
  on this machine (same gap as HP11's notes).
- Bug: filed OPP-0044 through Bug Hunter's path.
- Opportunity: captured with similar ideas; research stopped on the same missing ally-ai.

- After the notes contract: the table was recreated locally (a sibling's later migration ruled out a
  revert), a new note saved as `source = person`, `input = typed`, and opened read-only.

Screenshots: shared notes folder of the "Goal engineering" session, `capture-shots/`.

## Context Library

- [FP-1361]: each kind's consequence is distinct and stated before sending (placeholders per kind, the
  note hint "Saved as it is").
- [FP-1743]: Withdraw says what it does with the data ("hidden from Recent. Its words aren't changed").

## Open questions

- A picked Bug still replies "That sounds like something broken…" (today's copy). Change to "Reported
  as a bug…" when a person picked it?
- Requests from Home no longer run (answer mode only), as agreed. If they're missed, a fifth kind or a
  Question-mode toggle is the way back.
- After a note, Home stays in its chat view with the note shown; a withdrawn note's bubble stays until
  Home is reloaded.

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
outside the owner sees the capture control or notes yet.

## Release steps (after Gopi's go)

1. ally-be first (migration `1995910000000`; the composer accepts `kind`), then admin.
2. No data step.
