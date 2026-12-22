# Session prompt: AF1-J, the builder job map and the loop design (21 Dec 2026)

> Open a new Claude Code session (`cd ~/Desktop/ally/ally-platform && caffeinate -dis claude`, auto mode, Opus) and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-AF1J.md and do what it says.**

## 0. Before anything else: latest master, every Good Bots switch on, stack restarted

Shehbaz has asked for this step in the main checkout.

1. **Pull latest master** in `~/Desktop/ally/ally-platform`:
   `git stash -u && git checkout master && git pull origin master && git stash pop`
   If the stash pop conflicts, stop and tell me. Say the commit you're on and which blocks it includes (MESH1–5, RO1, PL1, MESH3-FX, FX15, FX17, and anything newer).
2. **Note the current value** of every switch in `ally-be/.env` and `ally-ai/.env` in `~/Desktop/ally/af1j/ENV-BEFORE.md` (switch names and on/off only, never keys or secrets).
3. **Turn every Good Bots switch on** in `ally-be/.env` (add the line if missing, set it to `true` if present):
   `MESH_RECIPE_ENABLED`, `MESH_WALLET_ENABLED`, `MESH_COPILOT_MODELS_ENABLED`, `MESH_SHELF_ENABLED`, `MESH_HELPERS_ENABLED`, `MESH_DESIGNER_ENABLED`, `MESH_WISDOM_ENABLED`, `PL1_PARTS_LAYOUT_ENABLED`, `ASSISTANT_COPILOT_ENABLED`, `ASSISTANT_CARE_TEAM_ENABLED`, `ASSISTANT_SENTENCES_ENABLED`, `ASSISTANT_RISK_POLICY_V2_ENABLED`, `ASSISTANT_PROCEDURES_ENABLED`, `ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED`, `GOOD_BOTS_OUTPUT_SCREEN_ENABLED`, `MODEL_ROUTER_ENABLED`.
   Then **grep ally-be, ally-ai and ally-web for every other `*_ENABLED` switch** that belongs to Good Bots (assistants, chatbots, WhatsApp bots, mesh, copilot, shelf, helpers, designer, wisdom, sessions, campaigns) and turn those on too, in the right `.env`. Also ally-ai's router flag, and the platform setting `whatsapp_bot.enabled` (through the admin, not the database). Routing **per job** stays off (`jobsOn: []`) unless a step needs it. Never print or change any key.
   Write the full list of what you set, file by file, in `~/Desktop/ally/af1j/ENV-AFTER.md`.
4. **Restart the stack:** the containers and services as in `MANUAL-TEST-16DEC-MESH1-MESH2.md` Part 0 and the notes. Run the migrations (the MESH5 shelf migration `1996280000000-MeshShelf` and anything newer must have run). If it fails on stale `dist/` or `node_modules`, do the fresh-stack routine. Wait until ally-be is up on :8001 and the web on :8081.
5. **Check it took:** sign in as admin, open a bot, and confirm in a screenshot that "+ Add from shelf" shows in the parts list, Helpers shows under Settings, and Models & routing loads. Save to `~/Desktop/ally/af1j/stack-ready-1440.png`. Tell me in two lines (commit, switches on, stack up), then carry on.

Leave the switches on at the end; Shehbaz wants Good Bots fully on locally.

## 1. Rules for the rest of the session
- **Read-only for product code.** You write documents and run the reference run through the screens on the main stack you just restarted. You change no application code.
- Never touch another worktree (`../ally-platform-trace` may be running: read its output only). Never push to master; never merge.
- Make your own docs branch for the three files:
  `cd ~/Desktop/ally/ally-platform && git worktree add ../ally-platform-af1j -b docs/agents-v2-af1j origin/master`
  Write and commit the documents there; run the screens against the main stack.
- Invented data only, bots named "REF …". Keys never shown or logged.

## 2. Read
`docs/agents-v2/CONTEXT.md`, then from `~/Desktop/ally/ally-platform/docs/agents-v2/`: **`AF-ROADMAP.md` first** (the whole sequence: AF1 → FX20 beside AF2 → launch → AF3), `chunk-af1-harness.md` (your brief: §2 is your job), `HARNESS-AF1.md` (if Claude Code's docs PR has landed; otherwise ask me for it), `chunk-af1.md` §2 (the five rules), `PLAN-21DEC.md`, `MANUAL-TEST-20DEC-FULL-RESULTS.md`, the other `MANUAL-TEST-*` results, `CHUNK-MESH4-NOTES.md`, `CHUNK-MESH5-NOTES.md`, `CHUNK-PL1-NOTES.md`, `CHUNK-SS1-NOTES.md`, `CHUNK-TE1-NOTES.md`. And `~/Desktop/ally/trace-21dec/` (`FINDINGS.md`, `HOW-IT-WORKS.md`, `PROMPTS-INVENTORY.md`) when it exists; check again before you write the loop design. Copy the brief, the roadmap and this file into the docs branch's `docs/agents-v2/` in your first commit. Tag commits `[AF1-J]`.

## 3. The work
1. **Today's Copilot is not the model.** Map what builders do; record whether today's Copilot can do each job (yes / badly / no), but don't let its design shape yours. Design so AF2 and AF3 plug in without rework.
2. **The job map** (`AF1-JOBMAP.md`, brief §2a): every builder job end to end, with what the builder starts with, the steps and decisions, what "good" looks like, how to check it worked, what went wrong in tests (finding IDs), how often and how much it matters, and today's route and service function.
3. **The reference run** (`AF1-REFERENCE-RUN.md`, brief §2b): with Claude in Chrome on the web app, build the two "REF …" bots through the screens, logged step by step: time, steps, cost, judgement calls, where the screens made it hard, and a quality score on the job map's checks. Screenshots in `~/Desktop/ally/af1j/`.
4. **The loop design** (`AF1-LOOP-DESIGN.md`, brief §2c): job types, the loop per type, how `HARNESS-AF1.md` fits and what changes, the tools per job (new / reuse the service / by hand only, with level, receipt, undo), the verify checks per job, which jobs are AF1's and which AF2's, and the decisions for me. For tool calling, test provider tool calling against a structured action plus tool search on 10 jobs and report the results and cost.

## 4. Spend and finish
- Spend under **$4** for this session; show the cost before anything over $0.25.
- Commit the three files on the docs branch, push, and open a docs PR with `gh pr create`. **Never merge.**
- Send me a short summary (10–15 lines): the number of jobs and the top 10 by importance, the reference run's result, the loop design in five lines, AF1 vs AF2 jobs, and the decisions you need from me. **Stop and wait.**
