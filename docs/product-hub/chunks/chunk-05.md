# Chunk 05: Piece state and locking

**Read first:** `docs/product-hub/CONTEXT.md` (rules 3, 5, 6, 8 and 9 above all); `docs/product-hub/plan.md`
(HP3, HP4, HP5); `docs/product-hub/notes/CHUNK-01-NOTES.md` <!-- docs-path-lint: planned --> (the version
model, evidence rules, the `reopen_piece` decision, `effectiveHolder()`), `CHUNK-03-NOTES.md`
<!-- docs-path-lint: planned --> (the quote check and the four evidence rules in
`old-roadmap.rules.ts`, the critic's answer shape) and `CHUNK-04-NOTES.md`
<!-- docs-path-lint: planned --> (ideas, "Start the interview", the idea page);
`docs/strategy-agent/port-langgraph.md` §3 (the shared critic).

## Goal

Each idea gets its **pieces**, pinned to the criteria version that was current when its interview
started, and each criterion carries the **evidence** that meets it: a quote or a source, how well it
meets the criterion (met, partly met, missing), and who or what recorded it. **Code locks a piece**
the moment every required criterion has evidence that meets its "met when" rule (HP3). A locked
piece changes only when a person **reopens** it; an agent or a code check may only **propose**
reopening, as a question (rule 6). The owner sees an idea's pieces and evidence on the idea page.

The **grading judge** (a model grading whether a quote supports a criterion) runs on the shared
critic, Strategy port chunk 16, which is not on `master` yet. This chunk defines the interface it
plugs into and the code path that applies its grades, with a fake in tests, and binds no real
judge. Evidence comes only from people's answers and code checks. **No new model calls.**

## Build

1. **Tables, in ally-be** (one additive migration, FKs only to `users` and Hub tables):
   - `product_hub_idea_pieces`: one row per idea × piece the idea's type uses. Pins the
     criteria set (`criteriaSetId`) and the matrix version and requirement it came from (HP5).
     `state` is `open` or `locked`; `lockedAt`; `needed` for a `required_if_ui` piece (unknown
     until a person says whether the idea has screens).
   - `product_hub_criterion_evidence`: one row per piece of evidence: the criterion's `key`
     (stable across versions), `kind` (`answer` or `source`), the quote, the source reference
     and label, the `grade` (`met`, `partly_met`, `missing`), and who recorded it: a `person`
     (user id, and whether they were allowed to answer that criterion), a `code_check` (its
     name) or the `judge` (reserved for port 16). Never updated except to withdraw it
     (`withdrawnAt`, by whom, why). Nothing is deleted.
   - `product_hub_piece_events`: the piece's history: locked, reopened (by whom, why, which
     criteria), moved to a newer criteria version, and reopening proposals (proposed by an agent
     or a code check, with the question; accepted or declined by a person).
2. **Pinning.** "Start the interview" pins the idea's pieces from its type and the current matrix,
   each with its piece's current criteria set. An idea needs a type first. Ideas marked ready
   before this chunk pin on first view of their pieces or with an explicit "Set up pieces". Once
   pinned, the type can't change silently (409 with a plain sentence). **Moving a piece to the
   newer criteria version** is an explicit action (HP5): evidence follows by criterion key, and
   the piece is re-checked against the new version, which can lock or unlock it; the screen says
   which.
3. **Verdicts and the lock rule, in code.** For each criterion of the pinned version, from its
   active evidence: **met** when the evidence graded met satisfies the criterion's evidence rule
   (`answer`, `source`, `answer_and_source`, `two_sources`, the same rule code as chunk 03);
   **partly met** when there is some evidence but not enough; **missing** when there is none. An
   answer counts toward a rule only from someone allowed to answer that criterion (the idea owner
   for `idea_owner`; a holder of the tag for `expertise` and `piece_expertise`). A piece **locks**
   when every required criterion is met; the lock check runs after each write to the piece. Every
   write to one idea takes a per-idea advisory lock (HP4: one writer per idea).
