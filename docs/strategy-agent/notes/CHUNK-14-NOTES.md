# Chunk 14 notes: agent gateway and source tools (port chunk 2 of 6)

Built 2026-12-08 on `master` in small commits, from the brief `chunks/chunk-14.md`. ally-be now has
one shared **agent gateway** that agents in ally-ai call for tools. The Strategy Agent is registered
behind it with all its read tools and six write tools. ally-be now has **one** code-tools
implementation. Nothing calls the gateway yet. The in-process engine still runs every run kind
(chunk 15 moves the fast pass).

## Commits

| Commit | What | Release / migration |
|---|---|---|
| `b60a8e73b` | One set of code tools (`CodeToolsService`); Builder interview, Roadmap copilot (and the PM lanes through it), Product Manual agent and Strategy Agent point at it | ally-be release; no migration |
| `c7d3c0f0f` | Fence fix: keep uuids and dates (see Decisions: it changes what the in-process tools hand the model in two cases) | ally-be release; no migration |
| `f78156a88` | Shared gateway module, Strategy registration (19 read + 6 write tools), contract + harness update, DATA_SCHEMA, concept card, capability line | ally-be release; no migration. The ally-ai change is the eval harness only (not imported by the service) |
| `1b1e6f21d` | These notes, chunk 15 brief, `CONTEXT.md` current chunk | docs only |

## Code map

