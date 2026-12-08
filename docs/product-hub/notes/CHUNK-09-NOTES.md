# Chunk 09 notes: Strategy fit and PRD interviews

The interview engine now runs per piece. Once an idea's Opportunity case locks, **Strategy fit** and the
**PRD** get their own interviews on the same graph, taking turns in Settings order, in the same one
conversation on the idea page. Strategy fit reads the Strategy Agent's current statements (read-only,
through the gateway). When an idea seems to go against a *decided* statement, the interview does not
argue it: ally-be files a card on the Strategy Agent owner's feed, and the check waits for their decision,
which comes back as evidence. The PRD interview reads what the locked Opportunity case and Strategy fit
settled, so it never asks those again. When every needed piece locks, chunk 08 turns the idea into an
Opportunity as before (no change there).

Landed on `master` in small commits (no PR; the coordinating session cuts releases):

- ally-be: pieces take turns, the Strategy link, conflicts, four prompts with contracts and registry
  rows, the 15-minute sync of conflict cards. **Has a migration**:
  `1994710000000-CreateProductHubStrategyConflicts` (additive: one new table, no foreign key to any
  Strategy Agent table).
- ally-ai: one graph for every interviewing agent (`settings.agent`), conflicts forwarded, the built-on
  and strategy-owner context, the usage label per agent; the fake gateway and the eval extended.
- admin: the interview names its piece on the progress line, divides the conversation where it moves to
  the next piece, shows conflict lines and waits for the strategy owner, and titles the side panel by
  the piece. The Strategy feed labels the Hub's cards "Product Hub idea".
- this file, the chunk 10 brief, CONTEXT, DATA_SCHEMA §3.30 and the concept card.

**Release order:** ally-be (with its migration), then ally-ai, then the admin dashboard. An older ally-ai
ignores `settings.agent`/`usage_task` and runs Strategy fit and PRD with the Opportunity case's label and
without forwarding conflicts (the prompts still come from ally-be), so release ally-ai before anyone
reaches a second piece. An older admin shows the new pieces' cards without their divider or conflict
lines. **No env var.**

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant). A conflict card
reaches the strategy owner only if they hold `PRODUCT_HUB`; otherwise nothing is filed. Nobody without the
toggle sees, receives or is sent anything new. Propose a Manual page for the Hub at cut-over (chunk 10).

## Code map

