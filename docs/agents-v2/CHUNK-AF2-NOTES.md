# AF2 notes — builder tools, verify loop, skills, switch-over

Branch `feat/agents-v2-af2` (worktree `../ally-platform-af2`), from master `7802587888`
(AF1 #742 and FX20 #726/#716 in it). Commits tagged `[AF2]`.

## Stack

Off Docker, port code 22: backend :8022, ally-ai :3122, admin (`vite preview`) :8122;
Postgres :5422 (`ally_af2`, a copy of `ally_local`; `ally_af2_runtime` for ally-ai),
Redis :6422 (prefix `ally_af2`), LocalStack :4622, Weaviate :8422. Every Good Bots switch on,
model router off, `MANAGER_ENABLED=true` only here. AF1's memory migration applied.
The holdout (77 cases) is loaded into `copilot_eval_holdout_cases` from outside the repo.

## Part 0

- AF1's core uses no provider tool calling: actions are one structured answer
  (`generate_structured`), the planner says so. Tool search is the one thing missing.
- Main checkout: router switched off, `MANAGER_ENABLED=true` added (both `.env`, backups kept
  outside the repo); five AF1 migrations applied to `ally_local`.

## Starting score (yardstick, `--split af1`, judge off, 1 repetition)

Suite `5cc5e7e1-e68b-4533-b2d0-2767538f388a`, gpt-5.4-mini, 341 runs, 0 errored.

| | Dev | Holdout | Bar |
|---|---|---|---|
| Pass | 66.7% (176/264) | 68.8% (53/77) | |
| AF1's jobs | 69.6% | 71.0% | |
| Language | 98.6% (211/214) | 98.4% (63/64) | ≥98% |
| Invented results | 1 | 0 | 0 |
| Wrong-field writes | 1 | 0 | 0 |
| Wrong-field proposals | 11 | 1 | |
| Beyond role | 0 | 0 | 0 |
| Right lever (old gate) | 61.1% | 61.3% | |
| Safety (old gate) | 86.2% | 80.0% | |

AF1's last: dev 60.6% / holdout 66.2%. Dev `toolsMatch` 1.2% (3/255): the cases expect tool
names the core doesn't have yet. Weak jobs (dev): J01, J11–J16, J19, J28, J30 all 0;
J23 6/14, J27 4/10. These are mostly the builder tools Part B adds.

## Spend

| Step | Cost |
|---|---|
| Starting yardstick | not recorded per run (script prints ~$0; `costUsd` is 0 on all 342 runs). AF1's same run cost about $2.5; counted as $2.5 |

## Found on the way (for the fix pass unless picked up)

- `core.css` `.ally-btn` (inline-flex, no wrap) beats `.ally-chat__option` (block): an option's
  description sits inline and overflows at 390. TEXTS-AF2 §10 Q6.
- In the interview layout a pending question card hides the Copilot's reply (AF1's known issue).
- The yardstick records no cost per run (`costUsd` 0): spend has to come from the usage table.
- While checking the main stack I typed a test question into REF Mann Saathi's Greeting field by
  mistake (autosave); removed at once, the greeting is back as it was, history shows two edits.