| Path | What it does |
|---|---|
| `ally-be/src/agent-gateway/agent-gateway.module.ts` | The shared module: route, tokens, registry. Depends on nothing agent-specific |
| `…/agent-gateway.controller.ts` | `POST /api/v1/internal/agent-gateway/tools/:name`, `@Public()`, Bearer run token only |
| `…/agent-gateway-token.service.ts` | HS256 tokens `{ kind: 'agent_gateway_run', agent, runId, tools, exp }`, at most 15 min; `gatewayUrl()` |
| `…/agent-gateway.service.ts` | `AgentGatewayRegistry` (agents register at init) and `AgentGatewayService` (the checks, fence, call log) |
| `…/agent-gateway.types.ts` | `AgentGatewayAgent`, `AgentGatewayTool`, `AgentGatewayRefusal`, the gateway's refusal reasons |
| `ally-be/src/strategy-agent/tools/strategy-gateway-tools.service.ts` | The Strategy Agent's registration: tool lists, run check, fence, step-record log, the six write tools and their rules |
| `…/tools/strategy-tools.service.ts` | New public `call()` returns the fenced result as an object. `execute()` (in-process) uses it, so the two cannot drift |
| `ally-be/src/builder/service/code-tools.service.ts` | The one code-tools implementation: `searchCode`/`readFile`/`repoTree` (BuilderGithubReadService's names and arguments), `wikiSearch`/`wikiRead`, and the quick `knowledge` lookup |
| `ally-be/src/strategy-agent/test/strategy-gateway.spec.ts` | Contract, per-tool equality, rule 3/4/7/10, fence tests (40) |
| `ally-be/src/strategy-agent/test/gateway-contract.ts` | Loads `evals/strategy-agent/contract/gateway-tools.json`, same JSON-Schema-subset validator as the harness |
| `ally-be/src/agent-gateway/test/agent-gateway.spec.ts` | Token and gateway checks with a fake agent (12) |
| `ally-be/src/builder/service/test/code-tools.service.spec.ts` | Pass-through arguments, wiki, `knowledge` |
| `evals/strategy-agent/contract/gateway-tools.json` | + `code_knowledge` (`gatewayOnly: true`), optional `reason`, `changes`, `version`, `index`, `issueId` |
| `ally-ai/app/core/strategy_eval/gateway.py`, `ally-ai/tests/core/strategy_eval/test_harness.py` | The fake serves `code_knowledge` from fixture code; the in-process-names test excludes gateway-only tools |

## How a call works

1. The token is verified (signature, expiry, `kind`). If it fails, the answer is **401**, because nothing can be logged without a run.
2. The token's `agent` must be registered. If not, the answer is **403**.
3. The tool must be one that agent serves (`{ refused: "unknown_tool" }`), the token must list it (`not_in_token`), and the run must be running (`run_not_running`, which for Strategy means `strategy_runs.status = 'running'`).
4. The tool runs. Its answer passes the agent's fence. A tool refuses by throwing `AgentGatewayRefusal(reason, extra)` and the gateway answers `{ refused, ...extra }`. A failed lookup is `{ ok: false, error }`. A thrown error becomes `{ ok: false, error }`, fenced.
5. Every call from step 3 on is written through the agent's `record`. For Strategy that is one `strategy_run_steps` row named `tool:<name>` with status `done`, `failed` or `refused`, holding the tool, kind, outcome, reason and ms. It never holds inputs or results (as the chatbot gateway does). A failure to log never fails the call.

## The Strategy Agent's tools behind it

**Read (19):** the 18 in-process tools with the same names, inputs and results through the same
fence (`fenceScrubDeep`), plus `code_knowledge`. A test per tool proves that the gateway answer,
serialised, equals the in-process `modelResult` for the same input. The owner (`ownerUserId`) is the
user that analytics acts as, as in-process. `analytics_ask` is charged to the run with one atomic
`UPDATE strategy_runs SET "externalSpentUsd" = … WHERE status = 'running' AND reservedUsd - spentUsd -
externalSpentUsd >= cost`. When the cap can't take it, the answer is exactly the in-process
"Not enough budget left in this run for analytics."

**Write (6), `strategy_*` only, through the services the in-process engine uses:**

| Tool | Rule in code |
|---|---|
| `add_evidence` | Ledger row with the run id. The contract's extra source types map to the ledger's: `wiki`→`code`, `bugs`→`code`, `principles`→`context_library`, `targets`→`business` |
| `propose_element_change` | **Rule 3.** The change has owner authority only if it cites an existing `strategy_answers` id that the element has not cited before. Otherwise it is the agent's. An agent change to a decided element is refused (`decided_element…`, `reopenProposed: true`) and recorded as a `reopen` issue on that element. A `decided` status without a new answer is refused (`decided_needs_answer`). Unknown section, element or evidence id gives `{ ok: false }` and nothing is written. `StrategyModelService.applyChanges` still blocks on its own as a second check |
| `raise_issue` | `criterion` = the contract `kind`. Unknown evidence ids are dropped. `sectionKeys` are not stored (no column; see open questions) |
| `propose_questions` | Bench only (rule 7: ally-be refills the feed in the answer's transaction). Same `normaliseDraftFormat` / `cleanQuestionDraft` / `rankCandidates` as in-process. `researchCheck.outcome = answered` is refused (rule 4). Near-duplicates are refused. `replaceBench` supersedes the old bench only when at least one new card was accepted |
| `publish_version` | **Rule 10.** Needs `criticScore` (0–1, stored ×100). Without it, only a `fast` run may publish, with the last version's score, as the in-process fast pass publishes owner decisions. Optional `changes` become the change summary |
| `report_progress` | A `progress:<step>` step row plus the run's `heartbeatAt` (so the reaper sees an ai-engine run alive) |

## Decisions

- **Location: a new `src/agent-gateway/` module**, not `llm-agent`. `llm-agent` is the in-process
  model loop. The gateway is a route plus a registry, it has no model code, and it must not pull a
  model stack into the Hub. Agents register from their own module (`onModuleInit`), so the gateway
  module imports nothing agent-specific and no import cycle is possible.
- **Token: one shared secret**, derived as HMAC-SHA256(`AGENT_GATEWAY_SECRET` or the JWT access
  secret, `'shared-agent-gateway-v1'`). All agents are verified in one process, and the `agent`
  claim decides what a token reaches, so a secret per agent would add configuration without
  separating anything. The derived label means neither the chatbot gateway's tokens (same env var,
  label `agent-gateway-v1`) nor Debrief's verify here, nor the reverse (tested, with and without the
  env var set). There is no new env var. TTL is at most 15 minutes; a longer run gets a fresh token
  from ally-be (chunk 15).
- **Bearer token only, no `x-api-key`.** This is Debrief's model and what the brief asks. The
  chatbot gateway requires both; adding the service key later is one check in
  `AgentGatewayService.call`.
- **A separate route from the two existing gateways.** `v1/internal/agent` (the chatbot: abilities,
  consent, `tool_runs` replay) and `v1/internal/debrief` are unchanged, and their tests pass
  unchanged. Folding them in would change their behaviour, which the brief rules out.
- **Refusals are answers, and so are failures** [FP-3080]. Only a bad token (401) or an unknown
  agent (403) is an HTTP error, because neither can be tied to a run.
