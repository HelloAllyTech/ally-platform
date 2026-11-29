# P7: moving existing assistants onto the knowledge book

Plan phase P7, story X1 ("migration is a one-off job at Ally's cost"), G3 migration, C8 seeding.
Built on `book-p7-migration` (from `book-integration`). Nothing here is visible to an author until
staff run it; there is no staff screen (the plan names none).

## What it does, per assistant

1. **Size** (`GET /v1/support/knowledge-book-migration`, optional `ids=a,b`, `includeLive=true`):
   from today's passages. Read only.
2. **Dry run** (same GET with `exact=true`, or `POST …/dry-run {chatbotIds | all}`): cuts every
   document again in memory exactly as the run will (book cut: headings with their passage).
   Read only, no model call, no network.
3. **Run** (`POST …/run {chatbotIds | all: true, includeLive?, seedNotes?}` → 202): queues the
   assistants and runs them one after another in the background.
   - **Stage** each document the assistant owns, is indexed, and is not held for privacy review:
     new `chunk_version` rows from the stored text, chaptered (`KbChapteringService`, the flag is
     not needed), embedded with the chapter title and written to Weaviate as `state = staged`
     (`KbIngestService.stageBookVersion`). The live version keeps answering; the document row is
     untouched; no web page or file is fetched again.
   - Only when **every** document is staged: **cut over**. Per document, ally-ai retires every
     version but the new one (`except_chunk_version`, which reaches the pre-011 objects that have
     no version) and makes the new one live; the document row moves to the new version. Then
     `chatbots.knowledge_book = true` and one History entry ("Ally organised N sources into M
     chapters").
   - Any document that fails leaves the assistant exactly as it was (`state = failed`, a reason
     per document). Running it again resumes: staged documents are not read again, a half-staged
     one indexes only what is missing.
   - Then **decision notes** are seeded (below).
4. **Status**: `GET …/:chatbotId`, `GET …/jobs`.
5. **Rollback** (`POST …/:chatbotId/rollback {force?}`): the book version retired and its vectors
   deleted, the old version live again, the document rows back on it, the job's chapters archived,
   the flag off. Refused with 409 when people have changed the book since (unless `force`). A
   document read again since the migration has lost its old version and stays on the book.
6. **Seed decision notes** alone: `POST …/seed-notes {chatbotIds | all}` (live assistants too:
   notes change no answer).

Skipped, with the reason in the response: documents **shared** from another assistant or the
organisation (never regrouped by one assistant), **typed by hand**, **held for privacy review**
(or excluded), **not indexed** (failed or waiting: read into the book when retried, once the flag
is on), and those with **no stored text**. Assistants already on the book, archived ones, and live
ones unless `includeLive` is sent.

**Never the assistant's credits.** Staging runs under `usageContext` with
`allyPaidKind = template_index`, no creator and no payer, and never asks the credits gate.

**Decision notes (C8 seeding).** Deterministic, no model: purpose, display name, tone, default
language, answer mode, who can use it, audience age, safety setting, up to five "Never" and
"Avoid" rules, and up to five saved setup answers (template setup answers, then the working copy's
`answers.values`; "Skipped" answers are dropped). Source `seed`, reason "From its settings when the
copilot arrived" or "From the answers saved when it was set up". Once only per assistant, even if
an Author deletes them. The copilot thread row is created empty.

**Decline gate.** A book assistant declines under the platform gate minus 0.04 (0.38 today)
unless it sets its own: `spikes/retrieval/threshold-sweep.md`.

## Real runs on the scratch stack (29 Nov 2026)

DB `ally_book_int_live`, Weaviate `book-int-weaviate`, ally-ai :3011 and ally-be :8011 from this
worktree.

- **Size, all non-live assistants**: 6 assistants, 61 documents, 1,557 passages today.
- **Dry run**: the book cut makes **644** passages of them (1,541 → 628 for the 50-page Live Love
  Laugh copy; heading fragments join their passage). 103 documents of another copy are skipped as
  not indexed (they failed earlier).
- **Run 1**: Sunrise Yoga (1 document, 6 passages, 1 chapter, 8 s) and Helloally (10 documents,
  2 chapters, 26 s). Weaviate after: the 16 old objects `retired` (chunk_version null, reached by
  `not_equal`), 16 new ones live at their versions. 5 and 2 decision notes seeded.
- **Rollback** of Helloally: its 10 old objects live again, the book version's 10 vectors
  deleted, 2 chapters archived, flag off, document rows back on version 1.
- **Run 2**: Live Love Laugh copy `4aaa093e` (50 documents). One document's indexing batch hit
  `ECONNRESET`; the job stopped as `failed` with **nothing changed for customers** (Weaviate: 1,541
  live, 590 staged; flag off). Running it again staged only that document and cut over: 1,541
  retired, 598 live (628 passages, 30 boilerplate), 33 chapters, 2 notes, ~5 minutes in all.
- **Model use for run 2** (`llm_usage`): chaptering 80 calls (51 batches + retries), 211,351 input
  and 9,638 output tokens; names scan 50 calls, 76,174 input tokens; all `gpt-4o-mini`. About
  **$0.05** with embeddings. The calibrated dry run says $0.056 (expected) to $0.067 (every
  batch retried). The calibration used this same run, so treat it as a fit, not a test.
- **Credits**: no `credit_reservations` were made by the job (9 before, 9 after). `usage_events`
  rows could not be checked locally: the usage feed's queue does not exist on this stack, so no
  indexing run of any kind writes them here.
- **Answers, Live Love Laugh copy, 41 of the 58 questions** (its 33 answerable and 8 out of
  scope), searched as P2 searches, before and after the job:

  | | Gate | False declines | Correct declines | Right page top 1 | Top 5 |
  |---|---|---|---|---|---|
  | Before (bare chunks) | 0.42 | 5 of 33 | 7 of 8 | 23 | 33 |
  | After (book, this job) | 0.38 | 3 of 33 | 8 of 8 | 29 | 33 |

  Median top similarity 0.583 → 0.546; the highest out-of-scope score after is 0.356.

## Sizing production (read only; do not run anything there)

Nothing can be sized in production until ally-ai (`except_chunk_version`) and then ally-be
(migration `1990750000000` and the routes) are released; both are dark until staff call the run.
After that, with a platform-admin account seeded for the workspace's read-only production script (GET only; it
lives in the ally-code workspace's `scripts/` folder, outside this repo):

```bash
scripts/prod-read.sh /v1/support/knowledge-book-migration 'includeLive=true'             # quick size
scripts/prod-read.sh /v1/support/knowledge-book-migration 'includeLive=true&exact=true'  # dry run
```

Read `totals` (documents, passages, calls, tokens, `cost.totalUsd` and `worstCaseUsd`,
`vectorsToWrite` and `vectorsToRetire`), `weaviate011Backfill.indexedPassages` (every indexed
passage is one Weaviate object; migration 011 set `state = live` on each), and per assistant
`skipped` (held, shared, failed). At the scratch rate a passage costs about $0.00008, so 100,000
passages is about $8. Retired vectors stay in Weaviate until P9's purge exists: plan for
`vectorsToRetire` more objects on disk.

Before that release, the only read-only numbers are Postgres counts, which need the production
database access that is not set up (see the workspace's prod-db-readonly README).

## Running it, when the time comes

Internal assistants first, one or two ids, then check answers (the retrieval tester, or
`spikes/retrieval/threshold_sweep.py` for an assistant with a question set), then `all: true`.
Live assistants only with `includeLive: true`, and only while no real author is live (X1).
