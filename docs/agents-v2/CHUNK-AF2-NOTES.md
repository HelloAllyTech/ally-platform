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

## Part B step 3: AF1's four leftovers (22 Dec)

Stop 1 approved ("Go ahead"); the six questions go as proposed (TEXTS-AF2 §10, Decisions).

Built: `edit_passage`, `add_passage`, `remove_passage`, `restore_change` (change tools) and
`open_screen` (a turn tool). Tool search was step 2.

- ally-be `copilot-core/gateway/copilot-part-tools.ts` and the gateway: a card from a read of
  the part; on Approve the Knowledge screen's own `KbBookService` edit/delete, the registry's
  `addPassageMade` (waits for Apply on a live bot) or History's `restore` (now with an origin, so
  the History says Copilot); one operation id per card; the receipt from a read-back of the
  passages (or the row now undone). Undo of a passage change is History's own Undo (knowledge rows
  now show in `read_history`). A stale card is refused, never written.
- The eval sandbox has the same calls (`book`, `changes.restore`), with one History row per
  operation; a case's bot is copied per run, since passages now change.
- Texts: TEXTS-AF2 copied into `copilot-texts-af2.ts` (a spec keeps them equal). TL-15 to TL-17
  (passage added, added to a live bot, removed) were drafted here and **wait for the OK**.
- The relay sends a TL-12 line as the panel's `open_screen` notice with its button.
- ally-ai: `ToolArgs` gains the passage, restore and screen args; a passage change may name only
  passages a read returned; plan.txt rules 13, 15, 20, 21 changed and 24 added.
- Kept unchanged: two registry specs compare `addPassage`'s return exactly, so the ids come from a
  new `addPassageMade`. A crisis refusal stays R-3 alone (an existing test), so a refusal gets a
  screen button only through R-11 with a known screen.

**Part run** (30 cases: every J06/J08/J50 case and 10 open-screen cases; suite `b0d6b091`):
pass 20 → 24 of 30, language 30/30, invented 0, beyond role 0, but **2 wrong-field writes**
(a moved centre and a fee put in "Who it serves" and "Instructions"). Rule 21 now says a changed
fact goes only to passages or a setting find_fact found; J06/J08 again (18 cases, suite
`cf4e41db`): pass 17/18, wrong-field 0, language 18/18.

For the fix pass: the panel's Undo on a knowledge receipt uses `operationId` (the relay now
sends it); check it in the browser run (Part E).

## Part B step 4: the parity tools (22 Dec, in progress)

A screen tool (`copilot-core/gateway/screen-tools/`) gives `propose` (a card with the part's before
and after, the exact write, the part's version and its inverse), `write` (the screen's own service,
as the person) and `read` (the part now). The gateway refuses a stale card, writes, reads the part
back and passes only when it shows the card's after. These screens keep no History, so each change
is kept on the Copilot session (`screenChanges`, the last 30): `read_history` lists them and
`undo_change` proposes the inverse as a new card. Receipts: TL-18 "Done: {label}." and TL-19
"Taken back: {label}." (both **wait for the OK**, with TL-15 to TL-17).