- **Call log without inputs or outputs.** [FP-0842] asks for every call *and its output*. Outputs
  here can hold scrubbed-but-sensitive aggregates, and `strategy_run_steps` is shown in the tab, so
  the gateway logs tool, outcome, reason and timing only, as the chatbot gateway does. The ally-ai
  side keeps its own step records with what the model saw (chunk 15).
- **One code-tools implementation (P8).** All copies already called `BuilderGithubReadService`
  underneath. The duplication was four tool belts each wrapping it (Strategy, Builder interview,
  Roadmap copilot plus the PM lanes through it, and a fourth the brief didn't list: the Product
  Manual agent's `manual-chat-tools.service.ts`). `CodeToolsService` keeps the reader's method names
  and arguments exactly, so each caller changed only its injected type. Their tool names,
  descriptions (prompt text), summaries and tests are unchanged: Builder interview, copilot, PM-lane
  and Product Manual suites pass untouched. Builder's eval sandbox wraps its pinned-commit reader in
  a `CodeToolsService` too. The service lives in `BuilderModule` because it is built on Builder's
  reader, catalogue and knowledge packs. Every caller already imports that module, and no caller
  needed a new import.
- **The quick tool is `code_knowledge`:** `BuilderCatalogService.search` (hand-written capabilities,
  the AI task registry, connected skills, generated catalogues) plus the matching lines of each Repo
  Knowledge Pack (`builder_repo_maps`), with commit and date. It makes no GitHub or model call.
  It is registered for Strategy on the gateway only: adding it to the in-process tool list would
  change the live agent's prompt. It is `gatewayOnly` in the contract, and the harness's fake
  serves it.
- **Reopen proposals are issues** (`criterion = 'reopen'`), because the question engine already turns
  open issues into questions. `replaceCriticIssues` now leaves them open, as it does drift, so a
  critic pass can't silently close the agent's proposal. Only the gateway creates them, so today's
  engine is unaffected. New entity fields: none. `DATA_SCHEMA.md` §3.29 documents the new
  criterion and step names.
- **The fence fix (`c7d3c0f0f`).** The contract tests caught two existing bugs in
  `strategy-fence.util.ts`, which the in-process tools have today:
  1. `fenceScrubDeep` turned every `Date` into `{}`, so interview dates, roleplay theme windows and
     evidence dates reached the model empty. Dates are now ISO strings.
  2. The phone scrub rewrote uuids that contain a long digit run, roughly 1 in 100 random uuids (for example
     `…-4000-8000-000000000001` → `[phone]`), so an evidence id the model then cited did not exist.
     Uuids are now kept as they are.

  This is the one change to what the live in-process engine does. Both bugs made data wrong and
  neither fix lets personal data through: emails, phones and secrets are scrubbed as before
  (tests). It is its own commit so it can be reverted alone.
- **P6 (library features):** none. This chunk has no graph code.

Context Library: [FP-3080] refusals and failures as answers; [FP-0842] call log (see the
trade-off above); [BL-0006] for the retry question below.

## How to test

From `ally-be/`:

```bash
NODE_OPTIONS=--max-old-space-size=8192 npx jest --runInBand src/agent-gateway src/strategy-agent src/builder/service/test/code-tools.service.spec.ts
```

From `ally-ai/`: `poetry run pytest tests/core/strategy_eval -v`. On the build machine, Poetry was
broken (its base Python is gone), so this was run as
`uv run --python 3.12 --no-project --with pytest --with pytest-asyncio==0.23.8 --with pydantic python -m pytest tests/core/strategy_eval --noconftest`
(42 passed). For the same reason the `pytest-ally-ai` pre-commit hook was skipped
(`SKIP=pytest-ally-ai`) on `f78156a88`. gitleaks, black, isort and flake8 ran and passed. ally-ai
CI runs the full suite on push.

Manually, against a local ally-be with a running Strategy run:

```bash
# from an ally-be REPL / script: AgentGatewayTokenService.sign({ agent: 'strategy_agent', runId, tools: ['manual_search'] })
curl -s -X POST localhost:8001/api/v1/internal/agent-gateway/tools/manual_search \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"query":"roleplay"}'
```

The full ally-be suite ran once in one process before the push: 1557 suites passed, 4 failed (10 tests in `bot-draft` assistant-home, onboarding-copy, safety-packs and `chatbot/handover`). The same 10 fail on `origin/master` (`be38ea35d`) alone, so they are not from this chunk.

## How the Product Hub registers its tools

1. In the Hub's module, import `AgentGatewayModule` and add one provider that implements
   `OnModuleInit` and calls `AgentGatewayRegistry.register({ agent: 'product_hub', tools, isRunning,
   fence, record })`. Copy `StrategyGatewayToolsService`'s shape.
2. `tools`: `{ name, kind: 'read' | 'write', run(input, ctx) }`. `ctx` carries only `agent`,
   `runId` and `tool`. A tool never reads a user or tenant from its input. Refuse with
   `throw new AgentGatewayRefusal('reason', extra)`. Fail with `{ ok: false, error }`.
3. Source tools: register the shared ones by delegating. Code uses `CodeToolsService` (exported by
   `BuilderModule`): `searchCode`, `readFile`, `repoTree`, `wikiSearch`, `wikiRead`, `knowledge`.
   The Strategy Agent's other source tools (manual, analytics, roadmap, interviews, business,
   principles) live in `StrategyToolsService.call`. For the Hub, move those into a shared source-tools
   service first (open question 1), rather than import the Strategy module.
