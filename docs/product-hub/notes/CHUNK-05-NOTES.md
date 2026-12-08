# Chunk 05 notes: Piece state and locking

Each idea now has its **pieces**, pinned to the criteria version current when its interview started,
and each criterion collects **evidence**. Code decides every verdict and **locks** a piece once every
required criterion is met (HP3). Only a person **reopens** a locked piece; an agent, a code check or
the judge can only **propose** reopening, as a question that waits on the piece (rule 6). The owner
sees and works an idea's pieces on its page.

**Complete apart from the grading judge.** The judge runs on the shared critic (Strategy port chunk
16), which isn't on `master`. Its seat is built and tested with a fake; nothing calls it, and this
chunk adds no model call. What is left for it is listed under "When port 16 lands".

Landed on `master` in small commits (no PR; the coordinating session cuts releases):

- `1036a3387`: the brief (docs only).
- `77f3c632a`: ally-be. **Has a migration**: `1994590000000-CreateProductHubPieceState`.
- `50b055a84`: the admin dashboard (no migration) and the concept card.
- `4f909e706`: this file, the chunk 06 brief and CONTEXT.

Release ally-be before the admin dashboard: the admin's Pieces section and My ideas' count call the
new routes (on an older ally-be they 404, and the idea page shows "Couldn't load this idea's
pieces" — owner-only, so nobody else sees it either way).

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees anything new. Propose a Manual page for the Hub at cut-over (chunk 10).

## Ideas only (HP10, 2026-12-08)

The owner dropped notes: "Yes, drop notes and keep ideas only." There is one kind of thing, an idea,
with a **state**: Not started (captured, quiet, asks nothing: what notes were), In interview,
Opportunity, Closed (declined or archived, kept for reference). After HP9 a note was just an idea
nobody had started. Decision `plan.md` HP10. Landed after chunk 05, before chunk 06:

- `ea5e96170`: ally-be. **Has a migration**: `1994612000000-AddProductHubIdeaStates`.
- `4f5f7197f`: the admin dashboard (no migration) and the concept card.
- The docs commit after them: HP10, plan rows, briefs 01/03–06, CONTEXT, these notes and CHUNK-04-NOTES.

Release ally-be first, then the admin. The ally-be release keeps the pre-HP10 wire shapes for the
admin already live: `kind`/`status` on an idea (always `idea`, `status` read from `state`), `?kind=`
on My ideas (`note` lists Not started ideas), `keep-as-note` (In interview back to Not started) and
`make-idea` (no change), and `linkedNotes` beside `linkedIdeas` on the pieces view. Drop them once
the new admin is out.

**There is no notes table to keep.** Notes were never their own table: they were rows of
`product_hub_ideas` with `kind = 'note'`. So "copy notes into ideas, keep the notes table, stop
writing to it" is done like this: the migration adds `state` and fills it (a note or a `new` idea →
`not_started`; `ready_for_interview` → `in_interview`; an archived row → `closed`). `kind` and
`status` stay exactly as they were, so every former note is still marked `kind = 'note'`; code no
longer reads either column and writes them only on insert (`idea`, `new`, because of their NOT NULL
and CHECK). **Dropping `kind`, `status` and their CHECKs is a later cleanup**, once nothing reads the
old shapes. Down puts what `state` learned back into `kind`/`status` and drops `state`. Up, down and
up ran on local Postgres; the local note became a Not started idea.

**Old Roadmap.** New runs land archived or declined items as `closed` and thin-and-stale items as
`not_started` (skip reasons the same); the landing and skip CHECKs were widened, not narrowed, so
stored runs keep their `note` rows. Reads name a stored `note` by its landing reason
(`publicLanding`, `publicSkipReason`, `publicLandingSql` in `old-roadmap.rules.ts`): archived or
declined → Closed idea; thin and stale, or an owner's override to `note` → Not started idea. The
counts, the filter and the item pages use those names, so today's stored run shows under them
without re-running. A review still accepts `landsAs: note` from an older admin and stores it under
the new name. An archived item that is also stale is still no "also matched" conflict.

**Pieces.** Pinning needs In interview (was `ready_for_interview`). A Closed idea's pieces can be
read but not changed (`waitingFor: closed` when none were pinned). Evidence from a linked idea
quotes that idea's words (was "linked note").

**Admin.** My notes merged into My ideas, with a state filter (All, Not started, In interview,
Opportunity, Closed; one row of buttons that scrolls sideways on a phone and never wraps) and a state
chip per idea. The capture card offers "Start the interview now" or "Save it for later" (which calls
nothing: the words were saved when sent). Similar notes are similar ideas. Old Roadmap counts,
filters, landings and "not checked" lines say Not started and Closed ideas.

