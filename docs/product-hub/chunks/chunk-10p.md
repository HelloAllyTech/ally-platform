# Chunk 10p: The PRD as a written document

**The gap (2026-12-10):** the Opportunity's PRD was the check-by-check list: every met check, its
quotes and its sources, in the order the criteria were written. People read it as a document, so
it read as raw notes: the same quote under three checks, fragments, raw ids in source chips, the
bet decision as an id. Owner, 12-10: write it as a PRD, keep the check view one link away, and let
a person edit a section.

## What changed

- **A writer pass** (`prd-document/`). When a needed piece the PRD is written from (the
  interviewed pieces, `INTERVIEW_AGENTS`) locks, locks again, or an answer on it is corrected, a
  pass writes the sections that piece settles, plus the Summary, from the locked pieces' met
  evidence and the idea's answers. An Opportunity with no version is written on its first open
  ("Writing the PRD…"); a failed pass says "Couldn't write the PRD · Retry" and is not retried by
  itself.
  - Gemini only (AI task `product-hub-prd-writer`, prompt `product_hub_prd_writer`, default
    `src/prompts/product_hub/prd_writer.txt`). No learner data: the input is the idea's answers,
    met evidence and the strategy bet.
  - Facts and numbers stay verbatim. Each sentence cites fact ids (`F1`…); code drops a sentence
    whose number is not in its facts, with an id or reference in the text, or that is not a whole
    sentence, and asks once more with the problems listed (`readWriterOutput`, `allowedNumbers`).
  - Dedupe, later corrections win: the facts list keeps one line per distinct quote, the latest
    when two say the same thing; a correction marks the answer it replaces.
  - Every source is a readable label and a link (`sourceOf`, `labelFor`): "Your answer, 9 Dec",
    "Analytics · Notes time, 30 days", a web page's URL. Never a raw id.
  - When a plan settled the evidence check (chunk 10n), Evidence and Open questions show
    "Evidence to gather: …".
  - Capped: `PRD_WRITER_LIMITS` (2 calls and $0.05 a pass, 12 passes an idea a day; a pass still
    writing after 4 minutes counts as failed). Usage (model, calls, tokens, cost) is on each row.
- **One row per version** in `product_hub_prd_versions` (migration `1995065000000`): status
  writing/written/failed, trigger, the locks it was written from (`basis`), the body (content,
  sources, evidence to gather, footer counts), what code dropped and why, usage. One pass at a time
  an idea (partial unique index).
- **The document view** on the Opportunity page (boards "Opportunity PRD · document view", 1440
  and 390): header with the Version menu, Copy for Claude Code and Download; section links; the
  sections in the board's layout (Problem grid, Goal with the bet line in plain words, Scope in two
  columns, the success target and baseline bars); "Being updated: …" while a piece is reopened;
  the footer "Written from N checks across M sections" and "How it was decided ›". The aside's
  "PRD sections" card lists each needed piece's lock and the optional ones to add.
- **The check view** ("How it was decided"): one entry per distinct quote (a repeat under another
  check says "Same answer as under “X”"), fragments skipped, readable sources, no raw ids.

## Editing a section (owner, 12-10)

- **Who:** the idea's owner, the Opportunity's leader and the product owner
  (`PrdDocumentService.mayEdit`). Others see no Edit; the API refuses them (403).
- **How:** a quiet "Edit" per section on the latest version opens its body as Markdown
  (`sectionMarkdown`, the same text Download prints) with an optional "What changed" line, Save and
  Cancel. `PATCH /product-hub/roadmap/:code/prd/document/sections/:key` with `baseVersion`.
- **A version per save**, as Builder keeps a snapshot per PRD edit (`builder_prd_versions`):
  `author` = `person`, `authorUserId`, `changeSummary`, trigger `edited`, label "Summary edited".
  Saved only while `baseVersion` is still the latest, so two people can't save over each other
  (409 "The PRD changed while you were editing…"). The Version menu says who wrote each version:
  "3 · 10 Dec, Asha Rao: Shorter summary", "2 · 10 Dec, the Hub: all sections locked".
- **A person's edit wins.** Of the two options the owner offered, this is the simpler one: keep the
  edit and show "Edited by X · the Hub has new material · Review" (no diff to accept). A later pass
  merges onto the latest version at the time it stores, so an edit made while it wrote is kept
  (`guardEdits`); what it wrote for an edited section is kept aside in `body.proposals`. Review
  shows the Hub's text with "Use the Hub's text" (the section follows the interview again) and
  "Keep mine" (the proposal goes); either is a version (trigger `reviewed`).
  `POST …/sections/:key/review`.
- Edits live in the version's `body.edits` (Markdown, who, when) and carry forward to later
  versions; the export prints them with "Edited by X, date".

## A correction feeds the writer (bug fixed, 12-10)

Correcting an earlier answer changed the card but not the evidence, which is never edited, so the
PRD kept quoting the old words. `InterviewStore.correctAnswer` now, in the same transaction,
withdraws the live answer evidence on that piece that quotes the old answer (the whole answer, or a
part of at least three words, `quotesAnswer`) with reason "The answer was corrected.", and records
it again with the corrected words (same check, grade and counts; recorded by the person). Then
`PrdDocumentHook.afterCorrection` writes the PRD again (trigger `corrected`, label "an answer
corrected") when a version exists. `IdeaInterview.tsx` is untouched.

With chunk 10q (batched 12-10): 10q reads every answer against every open check on every piece, so
the correction also takes the evidence on other pieces whose source label names the corrected card
(`answer to "<card>"`), and the new rows keep the old row's `sourceRef`, `sourceLabel` (a "Your
words, <date>" label re-dated to the correction) and `linkedIdeaId`, so the confirm cards, chips
and an evidence plan's `sourceRef` read the same after a correction.

## How to test

- ally-be: `npx jest src/product-hub/test/prd-document.spec.ts src/product-hub/test/interview-correction.spec.ts`
  (writer checks, dedupe, sources, lazy write, retry, edit, permissions, stale base, the overwrite
  guard, review both ways, correction).
- Admin: `npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/ProductHub`
  ("The PRD document (chunk 10p)", "The check-by-check view (chunk 10p)", "Editing a PRD section (12-10)").
- Locally: open an Opportunity whose idea has a locked interviewed piece; the first open writes
  version 1. Edit Summary, save; Retry (or lock a piece again) and see "the Hub has new material".

## After deploy

- Run the migration (`1995065000000-CreateProductHubPrdVersions`, additive).
- The prompt syncs on boot; a Gemini key must be set (the writer resolves its model through the AI
  task registry).
- Deploy ally-be before the admin dashboard (the admin reads `canEdit`, `versions[].author`,
  `sectionMarkdown`, `edits` and `proposals`).
- Behind `PRODUCT_HUB` only; with it off, every route refuses and no pass runs.
