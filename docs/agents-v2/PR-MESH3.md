# MESH3: a model per part, guarded safety models, the dress rehearsal and 3-large knowledge reading

Brief `chunk-mesh3.md`. Step 0 `MESH3-STEP0.md` (approved 16 Dec). Texts `TEXTS-MESH3.md` (**approved 16 Dec**). Dress rehearsal `MESH3-REHEARSAL-REPORT.md` (**waiting on Stop 2**). Notes `CHUNK-MESH3-NOTES.md`.

**Ships off.** `MESH_RECIPE_ENABLED` is opt-in and unset everywhere. While it is off:
- nothing reads `chatbots.recipe`;
- every new route is 404;
- the new blocks draw nothing;
- the copilot is unchanged;
- the route ticket carries nothing new.

It was built and tested with the router off and on, using a fake key in tests. No real key was used anywhere.

## What it does

- **The recipe** (`chatbots.recipe`, jsonb, default `{}`): one map keyed by part. A new part gets settings by adding a key, never by a migration.
  - `{}` resolves exactly as today, and rollback is `{}`.
  - The order is: the part's own model, then the bot's model (MESH2), then Ally's.
- **A model per part,** on Settings → AI and cost, for the creator only. For each part (knowledge, each list, the session, memory, languages; tone has no model), the creator sets:
  - its model;
  - when it writes the reply: always, only hard questions, or only when asked about that part;
  - its steps.

  The bot's reply time limit is set there too. Each part shows about what a reply costs when that part leads.
  - ally-ai picks the leading part from the run's state, in code. The model never picks its own model.
  - Changes are staged and wait for Apply.
- **Safety models are locked** for builders.
  - Ally staff change one in Models & routing → Safety models. Every change counts as weaker: it needs a typed phrase, and the crisis suite must pass in every language the bot speaks before it can be applied.
  - Ally's key, Ally pays.
  - A language with no crisis cases can't pass.
- **The dress rehearsal** (Models & routing → Dress rehearsal) converts each bot on a copy, then compares:
  - the settings, by fingerprint: must be identical;
  - the crisis suite on both sides: must be identical, and a differing language is re-run once;
  - a masked sample of past messages, judged and reported but never blocking. The 10 biggest differences come first.

  It shows the cost before it runs. A bot that doesn't match is held back with its reason, and so is a bot in a language without crisis tests.
  - Nothing is sent and nothing is written to lists. Message text is never stored.
  - Rollback: per bot, by the switch, or by the migration's `down`.
- **Reading knowledge with OpenAI 3-large,** in its own Weaviate collection; 3-small is never touched.
  - The creator sees the one-time cost, its progress, and whether it stopped.
  - A run reads 3-large only when every document is there; otherwise it reads 3-small and fills the gap in the background.
  - Deletes, state and audience changes are mirrored, and a failed mirror drops that document from what reads 3-large.
- **The copilot** proposes the setting on a card (`set_ai_and_costs`), for the bot's creator only, never a safety model; History says each part's change in the approved words. Discard and Undo pass the same creator check.
- **Colour-literal baseline:** two helpline statistics files from master (`b832af1b8`) re-baselined (`LearnerTable.tsx` 0→7, `renderers.tsx` 58→60); master failed the same check.
- **Long turns** (decision 4) needed no new code: WhatsApp already shows the typing indicator, and the chat page, bubble and Try it already show "Still working on it…" after 12 s.

## Safety (never relaxed)

- Builders can never set a safety model: it is refused on save (`safety_locked`), dropped on merge, and never shown as changeable.
- A staff safety model is applied only after a passing crisis suite in every language, with the check's id kept in the recipe. The crisis check stays on Ally's key.
- The rehearsal never converts a bot whose crisis results differ, or whose language has no crisis tests.

## Migrations

- ally-be `1995980000000-MeshRecipe`: `chatbots.recipe`, `chatbot_recipe_safety_checks`, `chatbot_recipe_rehearsals`. Additive.
- ally-be `1995980000001-MeshEmbeddingLarge`: the billing model and price for `openai/text-embedding-3-large`.
- ally-ai `012`: the `KnowledgeChunkLarge` collection. It can be re-run, and `down` drops it.
- All of them were run on an empty Postgres 16, from the first migration to the last (961), and MESH3's two were reverted and re-applied.

## For review

- **Three bugs found by the real-Postgres check,** all fixed in `ca9de0233`. The unit tests had passed with all three:
  - a timestamp column was named wrong (`created_at`, but the table stores `"createdAt"`);
  - the guarded writes read `rows.length` from TypeORM's `[rows, count]`;
  - Ally's model was priced as unknown.
- **F8 isn't merged.** The per-part blocks are the `AiAndCostPart` component on F8's slot contract, listed in one group until F8 mounts them per part.
- **RL1 field names** are in the notes, for RL1 to confirm.
- **3-large's similarity threshold isn't calibrated.** It needs calibrating before 3-large is offered on a live bot.
- **The output screen's safety model is deferred.** It runs in ally-be, outside the route ticket.
- **One hook skip, on the first commit** (`SKIP=pytest-ally-ai`, timing tests under load). Every later commit ran the full ally-ai suite.

## Tests

- ally-be:
  - jest across the touched areas: 8,561 passing;
  - the full suite in each commit's hook;
  - real Postgres: 17 tests;
  - tsc and eslint clean.
- ally-ai: 1,582 tests in the touched areas, and 4,035 in the hook. flake8, black and isort are clean.
- ally-web: admin tsc clean; 2,055 tests in the touched areas, and the full suite in the hook. Lint and prettier are clean.
- concepts lint: OK.

## Not run

- The real dress rehearsal (Stop 2: where, and with which bots).
- The bench, with a real key.
- 3-large on a real Weaviate.

Manual: none — ships off behind `MESH_RECIPE_ENABLED` (unset everywhere), so no one sees a change yet. The manual service returned 404 when I tried to file the proposal below; it will be filed before the switch goes on.

> Proposed manual change: Settings → AI and cost now lists each part of a good bot (knowledge, each list, the session, memory, languages) with its model, when that model writes the reply, the steps it may take and about what a reply costs. Only the person who made the bot can change these, and changes wait for Apply. Safety models are shown locked: only Ally staff change them, in Models & routing → Safety models, after typing a confirmation and passing the crisis tests in every language the bot speaks. "How it reads your knowledge" offers a one-time re-read with a larger model, with its cost. Models & routing also gains Dress rehearsal. All of this appears only once Ally turns MESH3 on.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
