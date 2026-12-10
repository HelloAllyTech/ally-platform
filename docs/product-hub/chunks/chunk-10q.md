# Chunk 10q: Answer first, ask least

**The gap (2026-12-10):** in prod every card was an open question (31 cards over 5 ideas, 6.2 an
idea, 0% with options, 0% confirm). OPP-0999 took 14 cards. Research settled 1–2 of its 15 checks;
on the newest idea, four checks stayed open with eight research quotes each, because their rule
needs a person's word and nothing let the owner give it with one tap.

## What changed

- **Settle first.** Every pass (fast ones too, `research_every_pass`, 4 steps) researches the checks
  not yet researched. Findings carry a `confidence` (0–1; an ungrounded one is capped at 0.7). The
  gateway's `hub_interview_context` gives each open check a **settle plan** decision, logged as
  `[PRODUCT_HUB_INTERVIEW] settle plan …`:
  - `settled` (met), `held` ("Not quite" with no newer answer),
  - `confirm` when a finding is at least **0.55** or a linked twin was answered (the card states it,
    the owner taps "Yes, that's right" or "Correct it"; the tap is the owner's answer),
  - `ask` otherwise.
  Research alone meets a `source`/`two_sources` check only at **0.8**; below it the judge's `met` is
  held at `partly_met` (`settle held` log). Rules: `interview/answer-first.rules.ts`.
- **Options on every card.** `hub_ask_question` refuses a card with no options and no
  `noOptionsReason` (`needs_options`). 2–5 options in Builder's `ask_admin` shape (label,
  description), exactly one `recommended` with its `reason` and source chips, `multi` where several
  fit. Code fills two checks itself: who it affects (Ally's role and org-type names) and the bet
  (the strategy's bets, decided first, plus "Outside the current bets").
- **Ask once.** Linked checks, in code (`LINKED_CHECKS`): strategic fit ↔ names a bet, success signal
  ↔ success measure, scope boundary ↔ non-goals. The later piece's twin comes as a confirm card from
  the earlier answer; the rail shows the twin folded into its primary ("also Strategy fit").
- **Rounds.** One run may leave up to 3 questions plus 3 confirm cards, one card per check. A later
  run waits until the round is answered (`question_waiting`). An answer is kept at once; the next
  pass starts when no card of the round waits. `POST …/interview/answers` sends a whole round.
- **New read tools:** `hub_strategy_overview` (the old Roadmap copilot's strategy loaders, strategy
  and product goals, goal impact of the idea's old Roadmap item) and `hub_ally_catalog` (role and
  org-type names with counts; no people).
- **Google models only.** Every Hub model call names `gemini-3-flash-preview`
  (`src/product-hub/hub-models.ts`); the critic is `gemini-2.5-flash`, independent by model. The
  completion-service rows (assess-item, understand-capture, composer-intent, composer-agent) lose
  their tier, so nothing falls back to the OpenAI tier; composer-intent retries once on
  `gemini-2.5-flash`. No temperature is sent. The registry rows say so.
- **Admin.** Home asks the round inside the Hub's reply, one card at a time; the idea page shows it on
  one screen with "Send N answers" and "Answer one at a time". "Researched before asking anything",
  "Here's what I worked out" with "Not quite", the count line, and a Checks rail. "This was a
  question" moved to the reply's Change menu; "Continue on the idea's page" is gone (the title is
  the link). Details shows the measure.
- **Measure per idea** (`metrics` on the interview view): questions asked, answered with one tap
  (an option as proposed, or a confirm), share of cards with options, checks settled by research,
  time answering (`answerVia`, `answerMs` on each card).

## Migration

`1995590000000-AddProductHubAnswerFirst`: five columns on `product_hub_interview_questions`
(`multi`, `sources`, `noOptionsReason`, `answerVia`, `answerMs`), the table
`product_hub_check_reopens`, and **drops** the partial unique index
`uq_product_hub_interview_questions_one_asked` (a round holds several cards; code enforces one card
per check). `down` withdraws all but the oldest waiting card per idea and recreates it.

## Prompts (Skills Store: sync never updates existing prompts)

Changed default texts, to publish by hand in the Skills Store:

| Code | File |
|---|---|
| `product_hub_interview_questions` | `ally-be/src/prompts/product_hub/interview_questions.txt` |
| `product_hub_strategy_fit_questions` | `ally-be/src/prompts/product_hub/strategy_fit_questions.txt` |
| `product_hub_prd_questions` | `ally-be/src/prompts/product_hub/prd_questions.txt` |
| `product_hub_interview_researcher` | `ally-be/src/prompts/product_hub/interview_researcher.txt` |
| `product_hub_strategy_fit_researcher` | `ally-be/src/prompts/product_hub/strategy_fit_researcher.txt` |
| `product_hub_prd_researcher` | `ally-be/src/prompts/product_hub/prd_researcher.txt` |

"Prefer `open`" is gone; the question prompts require options (or a reason), read the settle plan,
and ask a round. Until the live texts are published, code still refuses option-less cards, so an
old live prompt gets `needs_options` refusals and retries (up to 8 tries a round).

## Not done / follow-ups

- No look-ahead grading of later pieces: a run's token is scoped to one piece, so linked twins are
  confirmed from the earlier answer rather than graded ahead.
- "It's a bug" in the Change menu: the front door's switch supports idea and question only.
- `judgeModel` vs `llmModel`: the Hub reads neither; its models are fixed in code above.
- Quick fixes: a confirm card carries up to 3 other answers from the same option set (the
  drafter's options, else the system's); "Correct it" shows them as chips. No extra model call.
- Research and settling (rerun): the 0.7 cap came from code, not the bar. "Seen" hits were blank
  for code_knowledge (`detail`) and catalog rows, grounding was per hit with exact plurals, and
  `belowSettleBar` skipped `answer` checks. Fixed; the bar stays 0.8 (the rubric's "says it
  plainly"); an ungrounded finding still caps at 0.7, inside the confirm band (0.55 to 0.8).
- An `answer` check is also met by a checkable source of Ally's own (never the web alone) that
  the grader finds plainly states it (`hubRuleMet` in pieces.rules). The idea in its owner's
  words is their answer (grader rule and `grade_piece`).
- New read tool `hub_skills_store_edits`: prompts and edits per product area and editors per
  role over N days, counts only, no people (`analytics:prompt-edits`).
- Bets: a bet is recommended only when it shares 2+ content words with the idea; otherwise
  "Outside the current bets" is recommended with the nearest bet named in the reason.
- Front door: the classifier's 60-token cap cut Gemini 3 off mid-thought (null label, so
  "question"). Now 1024, fenced JSON is read, and an unreadable reply goes to the backup model.
- Every message is read against every open check (owner, 12-10). The grader's sources carry the
  person's words as "Your words, <date>": the capture, every answer (picks, own words, "Correct
  it"), and composer turns about the idea (`composerWords`). Plainly said: met, no card. Implied
  (the grader's partly-met quote from their words, not the answer to that check's own card): the
  plan proposes a confirm card, "I took this from what you said: '…'" (`impliedByWords`).
- A `source` check never gets a card (plan decision `source`; `hub_ask_question` refuses
  `source_only`): a yes can't meet it. The grader settles it from the strategy's statements,
  including "no won't-do decided yet".
- Researcher prose isn't a source: on an `answer_and_source` or `source` check, a finding under
  the settle bar doesn't count as the source (`belowSettleBar`). An "Outside the current bets"
  answer is never borne out by a strategy statement (`dropStrategyForOutside`): the product owner
  decides, as before.
- Once "Outside the current bets" is answered (on the check or its linked twin), the same bets card
  is never asked again; the card offers the strategy and product goals.
- That answer goes to the product owner even when the grader grades it partly met; once they
  accept, it counts with their decision (`criterionVerdict`). With no product owner set in Settings the
  check can't settle: set one before turning the Hub on.
- Only code's plan writes "I took this from what you said": a drafter's own confirm with that
  wording is refused (12-10 e2e: it re-quoted an answer already on file, every round).

## Local end-to-end run (12-10, real Gemini, the owner's Skills Store idea)

Answered as an owner tapping the recommended answer on every card.

| Round | Cards | With options | Confirm | Free text |
|---|---|---|---|---|
| 1 | 6 | 3 | 3 | 0 |
| 2 | 6 | 3 | 3 | 0 |
| 3 | 1 | 1 | 0 | 0 |

13 cards to an Opportunity (Problem & evidence locked, 8 of 8): 54% with options, 46% confirm
cards, 0 free text, 0 checks settled by research alone. Before 10q (prod): 6.2 cards per idea,
OPP-0999 took 14, 0% options, 0% confirm.

Two bugs found and fixed by the run:

- QUESTIONS_SCHEMA: Gemini's constrained decoding refused it ("too many states") because of
  optional fields and `maxItems`. Every field is now required (empty when unused), with no
  `maxItems`; code caps the counts.
- The critic was never run. Google only, `independent_model` excluded the drafter's backup
  (`gemini-2.5-flash`), which is also the critic's model, so no critic was left and every grade
  step said `no_verdict`. Answers then settled nothing, and round 2 re-asked 4 of round 1's checks.
  Now only the drafter's primary model is excluded. Round 3 was the first graded pass. Without the
  bug, the run would have been about 9 cards.
- Manual: proposal 0b472e73-92ec-47e9-bce5-eba81c6b9178

## Rerun (12-10, after the fixes, fresh copy of the same idea)

| Round | Cards | With options | Confirm | Free text |
|---|---|---|---|---|
| 1 | 5 | 2 | 3 | 0 |
| 2 | 2 | 1 | 1 | 0 |

7 cards to an Opportunity (was 13: 6/6/1). pain_or_gain settled from the idea's words with no
card; round 2 asked only the two checks still open, and no settled check was asked again.
A third pass failed once with "answer cut off" (questions cap 4000 with Gemini 3 thinking); the
questions and grader caps are now 8000. Strategy fit then took 2 cards (`wont_do_check` twice).

## Full flow to an Opportunity (12-10, fresh copy, real Gemini)

Opportunity case → Strategy fit → PRD on one fresh copy of the Skills Store idea, answering every
card with its recommended option or a yes.

| Piece | Cards | Notes |
|---|---|---|
| Opportunity case | 6 (3 + 3) | 3 confirms quote the person's earlier words; pain_or_gain settled from the idea |
| Strategy fit | 1 | `wont_do_check`: no card, settled from the strategy's "not decided" statement; names_bet: "Outside" went to the product owner (accepted). The 1 card was a drafter-written "I took this…" re-quote, now refused |
| PRD | 3 | user_story, non_goals, success_measure settled from earlier words with no card; acceptance_criteria confirmed twice (now: a second confirm becomes a question) |
| Total | 10 | plus 1 product-owner decision (Needs you, not a card) |

Was 13 cards for the Opportunity case alone; now 10 for all three pieces. Local setup needed a
product owner in Settings (none was set) and the per-person daily interview budget ($3) was spent
by earlier test runs.

## How to test

`npx jest src/product-hub` (ally-be; `answer-first.spec.ts`, `interview.spec.ts` "chunk 10q"),
`pytest tests/core/product_hub` (ally-ai), `vitest` `pages/ProductHub/__tests__/answerFirst.test.tsx`.