**Not built (open):** nothing moves an idea to **Opportunity** (chunk 08, when the Opportunity case
locks) or to **Closed** (no close action yet; only an archived row backfills to it). Ask the owner
whether chunk 07 or 08 should add "Close this idea".

Tests: Hub specs 167 pass; `chatbot/handover`, `bot-draft` and the migration specs pass; the admin
ProductHub vitest 69 pass; the full ally-web suite ran in pre-commit. The full ally-be suite was not
run here (it runs out of heap at 8 GB on this Mac); CI runs it on release.

## With the toggle off, nothing changes (the owner's rule)

- **Every new route is behind `PRODUCT_HUB`** (class level on `ProductHubPiecesController`).
  `product-hub-toggle-off.spec.ts` now sweeps four Hub controllers: every route refuses platform,
  super, super-duper and multi-tenant admins without their own `PRODUCT_HUB` row; the piece routes
  open with `PRODUCT_HUB` alone.
- **Nothing runs on its own.** No cron, interval, queue, notification or email (the spec's scan
  covers the new `pieces/` folder). A new spec case checks that **no controller reaches**
  `applyJudgeGrades`, `recordJudgeResult`, `recordFromCheck`, `proposeReopen` or the judge token.
- **No model call.** `PIECE_GRADING_JUDGE` is bound to `UnavailableGradingJudge`, which throws.
  No AI task registry row or `llm_usage` label is added, because nothing calls a model.
- **Additive migration only.** Three new tables; FKs only to `users` and Hub tables
  (`product_hub_ideas`, `_pieces`, `_criteria_sets`, `_matrix_versions`). `down` drops the three.
  No existing table, column, constraint, grant or seed changes. Ran up, down and up on local Docker
  Postgres (`:5477`) on 2026-12-08.
- **Writes only to its own tables.** Every statement is in `PieceStore`; writes go to
  `product_hub_idea_pieces`, `product_hub_criterion_evidence` and `product_hub_piece_events`. Reads
  outside them are small Hub tables and `users` (names), on Hub routes only.

**Shared code touched (ally-be):** `ProductHubIdeasController` (Hub-only) now pins pieces after
"Start the interview" and after a type is picked on a started idea, and refuses a type change once
pieces are pinned. `product-hub.module.ts` registers the new controller and providers. Nothing
outside `src/product-hub/` changed except the migration and `DATA_SCHEMA.md` §3.30.

**Shared code touched (admin):** `ApiEndpoints.PRODUCT_HUB` gains three entries. The new slice reuses
the ideas' cache tag (`PRODUCT_HUB_IDEAS`); no new tag type.

## Code map

| Path | What it is |
|---|---|
| `ally-be/src/product-hub/pieces/pieces.constants.ts` | States, requirements, evidence kinds, grades, recorders, verdicts, event kinds and actors, proposal statuses, limits, the advisory-lock namespace. The migration's CHECKs repeat the enums. |
| `ally-be/src/product-hub/pieces/pieces.rules.ts` | Pure rules: `planPins`, `neededFor`, `answererAllowed`, `holdsReopen`, `criterionVerdict`, `pieceOutcomes`, `meetsLock`, `sourceIdOf`, `quoteIsIn`. Reuses chunk 03's `ruleMet` and `verifyQuote`. |
| `ally-be/src/product-hub/pieces/pieces.store.ts` | `PieceStore`: every read and write, behind `PIECE_STORE`. `write()` runs one transaction holding the idea's advisory lock. |
| `ally-be/src/product-hub/pieces/piece-state.service.ts` | Pin, view, record and withdraw evidence, "needed", reopen, proposals, move to the newer version, the lock rule (`settle`), and the machine paths (`recordFromCheck`, `proposeReopen`, `applyJudgeGrades`, `recordJudgeResult`). |
| `ally-be/src/product-hub/pieces/piece-grading.judge.ts` | The judge's interface (`PieceGradingJudge`, `PieceGradingInput`, `PieceGradingResult`, `JudgeSource`) and `UnavailableGradingJudge`. |
| `ally-be/src/product-hub/controller/product-hub-pieces.controller.ts` | `v1/product-hub/ideas/:id/pieces*` and `v1/product-hub/pieces/summary`. |
| `ally-be/src/product-hub/entity/product-hub-{idea-piece,criterion-evidence,piece-event}.entity.ts` | The three tables (`DATA_SCHEMA.md` §3.30). |
| `ally-be/src/database/migrations/1994590000000-CreateProductHubPieceState.ts` | Hand-written SQL, CHECKs and FKs. |
| `ally-be/src/product-hub/test/pieces.rules.spec.ts`, `piece-state.service.spec.ts` | Rules; the service over an in-memory store (pinning, verdicts, lock, reopen, proposals, version moves, the judge seat, ownership). |
| `ally-web/apps/ally-admin-dashboard/src/api/productHubPieces.ts` | RTK Query slice (tag `PRODUCT_HUB_IDEAS`). |
| `…/pages/ProductHub/home/IdeaPieces.tsx` | The Pieces section on the idea page. |
| `…/pages/ProductHub/home/IdeaPage.tsx`, `MyLists.tsx` | The section on ideas (not notes); "n of m locked" on My ideas. |
| `…/pages/ProductHub/copy.ts` (`piecesCopy`) | Every word the section shows. |
| `…/pages/ProductHub/__tests__/pieces.test.tsx`, `home.test.tsx` | The section's states and actions; the My ideas count. |

