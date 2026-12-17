# Chunk MESH4 — Model and cost tools in the Copilot (updated 17 Dec 2026)

> Part 4 of 5 of the model mesh (`MODEL-MESH-PLAN.md`). PRD piece 5 ("copilot upgrade").
> Brief for Claude Code. Read `CONTEXT.md`, `MODEL-MESH-PLAN.md`, then `CHUNK-OX1-NOTES.md` (today's per-bot Copilot), `CHUNK-FX15-NOTES.md` (the parts layout and its slot contract, the Copilot's flow rules), `CHUNK-MESH2-NOTES.md` (wallet, caps, usage report), `CHUNK-MESH3-NOTES.md` and `CHUNK-MESH3FX-NOTES.md` with `FIXES-MESH3.md` (recipe parts, the tool registry, the safety catalogue, the cost function, rehearsal runs), then this file.
> **Updated 17 Dec:** MESH3, FX15 and MESH3-FX are merged. This replaces the 14 Dec version, which put MESH4 inside the manager (AF1-2). AF1 isn't built, so ignore any reference to `CHUNK-AF1-NOTES.md`. **Where this file and older notes differ, this file wins.**
> **Where:** own worktree from up-to-date master, branch `feat/agents-v2-mesh4`, own database and ports, off Docker. Tag commits `[MESH4]`. Behind its own switch, `MESH_COPILOT_MODELS_ENABLED`, off by default.

## 0. What MESH4 builds on (use these; don't build a second one)

| Already on master | MESH4 uses it for |
|---|---|
| **The Copilot's tool registry** (MESH3-FX C1): each tool defined once with its handler; the list offered to the model is built from it | Every MESH4 tool is added there. If the registry has no **level**, **change sentence** or **undo** field yet, add them to the registry itself (the manager, AF1, takes the same registry over later) |
| **`recipe.parts.*` is the truth** for a part's model (MESH3-FX C2); the tool schema takes a part id from an enum built from the bot's own recipe | "Change a model or limit" and "Roll back" edit the recipe's working copy only |
| **One cost function** (MESH3-FX E1) for cost per reply of a part, a bot or a re-read | Every number in every MESH4 card. No new arithmetic anywhere |
| **Rehearsal runs** (MESH3 + MESH3-FX E2–E3): one sample selector, a run id on every model call, cost = sum of `model_calls` for the run | "Test on past chats" and "Compare two models" are rehearsal-style runs: same selector, same run id tagging, same masking, nothing sent |
| **Safety catalogue** (MESH3-FX C3) | Tools refuse any change to a safety entry; the Copilot can only explain the guarded path |
| **Model options with `available` and `reason`** (MESH3-FX D2) | "See model options" shows the server's reason; the model never invents why something is unavailable |
| **The parts layout** (FX15 F8): part list left, open part right, Copilot docked to the open part; the `ai-and-cost` slot | Cards appear in the Copilot thread; the `ai-and-cost` slot and the cards read the same numbers |
| **Usage report** (MESH2) | "See cost by bot and job" |

## 1. The outcome

A builder can ask the Copilot about cost and quality in plain words, and act on the answer safely:

| They say | What happens |
|---|---|
| "Sahara kitna kharcha kar raha hai?" | A cost card: this month, by part and job, the biggest cost, from the usage report, dated |
| "Can it be cheaper without getting worse?" | Two or three options for the open part (or the whole bot if asked), each with cost per reply and the test-bench score for that job, dated, then "Try it on past chats" |
| "Try the cheaper one on last week's chats" | The test's cost first; then a side-by-side of old and new replies on a masked sample, with a plain verdict counted in code |
| "OK, use it" | A change card on the working copy, with cost before and after; live only on Publish |
| "Go back to how it was" | Restores the last published recipe as a draft, ready to Publish |

## 2. Tools to add

