# Mesh launch: routing on, job by job

For: whoever turns the mesh on in production (Shehbaz, or an engineer with him).

The mesh sends some AI jobs through OpenRouter instead of straight to OpenAI. It ships dark: every switch below is off until you turn it on.

- Do it **one job at a time**, knowledge answers first.
- **Crisis and safety jobs never go through OpenRouter.**
- Every step can be undone in under a minute.

The screen is **Good Bots admin → Models & routing**. Its views are Live, Model map, Model list, OpenRouter key and Emergency switch. The switch states are on **Good Bots admin → Launch & data → Kill switches**, in the "Here" column.

## 0. Before anything

1. **Deploy the backend, then the dashboards.** Never the dashboards first.
2. **Run `npm run launch:check`** in the backend task (`ally-be`). It only reads.
   - Go on only when it exits 0.
   - Read every `WARN`. The expected ones are the waived `gpt-4o-mini` jobs until Stop 5's model move ships, and any switch you've turned off on purpose.
   - It **fails** if a migration hasn't run, if `whatsapp_bot` has no settings row, if a job uses a model retiring within 30 days with no live waiver, or if any crisis or safety job is set to go through OpenRouter.
3. **Set the key.**
   - Under OpenRouter key: paste the key, then **Save key** and **Test key**.
   - If the screen says it can't store keys, an engineer sets `MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY` first.
4. **Check prices.** Every model you will map must have a price under Pricing & costs → Model prices. A call with no price is recorded at $0, and the monitor flags it as unpriced.
5. **Note the baseline.** Under Live, pick "Last 7 days" and write down each job's Failed, Typical, Slowest 5% and Cost. These are the numbers to compare against.

## 1. Turn the router on, with no job on it

- Set `MODEL_ROUTER_ENABLED=true` in the backend's environment and restart the task.
- The status line should read **"On, but no job is switched on yet."**
- Re-run `npm run launch:check`. It now gives a `WARN` saying "Routing is on", and still exits 0.

Nothing changes for anyone yet.

## 2. Knowledge answers first

Under Model map, in the "Answering a visitor" group, set **`whatsapp-answer`** to Through OpenRouter, with its standard and fallback models. Then **Save**. It takes effect everywhere within a minute.

Watch Live for 24 hours and compare with the baseline. Go on only if:
- **Failed** is no higher than before. A few "Fell back" are fine: they are calls that went direct after OpenRouter failed.
- **Slowest 5%** is within about a second of before.
- **Cost** is where the model's price says it should be.
- **No** row shows the route "Crisis rescue (direct)" more than occasionally.

If any of these is off, turn the job back off (see §6) and look at "Failures by reason" before trying again.

## 3. The rest of "Answering a visitor"

One job at a time, a day each, the same checks as in §2:
1. `whatsapp-agent-step`
2. `whatsapp-translate-query`
3. `exact-answers-match`
4. `session-library-suggest`
5. the helpers: `helper-fact-check`, `helper-translate`, `helper-tone`
6. the practice step's three jobs: `practice-step-character`, `practice-step-hint`, `practice-step-feedback`

## 4. "After the reply", then "Building the assistant"

1. **After the reply:** `chatbot-conversation-summary`, `chatbot-memory-check`, `helper-summarise`.
2. **Building:** the `onboarding-*` jobs, then the `assistant-copilot-*` jobs.
   - A builder waits on these, so watch Slowest 5% most closely here.
   - A Copilot reply that takes long is a worse experience than one that costs more.

## 5. Never

- **Safety** (the "Safety" group, shown as "Always direct"): the crisis check (`whatsapp-crisis-classify`, `-describe`, `-subject`), `output-screen`, `apply-safety-judge` and `safety-rule-judge`.
  - The screen won't let you route them. `launch:check` fails if the setting or `MODEL_ROUTER_JOBS` names one anyway.
  - Their models change only in code, after the crisis suite passes 3 of 3 in every language.
- **Testing** judges (`checkup-judge`, `model-call-judge`, `copilot-eval-judge`): leave them as the code sets them.

## 6. Undo

| How much | How | How fast |
|---|---|---|
| One job | Model map → that job → Through OpenRouter off → **Save** | within a minute |
| Every job at once, keeping the settings | **Emergency switch** on. Every call goes straight to its vendor; a builder's own model with no direct vendor falls back to the job's standard model (logged as `emergency_direct`). | within a minute |
| The whole router | `MODEL_ROUTER_ENABLED=false` and restart the task | a deploy's restart |

The map, key and model list stay saved through all three, so turning back on picks up where you left off.

## 7. The mesh's other switches (after routing has run a week)

Each is off until set to `true` in the backend's environment (a task restart). They are listed with their reasons on Launch & data → Kill switches. Turn them on in this order, because each needs the ones before it:

| # | Switch | What it adds | Needs |
|---|---|---|---|
| 1 | `MESH_WALLET_ENABLED` | Caps and alerts, the usage report, the builder's own key | none |
| 2 | `MESH_RECIPE_ENABLED` | A model, limits and a cost per part of a bot | none |
| 3 | `MESH_COPILOT_MODELS_ENABLED` | The Copilot's model and cost tools | 1 and 2 |
| 4 | `PL1_PARTS_LAYOUT_ENABLED` | The parts layout on the bot page | none (its AI and cost slots need 3) |
| 5 | `MESH_SHELF_ENABLED` | The shelf: Ally's parts and an account's own | none (its "Add from shelf" needs 4) |
| 6 | `MESH_HELPERS_ENABLED` | The four starter helpers | 2 and 5 |
| 7 | `MESH_DESIGNER_ENABLED` | "Make me a part that…" | 3 and 5 |
| 8 | `MESH_WISDOM_ENABLED` | Nightly model scores and suggestions | 2 for its suggestions |

Undo any of them by setting it back to `false` and restarting. Each one's "When it is off" on the Launch page says what stops.
