# MESH4 notes: model and cost tools in the Copilot

Brief `chunk-mesh4.md` (updated 17 Dec). Session prompt `PROMPT-MESH4.md`. Plan `MODEL-MESH-PLAN.md`.
Branch `feat/agents-v2-mesh4`, made from `origin/master` @ `353ab33f30` (17 Dec 2026). That commit holds MESH3 (17 `[MESH3]` commits), every FX15 family (F1–F8, 78 `[FX15]` commits) and MESH3-FX (8 `[MESH3-FX]` commits).

Switch: `MESH_COPILOT_MODELS_ENABLED`, off by default. The tools also need `MESH_RECIPE_ENABLED` and `MESH_WALLET_ENABLED`.

## Step 0: what the brief's §0 table looks like in the code today

| §0 row | Where it is (file → function) | What's missing for MESH4 |
|---|---|---|
| **The Copilot's tool registry** | `ally-be/src/assistant-copilot/service/assistant-copilot-tools.service.ts` → `definitions()` builds the list offered to the model; `executeTool()` dispatches. Grouped change tools come from `config/grouped-tools.ts` → `GROUPED_TOOLS` (`groupedTool()`), and action tools from `service/assistant-copilot-actions.service.ts` → `ACTION_TOOLS` (`isActionTool()`). The other ~30 tools are constants in the tools service with a `switch` case each. `test/grouped-tools.spec.ts` checks that every offered tool dispatches | **No level, change sentence or undo field anywhere.** "Level" lives only in prose (card kind `change` or `confirm` from `ConfigRegistryService`, `ownCard` for limits). A field's change sentence is in `history/change-sentence.ts` (`changeWords`), and its undo is `ConfigRegistryService.undo` / `stepBack`, both per *field*, not per *tool*. There's no AI task row per tool either. **Plan:** one `config/tool-registry.ts` entry per tool name: plain name, level (`look` / `change_draft` / `reaches_money`), change sentence key, undo, and AI task id. A spec checks that every tool `definitions()` can offer has exactly one entry, and no entry is left over. Existing tools get their level and plain name; the MESH4 tools get every field |
| **`recipe.parts.*` is the truth** | `src/llm/router/recipe/recipe.types.ts` → `parseRecipe`, `PART_JOBS`, `jobsForPart`; `recipe-view.service.ts` → `botParts()` (the one part list), `partRefs()`, `RecipeViewService.builderValue` / `merge`. The working copy stages `recipe` (`bot-draft/working-copy/staged-fields.ts` → `builderRecipeOf`; `working-copy.service.ts` writes it on Apply with `merge`). The Copilot proposes it through `set_ai_and_costs`' `recipe` field, whose schema takes only this bot's part ids (`recipeSchema`). Only the creator (`only_creator`) | Nothing missing. "Change a model or limit" **is** this existing `recipe` card; MESH4 adds cost before/after to it and offers the before/after test. It doesn't add a second write path |
| **One cost function** | `billing/service/wallet.service.ts` → `pricePerReplyMicros(model)` (3,000 tokens in and 300 out, at the price list's price on a date). The part view prices each part with it (`recipe-view.service.ts` → `view()`, `costPerReplyMicros`, `pricedOn`). The web formats with one `money()` (`Credits/format.ts`) | **Per month isn't in it.** Per month needs a reply count, and nothing counts replies per bot today. **Plan:** one function, `monthlyFromReplies(perReplyMicros, repliesLast30Days)`, with the count from `chatbot_messages` (role `assistant`, last 30 days), dated. It's the only new arithmetic, and it lives in one place. It needs approval (Stop 1, question 4) |
| **Rehearsal runs** | `src/llm/router/recipe/recipe-rehearsal.service.ts`: `SAMPLE_SQL` (the person's latest message in each of up to N conversations from the **last 30 days**), `sampleCount()`, `sampleMessages()` (masked with `maskForStaff`, with 6 turns of history). Each reply is answered through `ChatbotService.test(…, {readOnly: true})` inside `withRecipeOverride`, so nothing is sent and list writes are rolled back. Run ids are collected, and cost is the `sum(model_calls.cost_micros)` for those run ids. The judge is `AssistantCopilotBeforeAfterService.judgePair` | `sampleMessages` and `sampleCount` are public; MESH4 uses them as they are (no copy of the SQL). **"Last week's chats"** can't be asked for: the selector's window is fixed at 30 days. Changing it is a change under `src/llm/`, so it needs a yes (Stop 1, question 5). `replies()` and the cost sum are private. MESH4 calls `ChatbotService.test` the same way and sums `model_calls` by run id read-only |
| **Safety catalogue** | `src/llm/router/recipe/safety-catalogue.ts` → `SAFETY_CATALOGUE`; `builderValue` refuses `safety:*` (`safety_locked`) | Nothing missing. The MESH4 tools take part ids from `partRefs()`, which never includes safety. Safety entries are shown read-only with their labels |
| **Model options with `available` and `reason`** | `RecipeViewService.view()` → `models[]` (`available`, `reason`: `router_off`, `unpriced`) and each part's `pickReason` (`router_off`, `not_routed`) | Nothing missing. "See model options" returns this as it is |
| **The parts layout (FX15 F8)** | **Not on master as the brief describes it.** F8 merged as two columns: Preview (40%) beside the Copilot, where "Show settings" swaps Settings into the Copilot's place (`AssistantHome.tsx`, `components/assistant-workspace/*`). There is no part list on the left, no open part on the right, and the Copilot isn't docked to a part. The per-part AI and cost blocks are still the MESH3 stopgap: one list under Settings → AI and cost (`sections/AiAndCostParts.tsx` mounting `AiAndCostPart.tsx` per part) | **What exists for "which part is open":** the Copilot gets `context.screen` with each message (`HomeCopilotPanel` → `screen={section}`, the home section the person is on), and the orchestrator puts it in the prompt as `<where screen="…">` (`assistant-copilot-orchestrator.service.ts`). **Plan:** map the section to a part (knowledge → `knowledge`, a list's screen → `tables:<key>`, languages → `settings:translation`, sessions → `procedures:session`, memory → `memory`, anything else → the whole bot), in one function, and scope the tools to that part. "Undo to last published" goes in the `AiAndCostPart` block header (the block that F8's slot will mount). See Stop 1, question 1 |
| **Usage report (MESH2)** | `billing/service/wallet.service.ts` → `usageReport(accountId)` (by bot, group and day, and the biggest) and `botUsage(chatbotId)` (this month by group, in the bot's time zone), from `usage_events` grouped by `usageGroupOf(kind, task)` | **By part isn't recorded.** `usage_events.task` is the router job, and four parts share one job: `bot`, `knowledge`, `tables:*` and `procedures:session` all run `whatsapp-agent-step` (`PART_JOBS`). Only `memory` and `settings:translation` have jobs of their own. `model_calls` has no leading-part column. So the cost card can say "Answering (instructions, knowledge, lists and session together)", "Memory" and "Languages", but not knowledge apart from lists. Splitting them would need the leading part on each call, which is `model_calls`, so it needs a yes (Stop 1, question 3) |

### Two more things Step 0 found

1. **With the router off, a part's own model never runs.** `resolveTicketParts` (`recipe-resolve.ts`) keeps a part's model only for *routed* jobs. With `MODEL_ROUTER_ENABLED` off, `routedJobs` is empty, so every turn runs on Ally's model whatever the recipe says, and `withRecipeOverride` changes nothing for models. A "try the cheaper model on past chats" on the direct path would answer twice with the same model and show a fake "same". **Limits do run on the direct path:** `runLimits` (reply time, steps, questions) is read through `recipeFor()`, which honours the override (`agent-runtime-runner.service.ts`). So on the direct path:
   - a limit change (steps, when, reply time) can be tested and compared for real;
   - a model change is refused before it runs, with the server's `router_off` reason, never a fake comparison.
2. **The test bench scores routes, not models.** `model-bench.service.ts` compares four candidates (`direct`, `openrouter-strict`, `openrouter-standard`, `openrouter-auto`) on one reference bot. A run's `results.candidates[c].answers.quality` / `builder.quality` belong to a route. The model that served each job is in `model_calls.model_served` for that `bench_run_id`. So a per-model score exists only for a model that actually served a job in a finished bench run (today: Ally's own models through `direct`). Every other allowlisted model reads "No test-bench score yet", with no number made up.

## Decisions

Stop 1, answered 17 Dec 2026 (PROMPT-MESH4-PLUS.md §1):

- **Tool list** approved as posted. The two existing write tools (`set_ai_and_costs` for the
  recipe and caps) are registered, not duplicated: `config/tool-registry.ts` lists every tool once
  with its plain name, level, change sentence and undo, and `mesh4-tools.spec.ts` checks it both
  ways (no tool without a row, no row without a tool). The caps reach money.
- **Test cost:** under $0.05 runs, $0.05 to $1 asks first ("Run it"), over $1 is refused
  (`TEST_COST`, `testGate`). Sample 10 by default, 20 at most (`TEST_SAMPLE`). Creator only.
- **Layout (1):** PL1 builds the parts layout. MESH4 keeps the AI and cost block a self-contained
  component on the slot contract, with "Undo to last published" in its header. The section → part
  map lives in one place, `models/part-screens.ts`, and the web reads it from
  `GET v1/chatbots/:id/copilot-models/parts`, so PL1 and the Copilot can't disagree.
- **Router off (2):** a model test or compare that needs a model the router doesn't serve yet is
  refused before it runs, with the server's reason (`router_off`, MESH3-FX's approved line). Tests of
  limits run now. Model tests need no MESH4 change once the router is on (spec: "router on plans").
- **Per-part spend (3):** `see_costs` reads `model_calls.part` when RO1 H has added it (checked
  in `information_schema`), else the grouped card ("Answering: knowledge, instructions, lists and
  sessions together").
- **Per month (4):** inside the one cost function, `WalletService.costEstimate`, with its basis
  ("based on N replies in the last 30 days"). Under 20 replies it says so and shows no number.
- **Window (5):** 30 days, worded "chats from the last 30 days". Asked for "last week", the Copilot
  says what it will use.
- **Bench (6):** "No test-bench score yet" where none. Per-model bench runs are a MESH5 note.
- **Order:** MESH4's router-free parts first, then RO1 A–H in its own worktree, then PL1 on top of
  this branch, then the router-on checks locally.

## Code map

| What | Where |
|---|---|
| The switch | `MESH_COPILOT_MODELS_ENABLED` (`chatbot/safety/switches.ts` `meshCopilotModels`), read by `models/copilot-models.ts` with the recipe and wallet switches; `/v1/platform/switches` reports it |
| One tool registry | `assistant-copilot/config/tool-registry.ts`: every tool once (plain name, level, change sentence, undo, AI task). `test/mesh4-tools.spec.ts` checks it both ways |
| The tools | `models/copilot-models.tools.ts` (definitions), `models/copilot-models.service.ts` (model options, costs, cost preview, test on past chats, compare, roll back), offered from `assistant-copilot-tools.service.ts` only while the switch is on |
| The one map | `models/part-screens.ts` (`partForScreen`, `partScreens`), served at `GET v1/chatbots/:id/copilot-models/parts`; the orchestrator adds `part="…"` to `<where>` (`openPartAttr`) |
| Cost | `WalletService.costEstimate` (per reply and per month, with its basis; under 20 replies no number). Per part from `model_calls.part` (RO1 H) when the column exists, else the grouped card |
| Tests on past chats | the rehearsal's own `sampleCount` / `sampleMessages` (30 days), answered read-only, judged by `judgePair`; the gate `TEST_COST` / `TEST_SAMPLE` |
| Web | `components/assistant-copilot/AiCostCardView.tsx` (cards), `pages/AssistantHome/sections/AiAndCostPart.tsx` ("Undo to last published" in the header), `copy/mesh4.ts` |
| Request set | `evals/mesh4-copilot-cases.json` (42 cases, en/hi/Hinglish), `evals/mesh4-copilot-evals.spec.ts`, recorder `scripts/ox1-copilot-evals.mjs --cases mesh4` |

## How to test

1. Unit: `cd ally-be && npx jest src/assistant-copilot src/llm src/billing`; web `npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/components/assistant-copilot apps/ally-admin-dashboard/src/pages/AssistantHome`.
2. Locally on the compiled build (`nest build && node dist/main`) with `MESH_COPILOT_MODELS_ENABLED`, `MESH_RECIPE_ENABLED` and `MESH_WALLET_ENABLED` true in your own `.env`: open an MT bot, Settings → AI and cost (each part's block has "Undo to last published"), then in the Copilot ask "what does this bot cost?", "show cheaper models for knowledge", "try it on past chats". Check at 1440, 1024 and 390.
3. Request set: `node scripts/ox1-copilot-evals.mjs --cases mesh4 --chatbot <MT bot>` then the spec scores the recording (keep recordings out of the repo).

## Results so far (17 Dec, router off)

- Browser on the compiled build: the AI and cost block and the cost card render at 1440, 1024 and 390, no console errors, no sideways scroll; Undo with nothing changed says "Already the same as what's published."
- Request set: 26 of 42 pass. The 16 misses are mostly the part on the Knowledge screen ("this" read as the whole bot) and a few turns with no tool call. "This" = the open part was my default, approved with the rest on 17 Dec; 47afd9e87a tells the model the open part. Re-record after the merge.
- Found: while the setup interview is unfinished, the Copilot steers cost and model questions back to setup (interview mode). Not changed here; a note for the interview's owner.
- Per-part cost: RO1 H (`b2930d0a68`) adds `model_calls.part`. Calls before it have no part, so the first month's split adds up to less than the total. The total comes from the ledger and stays right; only the split is partial until a full month has passed.

## Router-on cases still to run

- A model test and compare on past chats (cost shown first; under $0.05 runs, to $1 asks).
- A model change through the Copilot, then roll back.
- Cost by part with `model_calls.part` filled by live replies.
- MESH3's four checks (RO1 notes).
- Crisis suite and RX1 risk set 3 of 3 in every language with the router on.