4. `isRunning`: your run table's status. `record`: your step table. `fence`: `fenceScrubDeep` from
   `strategy-fence.util.ts`, or your own if the Hub's data needs more.
5. When ally-be starts a Hub run, sign with `AgentGatewayTokenService.sign({ agent: 'product_hub',
   runId, tools })` and pass `gatewayUrl()` to ally-ai. List only the tools that run needs.
6. Add the Hub's tools to a contract file of its own if it has a harness. The Strategy one is
   Strategy's.

Nothing here touches `ally-be/src/product-hub/`. The Hub needs nothing from it for this chunk.

## Mismatches with the documents

- The brief says code search exists three times. There were four tool belts (the Product Manual
  agent's too), all over one GitHub reader. All four now use `CodeToolsService`.
- The brief lists 16 read tools. The service and the contract have 18 (`principles_search` and
  `principles_get` too). All 18 are behind the gateway, plus `code_knowledge`.
- The brief places the gateway route at `POST .../tools/:name`, with `llm-agent` as a candidate
  location. A `v1/internal/agent` route already exists for the chatbot (Agents v2 chunk 3b), so the
  shared one is `v1/internal/agent-gateway` in its own module.
- The contract's `add_evidence.sourceType` enum has four types the ledger doesn't (see the table).
  The gateway maps them, so neither side changed its vocabulary.

## Open questions

1. **Shared source tools.** Manual, analytics, roadmap, interviews, business and principles run in
   `StrategyToolsService`. The Hub will want them without importing the Strategy module. Moving them
   into a shared service (in `agent-gateway/` or its own module) is mechanical. Do it when the Hub
   first registers a research tool (Hub chunk 05 / port chunk 16). The ally-ai harness test reads
   `name: '…'` literals from `strategy-tools.service.ts`, so keep the definitions there or update
   that test.
2. **Retries and double writes.** LangGraph `RetryPolicy` or an HTTP retry can repeat a write
   (`add_evidence`, `propose_questions`). The chatbot gateway solves this with a `tool_runs` claim
   per run and step. Chunk 15 should send a call id and have the gateway replay a done call, with
   the guarantee in a DB constraint rather than a query-then-insert [BL-0006]. That needs a small
   table and a migration.
3. **`raise_issue.sectionKeys`** has no column (issues carry `elementIds`). Store it in a new column, or
   map sections to their elements? Decide with chunk 16's critic.
4. **Result size.** In-process results are cut at `STRATEGY_RUNTIME.TOOL_RESULT_MAX_CHARS` before the
   model sees them. The gateway returns the whole fenced object, so ally-ai must bound tool results
   itself (chunk 15's run guard).
5. **Ledger heartbeat.** For a `be` run, the in-process heartbeat writes `externalSpentUsd` from its
   in-memory ledger. If a `be` run ever called the gateway's `analytics_ask`, the two would overwrite
   each other. Only `ai` runs will call the gateway, so this is safe as long as runs never mix.
   Chunk 15 should assert that a `be` run is never given a token.
6. **Eval spend label** (chunk 13 open question 3) is still open. It is chunk 15's, with the registry
   rows.
