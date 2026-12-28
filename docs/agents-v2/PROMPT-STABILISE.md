# Session prompt: Stabilise V2, the one fixing session (24 Dec 2026)

> Everything up to AF3 is merged to master. Open a new Terminal window:
> `cd ~/Desktop/ally/ally-platform && caffeinate -dis claude`
> Switch to auto mode and Opus, then paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-STABILISE.md and do what it says.**
> Keep the lid open and the charger in. Claude in Chrome must be connected (every fix is tested by hand in the browser).

**You are the only session working on the code during stabilise.** You work in the main checkout on `master`, find, trace, explain, fix, test (automatically and by hand in Chrome) and push each fix straight to master. No new features: anything new goes into `V3-PARKING.md`.

## 0. Read first
`STABILISE-V2.md` (the plan: decisions, the bars for every area, the loop, tiers, guards, order; it governs) and `CRISIS-DESIGN.md` (the target for the Safety area). Then `CONTEXT.md`, `ARCHITECTURE.md` if present, `AF-ROADMAP.md`, `AF1-JOBMAP.md`, the newest `CHUNK-*-NOTES.md` of every merged block (their "For the fix pass" and "For the final test" sections), and every test report: `MANUAL-TEST-15DEC-*`, `MANUAL-TEST-16DEC-*`, `MANUAL-TEST-20DEC-FULL-RESULTS.md`, `~/Desktop/ally/trace-21dec/FINDINGS.md`, `MANUAL-TEST-AF1-FULL-RESULTS.md`, `MANUAL-TEST-AF2-FULL-RESULTS.md`, any AF3 test report, RT1 and E2E reports, `ISSUES-17DEC-MESH-SHEET.md`. Use the product's names for things.

## 1. Clean up, then a fresh master (before anything else)
The goal: one checkout, on an up-to-date master, one running stack, nothing left over from earlier sessions. **Lose no work.**

**1a. Worktrees and branches**
1. `cd ~/Desktop/ally/ally-platform && git fetch origin --prune` and `git worktree list`.
2. For **each** worktree other than the main checkout (`../ally-platform-*`), check:
   - uncommitted changes (`git -C <path> status --porcelain`);
   - commits not on `origin/master` (`git -C <path> log origin/master..HEAD --oneline`);
   - whether its branch exists on origin.
3. Write `~/Desktop/ally/stabilise/CLEANUP.md`: a table of every worktree, its branch, and what (if anything) is not on master.
4. **Safe to remove** (nothing uncommitted, every commit already on `origin/master`): `git worktree remove <path>`.
   **Has work not on master:** do not remove it. Save it first: push the branch to origin as `archive/<branch-name>` (and, for uncommitted changes, `git -C <path> diff > ~/Desktop/ally/stabilise/patches/<name>.patch`), list it in `CLEANUP.md`, and **stop and ask Shehbaz** before removing those.
5. `git worktree prune`. Local branches already merged into `origin/master` may be deleted (`git branch -d`, never `-D`). **Never delete a branch on origin.**

**1b. Docker**
1. `docker ps -a --format '{{.Names}}\t{{.Status}}\t{{.Label "com.docker.compose.project"}}'` and `docker compose ls -a`: list every compose project.
2. Stop and remove the containers of every **other** session's stack (for example `ally-testaf2`, `ally-af3`, `ally-fx22`, `ally-testaf1`, any `ally-*` that isn't the main stack): `docker compose -p <project> down` (**no `-v`**). Also stop any stray dev servers on the old worktree ports (83xx, 84xx, 85xx…).
3. List their leftover volumes in `CLEANUP.md` for Shehbaz to prune later. **Never `-v`, never `docker volume prune` or `system prune`** without his OK.

**1c. Fresh master**
1. In the main checkout: `git status`. The only expected changes are this prompt, `STABILISE-V2.md` and `CRISIS-DESIGN.md` in `docs/agents-v2/` (Shehbaz put them there): keep them aside (`git stash -u` or copy to `~/Desktop/ally/stabilise/`). Anything else uncommitted: stop and ask. Then `git checkout master && git pull --ff-only origin master`, put the three docs back, and commit them as the first stabilise commit (`[STAB] plan, prompt and crisis design`). Note the commit.
2. Confirm AF1, AF2, AF3, FX20, FX21, FX22 (and everything before) are in it.
3. Restart the main stack fresh: `docker compose down` (no `-v`) then `docker compose up -d --build`; install dependencies; run all migrations; seed (an Ally admin with every permission, a builder account, credits). Check ally-be, ally-ai, ally-web, Postgres, Redis, Weaviate and LocalStack are healthy and the app opens at its usual ports (:8001, :8081, :3001).
4. Every Good Bots switch on; `MANAGER_ENABLED` on; routing as `STABILISE-V2.md` says (on, with the Ally admin off-switch).
5. Run the full test suite, the crisis suite (3 of 3, four languages) and a quick browser check that a builder can open the Copilot and a visitor can chat. Record the results as the starting point.
6. Push the first commit to master (§4), then send Shehbaz five lines: the master commit, what was cleaned up, anything kept for him to decide, the stack's health, the starting test results.

