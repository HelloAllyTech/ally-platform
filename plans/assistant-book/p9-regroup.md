# P9: reorganising a live assistant's knowledge book

Plan phase P9, stories X8 ("Regroup a live assistant safely"), K4 (live) and G4 (live). Built on
`book-p9-regroup` (from `book-p7-migration`). Dark: "Reorganise" on a LIVE assistant needs
`KNOWLEDGE_BOOK_LIVE_REGROUP=on` in ally-be's environment (the plan's flag, "gated on the eval");
on an assistant that is not live yet it works whenever the book is on.

## What the author sees (Authors and Editors, larger screens only)

1. **Reorganise** on the knowledge screen opens an estimate: sources read again and passages,
   hand-typed passages moved, the author's cost (Ally pays for template documents), minutes, and
   how many test questions the check will try. Sources left as they are, and why (shared, held
   for privacy review, not indexed). Out of credits: it says it will wait. A source still being
   read: it waits for that first.
2. **While it runs** the Working indicator says the step ("reading X (5 of 37)", "comparing
   answers before and after", "paused, waiting for credits"), the book refuses edits with a plain
   message (409 `book_regrouping`), and "Stop and keep the old version" is there.
3. **The review**: "Ready: 5 of 40 test questions answer differently", chapters now and after,
   questions it would say it can't answer now and after, and up to three questions side by side
   (today's passage and chapter, the new one).
4. **Switch to the new version** (live at once, one History entry `book_regrouped` with an
   operation id) or **Keep the old version** (the staged set is deleted).
5. After a switch, **Undo** for 7 days, unless people changed the knowledge since.

## How it works (ally-be `KbBookRegroupService`, routes `v1/chatbots/:id/book/regroup/*`)

- One row per run in `kb_book_regroups` (migration `1990900000000`); a partial unique index is
  the per-assistant lock.
- Staging reuses P7: `KbIngestService.stageBookVersion` with `mapState: 'staged'` (a NEW chapter
  map, `kb_chapters.state = staged`, invisible to every read) and the author as payer. Hand-typed
  passages are copied as a staged version of the "typed by hand" source, each under the new
  chapter most of its old chapter's passages went to. The live set answers throughout.
- The check searches each question on the live set and on the staged set (ally-ai search
  `state: staged`, scoped to the staged documents, plus the live passages of sources left as
  they are) and compares the top passage (by text) and the decline gate (the book gate, 0.38).
  It compares **what the assistant would answer from**, not generated answers (no model call).
- The switch: per document, retire every other version, make the new one live (P7's rule), the
  document row follows; old chapters archived, new ones live. Undo reverses it by explicit
  version.
- Credits: the credits gate at the start of each run; at $0 the row waits (`waiting_credits`) and
  the ledger resumes it (`kb-book-regroup` paused job).
- A restart: rows left mid-step are resumed 30 s after boot (`resumeStale`).

## The purge (`KbBookPurgeService`)

Daily at 03:40 (off with `KB_BOOK_PURGE=off`), and staff routes `GET v1/support/knowledge-book-purge`
(dry run) and `POST …/run` (`retentionDays` ≥ 7, optional `chatbotId`). Per document outside every
window: ally-ai `DELETE knowledge-chunks/document/:id/retired` (state = retired only), then the
Postgres rows of every version but the current one; then archived chapters nothing points at.
Never: the current version, archived documents, documents of a regroup in flight or of an
unfinished P7 migration, documents switched or changed in the last 7 days.

## Real run on the scratch stack (29 Nov 2026)

DB `ally_book_p9_live` (a copy of `ally_book_int_live`), Weaviate `book-int-weaviate`, ally-ai
:3013 and ally-be :8013 from this worktree, queue `book-p9-kb-ingest`. A LIVE assistant "P9 Live
Regroup Line" with 50 Live Love Laugh pages (37 indexed, 13 held for privacy review), read into
the book in parallel (37 documents, 37 chapters, 264 passages), one hand-typed passage, and the
40 questions of `spikes/retrieval/questions.json` as its Checkup questions.

| | Run 1 | Run 2 |
|---|---|---|
| Estimate | 37 sources, 283 passages, 1 hand, $0.029, 4 min, 40 questions | same |
| Staging + check | 3 min 4 s | 3 min 5 s |
| Model calls | chaptering 51 (104k in, 5.3k out), names scan 37 (45k in) | 46 (98k, 5.3k), 37 (45k) |
| Review | 5 of 40 differ, chapters 37 → 33, can't-answer 12 → 13 | 5 of 40, 37 → 36, 12 → 12 |
| Switch | ~5 s (browser) | 5 s (API) |
| Then | Undo from the browser: 37 chapters live again | left switched |

About $0.027 a run at list prices against the $0.029 estimate. The edit made while run 1 was
staging was refused (409 `book_regrouping`). The hand passage moved from "Privacy Policy
Overview" to "Cookies Policy Overview" as a new row; the old row stayed.

**Answers stayed up.** A probe ran from before run 1 to after run 2: the answering search (ally-ai,
`state = live`, the assistant's documents) every 0.4 s and the real preview answer
(`POST v1/chatbots/:id/test`) every 6 s. 694 searches, **0 empty or failed**, including 8 during
run 2's switch (the chapter titles changed between two consecutive searches); 31 answers, all
200, each question answering the same way before, during and after (a sourced answer; a hand-over
for "How do I contact the helpline?"), apart from two "crisis" replies during staging, which are
the safety check's own routing of those questions, not a missing passage.

**A third run, stopped** after 5 sources ("Stop and keep the old version"): staged objects 0
afterwards, no stray rows. It left one staged chapter written by the step in flight; fixed after
the run (`dropOrphanStagedChapters`), and every new run also clears them first.

**Purge**: inside the window the dry run protected 38 documents. With the assistant's dates moved
back 8 days: dry run 38 documents, 568 rows, 528 vectors; the run deleted exactly that and 70
archived chapters; Weaviate for the assistant went from live 263 / retired 528 to live 263 /
retired 0; a second run did nothing; the preview still answered with its source.

Screenshots: `verification/p9-01` to `p9-04`.

## Not built here (see the P9 report)

- Generated answers side by side (the review compares passages, not model replies).

Closed in the final integration (`book-final`):

- **Undo from the History.** The `book_regrouped` entry offers Undo for the same 7 days as the
  Reorganise panel. It runs the regroup's own Undo (`KbBookRegroupService.undoByOperation`, only
  for the switch that entry records; a later switch makes it `not_latest`), so it refuses the same
  way (`changed_since`, the window). Undoing from either place marks the entry undone.
- **The copilot is behind the lock.** `KbBookService` checks `assertUnlocked` on every write, and
  the copilot's `add_passage`, `move_passage`, `edit_passage`, `delete_passages` and
  `archive_source` check it before acting or showing a card, so they answer the same plain
  refusal; a card confirmed during a reorganise is refused and stays pending.
