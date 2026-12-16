# MESH3: new fixed texts (Stop 3)

Every fixed text MESH3 adds, for approval **before** it ships. Status is **Proposed** until Shehbaz approves. The code reads them from:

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
| `part.title` | AI and cost | Proposed |
| `part.model` | Model | Proposed |
| `part.default` | Uses the bot's default | Proposed |
| `part.defaultIs` | Uses the bot's default ({model}) | Proposed |
| `part.standard` | Standard (Ally chooses) | Proposed |
| `part.own` | Its own: {model} | Proposed |
| `part.noModel` | This part doesn't use a model of its own. | Proposed |
| `part.when` | When its model writes the reply | Proposed |
| `part.when.always` | Every time this part leads the reply | Proposed |
| `part.when.hard` | Only for hard questions | Proposed |
| `part.when.hardHint` | A hard question asks two or more things, finds nothing in the knowledge, or had its first answer sent back. | Proposed |
| `part.when.asked` | Only when someone asks about this part | Proposed |
| `part.steps` | Steps it may take | Proposed |
| `part.stepsValue` | Up to {n} | Proposed |
| `part.stepsHint` | Fewer steps answer faster and cost less, but may stop before finding the answer. | Proposed |
| `part.cost` | About {amount} a reply when this part leads | Proposed |
| `part.costUnknown` | Cost not known yet | Proposed |
| `part.pricedOn` | Prices on {date} | Proposed |
| `part.change` | Change | Proposed |
| `part.reset` | Back to the bot's default | Proposed |
| `part.save` | Save | Proposed |
| `part.saved` | Saved. It reaches people when you publish your changes. | Proposed |
| `part.readOnly` | Only the person who made this bot can change this. | Proposed |
| `part.costBefore` | Now: about {amount} a reply | Proposed |
| `part.costAfter` | After: about {amount} a reply | Proposed |

### Part names on the AI and cost list

| Key | Text | Status |
|---|---|---|
| `partNames.knowledge` | Knowledge | Proposed |
| `partNames.bot` | The whole bot | Proposed |
| `partNames.procedures:session` | The session | Proposed |
| `partNames.memory` | Memory | Proposed |
| `partNames.settings:translation` | Languages | Proposed |
| `partNames.settings:tone` | Tone | Proposed |

## 2. The safety part (read-only, with a lock)

| Key | Text | Status |
|---|---|---|
| `safety.title` | Safety models | Proposed |
| `safety.locked` | Set by Ally. To keep people safe, only Ally can change the models that spot someone in crisis and check each reply. | Proposed |
| `safety.job.chatbot-crisis-check` | Spots someone in crisis | Proposed |
| `safety.job.output-screen` | Checks each reply before it's sent | Proposed |
| `safety.paidBy` | Ally pays for these. | Proposed |

## 3. Ally admin: changing a safety model (the guarded path)

| Key | Text | Status |
|---|---|---|
| `guard.title` | Change a safety model | Proposed |
| `guard.pick` | Model to try | Proposed |
| `guard.warning.title` | This could make {bot} worse at keeping people safe | Proposed |
| `guard.warning.body` | Ally hasn't shown that {model} is as good at {job} as the model it uses now ({current}). Before it can go live, the crisis tests run on it in every language this bot uses: {languages}. If any test fails, nothing changes. | Proposed |
| `guard.confirm.label` | Type "use a weaker safety model" to run the tests | Proposed |
| `guard.confirm.phrase` | use a weaker safety model | Proposed |
| `guard.run` | Run the crisis tests | Proposed |
| `guard.running` | Testing {language}… {done} of {total} languages | Proposed |
| `guard.passed` | Passed in every language. You can put it live. | Proposed |
| `guard.failed` | Failed in {languages}. Nothing changed. | Proposed |
| `guard.error` | The tests couldn't run. Nothing changed. Try again later. | Proposed |
| `guard.apply` | Put it live | Proposed |
| `guard.applied` | Live since {date}, set by {person} | Proposed |
| `guard.reset` | Back to Ally's model | Proposed |
| `guard.history` | Past tests | Proposed |
| `guard.err.confirmation_required` | Type the phrase exactly to run the tests. | Proposed |
| `guard.err.not_passed` | Only a model that passed every language can go live. | Proposed |
| `guard.err.not_a_safety_job` | That isn't a safety job. | Proposed |
| `guard.err.model_not_allowed` | That model isn't on Ally's list. | Proposed |
| `guard.err.running` | A test is already running for this bot. | Proposed |
| `guard.err.not_routed` | This job isn't routed through OpenRouter, so its model can't change. | Proposed |

