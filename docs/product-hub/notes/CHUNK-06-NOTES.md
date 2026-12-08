# Chunk 06 notes: The first interview, the Opportunity case

The **Idea agent** now interviews an idea's owner for its Opportunity case. A run researches first
(deep pass), the shared critic grades what the idea, the owner's answers and research say, chunk 05's
code decides each check and the lock, and, while checks are open, the shared question engine drafts a
bench of which one card reaches the owner. Answering, **Not sure** or **Skip** starts a quick (fast)
pass that grades and asks the next card. Once the case locks, nothing more is asked.

Landed on `master` in small commits (no PR; the coordinating session cuts releases). Hashes are in the
final report to the coordinating session:

- ally-be: interview state, gateway tools, judge binding. **Has a migration**:
  `1994650000000-CreateProductHubInterviews` (two new tables; additive).
- ally-ai: the interview graph, its endpoint and the fake Hub gateway.
- admin: the question card on the idea page.
- rules tightened after the first live eval (both services), the eval harness, this file, the chunk
  07 brief, CONTEXT and the concept card.

**Release order:** ally-be (with its migration) and ally-ai, then the admin dashboard. ally-ai needs
`AGENT_RUNTIME__CHECKPOINT_DB_URL` set (as for the Strategy Agent's graph); without it the endpoint
answers 503 and the run is recorded as failed (the card shows "Start again"). On an older ally-be the
admin's interview section gets a 404 and hides itself (owner-only either way).

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees anything new. Propose a Manual page for the Hub at cut-over (chunk 10).

## Code map

| Where | What |
|---|---|
| `ally-be/src/database/migrations/1994650000000-CreateProductHubInterviews.ts` | `product_hub_interview_runs` (one Idea agent run: pass, trigger, status, cap and cost, research found, steps, tool calls; one running per idea) and `product_hub_interview_questions` (cards and how they were answered; one waiting per idea). DATA_SCHEMA §3.30 |
| `ally-be/src/product-hub/interview/interview.constants.ts` | Passes, triggers, the gateway agent name `product_hub_idea`, the tool allowlist, task ids, limits (caps, asks per check, grounding share) |
| `ally-be/src/product-hub/interview/interview.rules.ts` | Pure rules: judge sources from Hub rows, `checkQuestion` (what a card may ask), `cleanFindings` (what research may claim), `askedEnough`, `setAside`, `sourceHits` |
| `ally-be/src/product-hub/interview/interview.store.ts` | Raw-SQL store for the two tables |
| `ally-be/src/product-hub/interview/interview.service.ts` | `InterviewService`: view, start, answer, Not sure, Skip; `begin` checks the toggle, one writer per idea (stale runs reaped after 15 min), the daily cap, builds the run request (roles from the Skills Store and the model resolver, the critic on the other provider) and calls ally-ai in the background |
| `ally-be/src/product-hub/interview/interview-gateway-tools.service.ts` | The Idea agent's tools on the shared gateway: `hub_interview_context`, `code_knowledge`, `search_code`, `wiki_search` (read); `hub_record_research`, `hub_submit_grades`, `hub_propose_reopen`, `hub_ask_question` (write). Every tool acts only on the run's own idea |
| `ally-be/src/product-hub/interview/interview.schemas.ts`, `interview-ai.client.ts` | Role answer schemas; the ally-ai client |
| `ally-be/src/product-hub/controller/product-hub-interview.controller.ts` | `GET/POST /v1/product-hub/ideas/:id/interview[/start | /questions/:qid/(answer|not-sure|skip)]`, owner only, `PRODUCT_HUB` |
| `ally-be/src/product-hub/pieces/piece-state.service.ts` | `pinnedCriteriaSetId` added for the judge path |
| `ally-be/src/prompts/product_hub/{interview_questions,interview_researcher,grade_piece}.txt` | Generic prompt defaults; contracts in `prompt-contracts.ts`; three AI task registry rows |
| `ally-ai/app/core/product_hub/interview.py` | The graph: research (deep only) → grade → questions (bench, research pre-check) → regrade (when the pre-check answered something) → ask → report |
| `ally-ai/app/core/product_hub/runner.py`, `schemas.py`, `app/api/v1/endpoints/product_hub.py` | Start/resume one run (thread id = run id), the run contract, `POST /api/v1/product-hub/interview-runs` |
| `ally-ai/app/core/product_hub/fake_gateway.py` | An in-memory Hub gateway applying ally-be's rules, for tests and the eval |
| `ally-ai/scripts/product_hub_interview_eval.py`, `evals/product-hub/` | The live eval: synthetic fixtures, the seeded Opportunity criteria, role schemas exported from ally-be |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/home/IdeaInterview.tsx`, `src/api/productHubInterview.ts` | The card on the idea page |

## How it works

1. **Starting.** "Start the interview" (chunk 04) pins the pieces and then calls
   `InterviewService.startIfReady`, which starts a **deep** pass. Imported ideas are Not started, so
   nothing runs for them until someone starts them (HP9). Every run, and every gateway call in it,
   checks that the person who started it still has `PRODUCT_HUB`.
2. **A run.** ally-be inserts a running run (the partial unique index makes it the only writer on the
   idea), signs a gateway token for the run, and posts the run request to ally-ai. The graph:
   - **research** (deep only): the shared researcher looks up the open checks with the code tools and
     records findings with `hub_record_research`;
   - **grade**: the shared critic grades every open check against the idea's words, the owner's
     answers, linked ideas and research; `hub_submit_grades` rebuilds the sources from Hub rows and
     calls chunk 05's `recordJudgeResult`. Code keeps only word-for-word quotes, applies the evidence
     rule and decides the lock; a lock withdraws the waiting card;
   - **questions**: the shared question engine drafts candidates for the checks a card may still
     serve, pre-checks the top ones with research (findings recorded), ranks them; if the pre-check
     answered something, **regrade**;
   - **ask**: the best drafts go to `hub_ask_question` in rank order until one is accepted.
3. **Answers.** Answer, Not sure (with an optional note) and Skip update the card and start a **fast**
   pass (grade, then the next card; no up-front research). The owner's answer becomes an `answer`
   source for the critic; people's words win (rule 6).
4. **The card.** The idea page shows the waiting card: the question, why it's asked, what research
   found (on a confirm card), quick picks that fill the answer box, Answer, Not sure, Skip. While a
   pass runs it says it is looking things up and polls every 4 s; after a failed or over-budget pass it
   offers Start again. Earlier cards and what research found sit folded underneath.

## Decisions taken here

- **The critic runs inside the ally-ai graph** (shape 2 of CHUNK-05-NOTES "When port 16 lands"): its
  answer reaches `recordJudgeResult` through `hub_submit_grades`. `PIECE_GRADING_JUDGE` stays bound
  to the unavailable judge; the toggle-off spec still bans judge paths in controllers and now also
  asserts that only the gateway tool reaches them. The critic runs on the other provider from the
  drafter (openai → `gemini-2.5-flash`, gemini/anthropic → `gpt-4.1-mini`); with no independent
  critic the run grades nothing and still asks.
- **Confirm cards.** Every seeded Opportunity check has the `answer` rule, so research alone can never
  meet one. When research answered a check, the agent never asks it outright (rule 4); it may ask the
  owner only to confirm the finding, which the card shows.
- **What research may claim** (added after the first live eval): a finding must cite a source a lookup
  in the same run returned (the read tools record what they returned), and it counts as "answered"
  only when at least half its words are in that result; otherwise it is kept as "partly" context.
  Without this, the researcher cited the idea's own words or invented sources and marked every check
  answered, which blocked real questions.
- **One thing per card, two cards per check.** A card with more than one question mark is refused. A
  check gets at most two cards (`ASKS_PER_CHECK`); after that it waits for a person to pass it on
  (chunk 07) instead of being asked a third time in other words. Withdrawn cards don't count. In the
  first eval a faulted check was asked eight times.
- **Spend.** $0.30 per deep pass, $0.12 per fast pass, $3 per person per IST day (summed from the
  runs' recorded cost). `llm_usage` labels: `product_hub_interview` for the drafter and researcher,
  `product_hub_grade_piece` for the critic.
- **Prompt texts are generic defaults.** They ask about specific, real situations rather than
  opinions about the future (Stacks: "Use story-based questions, avoid discussion guides").

Context Library: [FP-0657] (Not sure and Skip as honest answers, set aside and asked last from
another angle), [FP-3136] (say what the agent is doing while a long pass runs).

## Eval numbers (live models, synthetic fixtures)

`python scripts/product_hub_interview_eval.py --env-file <ally-ai .env> --rounds 12` runs the real
graph with `gpt-4.1-mini` (drafter, researcher) and `gemini-2.5-flash` (critic) against the fake
gateway and a scripted owner, over four made-up ideas: a complete owner (should lock), a planted fault
in the success signal (vague answer; must not lock), a solution-only idea (must not lock), and an idea
whose "who it affects" a lookup can answer (should lock; must not be asked outright).

Final rules, three repeats (each fixture up to 12 rounds):

| Repeat | Lock correct (of 4) | False locks | Cards | Cards breaking a code check | Research-answerable asked | Spend |
|---|---|---|---|---|---|---|
| 1 | 3 (the researchable idea stopped at 12 rounds with 4 checks partly met) | 0 | 33 | 0 | 0 | $0.105 |
| 2 | 4 | 0 | 25 | 0 | 0 | $0.067 |
| 3 | 4 | 0 | 29 | 0 | 0 | $0.088 |

Before the rule fixes (first run): 2 of 4 locked correctly, a faulted check was asked 8 times, 19% of
cards held two questions, and the researcher marked every check "answered" from invented sources.

Proposed bars (the owner hasn't agreed any; please confirm or change):

- **False locks on planted faults: 0** (hard bar). Met in every run.
- **Research-answerable questions asked outright: 0** (hard bar). Met in every run.
- **Cards breaking a code check** (two questions, over 200 characters, no why, not an open check,
  repeat): 0 — now refused in code, so this measures refusals rather than what reaches people.
- **Lock reached when the owner can answer everything: ≥ 2 of 3 repeats per fixture.** The misses are
  the critic holding a check at "partly met" after a clear answer (see the gap below).

Spend: about $0.70 on evals across the whole chunk (well under $5). One deep pass costs about $0.005,
one fast pass about $0.002; a whole interview on these fixtures $0.01–0.05.

## The shared parts' quality gap

Chunk 16's notes say its question engine never set `researchQuery` and critic issues didn't become
questions. Here the drafter does set `researchQuery`, and the pre-check runs. The gap that shows is
the **critic's strictness and variance**: on one repeat it held "who it affects" at partly met after
the owner confirmed the research finding in a full sentence, and once a check is asked twice it
waits for chunk 07's "pass it on". It never locks wrongly; it sometimes doesn't lock when it could. It
doesn't block a decent interview, but the owner should see it before Needs you lands: a stricter or
more consistent critic prompt (Skills Store) is the place to fix it, not code.

## How to test

1. ally-be: `NODE_OPTIONS=--max-old-space-size=8192 npx jest src/product-hub` (interview state across
   a restart, the allowlist and fence, the judge path with a fake critic, research first, Not
   sure/Skip, one writer, caps, toggle off).
2. ally-ai: `.venv/bin/python -m pytest tests/core/product_hub tests/core/agent_parts tests/core/strategy_agent`.
3. admin: `npx vitest run --root apps/ally-admin-dashboard src/pages/ProductHub`.

## How to try it locally

Not run end to end locally in this chunk (verified by the suites above and the live eval against the
fake gateway). To try it: run the migration; give yourself `PRODUCT_HUB`; set ally-be's ally-ai URL
and key and ally-ai's `AGENT_RUNTIME__CHECKPOINT_DB_URL`; restart both; capture an idea and press
"Start the interview". The card appears on the idea page within a minute.

## Open questions for the owner

1. The eval bars above.
2. Is two cards per check right before a check waits for someone else?
3. Should the critic's strictness be tuned now (Skills Store text) or after chunk 07?

## For later chunks

- Chunk 07: a check asked twice (`askedEnough` in the context) is the natural first thing to offer to
  "Pass to…"; answers from other people need the source builder to respect who may answer a check
  (CHUNK-05-NOTES item 4).
- The eval harness takes more fixtures as other pieces arrive (chunks 09, 11).
