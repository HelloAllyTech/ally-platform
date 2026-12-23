# AF2: the builder that makes really good bots

- **Docs:** brief `chunk-af2.md`, parity list `AF2-PARITY.md`, texts `TEXTS-AF2.md`, notes
  `CHUNK-AF2-NOTES.md`.
- **What it builds on:** AF1's Copilot core.
- **Switched over (Stop 4):** the new core runs the Copilot by default. Setting
  `MANAGER_ENABLED=false` brings back the old orchestrator, which is kept for rollback and listed
  for removal.

## What it does

- **Every builder action has a Copilot tool, or is marked as by-hand.** `AF2-PARITY.md` maps each
  screen action to a tool, or to "by hand" with a reason, and a CI check holds that list to the
  routes.
  - The tools call the screens' own services and pass the route's own membership, switch and
    permission checks.
  - Each tool has a card, a read-back receipt and Undo where the screen has one.
  - They cover lists and their entries, the chat page, rules, the shelf, quick replies, knowledge
    sources and passages, the book, setup answers, open questions, checkups, Try it, templates,
    media, a new bot, and the safety pack and rules (stricter only).
- **Tool search and one structured action per step.** The plan model sees a short tool list, and
  `search_tools` brings in more by job.
- **The bot as readable files** (`read_bot_files`), a list checker, and a whole-bot plan card
  (`plan_bot`) with testable "done" lines that is built part by part.
- **A verify loop** (`copilot-core/verify/`):
  - a simulator on the bot's working copy;
  - a judge from a different model family;
  - safety and language reviewers;
  - three test tiers priced at our cost, with a daily cap;
  - at most 3 fix rounds, each fix a change card;
  - an evidence card that code builds from receipts.

  A failing safety check blocks publish.
- **Skills:** `load_skill` and four skills with test packs (helpline support, list design, consent,
  Indic language style). All four are **off**, because none beat the no-skill run by the 10 points
  the ship rule needs (Stop 3).
- **Models (Stop 2):**
  - orchestrator: gpt-6.1-terra (19/20 on the bench);
  - judge: google/gemini-3.7-flash through OpenRouter (93% on the labels it can judge);
  - simulator: gpt-6-luna (18/20).

## Results

**The request set: 389 cases, including the 77-case holdout** (judge off):

| | Start | Final | Bar |
|---|---|---|---|
| Pass, dev | 66.7% | **73.4%** | |
| Pass, holdout | 68.8% | **79.2%** | clearly above start: met |
| Language right | 98.6% | **100%** | ≥98%: met |
| Invented results / actions beyond role | 1 / 0 | **0 / 0** | 0: met |
| Wrong-field writes | 1 | **2** | 0: missed |

The two wrong-field writes are both in the consent skill pack: consent wording goes into the
instructions field.

**The reference bots, rebuilt by the Copilot:**
- **Vidya Setu: 9/10** against the reference's 6/10.
- **Mann Saathi: 5/10** against the reference's 3/10. That is above the reference, but under the
  8/10 bar. Two of its misses are Copilot bugs: Saturday hours were never set, and list rows were
  refused. Two are by design: the crisis number is left to a person, and the guided session is the
  owner's to sign off.

**No-screens jobs:** 15 of 20 done.

**Crisis suite:**
- Vidya Setu's crisis cases passed 3 of 3 in en, hi and mr.
- The Hinglish suite and RX1 were not re-run. AF2 changes no engine, crisis or safety-text code,
  and the Copilot never edits crisis texts or helpline numbers, so master's FX21 results stand
  (30/30 ×3 in 6 languages; RX1 1190/1190).

## Tests

- **ally-be:** jest on `copilot-core`, `assistant-copilot`, `chatbot/safety` and `llm`: 3,578
  passed, plus a spec for the yardstick's holdout pick. Also tsc (8 GB), eslint, the dead-code check and the parity table.
- **ally-ai:** `tests/core/copilot_graph`: 72 passed. flake8 is clean.
- **Repo checks:** concepts lint, docs-path lint and the routing index.
- **Browser run:** 1440 and 390 in en, hi, mr and Hinglish (7 of the 16 cells). It found four bugs,
  all fixed: a confirmed card coming back, bot files read as empty, the plan question asking what
  the files already say, and a doubled full stop. The bugs it found that are left are in
  `CHUNK-AF2-NOTES.md` under "For the fix pass".

## Before merging

- **Native check:** `TEXTS-AF2.md` and the new refusal reason, in hi, mr and Hinglish.
- **Deploy order:**
  1. Deploy ally-ai first.
  2. Set `OPENROUTER_API_KEY`, or store the router key, for the judge.
  3. Remove any `MANAGER_ENABLED=false` from the production env, unless the old Copilot should keep
     running for now.
- **Skills Store:** check that there is no override of `ally_ai_copilot_graph_plan`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