4. **Recording evidence.**
   - A **person** records an answer or a source against one criterion, with their own grade
     (default met). A source quoting one of the idea's linked Hub ideas must be word for word in
     that idea's words (code check, chunk 03's normalisation; "notes" before plan.md HP10).
   - **Code checks** record through an internal method, not a route, with the check's name. No
     check is wired to a route in this chunk; later chunks (the dry run's import, gateway tools)
     call it.
   - A locked piece accepts no evidence from code or the judge: their evidence becomes a
     **reopening proposal** instead. A person adding evidence to a locked piece is fine (it can't
     unlock it). A person may withdraw any evidence on an open piece; withdrawing from a locked
     piece is a reopen.
5. **Reopen.** A person who holds the `reopen_piece` decision (Settings; `effectiveHolder()`)
   reopens a locked piece, naming the criteria that no longer hold and why. The evidence for
   those criteria is withdrawn with that reason, the piece goes back to open, and it relocks
   only when new evidence meets them. Proposals from an agent or a code check wait as a question
   on the piece ("Reopen the PRD? …") until a person accepts (a reopen) or declines (it stays
   locked). Nothing reopens on its own.
6. **The judge's interface (for port 16).** `PieceGradingJudge`: in, the piece, its pinned
   criteria and the sources; out, verdicts in chunk 03's critic shape
   (`{ criterion, verdict, evidence: [{ source, quote }], reason }`). `applyJudgeGrades` verifies
   each quote against the source it names, records `judge` evidence on open pieces and proposals
   on locked ones. Bound to a null judge that refuses; tested with a fake. No route calls it.
7. **API and screens.** Under `v1/product-hub/ideas/:id/pieces`, behind `PRODUCT_HUB`, the
   caller's own ideas only: the pieces with their criteria, verdicts and evidence; set up pieces;
   record and withdraw evidence; say whether a `required_if_ui` piece is needed; reopen; accept or
   decline a proposal; move to the newer criteria version. On the idea page, a **Pieces** section:
   each piece with its state and "n of m checks met", opening to its criteria, each criterion's
   verdict, its evidence (quote, source, grade, who recorded it) and the actions. My ideas shows
   "n of m pieces locked" in place of the status chip once pieces are pinned.
8. **Settings.** A piece pinned by an idea can't be deleted (chunk 01's in-use check), and saving
   criteria still tells the editor that ideas keep their version.

## Not in this chunk

The judge's real model call (port 16), the interview and its questions (chunk 06), passing a
criterion to someone else and answers from people other than the idea owner (chunk 07),
Opportunity generation when required pieces lock (chunk 08), moving an idea to a newer matrix
version, and anyone else's ideas.

## Done when

- Locally, the owner can start an interview on a typed idea, see its pieces, record answers and
  sources, see a piece lock when its required criteria are met, reopen it, and move a piece to a
  newer criteria version.
- With the toggle off, nothing changes for anyone: the new routes refuse (the toggle-off sweep
  covers the new controller), and the module still runs no job, queue or notification.
- Jest covers the verdict and lock rules (every evidence rule, answerer roles, withdrawn
  evidence), pinning and its refusals, reopen (holder check, relock), proposals, moving versions,
  the judge path with a fake (quote check, locked piece), ownership on every route, and the
  Settings delete check. Vitest covers the Pieces section, recording evidence, a lock, a reopen,
  and the My ideas count.
- The migration runs up, down and up on local Docker Postgres. ally-be tests, lint, typecheck and
  build pass; so do the admin dashboard's.
- `docs/product-hub/notes/CHUNK-05-NOTES.md` <!-- docs-path-lint: planned --> has the code map,
  decisions, Context Library codes applied, how to try it locally, the `Manual:` line, and exactly
  what is left for when port 16 lands.
