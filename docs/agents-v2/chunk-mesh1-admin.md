# MESH1 addition: Models & routing in Assistants admin (14 Dec 2026)

> Part of MESH1 (`chunk-mesh1.md`), added by Shehbaz on 14 Dec 2026 while the OpenRouter key is being set up:
> "create it such that we can configure & reconfigure things from Ally admins inside the Good Bots admin, add different
> mappings, see what is currently going on, so it's easier to change things later, and add, configure and update the
> OpenRouter keys later."
> Same branch (`feat/agents-v2-mesh1`), same worktree, same rules. Tag commits `[MESH1]`. Assistants (Good Bots) only.

## 1. Where it lives

A new section of the existing staff hub, **Assistants admin** (`/assistants-admin`, `pages/AssistantsAdmin/`):

- Section **Models & routing**, at `/assistants-admin/models`, placed after Pricing & costs.
- Built on the shared admin hub (`components/admin-hub/AdminHub.tsx`): a purpose line, a view switcher, one hint per view.
- Grant: the **costs toggle and system access** (`FeatureToggleKey.MANAGE_COSTS`, which needs `Permissions.SYSTEM_ACCESS`), the same as Pricing & costs. The section is hidden without both, and ally-be checks the same on every call (`@RequireFeatureToggle(MANAGE_COSTS)`).

## 2. The five views

| View | Shows | Can change |
|---|---|---|
| **Live** | Router status in this environment: `MODEL_ROUTER_ENABLED`, key set (and where from: screen or env), emergency switch. Per job for the last hour, day or 7 days: route, model, calls, failure %, fallbacks, p50/p95, cost. Recent failures by error code. All from `model_calls`, counts only. | Nothing |
| **Model map** | All 45 Assistant jobs, grouped by stage (building, answering, safety, after the reply, testing). Each row: standard model, fallback model, on OpenRouter or direct, code default or changed (by whom, when). | Standard and fallback model (from the model list), on or off OpenRouter, reset to code default. **Crisis and safety rows are read-only.** |
| **Model list** | The models admins may map and builders may choose. Per model: found on OpenRouter, has a zero-retention provider (Strict), expiry date. | Add or remove a model. `openrouter/*` can never be added. |
| **OpenRouter key** | Set or not; last 4 characters; set by and when; source (screen or env). | Add, replace, remove. **Test key** shows remaining credit and limit (OpenRouter `GET /api/v1/key`). |
| **Emergency switch** | Moved here from Settings → AI models. | On or off, as today. |

## 3. How it works

- **Settings in the database, code as default.** New `global_settings` rows, each with who and when:
  - `model_router_map` holds per-job overrides `{model, fallbackModel}`;
  - `model_router_jobs` holds the jobs on OpenRouter (replaces the `MODEL_ROUTER_JOBS` env var; the env var is read only while the row has never been written);
  - `model_router_allowlist` holds the model list (the code's `BUILDER_MODEL_ALLOWLIST` until first saved).

  Read through `ModelRouterSettingsService` with the same 60 s cache. A changed row reaches every call within a minute; no deploy.
- **The effective router table** = code row + the map's override. `decideRoute`, the route ticket, the model check and the Costs page all read the effective table. The code table stays the reset point and what tests pin.
- **ally-ai** receives the effective model and fallback for its jobs in the route ticket (`table: {job: {model, fallback}}`), so both services agree without ally-ai reading the database.
- **The key.** Stored in `global_settings` row `model_router_key` as `{enc, last4, setBy, setAt}`:
  - Encrypted with AES-256-GCM through `CryptoService`, using the existing credentials encryption key (as WhatsApp tokens are). If no encryption key is configured, saving is refused with a plain message.
  - Never returned by any endpoint, never logged, never in the ticket, never sent to a model.
  - **ally-be:** decrypts it in memory when calling OpenRouter.
  - **ally-ai:** fetches it from a new internal endpoint, `GET /api/v1/internal/model-router/key`, guarded by the existing service key (`ApiAuthGuard`, the same guard as `prompts/by-codes`). It caches it for 5 minutes, holds it in memory only and never logs it.
  - **Source order:** screen key, then env key, then none (the router can't route).
- **The env master switch stays.** `MODEL_ROUTER_ENABLED` (both services) is the environment's permission to route at all, and stays off until Shehbaz confirms CM1 is deployed and DPDP is signed. Jobs can be mapped and switched on in the screen beforehand; nothing routes until the env switch is on.
- **Audit.** Every change writes who, when, and the before and after (models and job ids only) to the application log at warn level, and to the row.

## 4. Never relaxed (in addition to MESH1's)

- Crisis and safety jobs can't be changed from the screen. Their models change only in code, after the crisis suite passes.
- `openrouter/auto` and any `openrouter/*` id can't be mapped or listed.
- The key is never shown again after saving, never logged, never sent to a model. Tests check the API responses, the ticket and the logs.
- A mapping can only name a model on the model list. Removing a model that a job maps to is refused until the job is moved.
- With the router off, every call is today's call, whatever the screen says.

## 5. Tests

- ally-be unit tests:
  - the effective table (override, reset, crisis and safety locked);
  - jobs on from the row, or from env when the row is unset;
  - allowlist validation;
  - key set, replace, remove and test, with no key in any response;
  - the internal endpoint guard.
- ally-be Postgres tests: the rows round-trip, and the cache takes a change within 60 s.
- ally-ai: the ticket's `table` is honoured; the key is fetched, cached and never logged; it falls back to the env key.
- ally-web: each view renders from realistic data; the edit flows; crisis rows read-only; the key field never pre-filled.

## 6. Order

1. ally-be: settings rows, effective table, key storage and endpoints, admin API.
2. ally-ai: key fetch, ticket `table`.
3. ally-web: the section and its five views; remove the Settings → AI models switch.
4. Tests and lint, commit, notes, and a Product Manual proposal (admin-visible change).
