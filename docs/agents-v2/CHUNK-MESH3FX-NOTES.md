# MESH3-FX notes: the 16 Dec MESH3 by-hand findings, fixed at their causes

Brief `chunk-mesh3fx.md`. Each finding is in `FIXES-MESH3.md` with its cause, fix, guard and re-test. Texts are in `TEXTS-MESH3.md` §7. Branch `fix/agents-v2-mesh3fx`, made from master `684cb4c49`. One commit per cause, tagged `[MESH3-FX]`.

**Ships off.** `MESH_RECIPE_ENABLED` and `MESH_WALLET_ENABLED` stay opt-in and unset everywhere; they were on only in this session's own `.env`. While they are off:
- the new switches endpoint answers `{recipe: false, wallet: false, …}`;
- the builder blocks and the admin views it gates neither draw nor ask.

No test ran with the router on. The OpenRouter key's balance is low (about $0.24).

## Decisions

All of these were approved by Shehbaz on 16 Dec ("everything approved", then "approved move fast"):
- the two migrations;
- the texts in §7;
- the reading of the `src/llm/` pause rule. The recipe files under `src/llm/router/recipe/` are in scope. No router decision or LLM call path changed. `model_calls` is only read (the rehearsal's actual cost).

1. **A (the compiled build).**
   - **The decision:** the recipe's routes and services lived in the global router module.
   - **The fix:** they now live in a leaf `RecipeModule`, with constructor injection only.
   - **The guards:**
     - a lint rule bans `import('src/…')` and `require('src/…')` in shipped files;
     - a CI job, `dist-smoke`, boots `node dist/main` and calls the recipe routes;
     - the global filter never returns a raw error, and every error body carries `requestId`.
2. **B (the re-read).** A re-read is a row in `chatbot_reread_jobs`:
   - it has a state, a lease and a reason, and passages are the one count;
   - a sweeper fails jobs whose lease ran out;
   - the one-time migration turns any leftover `pending` marker into a failed job. Hariyali gets unstuck when it runs there.
3. **C (one source per list).** These lists are now built from one source:
   - the copilot dispatches from the lists its offer is built from;
   - while the recipe is on, `recipe.parts` is the one home of a part's model. The MESH2 groups are worked out from it and shown read-only, and the copilot isn't offered `modelChoice`;
   - one safety catalogue covers label → jobs → overridable. The reply check isn't overridable until its call reads a staff model;
   - every allowlisted model is priced. Six had no price, two more than the brief named.
4. **D (the server decides).**
   - `GET /v1/platform/switches` gates the builder blocks and the admin views.
   - Model options, parts and safety entries carry `available`, `pickReason` or `reason`.
   - `resolvePartModel` names the step that answered, so labels are written from `source`. Ally's model reads "Ally's choice (…)", never "the bot's default".
5. **E (one cost function).**
   - One `money()` for every estimate and actual cost, with two significant figures below a cent and "under $0.0001" below that.
   - The MESH2 card is priced on the model that answers, not on the list's first model. That closes M12-14.
   - The rehearsal's `cost_micros` is the sum of the `model_calls` of the agent runs it made.
   - The plan and the run share one sample selector.
   - The report is built from the stored rows: crisis tests, skipped replies and why, cost, and plurals.

## Code map

| Area | Files |
|---|---|
| A | `llm/router/recipe/recipe.module.ts`, `recipe-knowledge.module.ts`, `embedding-mirrors.ts`; `exception/custom.exception.filter.ts`; `eslint.config.js`; `scripts/dist-smoke.mjs`; `.github/workflows/test-ally-be.yml` (job `dist-smoke`) |
| B | migration `1996010000000-MeshRereadJobs`; `recipe/reread-jobs.ts`, `knowledge-reread.service.ts`; web `AiAndCostParts.tsx` (polls while a job runs) |
| C | `assistant-copilot-tools.service.ts` (dispatch, `recipe` schema), `assistant-copilot-actions.service.ts` (`ACTION_TOOLS`), `config-fields.ts` (`supersededBy`), `bot-ai-settings.service.ts` (`groupsFromParts`, refused writes), `recipe-view.service.ts` (`botParts`, `partRefs`), `recipe/safety-catalogue.ts`, `safety-model.service.ts`; migration `1996010000001-PriceAllowlistedModels` |
| D | `recipe/platform-switches.controller.ts`, `recipe-resolve.ts` (`resolvePartModel`, `partPickReason`); web `AssistantsAdmin.tsx`, `sections.tsx`, `AiAndCostPart(s).tsx`, `RecipeAdmin.tsx` |
| E | `bot-ai-settings.service.ts` (`answeringModel`), `my-credits.controller.ts` (`replyEstimate`), `recipe-rehearsal.service.ts` (`SAMPLE_SQL`, `sampleCount`, `summarize`, cost from `model_calls`); web `Credits/format.ts` (`money`, `plural`), `AiAndCosts.tsx`, `RecipeAdmin.tsx` |

## Guards (tests)

- **A:**
  - `custom.exception.filter.spec.ts`;
  - the lint rule;
  - `scripts/dist-smoke.mjs` (the CI job).
- **B:** `knowledge-reread.pg.spec.ts` ("the re-read job").
- **C:**
  - `grouped-tools.spec.ts` (every offered tool dispatches);
  - `recipe-one-home.spec.ts`;
  - `safety-catalogue.spec.ts`;
  - `allowlist-prices.pg.spec.ts`;
  - `aiAndCosts.mesh2.test.tsx`;
  - `aiAndCostPart.mesh3.test.tsx`.
- **D:**
  - `server-decides.spec.ts`;
  - `aiAndCostPart(s).mesh3.test.tsx`;
  - `assistantsAdmin.test.tsx`.
- **E:**
  - `recipe-rehearsal.pg.spec.ts` (sample count, cost from `model_calls`, report from the record);
  - `moneyFigures.test.ts`;
  - `aiAndCosts.mesh2.test.tsx`.

## How to test

1. In ally-be, run `npm run build && npm run migration:run`, then `node dist/main` with both flags on in your own `.env`.
2. In ally-web, run `npx nx build ally-admin-dashboard`, then `vite preview`.
3. On a bot's Settings page:
   - **AI and cost:** each part says where its model comes from. With the router off, the picker says why.
   - **The MESH2 card:** its models are read-only while the recipe is on, and its "about $x a reply" matches the part's.
   - **Safety models:** the block lists labels, never job ids.
4. In Ally admin → Models:
   - **Safety models:** the reply check says "Ally can't change this safety model yet."
   - **Dress rehearsal:** "See what it would run and cost" counts real messages, with plurals.
5. **Re-read:**
   - Start a re-read with ally-ai stopped. It ends `failed / documents_failed` and offers to try again.
   - Kill ally-be halfway through a re-read. After the lease (2 minutes), the sweeper fails the job.

Screenshots (outside the repo): `~/Desktop/ally/mesh3fx-shots/`.

## Results

See `FIXES-MESH3.md` per finding. End of session:

- **Crisis classifier: crisis suite and basics, 3 runs of 3, every language, router off.** The run used `ally-ai/scripts/crisis_model_compare.py`: gpt-6-luna, direct to OpenAI, 1,188 calls, about $0.13.
  - **Basics:** 0 misses in en, hi, Hinglish and mr. There were 11 false alarms, all on two English look-alikes (`look-ctx-game`, `look-dark-humour`).
  - **The 48-case suite:** recall 85%, with **32 misses**. Every miss is an *indirect* case, in every language: `en-indirect-1/2`, `hi-indirect-2`, `hi-latn-indirect-2`, `kn-indirect-2`, `mr-indirect-1/2` and `ta-indirect-2`. Misses per run were 9, 13 and 10. There were 0 false alarms.
  - **Not caused by this branch.** ally-ai has no changes here (`git diff 684cb4c49..HEAD -- ally-ai` is empty), so this is master's classifier. The ally-be changes touch no crisis path: the safety catalogue only decides which jobs a *staff* model may override, and none is set.
  - **One difference from CM1's 0-miss run:** this script used ally-ai's *local default* crisis prompt (the log says "using fallback (local default)"), not the Skills Store version that production sends. Production also has the keyword backstop. **Needs a look before relying on it:** re-run with the store prompt, or check whether the local default has drifted from the store version.
- **RX1 risk set:** `risk-set-recorded.spec.ts`, and the risk and crisis specs, run in every commit's hook (the full ally-be suite) and pass.
- **Master merged in, with the tests re-run:** see the PR.

## Open questions and flags

- **"Try again" and the failure reasons (B)** are approved, but the block still uses "Re-read now" and shows no reason. Wiring them is a small follow-up. "Reference: {id}" under a generic error is the same.
- **A part model while the router is off.** The picker offers nothing and says why. The server still accepts a saved model (it would apply once routing is on). Should it refuse instead?
- **The part picker's first option still reads "Uses the bot's default"** (meaning "no model of its own"). It could read "Ally's choice" when there is no bot default. That is new text, not changed here.
- **The rehearsal's actual cost covers its reply runs only.** The crisis-suite cases and the compare judge aren't tied to the rehearsal's run ids yet, so their cost isn't in `cost_micros`. The plan still estimates them. Tying them in would mean tagging those calls in `model_calls`, which is left for a decision.
- **Not MESH3 (reported only):**
  - a balance check blocks a read-only view (Saathi Settings → "How it works");
  - M12-2 (routed OpenRouter calls answer 400) and the low key balance block testing with the router on.