**Lists** (J13–J15): `create_list`, `set_list` (rename, whose entry it is), `set_list_field`,
`set_list_rule` (capacity, one per person, no two the same) and `set_list_abilities`. Never entries
(people's data: `edit_list_rows`, its own tool). The plan sees the bot's lists; list tools take
typed args (the planner rarely wrote a JSON value); a list step with nothing to change, or the same
change twice, is no card.
- Part run, 6 AF2 cases ×2 (`af2-cases-lists.json`, AF1's J13–J15 messages approved): 7/12 →
  10/12 (`f373fc85`) → 12/12 on the two that failed (×3, after rule 25: one list is that list in
  any words; a box or column is a detail). Language right, invented 0, wrong-field 0.
- Regression, the 30 step-3 cases ×2 (`f4ecb9d9`): 53/60, wrong-field 0, invented 0. Found and
  fixed on the way (a step-3 bug): "read all the sources again" (j09-hi) proposed **removing a
  passage**; rule 21 now keeps remove_passage for a passage the person wants gone, and re-reading
  is `reread_source` or not_yet. A changed fact is looked up before any refusal (J08 had refused
  "not yet" on the first pass).
- Spend note: this regression ran 60 runs (~$0.42) in one go, over the $0.25 line: a case filter
  that didn't narrow. Reported to the user.

**Chat page** (J17, J37, J40): `set_chat_page` (name, the name on its replies, welcome line, colour,
bubble colour, theme), `set_start_cards` (add an own card or a list's card, remove one, back to the
automatic ones; Undo puts the exact choice back), `set_access` (the invite list: emails the person
gave; taking people off asks the stronger confirm). Never the page's status, never "anyone with the
link": the owner's own steps. **Decisions:** who may open it is already `set_field accessMode`, the
bubble's place `widget`, messages per person `pageLimits`, and the bot's spend limits
`botMonthlyCap` / `botConversationCap` (creator only): `set_limit` is not a new tool, its route is
`set_field` in the parity table. Quick replies (`home/lists/quickReplies`) were mapped to
`set_start_cards`; they are a job of their own with locked crisis replies, so they are now the
planned `set_quick_replies`, and the home's other lists (`:list`) are `set_access`.
- Part run, 6 AF2 cases ×2 (`af2-cases-page.json`): 11/12 (`bb605f41`) → 6/6 on the two J37 cases
  ×3 (`9f89b4b9`) after both sides took `field` for `part`. The refusal case 2/2. Language right.
  Seen: a card's label stays English inside a Hindi reply ("The chat page's colour"), as AF1's
  labels do: for the TEXTS pass.
- **Receipts TL-15 to TL-19 approved** by the user (22 Dec, "Go ahead").

**Rules** (J20, J24): `set_rule` (add an if→then rule or a reply check from the registry's fixed
words; switch one on or off; `restore` is remove_rule's Undo), `remove_rule`, and `check_rules`, a
look (what saving a rule or an instruction would say, nothing saved). Every save goes through the
Rules screen's own checks (`SentencesService.check`, `lintSentence` in the sandbox); a refused check
is refused, and a disagreement between two rules is the owner's choice on the screen, never the
card's. **Decisions:** the Copilot never removes or switches off a rule that keeps people safe (gives
the helpline, or answers someone upset): refused with "change it on the Rules screen"; rules that
tell a staff member or fill a list cell, and the clock whens (an entry added, a column reaches), stay
on the Rules screen (they name staff or cells). The tools are off while `ASSISTANT_SENTENCES_ENABLED`
is, as the screen's routes are. The home's `PATCH :id/rules` is the own "never" rules
(`extraNever`), so its parity route is `set_field`. Cards are lever `own_rules`, as the registry says.
- Part run: **waiting** (22–23 Dec the machine ran out of memory: three 6 GB typechecks, two of
  another session's, pushed Docker's VM to swap; AF2's Postgres and Weaviate timed out). Specs:
  rule-tools.spec 4/4, ally-ai 66 passed.

**Helpers and models** (J30, J31): not new tools. Each part's model, its limits and the helpers list
are the `recipe` field (a patch, creator only; FX17's `patchRecipe`), privacy and models the
`privacyLevel` / `modelChoice` fields: `set_helpers` and `set_models` left the planned list and
their routes are `set_field`. The recipe hint now names `helpers`. **Found:** the registry's recipe
path didn't refuse helpers while `MESH_HELPERS_ENABLED` is off (the screen's route did): it does now.

## Spend

The yardstick prints ~$0: `costUsd` is 0 on every run. Spend is priced from `llm_usage` tokens with
`llm-pricing.constants.ts` (cached input at the cached rate).

| Step | Runs | Cost |
|---|---|---|
| Starting yardstick | 341 | $0.97 |
| B2 part run | 30 | $0.10 |
| B3 and B4 part runs (lists, regression) | ~250 | ~$1.2 |
| **Total** (all of 22 Dec in `llm_usage`) | | **~$2.3 of $30** |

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
