# Session prompt: AF3 complete (sandbox → across all bots → reports → live-bot updates), one session (23 Dec 2026)

> **Start now**: AF2 and FX21 are merged to master. The full test (`PROMPT-TEST-AF2-FULL.md`) runs beside you in `../ally-platform-testaf2`; never touch it. When its report lands (`MANUAL-TEST-AF2-FULL-RESULTS.md`), take the findings tagged "AF3" into the part where they fit and note each in `CHUNK-AF3-NOTES.md`. Fix pass 3 (FX22) will run in `../ally-platform-fx22`; never touch it.
> The brief is `chunk-af3.md`; the whole plan is `AF-ROADMAP.md`.
> **Never open, call or deploy to production**: the launch video is being recorded there.

## How to start
Open a new Terminal window and run:
```
cd ~/Desktop/ally/ally-platform && caffeinate -dis claude
```
Switch to auto mode and Opus, then paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-AF3.md and do what it says.**
`caffeinate -dis` keeps the Mac awake for as long as the session runs; keep the lid open and the charger in. Long steps inside the session (rebuilds, yardstick runs, the simulator, sandbox image builds) go under `caffeinate -i` too.

## Part 0: set up
1. In the main checkout: `git checkout master && git pull origin master`; confirm AF1, FX20, AF2 and FX21 are in it (`git log --oneline | grep -E "AF1|FX20|AF2|FX21"`) and say the commit.
2. Read `AF-ROADMAP.md`, `chunk-af3.md`, and from master: `CHUNK-AF2-NOTES.md` ("For AF3", "For the fix pass"), `PR-AF2.md`, `AF2-PARITY.md`, `AF1-JOBMAP.md`, `AF1-LOOP-DESIGN.md`, `CHUNK-FX21-NOTES.md`, `FX21-PERMISSIONS-AUDIT.md`.
3. **Tell me in ten lines** what AF2 and FX21 left for AF3 (from their notes), whether the old Copilot is off, and anything in them that changes `chunk-af3.md`. Then carry on; don't wait.
4. Make the worktree:
   `cd ~/Desktop/ally/ally-platform && git fetch origin && git worktree add ../ally-platform-af3 -b feat/agents-v2-af3 origin/master && cd ../ally-platform-af3`
   Own database, ports **in the 83xx range** (the full test uses 82xx) and **own Redis** (`REDIS_HOST`/`REDIS_PORT` and prefix set before anything starts), any Docker only as compose project `ally-af3` with its own volumes (the full test runs its own Docker stack as `ally-testaf2`; never touch it or the main stack's containers, never `docker system prune`; the sandbox may need its own runtime, see Part A), every Good Bots switch on, router off, `MANAGER_ENABLED` on. Run every migration. Seed: Ally admin, **two orgs**, each with an org-pinned builder and **three bots** of different kinds (helpline, booking/event, guided session) with invented conversations, bookings, crisis flags, hand-overs and usage over the last 60 days (enough for real charts). Tag commits `[AF3]`.
5. **Full yardstick run** (dev + holdout) on this master: AF3's starting score (it should match AF2's final). Write it in `CHUNK-AF3-NOTES.md`; three lines to me.