| Tool | Level | What it does |
|---|---|---|
| See model options for a part | Look | Models allowed for this bot and part's jobs, price per reply and bench score, dated, with `available` / `reason` |
| See cost by part and job | Look | From MESH2's usage report |
| Preview cost of a change | Look | Cost per reply and per month, before and after, from the one cost function |
| Test a change on past chats | Look (cost shown and confirmed first if over a set amount) | Replays a masked sample on the working copy; no sends, no writes to lists or the outbox |
| Compare two models head to head | Look (cost first) | Same sample on both; quality judged by the reply check and the test grader, counted in code |
| Change a model or limit | Change a draft | Change card on the working copy, with the before/after test offered |
| Roll back | Change a draft | Last published recipe back as a draft |
| Set a budget or cap | Reaches money | MESH2's caps; its own clear confirm, never batched with another change |

## 3. Where the tools show up

- The Copilot **knows which part is open** and scopes these tools to it first: on Knowledge, "can this be cheaper?" means the knowledge part's models. The builder can widen to the whole bot.
- **Cost before a change:** every change card shows cost per reply and per month, before and after, dated.
- **Test on past chats** and **Compare** appear as cards in the thread: the cost of the test first, then the side-by-side and the verdict. A bot with no past user messages gets a plain "no past chats to test on yet" and an offer to use the bench sets instead, never a fake count.
- **Roll back**: in the open part's header ("Undo to last published") and as a Copilot action.
- FX15 F8's Copilot rules hold: one next step per turn, newest at the bottom, one input box, no raw errors, no ids or job names.

## 4. The router and M12-2

Routed OpenRouter calls still fail with 400 (M12-2), and the key is nearly empty. So:
- Build and test everything on the **direct path** with the router off. Models that need the router show as unavailable with the server's reason.
- Write the tests so they also run with the router on; mark the router-on cases "not run" in the notes until M12-2 is fixed.
- Don't touch `ally-be/src/llm/`, the router or `model_calls` without asking Shehbaz (another session's area).

## 5. Stops (ask Shehbaz, carry on with the next item while waiting)

1. **The tool list:** each tool's level, change sentence and undo, and the test-cost threshold that needs a confirm.
2. **Every new builder text** in `TEXTS-MESH4.md`, in English, Hindi and Hinglish.
3. **Who pays for test runs and Copilot turns** (plan decision #5). Until he answers, test runs are charged to the bot's account like any other call, with the cost shown first.
4. Any migration.
5. The request-set results before the PR.

## 6. Never relaxed

- Every tool registered once, in the registry, with its plain name, level, change sentence, undo and its AI task registry row.
- A model change is a "change a draft" action: change card, before/after test offered, live only on Publish.
- The Copilot **never proposes a weaker safety model**, for cost or any other reason. It can explain the guarded path if the builder asks.
- Tests on past chats never send a message, write to a list or show unmasked data.
- Prices and scores come from the call log, the cost function and the test bench, with their date. The model never states a number itself.
- Crisis replies go out at every limit; crisis suite and RX1 risk set 3 of 3, every language, before the PR.

## 7. Tests

- Each tool's level holds (a test per tool); a budget change needs its own confirm.
- Every tool offered dispatches (the registry test from MESH3-FX covers the new tools).
- The Copilot never suggests a weaker safety model across all cost-saving request cases (0 of N).
- Test runs send nothing and write nothing (checked against the outbox and the lists).
- Every number in a cost or score card equals the cost function, the call log or the bench.
- Request-set cases for these tools pass in English, Hindi and Hinglish, scoped to the open part.
- The dist smoke job stays green, with one MESH4 call added (a cost preview).
- Browser check at 1440, 1024 and 390 inside the parts layout.

## 8. Done when

- [ ] Tool list, texts and request-set results approved
- [ ] Tools in the registry, working on recipe parts, behind `MESH_COPILOT_MODELS_ENABLED`
- [ ] `CHUNK-MESH4-NOTES.md` (with the router-on cases still to run), `TEXTS-MESH4.md`, the Progress row; PR opened with `gh`, CI green. **Never merge.**