## API

All `PRODUCT_HUB`, the caller's own ideas only (404 otherwise). Every write returns the whole view.

| Method | Path | Body | |
|---|---|---|---|
| GET | `pieces/summary` | | `[{ ideaId, locked, needed, pinned }]` for My ideas |
| GET | `ideas/:id/pieces` | | the view (below) |
| POST | `ideas/:id/pieces` | | "Set up pieces" (pins; idempotent) |
| POST | `ideas/:id/pieces/:pieceId/evidence` | `{ criterionKey, kind: answer\|source, grade?, quote?, sourceRef?, sourceLabel?, linkedIdeaId? }` | records; may lock |
| DELETE | `ideas/:id/pieces/:pieceId/evidence/:evidenceId` | `{ reason? }` | withdraws (open pieces only) |
| PATCH | `ideas/:id/pieces/:pieceId/needed` | `{ needed }` | `required_if_ui` pieces only |
| POST | `ideas/:id/pieces/:pieceId/reopen` | `{ criterionKeys[], reason }` | the `reopen_piece` holder only |
| POST | `ideas/:id/pieces/:pieceId/proposals/:proposalId/accept` · `/decline` | | the holder only |
| POST | `ideas/:id/pieces/:pieceId/move-to-current` | | to the piece's newest criteria |

The view: `{ ideaId, pinned, waitingFor: note|start|type|setup|null, summary {pinned, needed, locked},
linkedNotes[], pieces[] }`. A piece: `{ id, piece {id,key,name,agent}, requirement, needed, state,
lockedAt, criteriaVersion, newerVersion, canReopen, counts {total, met, partlyMet, missing, required,
requiredMet}, criteria[], otherEvidence[], proposals[], history[] }`. A criterion: `{ key, label, check,
required, evidenceRule, answeredBy, verdict, shortfall, youAnswer, evidence[] }`.

## How it works

1. **Pinning (HP5).** "Start the interview" (and picking a type on a started idea) pins every piece
   the idea's type uses in the **current** matrix, each at its piece's **current** criteria set, with
   the matrix version and requirement. `required` → needed; `optional` → not needed; `required_if_ui`
   → unknown until a person answers "Does this idea have screens?". An idea with no type pins nothing
   and says "Pick a type first". Pinning is idempotent. Once pinned, the type can't change (409).
   Ideas marked ready before this chunk pin on "Set up pieces".
2. **Verdicts, in code.** For each criterion of the pinned version, its active evidence (not
   withdrawn, not graded "doesn't meet it"):
   - **met**: the evidence graded met satisfies the evidence rule (chunk 03's `ruleMet`: `answer` ≥ 1
     answer; `source` ≥ 1 source; `answer_and_source` both; `two_sources` ≥ 2 different sources, a
     source being its linked note or its reference, case and spaces aside);
   - **partly met**: some evidence, short of the rule, with a sentence saying what's missing;
   - **missing**: none. "Missing" means not shown yet, never shown false [FP-0485].
   An answer counts toward a rule only from someone who answers that check: the idea owner for
   `idea_owner`, a holder of the tag for `expertise`, a holder of one of the piece's tags for
   `piece_expertise`. Anyone else's answer is kept (`counts = false`) and shown as not counting.
3. **The lock rule.** After every write to an open piece, code locks it when every **required**
   criterion is met (`locked` event, actor `code_check`/`lock_rule`, with who triggered it). Optional
   criteria never block. Nothing unlocks a piece except a person's reopen or a person's move to a
   newer version that asks for more.