## Part A: the sandbox (`chunk-af3.md` §3 AF3-X)
1. **Stop 1:** `SANDBOX-CHOICE.md`: Incus container vs microVM, one page (isolation, start time, memory, running locally on a Mac, in CI, and on our servers; ops cost), with your recommendation. **Wait for my pick.** Meanwhile build the parts that don't depend on it: the `analyze` tool's interface and receipt, the masking step and its tests, the output format, the hostile-code test suite.
2. The runtime as picked: no network, fixed read-only image, limits on CPU/memory/disk/time/output, non-root, fresh per run, per-org isolation.
3. Masking with stable tokens; a test that seeded names, phones and IDs never appear in sandbox inputs.
4. `analyze`: Copilot writes code → sandbox runs it over masked files → tables and charts → numbers in the answer taken from outputs by code.
5. Spreadsheet import → change card → applied through AF2's tools on approval.
6. `SANDBOX.md`: how to run it locally, in CI and on our servers (the server part is a plan for Shehbaz; you don't touch servers).
Two lines to me after each step, then carry on.

## Part B: Stop 2, texts and mock
`TEXTS-AF3.md` and a mock in today's Copilot panel at 1440 and 390: a cross-bot answer with a chart and Open links, the "needs you" list, a schedule card, a watch, the behaviour-diff card, the release list with roll back. **Wait for my OK**; meanwhile carry on with Part C's read tools.

## Part C: across all bots (`chunk-af3.md` §3 AF3-M)
1. Scope through AF1's permission check; the cross-org test (a restricted builder never gets another org's bot into any answer, chart, file or tool result) written **first**.
2. Cross-bot read tools reusing the screens' queries; no raw conversation text in answers.
3. Ask and show with `analyze`, Open links per bot.
4. The action log.
5. The cross-bot yardstick part: 60+ questions written from the job map (held-out quarter), answers checked against SQL by code.
Push the branch; open the PR as a draft with `gh pr create --draft`.

## Part D: reports (`chunk-af3.md` §3 AF3-R)
1. Schedules on the existing scheduler with a once-only lock; test with two backends running.
2. Watches checked by code; "needs you" in the thread; morning brief off by default.
3. Nothing to visitors; crisis alerting unchanged. If the scheduler itself needs a fix, write it under "For the fix pass" and don't make it.

## Part E: live-bot updates (`chunk-af3.md` §3 AF3-L)
1. **Stop 3:** L2 (with a concrete list of what would count as a small change) and who owns the safety probe set. Until answered, every change needs approval.
2. Working copy only; behaviour diff (golden conversations, safety probes, masked recent topics) on live vs working copy; priced to Ally, capped per builder per day; a safety regression blocks publish, no override.
3. Immutable numbered releases; running conversations finish on their release.
4. One-step roll back as a change card; re-running the diff after roll back is empty.

## Part F: test and finish
- Full yardstick (AF1 + AF2 + cross-bot parts) with the holdout; not worse than the starting score on AF1/AF2 parts; cross-bot numbers 100%.
- Hostile-code suite, masking test, cross-org test, schedules under two backends, planted behaviour change and planted safety regression: all as `chunk-af3.md` §5 says.
- Browser run at 1440 and 390 as an org-pinned builder in en, hi, mr and Hinglish: ask across bots, set a schedule and a watch, change a live bot, see the diff, publish, roll back. Screenshots in `~/Desktop/ally/test-af3/`.
- Crisis suite and RX1 risk set 3 of 3, every language.
- `git fetch origin && git merge origin/master` (merge, never rebase), re-run the tests, mark the PR ready, `gh pr checks --watch`, fix failures on the branch. **Never merge, never force-push, never deploy.**
- `CHUNK-AF3-NOTES.md` ("For the fix pass", "For the final test"), `PR-AF3.md`, the Progress row.
- **Final message, 10 lines:** scores against the starting score, the cross-bot numbers, the sandbox's hostile-code results, schedules and watches, live-bot update results, what the final test should look at, what the next fix pass should take, spend, and anything different from the design.

## Stops and spend
Only the stops above, plus anything near safety or crisis, any migration (dry run first), and spend over $0.25 in one go. **Total for AF3: $25.** If it looks like going over, stop and tell me before spending, with what's left and what it would cost.

## Always
- Never touch another session's worktree (`../ally-platform-testaf2`, `../ally-platform-fx22`) or the main checkout's stack. Never push to master. Never touch production.
- Invented data only; keys never shown, logged or sent to a model; nothing unmasked in the sandbox; simulated conversations never reach a real person or channel.
- The Copilot never edits crisis texts or helpline numbers and never sends messages to visitors.
