# Strategy Agent: build notes, chunks 01 to 11

The owner asked on 2026-12-04 for the whole plan built in one go, so these notes cover every chunk.
No strategy content is in this file or anywhere in the repo: the agent's document, the owner's
answers and the evidence live only in the database.

## What shipped

- **Backend** (`ally-be/src/strategy-agent/`): the tables, the settings and budget, durable runs,
  the research tools behind the data fence, discovery, the writer, the critic, the question engine
  with its fast and deep passes, drift checks, lessons, de-identified roleplay themes, the weekly
  digest email, the HTTP API and the `/strategy-agent` socket.
- **Admin tab** (`ally-web/apps/ally-admin-dashboard/src/pages/Roadmap/strategy/`): Roadmap →
  Strategy, with Questions, Strategy and Settings views. The old Vision & strategy editor under
  Roadmap → Settings is replaced by a link to the tab.
- **Launch integration:** the Roadmap copilot and the PM Agent read the agent's latest version
  (`RoadmapStrategyContextService.renderForCopilot`), falling back to the old page until a first
  version exists.
- Ships **Dark** behind the platform-only `strategy_agent` toggle. Whoever holds it is the owner.

## Code map

| Area | Where |
|---|---|
| Tables (13) | migration `ally-be/src/database/migrations/1993300000000-CreateStrategyAgent.ts`; entities in `entity/`; `ally-be/DATA_SCHEMA.md` §3.29 |
| Settings, budget, ledger | `service/strategy-agent-settings.service.ts`, `service/strategy-agent-budget.service.ts`, `util/strategy-budget.util.ts`, `util/strategy-ledger.ts` |
| Durable runs | `service/strategy-run.service.ts` (minute tick, reaper, two drain lanes under advisory locks, heartbeats, checkpoints) |
| Scheduling | `service/strategy-scheduler.service.ts` (`dueTimedRuns`, discovery once an owner exists, nightly, drift, digest) |
| Model calls | `service/strategy-llm.service.ts` (model per role, critic on another provider, one repair turn, fallback, `llm_usage` rows) |
| Shared tool loop | `ally-be/src/llm-agent/runtime/agent-tool-loop.ts` (moved out of `ManualAgentCore`) |
| Tools and the fence | `tools/strategy-tools.service.ts`, `util/strategy-fence.util.ts` |
| Research | `service/strategy-research.service.ts` (internal tools; web search on an Anthropic model) |
| Passes | `service/strategy-passes.service.ts` (fast pass, deep pass, discovery, drift) |
| Question engine | `engine/strategy-ranker.ts`, `engine/strategy-formats.ts`, `engine/strategy-schemas.ts`, `service/strategy-feed.service.ts` |
| Lessons, themes, digest | `service/strategy-background.service.ts` |
| API and socket | `controller/strategy-agent.controller.ts`, `gateway/strategy-agent.gateway.ts`; contract `docs/strategy-agent/api.md` |
| Prompts | `ally-be/src/prompts/strategy_agent/*.txt`; contracts in `ally-be/src/prompt/contracts/prompt-contracts.ts`; 8 rows in `ai-task-registry.constants.ts` |
| Admin tab | `pages/Roadmap/strategy/`, `api/strategyAgent.ts`, `hooks/useStrategyAgentSocket.ts`, `types/strategyAgent.ts` |

## Decisions made while building

- **Fast-pass versions skip the critic.** A fast pass applies only the owner's own answers, with
  owner authority, so it publishes at once and carries the last reviewed score. Rule 10 (no version
  without the critic) applies to the agent's rewrites, which only the deep pass makes.
- **A deep pass whose critic cannot run publishes nothing.** The writer's changes stay in the model
  and go out with the next pass whose critic runs. Covered by `test/strategy-rules.spec.ts`.
- **When only one provider is configured**, the critic shares the writer's provider and logs a
  warning, rather than stopping every deep pass.
- **Discovery starts on its own.** The scheduler finds the toggle holder each minute, so the tab has
  a first document and questions by the time the owner opens it. A failed discovery retries at most
  hourly.
- **Roleplay themes keep a fixed privacy floor** (10 sessions, 3 organisations), the same minimum the
  table's CHECK enforces. An earlier draft scaled it down with the sample size, which the CHECK
  would have refused.
- **Web search needs an Anthropic key** (the provider's server-side search tool). Without one, the
  web researcher is skipped and the run goes on with internal evidence.
- **Run caps** are shares of the monthly limit: deep 3%, discovery 12%, drift 4%, fast 1%.
- **Timed runs are claimed once per IST date** with one conditional UPDATE
  (`StrategyAgentSettingsService.claimDate`), so several replicas ticking in the same minute
  queue one nightly pass, one drift check and one digest.
- **Reader routes are guarded** like the Roadmap's own read routes (`PRODUCT_ROADMAP` plus the
  view permission, or the `strategy_agent` toggle), and the service checks the Roadmap role again.

## How to test

```bash
cd ally-be
npx jest src/strategy-agent        # rules, budget, ledger, formats, ranker, fence, schemas, lessons, themes, scheduling
npm run typecheck && npm run lint
cd ../ally-web
npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/Roadmap
```

By hand: switch the `strategy_agent` toggle on for yourself in admin feature toggles. Within a
minute a discovery run starts (Roadmap → Strategy shows it reading). When it finishes, the
Questions view shows 10 cards and the Strategy view shows version 1 with its score.

The backend was booted against a scratch database during the build: every module resolved, the
migration applied, the tick found the owner and started discovery, and a run whose model calls
failed was recorded as failed without crashing anything.

## Not built yet

- **Chunk 04, the simulated-founder eval harness**, is not built. The agent works without it, but
  there are no eval numbers yet, and the cost estimates in `spec.md` are still estimates.
- **Roadmap goal sync** ("the agent owns the goals"): opportunities reference goals by name, so
  adding or removing a goal is risky to automate. Still to do, asking the owner first (CONTEXT.md
  rule 8).
- **Retiring the PM Agent's own strategy lane:** it now reads the agent's document through
  `renderForCopilot`, but the lane itself is unchanged.
- **Context Library and Product Manual:** neither MCP was reachable from the build session, so no
  Context Library codes are cited here, and no Product Manual proposal was filed. File one before the
  tab is switched on for more people.

## Open questions

1. A fast pass after a critic failure publishes the whole model, including the writer's unreviewed
   changes. This is rare (it needs a failed critic and then an answer before the next deep pass).
   Should the fast pass publish only the owner's own changes?
2. If discovery's critic fails, discovery still counts as done, and the first version waits for the
   next deep pass (5 answers, a comment, the nightly pass with changes, or Refresh). Is that
   acceptable, or should discovery retry the critique alone?
3. The badge counts high-severity issues and drift. Does the owner want medium issues counted too?
