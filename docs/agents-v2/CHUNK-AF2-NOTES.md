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

## Part B

### Step 1: parity list (`a0fcbbdf9a`)

`src/copilot-core/parity/`: `screen-routes.ts` scans every `*.controller.ts` for write routes
under `/v1/chatbots`, `/v1/bot-drafts`, `/v1/me/credits/chatbots/` and `/v1/inbox` (237);
`screen-actions.ts` maps each to a tool, a by-hand reason or a not-builder reason;
`screen-actions.spec.ts` is the CI check (missing or stale entry, unknown tool, stale doc);
`npm run parity:table` writes `AF2-PARITY.md`. 138 routes by a tool, 82 by hand, 17 not a builder
action; 43 tools planned, to be built in steps 3–4. `PLANNED_TOOLS` must be empty when AF2-B ends.

By hand, and why: WhatsApp (chunk §3), the Inbox (real people; never sends), crisis texts,
helpline numbers and the care procedure, a clinical lead's sign-off, money (budget, top-up,
sharing, cost lock), team and invites (email a real person), Ally staff or Copilot access to
conversations, the crisis test messages, uploads (a file is the person's), own domains (DNS),
going live, the safety terms, archiving or copying a whole bot, re-reading all knowledge with
another model. Score unchanged (no behaviour change).

### Step 2: tool search, structured action, language (`67070a509c`, `09d5a3da94`)

- `copilot_graph/tool_catalogue.py`: each tool's prompt line and words (en/hi/mr/Hinglish). The
  core tools (today's 11 plus `search_tools`) are offered on every pass and described in the
  prompt's static part (cacheable). Others are found by `search_tools`: code seeds it from the
  message, and the planner may search with its own words. **Decision:** a word match, not
  embeddings: no model call ($0, no registry row), the same answer twice, and ~50 tools don't
  need more. Revisit if the yardstick's `toolsMatch` shows search misses once the tools exist.
- Each plan call's schema is `PlanAction` with `tool` narrowed to that pass's tools (strict enum).
- The prompt's new `more_tools` variable has a default: ship the code before the Skills Store text.
- Language: a lone closer ("bas") names its own language; a part's English label reads as its
  kind of source in hi/mr/Hinglish; the plan prompt asks for quoted names and choice labels.
- Part run (30 dev cases: the 3 misses plus 27 mr/Hinglish), suite `93aeb023`: language 30/30
  (was 27/30), pass 21/30 (was 17/30). Two cases flipped to fail (j07-mr-04 fact missing,
  j08-mr-01 card missing); one repetition, watched in the next full run.

## Spend

The yardstick prints ~$0: `costUsd` is 0 on every run. Spend is priced from `llm_usage` tokens with
`llm-pricing.constants.ts` (cached input at the cached rate).

| Step | Runs | Cost |
|---|---|---|
| Starting yardstick | 341 | $0.97 |
| B2 part run | 30 | $0.10 |
| **Total** | | **$1.08 of $30** |

## Found on the way (for the fix pass unless picked up)

- `core.css` `.ally-btn` (inline-flex, no wrap) beats `.ally-chat__option` (block): an option's
  description sits inline and overflows at 390. TEXTS-AF2 §10 Q6.
- In the interview layout a pending question card hides the Copilot's reply (AF1's known issue).
- The yardstick records no cost per run (`costUsd` 0): spend has to come from the usage table.
- AF2's backend first ran with only `REDIS_URL` set, so its main Redis client used :6379 (the main
  stack's) until `REDIS_HOST`/`REDIS_PORT` were added (before step 2's run). The starting run's
  scores don't depend on Redis state, but it shared the main stack's Redis while it ran.
- While checking the main stack I typed a test question into REF Mann Saathi's Greeting field by
  mistake (autosave); removed at once, the greeting is back as it was, history shows two edits.
