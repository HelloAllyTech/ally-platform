# Session prompt: AF2 complete (builder tools → verify loop → skills → switch-over), one session (22 Dec 2026)

> **Start once AF1 and FX20 are merged to master.** The full test (`PROMPT-TEST-AF1-FULL.md`) runs beside you in `../ally-platform-testaf1`; never touch it. When its report lands (`MANUAL-TEST-AF1-FULL-RESULTS.md`), take the findings tagged "AF2" into Part B or C where they fit and note each in `CHUNK-AF2-NOTES.md`.
> Open a new Claude Code session (`cd ~/Desktop/ally/ally-platform && caffeinate -dis claude`, auto mode, Opus) and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-AF2.md and do what it says.**
> The brief is `chunk-af2.md`; the whole plan is `AF-ROADMAP.md`. Fix pass 2 runs beside you in its own worktree; never touch it.

## How to start
Open a new Terminal window and run:
```
cd ~/Desktop/ally/ally-platform && caffeinate -dis claude
```
Switch to auto mode and Opus, then paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-AF2.md and do what it says.**
`caffeinate -dis` keeps the Mac awake for as long as the session runs; keep the lid open and the charger in. The full test starts the same way in a second window (`PROMPT-TEST-AF1-FULL.md`).
**For long steps inside the session** (rebuilds, the yardstick runs, the simulator, test servers): run them under `caffeinate -i` too, e.g. `caffeinate -i npm run build`, so nothing stops if the session's own caffeinate ends.

## Part 0: set up
0. **Fresh master, rebuilt from scratch (Shehbaz, 22 Dec: AF1 is merged).** In the main checkout: `git checkout master && git pull origin master`; confirm AF1 and FX20 are both in it (`git log --oneline | grep -E "AF1|FX20"`) and say the commit. Reinstall dependencies for ally-be, ally-ai and the web app, rebuild them, run every migration (AF1's memory migration included), restart the stack, and check it comes up: Good Bots admin tabs, the shelf, Helpers, Models & routing, and the new Copilot with `MANAGER_ENABLED` on. Every Good Bots switch on, router off. Tell me in three lines (commit, what rebuilt, anything that failed) and carry on.
1. Read `AF-ROADMAP.md`, `chunk-af2.md` (both in `~/Desktop/ally/ally-platform/docs/agents-v2/`), and from master: `CHUNK-AF1-NOTES.md` ("For AF2", "For the next fix pass"), `AF1-JOBMAP.md`, `AF1-LOOP-DESIGN.md`, `PR-AF1.md`.
2. Make the worktree:
   `cd ~/Desktop/ally/ally-platform && git fetch origin && git worktree add ../ally-platform-af2 -b feat/agents-v2-af2 origin/master && cd ../ally-platform-af2`
   Own database and ports, off Docker, **every Good Bots switch on** (`chunk-af1-harness.md` §6), router off, `MANAGER_ENABLED` on only here, AF1's memory migration applied to this database. Tag commits `[AF2]`.
3. Check AF1's core against `chunk-af2.md` §1: if any step uses provider tool calling, note where; it moves to a structured action in Part B step 2.
4. **Full yardstick run** (dev + holdout) on this fresh master: AF2's starting score. Write it in `CHUNK-AF2-NOTES.md` and tell me in three lines (score, language %, the done-when counts).

## Part A: Stop 1, texts and mock
`TEXTS-AF2.md` (every new fixed text and prompt) and a mock in today's Copilot panel, at 1440 and 390, of: the whole-bot plan card, the test tier choice (quick / standard / full, with cost and the daily cap) and the evidence card. **Wait for my OK.** Meanwhile start Part B steps 1–2.

## Part B: builder tools (`chunk-af2.md` §3 AF2-B)
In order, one commit range each, the yardstick's part after each, scores in `CHUNK-AF2-NOTES.md`, two lines to me after each, then carry on:
1. `AF2-PARITY.md` and the CI parity check.
2. Structured action plus `search_tools` (if not already the pattern), and any language miss that survived AF1.
3. AF1's four leftovers: edit a knowledge passage, restore an older value, open a screen, tool search (if not in 2).
4. The parity tools (sessions and steps, if→then rules, list abilities, helpers, shelf, designer, start cards, limits, go-live), each with level, receipt, undo and read-back.
5. Bot-as-files read view; the list checker.
6. The whole-bot plan card and part-by-part build.
7. Answer AF1's open "For AF2" items and FX20's "For AF1" items that are builder tools; put the rest in "For the fix pass".
Push the branch; open the PR as a draft with `gh pr create --draft` so I can follow it.

## Part C: verify loop (`chunk-af2.md` §3 AF2-V)
1. **Stop 2:** the model bench on OpenRouter (orchestrator, judge from a different family, simulator), 20 cases each, with score, cost per case and speed. Wait for my pick; meanwhile build the parts that don't depend on it.
2. Simulator over the working copy; judge; safety reviewer (Ally's suite, can't be edited, blocks publish); language reviewer.
3. Test tiers with our cost tracking and a daily cap per builder (never charged to the builder).
4. Fix rounds (≤3, stop when nothing improves); the evidence card built by code.
5. Judge agreement on a hand-labelled set (≥90%); planted crisis failures all caught.

## Part D: skills (`chunk-af2.md` §3 AF2-S)
1. Helpline-support and the cross-cutting skills (list design, consent, Indic language style), each with a test pack.
2. With vs without on each test pack. Ship only at ≥10 points better with no safety or language regression.
3. Only if helpline-support passes: booking/event and guided-session the same way.
4. **Stop 3:** the results table before anything ships.

## Part E: test, switch-over, finish
- Full request set with the holdout; the bars; 20 "no screens" jobs; the two reference bots rebuilt by the Copilot and judged side by side with the reference run.
- Browser run at 1440 and 390, org-pinned builder, en / hi / mr / Hinglish; screenshots in `~/Desktop/ally/test-af2/`.
- Crisis suite and RX1 risk set 3 of 3, every language.
- **Stop 4:** the switch-over. Turn the old Copilot off behind its flag only after my OK; list its code for removal.
- `git fetch origin && git merge origin/master` (merge, never rebase), re-run the tests, mark the PR ready, `gh pr checks --watch`, fix failures on the branch. **Never merge, never force-push.**
- `CHUNK-AF2-NOTES.md` ("For the fix pass", "For AF3"), `PR-AF2.md`, the Progress row.
- **Final message, 10 lines:** scores against the starting score and the bars, the reference-bot comparison, skills shipped, what's left for AF3, what the next fix pass should take, spend, and anything different from the design.

## Stops and spend
Only the four stops above, plus anything near safety or crisis, any migration (dry run first), and spend over $0.25 in one go. **Total for AF2: $30.** If it looks like going over, stop and tell me before spending, with what's left and what it would cost.

## Always
- Never touch another session's worktree (fix pass 2's, AF1's). Never push to master.
- Invented data only; keys never shown, logged or sent to a model; simulated conversations never reach a real person or channel.
- The Copilot never edits crisis texts or helpline numbers and never sends messages.
- The old Copilot keeps working until Stop 4.
