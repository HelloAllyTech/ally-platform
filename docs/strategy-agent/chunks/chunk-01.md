# Chunk 01: Foundations

**Read first:**

- `CONTEXT.md`.
- `spec.md` §2, §9, §11 and §12.
- `ally-be/CLAUDE.md` and `ally-be/DATA_SCHEMA.md`.
- The PM agent's settings and budget, the pattern to copy:
  - `ally-be/src/pm-agent/entity/pm-agent-settings.entity.ts`
  - `ally-be/src/pm-agent/service/pm-agent-budget.service.ts`
  - `ally-be/src/pm-agent/util/run-ledger.ts`
- The feature toggle registries:
  - `ally-be/src/authorization/constants/admin-feature-toggle.constants.ts`
  - `ally-web/apps/ally-admin-dashboard/src/constants/featureToggles.ts`

## Goal

An `ally-be/src/strategy-agent/` module with every table, the `STRATEGY_AGENT` toggle, settings endpoints and a working budget ledger. No model calls.

## Build

1. **The module.** Create `ally-be/src/strategy-agent/` in the repo's layout (controller, service, dto, entity, constants) and register it in the app module.
2. **Entities and one migration** for every table in `spec.md` §11.
   - The tables are platform-wide, with no `tenantId`.
   - Add CHECK constraints for status and format enums.
   - Add a partial unique index allowing one running deep run.
   - `strategy_answers` is append-only: the service has no update or delete path.
3. **Feature toggle `STRATEGY_AGENT`** in both registries: platform-only, off by default, Dark. Backend routes use `@RequireFeatureToggle`.
4. **Budget.**
   - A `StrategyAgentBudgetService` sums `llm_usage` rows labelled `strategy_agent_*` for the IST calendar month, priced by the existing pricing table.
   - A run ledger copies the PM agent's reserve-before-spend ledger.
   - Expose `budgetState()`: limit, spent, reserved, `level` (`normal` below 80%, `degraded` from 80%, `exhausted` at 100%).
   - Add a priority helper that says whether a job class (fast pass, question generation, research, deep revision, drift) may run at the current level.
5. **Settings.**
   - `GET` and `PATCH /v1/strategy-agent/settings`, owner-only (the toggle).
   - The monthly limit defaults to $200, with validated bounds.
   - Model per role: interpreter, researcher, writer, selector, critic.
   - Cadences: answers per deep pass (default 5), nightly time, drift day, re-check days (default 90), digest day.
   - Paused flag.
   - `GET /v1/strategy-agent/budget` returns the budget state.
6. **Read endpoint.** `GET /v1/strategy-agent/document` returns the latest version, or an empty state. It is gated by a Roadmap role, not the toggle (decision D9).
7. **Docs.**
   - `ally-be/DATA_SCHEMA.md` for the new tables.
   - A **Strategy Agent** card (Dark) in `helloallytech.github.io/wiki/platform/concepts.md`.
   - Any `.docs-map.yml` entry the docs CI asks for.

## Done when

- **Tests cover:**
  - the budget levels at 0%, 79.9%, 80% and 100%;
  - a reservation larger than the remaining budget is refused;
  - the priority helper allows only the fast pass when degraded and nothing when exhausted;
  - settings validation;
  - toggle and Roadmap-role guards on each endpoint;
  - `strategy_answers` cannot be updated or deleted through the service.
- **Commands pass:** `npm run lint && npm run typecheck && npm run build` and `npm test -- --forceExit --detectOpenHandles` in `ally-be`.
- **The migration** runs up and down on a fresh database.
- `python3 scripts/concepts_lint.py` passes.
- `docs/strategy-agent/notes/CHUNK-01-NOTES.md` is written <!-- docs-path-lint: planned -->, `chunks/chunk-02.md` is drafted from `spec.md` §15 <!-- docs-path-lint: planned -->, and the "Current chunk" line in `CONTEXT.md` is updated.

## Not in this chunk

- Model calls, tools, prompts.
- The web tab.
- Any change to the PM agent, the Product Manual or the Vision & strategy page.