## 2. Step 0: baseline (read-only), then stop
Write in `docs/agents-v2/` and copy to `~/Desktop/ally/stabilise/`:
1. **`ARCH2-AUDIT.md` and `ARCHITECTURE.md`:** today's map (services, stores, queues, schedules, outside services, one visitor message end to end on each channel), then with evidence (file and line, query, measurement): dead and duplicate code, every switch and whether it can go (keep only the kill switches in `STABILISE-V2.md`), unused tables and columns (with the production query for Shehbaz; never run against production), dependencies and vulnerabilities, slow steps (p50/p95 per step on a fixed message set), security, tests and CI gaps (time, flaky, skipped, coverage on core code), docs drift.
2. **`STABILISE-BACKLOG.md`:** every open finding from every source in §0, plus the audit's, plus every gap between today and the bars in `STABILISE-V2.md` §2 and `CRISIS-DESIGN.md`, as S-1, S-2…: source IDs, area, severity (Critical, High, Medium, Low), tier (A/B/C), suspected cause, which other S-n share it. Merge duplicates; group by cause.
3. **`STABILISE-SCORECARD.md`:** every bar in `STABILISE-V2.md` §2 measured today, with how you measured it.
4. **Three-lens run in Chrome:** use the product with no hints as (a) a new NGO builder who has never built a bot (Copilot-first), (b) a visitor on a phone at 390 in English, Hindi, Hinglish and Marathi, (c) an Ally admin onboarding an NGO. Note every place you got stuck, didn't understand a word or screen, or something was slow; give a SUS score per lens. These become backlog items tagged UX.
**Stop:** send Shehbaz a 15-line summary (top 10 causes, scorecard headline, counts by area and tier) and wait.

## 3. The loop, for every issue (after Step 0 is approved)
Work in the order of `STABILISE-V2.md` §6 (Step 1 safety net, Step 2 clean-up, Step 3 areas in order: Safety per `CRISIS-DESIGN.md`, Access, Knowledge, Copilot, Lists and helpers, Memory/Inbox/hand-over, Channels and go-live, Money/routing/admin, UX). For each S-n:
1. **Reproduce** on the stack as the right person; keep the transcript or screenshots.
2. **Trace** every step it passes through, with file and line and each step's input and output.
3. **Cause and solutions:** the cause (not the symptom), the other S-n it explains, 1–3 solutions with trade-offs. Tier C: test alternatives on a labelled set where a prompt or model is involved, with numbers.
4. **Approval by tier:** A: go ahead. B: add it to today's batch; work on approved ones meanwhile. C: today's report; wait.
5. **Fix the cause** plus a guard test that fails without the fix.
6. **Automatic tests:** the area's tests, the golden paths, lint and typecheck for the apps touched; anything near safety: the crisis suite and RX1 risk set 3 of 3 in English, Hindi, Hinglish and Marathi.
7. **By hand in Chrome:** do what the person in the issue did, at 1440 and 390, as the right role, in the issue's languages. Before and after screenshots in `~/Desktop/ally/stabilise/evidence/S-n/`. **Never mark an issue fixed without this.** Not fixed in the browser means not fixed.
8. **Push to master** (§4) and update the backlog line: status, commit, test name, evidence folder.

## 4. Pushing to master (after every fixed issue)
1. One issue (or one tightly linked group) per commit on `master`: `[S-n] what changed`.
2. `git fetch origin && git pull --rebase=false origin master` (merge, never rebase), then re-run §3.6. Anything red: don't push.
3. `git push origin master`. Watch CI (`gh run watch`). If CI goes red, stop all further pushes and fix or `git revert` first.
4. End of each day on a green master: `git tag stable-YYYY-MM-DD && git push origin stable-YYYY-MM-DD`.
Never force-push, never rewrite history, never push a crisis-path change whose crisis suite isn't 3 of 3 in all four languages. **Never deploy to production**: deploying is Shehbaz's.

## 5. Daily report (end of each working day)
`~/Desktop/ally/stabilise/DAILY-YYYY-MM-DD.md` and a short message to Shehbaz:
- Fixed today, each with commit and evidence folder (tier A listed here only).
- **Tier B batch for approval:** per item, cause, proposed fix, alternatives, one line each.
- **Tier C questions:** full trace and options.
- Scorecard changes; spend today and in total; anything parked to `V3-PARKING.md`.

## 6. Stops (only these)
1. Worktrees with work not on master (§1a), and anything in §1 that isn't clean.
2. End of Step 0.
3. Tier C items (wait on each; carry on with others meanwhile).
4. Any migration (dry run first); anything deleting data or tables (with the production query result from Shehbaz).
5. The Copilot-first layout, the Advanced section and the rename list: a mock at 1440 and 390 before building.
6. Every fixed text (crisis texts, safety plan wording, hand-over lines) in four languages, and the crisis test set (100 conversations per language), before use.
7. Model spend over $0.25 in one go. **Budget for stabilise: $30**; tell Shehbaz at $15 and $25.
8. End of each area: its bar re-scored and its three-lens re-run.

## 7. Always
- Invented data only; keys never shown, logged or sent to a model; nothing sent to real people or real WhatsApp numbers; production untouched.
- The crisis floor, crisis texts and helpline numbers change only as tier C, with Shehbaz's approval and the crisis suite 3 of 3 in all four languages.
- Nothing deleted that production might use until proven unused. No branch on origin deleted. No Docker volume removed without his OK.
- Fixes, not features. If a fix needs a new feature, park it and say so.
- Keep `STABILISE-BACKLOG.md`, `STABILISE-SCORECARD.md` and the Progress row current; commit them with the fixes.