4. **Evidence.** A person records an answer (the words) or a source (a reference, or a quote from a
   Hub note linked to the idea, checked word for word in code). They grade it (meets it / partly /
   doesn't). A locked piece still takes a person's evidence; it can't unlock it. Withdrawing keeps the
   row (who, when, why); on a locked piece it is refused ("Reopen it").
5. **Reopen.** The `reopen_piece` decision's holder (Settings; the seed's
   `idea_owner_or_piece_expertise`, or the product owner or a named person if moved) names the checks
   that no longer hold and why. Their active evidence is withdrawn with "Reopened: …", the piece goes
   back to open, open proposals on it are settled as accepted, and it relocks only when new evidence
   meets those checks.
6. **Proposals (people's answers win).** `recordFromCheck` on a locked piece records nothing; if the
   check finds a criterion not met, it proposes reopening. `proposeReopen` (agents) does the same and
   returns null on an open piece. The same open question isn't asked twice (same checks). A person who
   holds the decision answers: **Reopen it** (a reopen of those checks) or **Keep it locked**.
7. **Moving to a newer version (HP5).** An explicit action. The piece points at the newest criteria
   set; evidence follows by criterion key; it is checked again. A locked piece whose new version asks
   for more opens (`version_moved` records `wasLocked` and the new state); an open piece that now
   meets it locks.
8. **One writer per idea (HP4).** Every write runs in a transaction holding
   `pg_advisory_xact_lock(1994570000, hashtext(ideaId))`. Queries inside it run one after another
   (one client per transaction).

## When port 16 lands: what is left for the judge

1. **Bind a real judge.** Two shapes fit the code as built:
   - ally-be calls the critic: implement `PieceGradingJudge` (an adapter to the port's critic run),
     bind it to `PIECE_GRADING_JUDGE`, and call `applyJudgeGrades(ideaId, ideaPieceId, sources)`;
   - the critic runs inside the Hub's ally-ai interview graph (more likely, since port 16 builds the
     critic in ally-ai): the graph sends the critic's answer to a Hub gateway tool (chunk 06), which
     calls `recordJudgeResult(ideaId, ideaPieceId, gradedCriteriaSetId, sources, result)`.
   Either way the answer must be chunk 03's shape, `{ verdicts: [{ criterion, verdict,
   evidence: [{ source, quote }], reason }] }`, plus the model name. If port 16's critic schema
   differs, map it in the adapter or the tool, not in `recordJudgeResult`.
2. **Sources.** Build `JudgeSource[]` from the idea's own material (its words, people's answers,
   linked notes, research evidence) with stable ids; the quote check reads `text`. Only Hub content
   and allowlisted tool output, never learner or end-person data (rule 2).
3. **Spend and records.** An AI task registry row and an `llm_usage` label starting `product_hub_`
   (say `product_hub_grade_piece`), a cap under `product_hub_*`, and a fake in tests.
4. **Who answers vs. who is quoted.** The judge's `answer` evidence is recorded with `counts = true`.
   When answers from other people arrive (chunk 07), the source builder must only offer answers
   from people allowed to answer that check, or carry their `counts` through.
5. **Evals.** Lock accuracy on planted-fault pieces (plan §5) on the port's harness.
6. Remove the toggle-off spec's ban on `applyJudgeGrades`/`recordJudgeResult` in controllers only
   for the one route or tool that is meant to reach it.

## Decisions taken here

- **Evidence is append-only.** Withdrawn, never deleted or edited, so the record of why a piece
  locked survives a reopen (rule 5).
- **People grade their own evidence** (meets it / partly / doesn't). Without a judge that's the only
  grade there is; the rule still has to be met in code.
- **A reopen names checks.** Reopening a whole piece without saying what no longer holds would leave
  all its evidence in place and relock at once. Naming the checks withdraws exactly their evidence.
- **Reopen settles open proposals as accepted** (the piece is open again; the concern is being
  worked).
- **Proposals and declines need the reopen holder**, the same person who could reopen it.
- **Pins on start, not on capture.** HP5 says "when its interview starts". Capture doesn't pin.
- **The matrix version is pinned per piece row**, not on the idea, so no column is added to
  `product_hub_ideas`. Moving an idea to a newer matrix (pieces added or dropped by Settings) is not
  built.
- **Delete check in Settings unchanged.** A pinned piece was in a matrix, and matrix cells are never
  deleted and RESTRICT the piece, so `deletePiece` already refuses it. The new tables add their own
  RESTRICT too. Chunk 01's note asked for this check; it's already true.
- **The judge's seat sits in ally-be** with a second entry point (`recordJudgeResult`) for grades made
  in ally-ai, so chunk 06 can choose without changing this code.
- **Labels:** verdicts read Met / Partly met / Missing (the dry run's words); piece states Open and
  Locked; counts "n of m checks met" and "n of m pieces locked" [FP-2438]; reopening says what will
  happen before it happens [FP-2214]; a lock gets a toast [FP-2171].

Context Library codes applied: [FP-0485], [FP-2438], [FP-2214], [FP-2171]. Stacks: "Atomic Locking
and Deduplication for Multi-Surface Approvals" (one writer per idea, one open question per set of
checks).

## Mismatches with the documents

- The brief says the lock "runs after each write"; it runs after each write to an **open** piece.
  A locked piece has nothing to lock.
- `plan.md` §4 lists "the grading judge on the shared critic" in this chunk; it moved to when port
  16 lands (the coordinating session's scope for this chunk).

## How to test

```bash
cd ally-be
npx jest src/product-hub                     # 164 tests: rules, service, toggle-off sweep (plus 01–04)
npm run build
DB_HOST=localhost DB_PORT=5477 DB_USERNAME=postgres DB_PASSWORD=password DB_DATABASE=ally_local npm run migration:run
cd ../ally-web/apps/ally-admin-dashboard
npx vitest run src/pages/ProductHub          # 68 tests
cd ../..
npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json
```

Checked on 2026-12-08: the migration up, down and up on local Docker Postgres; a script against that
database (pin an Improvement idea's five pieces, record evidence until the Opportunity case locked,
reopen it, a proposal on an open piece returns nothing, the summary, the type-change refusal, then
the test idea deleted and every row with it); ally-be typecheck, lint and the Hub specs; the admin
ProductHub vitest, typecheck, lint and build; the full ally-web suite (pre-commit). The full ally-be
suite ran twice in one process (`--runInBand`, 8 GB heap) and both runs hit the heap limit before the
end. The only failure reported before the crash was `chatbot/handover` (copy deck wording), which
also fails on `origin/master` alone (see CHUNK-14-NOTES). On the rebased tree, the Hub specs, the
three `bot-draft` specs fixed in `b6d417791` and handover ran: 16 suites passed and handover failed.

## How to try it locally

1. Chunk 04's steps 1–5 (Postgres, migrations, ally-be, the admin dashboard, the `PRODUCT_HUB`
   toggle for your user).
2. On Hub Home, capture an idea, make sure it has a type, and press **Start the interview**.
3. Open it from My ideas: **Pieces** lists the pieces its type needs ("0 of n pieces locked").
4. Open the Opportunity case. On each required check, **Add evidence**: an answer, or a source with a
   link. Watch the checks turn Met, and the piece lock (a toast says so).
5. **Reopen** it: pick a check, say why. Its evidence shows as withdrawn; add new evidence to lock it
   again.
6. For a Design doc, answer "Does this idea have screens?".
7. To see a newer version, change the piece's criteria in Settings › Pieces & criteria: the piece
   offers **Move to version 2**.
8. To see an answer that doesn't count, record one on a check that Engineering answers without
   holding an engineering tag in Settings › People.

## Open questions for the owner

1. **Should a person grade their own evidence?** Until the judge lands, the person who records it says
   whether it meets the check. Fine for the owner alone; with others in, should only the judge grade?
2. **Reopen holder for imported ideas** (chunk 10): the seed's "idea owner or piece expertise" is fine
   for new ideas; for imported ones whose owner has left, the product owner?
3. **Should the product owner always be able to reopen**, whatever Settings says? Not built (Settings
   decides).

## For later chunks

- Chunk 06: the interview reads `GET ideas/:id/pieces` (or the service) for unmet required criteria:
  those are its gaps. Gateway tools for it: read the pinned criteria and verdicts, record evidence
  (`recordFromCheck` with the tool's name, or a new `agent` recorder), propose reopening
  (`proposeReopen`), and submit grades (`recordJudgeResult`). An agent never calls `reopen`.
- Chunk 07: answers from other people (passing a question). `answererAllowed` already handles them.
- Chunk 08: generate the Opportunity when every needed piece is locked (`summary.locked ===
  summary.needed`, with no `required_if_ui` piece left unanswered). Hook it to the `locked` event.
- Chunk 10: the dry run's verified quotes can become `code_check` evidence (`old_roadmap_import`) on
  imported ideas, through `recordFromCheck`.
- Moving an idea to a newer **matrix** version (pieces added or dropped) is not built.