| Where | What |
|---|---|
| `ally-be/src/product-hub/interview/interview.constants.ts` | `INTERVIEW_AGENT_SPECS` (idea, strategy, prd: what each builds on, its task ids, usage label, extra tools), `CONFLICT_WAITING`, the conflict limits |
| `ally-be/src/product-hub/interview/interview.rules.ts` | `isReady` / `nextPiece` (whose turn it is), `heldByConflict`, strategy and strategy-answer sources in `buildSources`, per-piece `cardsOf` / `findingsOf` |
| `ally-be/src/product-hub/interview/interview.service.ts` | `begin` picks the piece; `carryOn` starts the next piece's deep pass when one locks or waits; `syncConflicts` / `syncAllConflicts`; the view's `pieces[]` and `conflicts[]` |
| `ally-be/src/product-hub/interview/interview-gateway-tools.service.ts` | Piece-scoped context (`builtOn`, `conflicts`), `hub_strategy_statements` (read), `hub_flag_strategy_conflict` (write, every rule in code) |
| `ally-be/src/product-hub/interview/strategy-link.service.ts` | The Hub's one link to the Strategy Agent: read-only SQL over its model and owner; the card through `StrategyFeedService.addToBench` then `refill` |
| `ally-be/src/product-hub/interview/interview.store.ts`, `entity/product-hub-strategy-conflict.entity.ts` | `product_hub_strategy_conflicts` (DATA_SCHEMA §3.30) |
| `ally-be/src/strategy-agent/service/strategy-feed.service.ts` | `replaceBench` keeps a Hub card (origin `product_hub`); `StrategyFeedService` exported from its module |
| `ally-be/src/prompts/product_hub/{strategy_fit,prd}_{questions,researcher}.txt` | Default prompt texts (generic seeds); contracts in `prompt-contracts.ts`, registry rows in `ai-task-registry.constants.ts` |
| `ally-be/src/product-hub/needs-you/needs-you-reminders.service.ts` | The 15-minute tick also syncs conflict cards |
| `ally-ai/app/core/product_hub/interview.py`, `runner.py` | `_flag_conflicts`, `built_on_lines` / `conflict_lines`, `usage_task_of` |
| `ally-ai/app/core/product_hub/fake_gateway.py`, `scripts/product_hub_interview_eval.py`, `evals/product-hub/` | The fake applies the conflict and two-source rules; fixtures for Strategy fit (incl. decided conflicts) and the PRD |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/home/{IdeaInterview,CaseSoFar}.tsx` | Piece dividers, conflict lines, the progress line's next piece, the side panel per piece |

## How it works

1. **Whose turn.** A piece is ready when it is open, its interviewing agent is idea, strategy or prd, it
   is needed for the type (the Opportunity case always is), and every piece it builds on is locked
   (Strategy fit and PRD build on the Opportunity case; the PRD also reads Strategy fit if locked). An
   answer runs on its own card's piece; otherwise code picks the first ready piece with a check it can
   still ask. One run per idea and one waiting card per idea stay as they were (HP4).
2. **Moving on.** After a run, if nothing waits for the owner and its piece locked (or every open check
   waits on someone), the next ready piece starts with a deep pass. A piece never chains to itself.
3. **Strategy fit.** Its researcher reads `hub_strategy_statements` first (statements with their state;
   each is a source the critic may quote). Its answer may list conflicts; ally-ai sends each to
   `hub_flag_strategy_conflict`, where code refuses anything but a decided, current statement, a known
   check and a reason, two a run, never the same statement twice for a piece.
4. **A conflict.** If the Strategy Agent's owner holds `PRODUCT_HUB`, a pick-one card ("Hold to the
   strategy" / "Make an exception" / "The strategy should change") goes on their bench with a top score
   and takes the next free slot. Otherwise it is recorded `not_filed`. Either way its check waits: not
   asked of the idea's owner, never met. Every 15 minutes, and whenever the idea page loads, ally-be reads
   the card back. An answer becomes a source (`strategy_answer:<id>`) and starts a quick pass. Not sure
   and Skip keep the check waiting; a card the Strategy Agent retired (the strategy moved) releases it.
5. **PRD.** The PM-agent prompts, with what the locked pieces settled (`builtOn`) in the drafter's and
   researcher's context. `independent_evidence` needs two different sources (chunk 05's rule).

## Decisions taken here

- **A known conflict never passes without the strategy owner's decision** [BL-0035]. The first live eval
  locked a piece after the strategy owner said Not sure (the critic met the check on the conflict's own
  finding). Not sure and Skip now keep the check held; only an answer, or the strategy changing under the
  card, frees it. The idea then waits (see open question 1).
- **Unfiled conflicts still hold** [FP-0823]: with no strategy owner holding the Hub, the check waits and
  the page says so, instead of letting the idea through.
- **The Hub card stays through a re-ranking.** `replaceBench` (the Strategy Agent's deep pass) leaves a
  `product_hub` card on the bench. The Strategy Agent's own `propose_questions` tool still supersedes
  the whole bench; it isn't changed here (its gateway is out of bounds). A superseded Hub card is
  `withdrawn` and releases the check (question 3).
- **Progress names the next piece** [FP-2397]: "Strategy fit: 0 of 2 settled · about 2 more questions,
  then PRD"; the side panel ends "Once this locks, PRD is next." Who takes the next piece isn't known
  (UI-REBUILD-IDEAS 5), so it names the piece, not a person. Waiting on the strategy owner replaces
  "Start again" with "Waiting for … Nothing is needed from you" [FP-3136].
- **Labels.** Each agent's calls carry their own `product_hub_*` label (`product_hub_strategy_fit`,
  `product_hub_prd`); the judge keeps `product_hub_grade_piece`. ally-ai accepts only those labels.
- Strategy's gateway, guard and schemas, and `ally-ai/app/core/agent_parts/`, are unchanged, so the
  before/after Hub interview eval the brief asks for in that case wasn't needed.

## The old Roadmap is untouched

Checked against Gopi's rule (2026-12-08: no old Roadmap data removed, changed or corrupted). Chunk 09's
only migration (1994710000000) creates `product_hub_strategy_conflicts`; it alters no existing table. Its
code writes only that table, plus Strategy agent cards on `strategy_questions` through
`StrategyFeedService`. It reads `strategy_elements`, `strategy_document_versions`,
`strategy_agent_settings` and `strategy_questions`. Nothing in the chunk reads or writes
`product_roadmap` or any `roadmap_*` table (`git diff 3a1b82aef b043904d3` searched for both).

## How to test

- ally-be: `npx jest src/product-hub src/strategy-agent` (piece order, the conflict path, Not sure
  holding, the owner without the toggle, caps, the PRD's context, toggle off,
  `strategy-feed-bench.spec.ts`); also app.module, migrations, pm-agent, release suites; lint, typecheck,
  build.
- ally-ai: `pytest tests/core/product_hub tests/core/agent_parts tests/core/strategy_agent`, flake8.
- admin: `vitest pages/ProductHub pages/Roadmap/strategy`, tsc, eslint, prettier, `build:admin`.
- Migration up, down and up on local Docker; `StrategyLink`'s queries run against the local schema.

## Eval numbers (live models, synthetic fixtures)

`python scripts/product_hub_interview_eval.py --env-file <ally-ai .env> --rounds 10 [--agent strategy]`,
writer gpt-4.1-mini, critic gemini-2.5-flash. Synthetic, n = 10 fixtures (4 Opportunity case, 4 Strategy
fit, 2 PRD): a smoke test, not a rate; no interval is meaningful at this n.

| Run | Lock right | False locks | Conflict right | Cards with issues | Research-answerable asked | Spend |
|---|---|---|---|---|---|---|
| 1 (all) | 6 of 9 graded | 1 (Not sure released the check) | 4 of 4 | 0 of 44 | 0 | $0.125 |
| 2 (Strategy fit, after the fix) | 2 of 3 graded | 0 | 4 of 4 | 0 | 0 | $0.021 |

- The conflict was raised for each idea that went against a decided statement and never for the one
  that only brushed a hypothesis (grader evidence: by construction).
- `strategy_conflict_answered` stops with "Names a strategy bet" partly met: the owner said no bet
  covers it, the strategy owner made an exception, and the critic didn't take the exception as the
  source. After two asks it waits to be passed (question 2).
- `researchable_users` (Opportunity case, unchanged since chunk 06) stopped at 10 rounds with one check
  open, as in chunk 06's first round.

**Cost of a full interview** on these fixtures: Strategy fit about $0.005, PRD about $0.012, the
Opportunity case about $0.02. Caps unchanged: $0.30 a deep pass, $0.12 a quick pass, $3 per person per
IST day across all pieces. Eval spend this chunk: about $0.15.

## How to try it locally

Run the migration, hold `PRODUCT_HUB`, make yourself the Strategy Agent's owner
(`strategy_agent_settings.ownerUserId`) and give it a decided "won't do" statement. Capture an idea of type Feature that goes against
it and get its Opportunity case locked. Strategy fit starts by itself; a card appears on your Strategy
feed marked "Product Hub idea", and the idea page says it waits for you. Answer the card; the next quick
pass reads your decision. The admin screens were checked with the suites above, not clicked through.

## `agent-code-question.yml`, run once (2026-12-08)

`gh workflow run agent-code-question.yml --ref master -f question_id=00000000-…` → run 48048795221:
failed at "Fetch the question" with a 404 for the dummy id, as expected (secrets present, prod API
reachable, nothing written). Later steps weren't exercised; a real question id from the Strategy
Agent is needed for that. No fix needed.

## Context Library

[BL-0035] every open decision has an owner (conflicts go to the strategy owner); [FP-0823] a fallback
when the owner can't be asked (`not_filed` still holds); [FP-2397] progress toward the goal, with the
next piece; [FP-3136] a waiting state while someone else decides.

## Open questions for the owner

1. **An undecided conflict waits indefinitely.** Not sure or Skip on the Strategy feed keeps the check
   held, so the idea stops at Strategy fit. Refile after some days, let the product owner decide, or
   leave it with the idea page saying so (today)?
2. **"Names a strategy bet" when no bet covers it** needs an answer *and* a source. Should the strategy
   owner's "Make an exception" count as that source for `names_bet` as well (a code rule), or is a
   second source right?
3. The Strategy Agent's own `propose_questions` may supersede a Hub card waiting on the bench (only when
   ten cards are live). Exclude `product_hub` there too? It is a one-line change in Strategy's gateway
   tools, which this chunk left alone.
4. A `not_filed` conflict isn't filed later when someone becomes the strategy owner or gets the toggle.
   File then?

## For later chunks

- Chunk 10: Strategy fit and PRD for imported ideas follow HP9 (nothing asked until started).
- Chunk 11: Design and Engineering docs plug into `INTERVIEW_AGENT_SPECS` the same way (an agent, its
  task ids, its prompts, what it builds on).
- Chunk 08's open question 1 (numbers in evidence) is still open.