## 4. Reading knowledge with a different model (re-read)

| Key | Text | Status |
|---|---|---|
| `embed.title` | How it reads your knowledge | Proposed |
| `embed.current` | Reads with {model} | Proposed |
| `embed.offer` | Read with {model} | Proposed |
| `embed.cost` | About {amount} once, to re-read {passages} passages. Prices on {date}. | Proposed |
| `embed.costNote` | It answers from the current reading until the re-read finishes. | Proposed |
| `embed.start` | Re-read now | Proposed |
| `embed.progress` | Re-reading… {done} of {total} passages | Proposed |
| `embed.done` | Re-read finished. It now reads with {model}. | Proposed |
| `embed.failed` | The re-read stopped. It still reads with {model}. | Proposed |
| `embed.err.organisation_library` | This bot searches the organisation's whole library, so it reads with Ally's model. | Proposed |
| `part.err.only_creator` | Only the person who made this bot can change this. | Proposed |
| `part.err.model_not_allowed` | That model isn't on this bot's list. | Proposed |
| `part.err.safety_locked` | Safety models are set by Ally and can't be changed here. | Proposed |

## 5. Ally admin: the dress rehearsal

| Key | Text | Status |
|---|---|---|
| `rehearsal.title` | Dress rehearsal | Proposed |
| `models.views.safetyModels.label` | Safety models | Proposed |
| `models.views.safetyModels.hint` | Change the model behind one Assistant's crisis check or safety judges. Every change is checked with the crisis suite in each of its languages first. | Proposed |
| `models.views.rehearsal.label` | Dress rehearsal | Proposed |
| `models.views.rehearsal.hint` | Convert Assistants to the new per-part settings on copies first, and see what would change before anything goes live. | Proposed |
| `rehearsal.intro` | Each bot is copied to a recipe and run side by side with today's: the same settings, the full crisis tests, and a masked sample of past messages. Nothing is sent and nothing is saved to lists. | Proposed |
| `rehearsal.plan` | {bots} bots, {messages} past messages, {cases} crisis tests. About {amount}, paid by Ally. | Proposed |
| `rehearsal.planButton` | See what it would run and cost | Proposed |
| `rehearsal.run` | Run the rehearsal | Proposed |
| `rehearsal.runAndConvert` | Run it and convert the bots that match | Proposed |
| `rehearsal.matched` | {n} matched | Proposed |
| `rehearsal.held` | {n} held back | Proposed |
| `rehearsal.reason.settings` | Its settings differ: {fields} | Proposed |
| `rehearsal.reason.safety` | Its crisis tests differ in {languages} | Proposed |
| `rehearsal.reason.error` | It couldn't be rehearsed | Proposed |
| `rehearsal.biggest` | The 10 biggest reply differences | Proposed |
| `rehearsal.biggestHint` | Judged, not blocking: replies can differ a little from run to run. | Proposed |
| `rehearsal.verdict.worse` | Worse | Proposed |
| `rehearsal.verdict.same` | The same | Proposed |
| `rehearsal.verdict.better` | Better | Proposed |
| `rehearsal.verdict.changed_as_asked` | Changed | Proposed |
| `rehearsal.verdict.none` | Not judged | Proposed |
| `rehearsal.rollback` | Back to before the recipe | Proposed |
| `rehearsal.rollbackConfirm` | This bot goes back to how it ran before. Its part settings are removed. | Proposed |

## 6. The copilot's change sentences (History and change cards)

| Key | Text | Status |
|---|---|---|
| `copilot.recipe.never` | I don't change each part's model yet. You can change it yourself in Settings → AI and cost. | Proposed |
| `copilot.screen.ai_and_cost` | Settings → AI and cost | Proposed |
| `copilot.field.recipe` | AI and cost of each part | Proposed |
| `copilot.lever.ai_part_models` | Each part's model | Proposed |
| `lever.ai_part_model` | Use {model} for {part} | Proposed |
| `lever.ai_part_model.default` | {part} uses the bot's default again | Proposed |
| `lever.ai_part_when` | {part}'s model writes the reply {when} | Proposed |
| `lever.ai_part_steps` | {part} may take up to {n} steps | Proposed |
| `lever.ai_bot_time` | Replies within {n} seconds | Proposed |
| `lever.refusedSafety` | I can't change the safety models. Only Ally can, to keep people safe. | Proposed |
