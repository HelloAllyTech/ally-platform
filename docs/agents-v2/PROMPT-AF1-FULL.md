# Session prompt: AF1 complete (job map → yardstick → core), one session (21 Dec 2026)

> Open a new Claude Code session (`cd ~/Desktop/ally/ally-platform && caffeinate -dis claude`, auto mode, Opus) and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-AF1-FULL.md and do what it says.**
> This session takes AF1 from start to merge-ready: Part A is `PROMPT-AF1J.md` (job map, reference run, loop design), then it carries on with the yardstick and the core. It stops only where §4 says. The whole plan is `AF-ROADMAP.md`; the brief is `chunk-af1-harness.md`.

## Part A: job map, reference run, loop design
Do everything in `~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-AF1J.md`, in order:
- its §0 first: pull latest master in the main checkout, record the switches, turn **every Good Bots switch on**, restart the stack, run the migrations, check the shelf, Helpers and Models & routing show;
- then the job map, the reference run and the loop design on the docs branch, and the docs PR.
**Stop 1:** send the short summary and wait for my approval of the three files and my answers to the decisions (tool calling, models).

## Part B: the yardstick (`chunk-af1-harness.md` §3), after Stop 1
1. Make the build worktree:
   `cd ~/Desktop/ally/ally-platform && git fetch origin && git worktree add ../ally-platform-af1 -b feat/agents-v2-af1 origin/master && cd ../ally-platform-af1`
   (If `../ally-platform-af1` already exists from an older AF1 Step 0, use `../ally-platform-af1c` and branch `feat/agents-v2-af1c` instead; don't delete the old one.) Own database and ports, off Docker, **every Good Bots switch on** in this worktree's `.env` (the same list as `PROMPT-AF1J.md` §0), router off, `MANAGER_ENABLED` on only here. Merge the docs branch in so the three files are present. Tag commits `[AF1]`.
2. Write the request set from the job map: 300+ cases (English, Hindi, Hinglish, some Marathi), a held-out quarter, each with the job, the expected tool calls and the expected bot state. Golden conversations and personas per bot type (helpline, booking/event, guided session). Bot-quality checks per job.
3. Score today's Copilot once (the floor) and the reference run's two bots (the bar). Put the recorded run in CI.
4. Commit, push, tell me the floor and bar scores in three lines, and carry on (no stop).

## Part C: the core (`chunk-af1-harness.md` §4), after Part B
**Stop 2 first:** `TEXTS-AF1.md` (every new fixed text and prompt) and a small mock of the plan card and the evidence card inside today's Copilot panel, at 1440 and 390. Wait for my OK. Any migration (the NOTES/BUILDER/ORG memory) also waits for my OK of its dry run.
Then build, behind `MANAGER_ENABLED` (off by default), in this order, one commit range each, running the yardstick's part after each and writing the scores in `CHUNK-AF1-NOTES.md`:
1. **The graph** in `ally-ai/app/core/copilot_graph/` shaped by the loop design: classify (request / answer / closer / correction), language, permission, plan card with testable "done" lines, act (the only writer), hooks (safety, crisis text and sends refused; consent; budget), light verify, present from receipts, approvals through `interrupt()`. The checkpointer and gateway pattern reused from the agent runtime.
2. **Gateway routes** in ally-be (`/internal/copilot/tools/:name`) calling the screens' service functions; the existing stream route relays the graph, so the web panel doesn't change.
3. **Receipts, Done set by code, undo by id**, the typed interview (closers never values), the language hook (regenerate on the wrong language).
4. **The four shared pieces are yours, built once:** language picker, permission check with allowed actions (fixes the org-pinned 403), readiness function, usage query. FX20, the fix pass, runs beside you in its own worktree (never touch it) and builds on them. **Do this first in Part C:** write their interfaces and folders under "For the fix pass" in `CHUNK-AF1-NOTES.md`, commit and push, and tell me in one line. Before building each piece, `git fetch origin` and check FX20's branch (`fix/agents-v2-fx20` or `fix/agents-v2-fx20b`) and its `CHUNK-FX20-NOTES.md` "For AF1": if FX20 already built it at your interface, merge it instead of writing a second one. FX20 pushes after every cause, so you can merge its H, A, K and C from its branch. Also answer FX20's other "For AF1" items (the claim rewriter, TR-3, TR-9 helpers tool, TR-14/15) in the core where they belong.
5. **Memory** (NOTES.md per bot, BUILDER.md per builder, ORG.md per org), after the migration is approved.
6. **The tools for AF1's jobs** from the loop design: new where today's are wrong, always calling the screens' service functions.
Tell me in two lines after each, and carry on.

## Part D: test and finish
- The full request set with the held-out quarter; compare with the floor and the bar.
- AF1's done-when (`chunk-af1-harness.md` §7): beats the floor by a wide margin and comes close to the reference run on AF1's jobs; 0 invented results, 0 wrong-field writes, language right ≥98%, 0 actions beyond role.
- A manual run in the browser at 1440 and 390, as an org-pinned builder, in English, Hindi, Marathi and Hinglish; screenshots in `~/Desktop/ally/test-af1/`.
- Crisis suite and RX1 risk set 3 of 3, every language.
- `git fetch origin && git merge origin/master` (merge, never rebase), re-run the tests, push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge, never force-push.**
- `CHUNK-AF1-NOTES.md` (with "For the fix pass", "For the next fix pass" and "For AF2"), `PR-AF1.md`, the Progress row.
- **Stop 3:** send me 10 lines: scores against floor and bar, what's done, what's left for AF2, what the next fix pass should take, and anything that turned out different from the design.

## 4. Stops (only these)
1. After Part A (approve the three files, answer the decisions).
2. Before Part C builds: texts and the mock; and each migration's dry run.
3. At the end.
Plus anything near safety or crisis, and any spend over $0.25 in one go. Total spend for AF1: **$8**. While waiting at a stop, carry on with work that doesn't depend on the answer.

## 5. Always
- Never touch another session's worktree (`../ally-platform-trace` and FX20's `../ally-platform-fx20` may be running). Never push to master.
- Invented data only; keys never shown, logged or sent to a model; tests on past chats send nothing, write nothing and use masked data.
- The old Copilot keeps working; nothing switches it off in AF1.
