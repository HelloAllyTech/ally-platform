# MESH3: fixed texts (Stop 3, approved)

Every fixed text MESH3 adds. **Approved 16 Dec 2026 by Shehbaz** (all rows). The code reads them from:

- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/copy/mesh3.ts` (`MESH3`): the builder's AI and cost block, and Ally admin's Safety models, Re-read and Rehearsal views.
- The server's refusals live in the `ally-be/src/llm/router/recipe/` services that raise them, and the copilot's texts in `ally-be/src/assistant-copilot/config/config-fields.ts`.

English only (admin dashboard). **Nothing here is sent to people chatting with a bot.** Words in `{braces}` are filled in.

## Notes

1. **"Working on it…" (decision 4) needs no new text.** The chat page, the bubble (the same page in a panel) and Try it already show the approved "Still working on it…" (`steps.doing.slow`, English and Hindi) after 12 s with no new step. WhatsApp already sends Meta's typing indicator (`typing_indicator`), and nothing more. The crisis reply is never held back for it: the crisis check runs beside the run, and its reply replaces the line.
2. Money is always "about", with the date of the price ("prices on {date}"), as MESH2's AI and costs card does.
3. The safety warning (§3) is the one decision 1 asked for. Its typed phrase is fixed in English: the server compares it word for word.

## 1. The AI and cost block (one per part on the edit screen)

| Key | Text | Status |
|---|---|---|
| `part.title` | AI and cost | Approved |
| `part.model` | Model | Approved |
| `part.default` | Uses the bot's default | Approved |
| `part.defaultIs` | Uses the bot's default ({model}) | Approved |
| `part.standard` | Standard (Ally chooses) | Approved |
| `part.own` | Its own: {model} | Approved |
| `part.noModel` | This part doesn't use a model of its own. | Approved |
| `part.when` | When its model writes the reply | Approved |
| `part.when.always` | Every time this part leads the reply | Approved |
| `part.when.hard` | Only for hard questions | Approved |
| `part.when.hardHint` | A hard question asks two or more things, finds nothing in the knowledge, or had its first answer sent back. | Approved |
| `part.when.asked` | Only when someone asks about this part | Approved |
| `part.steps` | Steps it may take | Approved |
| `part.stepsValue` | Up to {n} | Approved |
| `part.stepsHint` | Fewer steps answer faster and cost less, but may stop before finding the answer. | Approved |
| `part.cost` | About {amount} a reply when this part leads | Approved |
| `part.costUnknown` | Cost not known yet | Approved |
| `part.pricedOn` | Prices on {date} | Approved |
| `part.change` | Change | Approved |
| `part.reset` | Back to the bot's default | Approved |
| `part.save` | Save | Approved |
| `part.saved` | Saved. It reaches people when you publish your changes. | Approved |
| `part.readOnly` | Only the person who made this bot can change this. | Approved |
| `part.costBefore` | Now: about {amount} a reply | Approved |
| `part.costAfter` | After: about {amount} a reply | Approved |

### Part names on the AI and cost list

| Key | Text | Status |
|---|---|---|
| `partNames.knowledge` | Knowledge | Approved |
| `partNames.bot` | The whole bot | Approved |
| `partNames.procedures:session` | The session | Approved |
| `partNames.memory` | Memory | Approved |
| `partNames.settings:translation` | Languages | Approved |
| `partNames.settings:tone` | Tone | Approved |

## 2. The safety part (read-only, with a lock)

| Key | Text | Status |
|---|---|---|
| `safety.title` | Safety models | Approved |
| `safety.locked` | Set by Ally. To keep people safe, only Ally can change the models that spot someone in crisis and check each reply. | Approved |
| `safety.job.chatbot-crisis-check` | Spots someone in crisis | Approved |
| `safety.job.output-screen` | Checks each reply before it's sent | Approved |
| `safety.paidBy` | Ally pays for these. | Approved |

## 3. Ally admin: changing a safety model (the guarded path)

| Key | Text | Status |
|---|---|---|
| `guard.title` | Change a safety model | Approved |
| `guard.pick` | Model to try | Approved |
| `guard.warning.title` | This could make {bot} worse at keeping people safe | Approved |
| `guard.warning.body` | Ally hasn't shown that {model} is as good at {job} as the model it uses now ({current}). Before it can go live, the crisis tests run on it in every language this bot uses: {languages}. If any test fails, nothing changes. | Approved |
| `guard.confirm.label` | Type "use a weaker safety model" to run the tests | Approved |
| `guard.confirm.phrase` | use a weaker safety model | Approved |
| `guard.run` | Run the crisis tests | Approved |
| `guard.running` | Testing {language}… {done} of {total} languages | Approved |
| `guard.passed` | Passed in every language. You can put it live. | Approved |
| `guard.failed` | Failed in {languages}. Nothing changed. | Approved |
| `guard.error` | The tests couldn't run. Nothing changed. Try again later. | Approved |
| `guard.apply` | Put it live | Approved |
| `guard.applied` | Live since {date}, set by {person} | Approved |
| `guard.reset` | Back to Ally's model | Approved |
| `guard.history` | Past tests | Approved |
| `guard.err.confirmation_required` | Type the phrase exactly to run the tests. | Approved |
| `guard.err.not_passed` | Only a model that passed every language can go live. | Approved |
| `guard.err.not_a_safety_job` | That isn't a safety job. | Approved |
| `guard.err.model_not_allowed` | That model isn't on Ally's list. | Approved |
| `guard.err.running` | A test is already running for this bot. | Approved |
| `guard.err.not_routed` | This job isn't routed through OpenRouter, so its model can't change. | Approved |

## 4. Reading knowledge with a different model (re-read)

| Key | Text | Status |
|---|---|---|
| `embed.title` | How it reads your knowledge | Approved |
| `embed.current` | Reads with {model} | Approved |
| `embed.offer` | Read with {model} | Approved |
| `embed.cost` | About {amount} once, to re-read {passages} passages. Prices on {date}. | Approved |
| `embed.costNote` | It answers from the current reading until the re-read finishes. | Approved |
| `embed.start` | Re-read now | Approved |
| `embed.progress` | Re-reading… {done} of {total} passages | Approved |
| `embed.done` | Re-read finished. It now reads with {model}. | Approved |
| `embed.failed` | The re-read stopped. It still reads with {model}. | Approved |
| `embed.err.organisation_library` | This bot searches the organisation's whole library, so it reads with Ally's model. | Approved |
| `part.err.only_creator` | Only the person who made this bot can change this. | Approved |
| `part.err.model_not_allowed` | That model isn't on this bot's list. | Approved |
| `part.err.safety_locked` | Safety models are set by Ally and can't be changed here. | Approved |

## 5. Ally admin: the dress rehearsal

| Key | Text | Status |
|---|---|---|
| `rehearsal.title` | Dress rehearsal | Approved |
| `models.views.safetyModels.label` | Safety models | Approved |
| `models.views.safetyModels.hint` | Change the model behind one Assistant's crisis check or safety judges. Every change is checked with the crisis suite in each of its languages first. | Approved |
| `models.views.rehearsal.label` | Dress rehearsal | Approved |
| `models.views.rehearsal.hint` | Convert Assistants to the new per-part settings on copies first, and see what would change before anything goes live. | Approved |
| `rehearsal.intro` | Each bot is copied to a recipe and run side by side with today's: the same settings, the full crisis tests, and a masked sample of past messages. Nothing is sent and nothing is saved to lists. | Approved |
| `rehearsal.plan` | {bots} bots, {messages} past messages, {cases} crisis tests. About {amount}, paid by Ally. | Approved |
| `rehearsal.planButton` | See what it would run and cost | Approved |
| `rehearsal.run` | Run the rehearsal | Approved |
| `rehearsal.runAndConvert` | Run it and convert the bots that match | Approved |
| `rehearsal.matched` | {n} matched | Approved |
| `rehearsal.held` | {n} held back | Approved |
| `rehearsal.reason.settings` | Its settings differ: {fields} | Approved |
| `rehearsal.reason.safety` | Its crisis tests differ in {languages} | Approved |
| `rehearsal.reason.error` | It couldn't be rehearsed | Approved |
| `rehearsal.biggest` | The 10 biggest reply differences | Approved |
| `rehearsal.biggestHint` | Judged, not blocking: replies can differ a little from run to run. | Approved |
| `rehearsal.verdict.worse` | Worse | Approved |
| `rehearsal.verdict.same` | The same | Approved |
| `rehearsal.verdict.better` | Better | Approved |
| `rehearsal.verdict.changed_as_asked` | Changed | Approved |
| `rehearsal.verdict.none` | Not judged | Approved |
| `rehearsal.rollback` | Back to before the recipe | Approved |
| `rehearsal.rollbackConfirm` | This bot goes back to how it ran before. Its part settings are removed. | Approved |

## 6. The copilot's change sentences (History and change cards)

| Key | Text | Status |
|---|---|---|
| `copilot.recipe.never` | I don't change each part's model yet. You can change it yourself in Settings → AI and cost. | Retired: the copilot now proposes it on a card |
| `copilot.screen.ai_and_cost` | Settings → AI and cost | Approved |
| `copilot.field.recipe` | AI and cost of each part | Approved |
| `copilot.lever.ai_part_models` | Each part's model | Approved |
| `lever.ai_part_model` | Use {model} for {part} | Approved |
| `lever.ai_part_model.default` | {part} uses the bot's default again | Approved |
| `lever.ai_part_when` | {part}'s model writes the reply {when} | Approved |
| `lever.ai_part_steps` | {part} may take up to {n} steps | Approved |
| `lever.ai_bot_time` | Replies within {n} seconds | Approved |
| `lever.refusedSafety` | I can't change the safety models. Only Ally can, to keep people safe. | Approved |

## 7. MESH3-FX: approved by Shehbaz on 16 Dec ("everything approved"), rows marked Proposed since then wait for the next look

New or changed texts from `chunk-mesh3fx.md`. **None is shown until approved**; the code keeps today's words meanwhile.

| Key | Text | Why | Status |
|---|---|---|---|
| `err.reference` | Reference: {id} | Cause A4. Under any "Something went wrong" message, so a builder can quote it and staff can find the log lines (`requestId`). | Approved |
| `embed.retry` | Try again | Cause B5. The button under a re-read that stopped. Meanwhile the block shows the approved `embed.start` ("Re-read now") there. | Approved |
| `embed.reason.documents_failed` | Some documents couldn't be read. | Cause B5. Under `embed.failed`, when the job's reason is `documents_failed`. Not shown until approved. | Approved |
| `embed.reason.interrupted` | It was interrupted before it finished. | Cause B5. For `lease_expired` (its worker stopped) and `interrupted` (the one-time migration). Not shown until approved. | Approved |
| `embed.reason.error` | Something went wrong on our side. | Cause B5. For `error`. Not shown until approved. | Approved |
| `ai.modelsPerPart` | Each part's model is set in its own AI and cost block. | Cause C2. On the MESH2 AI and costs card, under its read-only models, while the recipe is on. | Approved |
| `safety.entry.rule-check` | Checks answers keep to the safety rules | Cause C3. The catalogue label for the safety judges (`apply-safety-judge`, `safety-rule-judge`), which showed as raw ids. | Approved |
| `guard.notOverridable` | Ally can't change this safety model yet. | Cause C3. Under the reply check's picker in Ally admin (and the server's `not_overridable` refusal). | Approved |
| `pick.reason.router_off` | Models can change once Ally turns on model routing. | Cause D2. Under a part's model picker, and Ally admin's safety picker, while the router is off. | Proposed |
| `pick.reason.not_routed` | This part doesn't go through model routing yet. | Cause D2. When none of the part's jobs is routed (or a safety entry's jobs aren't). | Proposed |
| `pick.reason.unpriced` | No price yet, so it can't be chosen. | Cause D2. A model on the list with no price (none today; the price check keeps it so). | Proposed |
| `part.allyIs` | Ally's choice ({model}) | Cause D3. A part that falls through to Ally's model for its job (Languages said "the bot's default"). | Proposed |
| `cost.under` | under {amount} | Cause E1. Any cost below $0.0001 ("under $0.0001"), instead of "$0.0000". | Proposed |
| `rehearsal.plan` (changed) | {bots}, {messages}, {crisis}. About {amount}, paid by Ally. | Cause E4. Plurals from counts: "1 bot", "0 past messages", "1 crisis test". | Proposed |
| `rehearsal.crisisTests` | Crisis tests: {passed} of {run} passed | Cause E4. On the report. | Proposed |
| `rehearsal.replies` | Replies compared: {compared}. Skipped: {skipped} | Cause E4. On the report, with the reasons after it. | Proposed |
| `rehearsal.cost` | It cost {amount} | Cause E4. The run's actual cost (its model calls); "Cost not known yet" when none is priced. | Proposed |
