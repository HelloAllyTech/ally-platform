# Session prompt: RX1 (root causes, not patches)

> Open a new Claude Code session from the main checkout (`cd ~/Desktop/ally/ally-platform && claude`), Default mode, and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-RX1.md and do what it says.**

0. **Don't touch the main checkout.** I'm testing on it (it's on a local branch with an uncommitted fix; leave it exactly as it is). No `git checkout`, `git pull`, installs, builds or file changes there, and don't use its Docker stack, database, Redis, queues, bucket or ports (`:8001`, `:8081`, `:3001`, `ally_local`). Only read the files this prompt names from its `docs/agents-v2/` folder. Don't touch any other worktree or its ports (TE1 used :8021, :8091, :3021, :5498).
1. Set up your own worktree from the latest remote master, then work only there:
   `git fetch origin && git worktree add ../ally-platform-rx1 -b fix/agents-v2-rx1 origin/master && cd ../ally-platform-rx1`
   Say the commit you branched from, and what is already on master or on open branches for these findings (#586, #587, `fix/crisis-indic-misses`).
2. Read `docs/agents-v2/CONTEXT.md`, then from `~/Desktop/ally/ally-platform/docs/agents-v2/`: `chunk-rx1.md` (the brief), `RX1-DRAFT-TEXTS.md`, and every findings and results file from the 10 and 11 Dec test rounds (`MANUAL-TEST-10DEC-FINDINGS.md`, `MANUAL-TEST-11DEC-TE1-FINDINGS.md`, `MANUAL-TEST-11DEC-TE1-RESULTS.md`, `MANUAL-TEST-11DEC-MASTER-FINDINGS.md`, and any other `MANUAL-TEST-1*DEC*` findings file there). **Every finding in all of them is in scope, including the small ones.** Copy the brief, the draft texts and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[RX1]`.
3. **Part 1: investigate. Change no product behaviour.** For every finding: reproduce it, trace it step by step with the prompts and raw outputs, name the cause, test at least two alternatives with numbers, and recommend the best. Group findings by shared cause. Build the risk set and measure today's system layer by layer before proposing anything for the classifier. I don't want patches: if two findings share a cause, fix the cause.
4. Write `RX1-REPORT.md` as the brief describes, send it to me, and **wait for my one approval**.
5. **Part 2: build, unattended.** After I approve, build everything in the report without further stops, one PR per family. Stop only at the brief's gates (the held-out risk set, a regressing answer suite, an unclean migration, or a need to change an approved decision).
6. Crisis wording is fixed text I approve in the report; never model-written. Any change to crisis prompts, keyword rules, the policy table or the model must pass the held-out risk set, three runs.
7. Own database and ports, off Docker. When I say a quiet eval run is on, pause AI calls.
8. For each PR: `PR-RX1-<family>.md` with before and after numbers; push, open with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge.**
