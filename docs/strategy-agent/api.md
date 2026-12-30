# Strategy Agent: HTTP and socket contract

The admin tab codes against this file. Routes live in `ally-be/src/strategy-agent/controller/`. All responses are JSON; times are ISO strings.

**Access:**

- **Owner** routes need the platform-only `strategy_agent` feature toggle (403 without it).
- **Reader** routes need any Roadmap role, or the toggle (403 otherwise).

## Reader routes

### `GET /v1/strategy-agent/me`

Returns `{ canRead: boolean, isOwner: boolean }`. Like every reader route it is 403 without Roadmap access or the toggle; the tab treats a failed read as the read-only view.

### `GET /v1/strategy-agent/document`

Returns the latest version, or `{ document: null }` before the first version exists.

```ts
{
  document: null | {
    version: number;
    createdAt: string;
    score: number | null;            // 0–100 from the critic
    markdown: string;                // the rendered document
    sections: Array<{
      key: string; title: string; purpose: string; position: number;
      elements: Array<{
        id: string; statement: string;
        status: 'unknown' | 'hypothesis' | 'decided';
        confidence: number;          // 0–1
        sources: { answerIds: string[]; editIds: string[]; evidenceIds: string[] };
      }>;
    }>;
    changeSummary: Array<{ sectionKey: string; summary: string; answerIds?: string[]; editIds?: string[]; evidenceIds?: string[] }>;
  };
  scoreTrend: Array<{ version: number; score: number | null; createdAt: string }>;   // oldest first, ≤ 30
  openIssues: Array<{ id: string; criterion: string; severity: 'low'|'medium'|'high'; summary: string; elementIds: string[] }>;
  /** Owner only (null for readers): the version the owner last opened, for "changed since you last looked". */
  ownerSeenVersion: number | null;
}
```

### `GET /v1/strategy-agent/document/versions`

Returns `{ versions: Array<{ version, score, createdAt, changeSummary }> }`, newest first.

### `GET /v1/strategy-agent/document/versions/:version`

Returns the same `document` shape as above, for that version.

### `GET /v1/strategy-agent/evidence/:id`

Returns `{ id, sourceType, sourceRef, claim, excerpt, confidence, observedAt }`, all scrubbed. Evidence chips on cards and sections open this.

## Owner routes

### `GET /v1/strategy-agent/state`

```ts
{
  feed: StrategyQuestionView[];          // the live cards, slot order, ≤ 10
  benchSize: number;
  badge: { count: number; items: Array<{ kind: 'issue' | 'drift'; summary: string }> };
  budget: StrategyBudgetView;
  discovery: { status: 'not_started' | 'running' | 'done' | 'failed'; startedAt: string | null; finishedAt: string | null };
  activeRun: null | { id: string; kind: string; status: string; startedAt: string | null };
  answersSinceDeepPass: number;
  answersPerDeepPass: number;
  paused: boolean;
  /** Answers saved but not yet applied (e.g. while the budget is exhausted). */
  queuedAnswers: number;
}
```

`StrategyQuestionView`:

```ts
{
  id: string;
  slot: number;                          // 1–10
  text: string;
  why: string;                           // "Why I'm asking"
  topic: string;
  affects: Array<{ sectionKey: string; title: string }>;
  format: 'pick_one' | 'pick_several' | 'rank' | 'this_vs_that' | 'scale' | 'allocate' | 'yes_no';
  formatConfig: null | { min?: number; max?: number; minLabel?: string; maxLabel?: string; maxPicks?: number };
  options: Array<{ id: string; label: string; consequence?: string; evidenceIds?: string[]; contrarian?: boolean }>;
  evidence: Array<{ id: string; sourceType: string; label: string }>;
  insight: null | {                      // what the owner can learn from the card (chunk 19); null on older cards
    kind: 'ai' | 'technology' | 'product' | 'ux' | 'strategy' | 'principle' | 'ally' | 'users' | 'market';
    takeaway: string;                    // one sentence
    detail: string;                      // the idea, an example, how it bears on the question; may be ''
    concept: string | null;              // the idea's well-known name, if it has one
    evidence: Array<{ id: string; sourceType: string; label: string }>;  // [] = general knowledge
  };
  originKind: string;                    // issue | unknown | recheck | drift | comment | structure | …
  liveAt: string | null;
}
```

`StrategyBudgetView`:

```ts
{
  monthlyLimitUsd: number; spentUsd: number; reservedUsd: number; committedUsd: number;
  level: 'normal' | 'degraded' | 'exhausted';
  forecastUsd: number; costPerAnswerUsd: number | null; approximate: boolean;
  monthStart: string; monthEnd: string;
}
```

### `POST /v1/strategy-agent/questions/:id/answer`

The request body:

```ts
{
  kind: 'answer' | 'not_sure' | 'skip';
  choice?: {                             // shape by format; omit for a free-text-only answer
    optionId?: string;                   // pick_one, yes_no, this_vs_that
    optionIds?: string[];                // pick_several
    order?: string[];                    // rank (every option id)
    value?: number;                      // scale
    allocation?: Record<string, number>; // allocate (sums to 100)
  };
  freeText?: string;                     // "Something else", ≤ 2000 chars
  confidence?: number;                   // 0–1 (this_vs_that "how sure")
}
```

- **Returns:** `{ feed: StrategyQuestionView[] }`, the refreshed feed with the slot already refilled.
- **409:** the card was already answered or replaced. Refetch the state.
- **400:** the choice doesn't fit the card. The message is written for the owner.

### `POST /v1/strategy-agent/refresh`

Queues a deep pass. Returns `{ queued: boolean, runId: string | null, reason?: string }`.

### `POST /v1/strategy-agent/sections/:key/edit`

The request body is `{ elementId?: string, text: string }`. An edit to an element, or a new statement when `elementId` is absent. It counts as an owner decision. Returns `{ editId }`.

### `POST /v1/strategy-agent/elements/:id/remove`

Takes a statement out of the strategy and publishes a new version. The statement is kept. Returns `{ editId }`; 404 when it was already removed.

### `POST /v1/strategy-agent/elements/:id/restore`

Puts a removed statement back as it was. Returns `{ editId }`; 409 when it is already in the strategy, 400 when its section is gone.

### `GET /v1/strategy-agent/removed`

A reader route. The statements taken out, latest first: `Array<{ id, sectionKey, statement, status, removedAt }>`.

### `POST /v1/strategy-agent/sections/:key/comment`

The request body is `{ text: string }`. Returns `{ editId }`.

### `POST /v1/strategy-agent/document/seen`

The request body is `{ version: number }`. Records the version the owner has now seen.

### `GET /v1/strategy-agent/settings`

```ts
{
  monthlyBudgetUsd: number;
  models: Partial<Record<'interpreter'|'researcher'|'writer'|'selector'|'critic', { provider?: string; model: string }>>;
  answersPerDeepPass: number; nightlyHourIst: number; driftWeekday: number;
  digestWeekday: number; digestHourIst: number; recheckDays: number; paused: boolean;
  targetResearchShare: number; // 0–0.5: the share of the monthly limit target research may use
  engines: Partial<Record<'fast'|'deep'|'discovery'|string, 'ai'>>; // LangGraph port; missing = 'be'
  roles: Array<{ role: string; label: string; defaultTier: 'fast' | 'reasoning' }>;
}
```

### `PATCH /v1/strategy-agent/settings`

Takes any subset of the editable fields above. Returns the same shape as `GET`. `engines` takes
`{ <kind>: 'be' | 'ai' }`; `ai` is refused (400) for a kind ally-ai can't run yet (only `fast` from
chunk 15), and `be` removes the entry.

### `GET /v1/strategy-agent/budget`

Returns `StrategyBudgetView`.

### `GET /v1/strategy-agent/runs?limit=20`

Returns `{ runs: Array<{ id, kind, trigger, status, spentUsd, error, startedAt, finishedAt, createdAt }> }`.

## Target organisations (owner routes, chunk 12)

The owner's list of organisations Ally wants as clients. All routes need the `strategy_agent` toggle.
Tag values:

- `orgType`: `crisis_line` `counselling` `peer_support` `community` `training` `advocacy` `research` `funder` `network` `other`
- `region`: `africa` `south_asia` `asia_pacific` `europe` `latin_america` `middle_east` `north_america` `global` `unknown`
- `sizeBand`: `small` `medium` `large` `unknown`
- `trainsCounsellors`: `yes` `no` `unknown`

```ts
type TargetFocus = { orgType?: OrgType; region?: Region; trainsCounsellors?: Trains };
```

### `GET /v1/strategy-agent/targets/summary`

```ts
{
  total: number; sorted: number; researched: number;
  focusCount: number; focusResearched: number;          // 0 while no focus is set
  segments: Record<'orgType' | 'region' | 'sizeBand' | 'trainsCounsellors', Array<{ key: string; count: number }>>; // sorted orgs only, largest first
  focus: TargetFocus | null;
  recommendation: (TargetFocus & { reason: string; count: number; at: string }) | null;
  research: {
    available: boolean;          // false without an Anthropic key (web search)
    share: number; capUsd: number; spentUsd: number; leftUsd: number; // this IST month
    blockedReason: string | null; // why research is not running, in plain words
  };
  activeRun: { id: string; kind: 'targets_sort' | 'targets_research'; status: 'pending' | 'running'; startedAt: string | null } | null;
  lastRun: { id: string; kind: string; status: string; finishedAt: string | null; error: string | null } | null;
  lastImport: { id: string; fileName: string; rowCount: number; addedCount: number; mergedCount: number;
                skippedCount: number; keptColumns: string[]; droppedColumns: string[]; createdAt: string } | null;
  canSeeContacts: boolean;       // the viewer holds the crm_contacts toggle
}
```

### `GET /v1/strategy-agent/targets`

Query: `orgType`, `region`, `sizeBand`, `trainsCounsellors`, `researched` (`yes` | `no`), `inFocus` (`true`),
`q` (name contains), `sort` (`fit` default | `name`), `page` (1-based), `pageSize` (default 50, at most 200).

```ts
{
  items: Array<{
    id: string; name: string; website: string | null; country: string | null;
    orgType: OrgType | null; region: Region | null; sizeBand: Size | null; trainsCounsellors: Trains | null;
    sortNote: string | null;     // one line from the sorter
    fitScore: number | null;     // 0–100, after research
    fitNote: string | null;
    fitSources: Array<{ title: string; url: string }>;
    researchStatus: 'done' | 'not_found' | 'failed' | null;
    researchedAt: string | null;
    inFocus: boolean;
    knownContact: boolean | null; // null when the viewer cannot see Contacts
  }>;
  total: number; page: number; pageSize: number;
}
```

### `POST /v1/strategy-agent/targets/import`

Multipart: `file` (a CSV, at most 5 MB and 10,000 rows) and `dryRun` (`"true"` to preview without saving).
The name column is required (`Organisation`, `Organization`, `NGO`, `Nonprofit`, `Charity`, `Company` or
`Name`). `Website` and `Country` are recognised. Columns about people (names, emails, phones, social
profiles, addresses, titles such as Director) are dropped and never stored. Up to 12 other columns are kept.

```ts
{
  dryRun: boolean; importId: string | null;
  rowCount: number; added: number; merged: number; skipped: number;
  columns: { name: string; website: string | null; country: string | null; kept: string[]; dropped: string[] };
  sortQueued: boolean; reason: string | null; // why sorting did not start yet
}
```

400 with a plain message when there is no file, it is not readable CSV, it has no name column, or it is too big.

### `PUT /v1/strategy-agent/targets/focus`

Body `{ focus: TargetFocus | null }`. Sets (or clears) the segment to research first, and queues research
when it can run. Returns the summary.

### `POST /v1/strategy-agent/targets/research`

Research the next organisations in the focus segment now. Returns `{ queued: boolean; runId: string | null; reason?: string }`.

### `DELETE /v1/strategy-agent/targets`

Removes the whole list, its imports and the focus. Returns `{ removed: number }`.

Target runs change `strategy_runs`, so they arrive as `state.updated`. The tab refetches the summary on that
event, and polls it every 30 s while a target run is active.

## ally-ai strategy runs (service to service, port chunk 15)

A run kind on the `ai` engine runs in ally-ai. ally-be claims the run as always, then makes one
synchronous call; ally-ai acts only through the agent gateway (`src/agent-gateway/`) with the run's
token, and every model call it makes is an `llm_usage` row labelled `strategy_agent`, with
`metadata = { feature: 'strategy_agent', aiTaskId, promptCode, runId, role, engine: 'ai' }`.

### `POST {AI_API_URL}/api/v1/strategy-agent/runs`

Auth: `X-API-Key` (the service key). Request:

```ts
{
  run_id: string;            // strategy_runs.id, also the LangGraph thread id
  kind: 'fast';
  gateway_url: string;       // AgentGatewayTokenService.gatewayUrl()
  token: string;             // run token; the fast pass lists apply_answer_changes,
                             // supersede_questions, add_followups, publish_version, report_progress
  cap_usd: number;           // what is left of the run's cap; no call starts past it
  prices: Record<string, { input_per_m: number; output_per_m: number; cache_read_per_m?: number }>;
  roles: Record<'interpreter', {
    task_id: string; prompt_code: string; system: string;   // prompt text from the Skills Store
    schema_name: string; answer_schema: object;              // the submit tool's schema
    model: string; backup_model: string | null; max_tokens: number;
  }>;
  settings: { recheck_days: number };
  fast: { user: string; answer_ids: string[]; question_ids: string[] }; // rendered by ally-be
}
```

Response, always 200 once the run starts (503 only when ally-ai's checkpoints are unavailable):

```ts
{
  status: 'finished' | 'budget_spent' | 'failed';
  steps: Array<{ name: string; status: string; ms: number; cost_usd: number; model?: string; error?: string }>;
  estimated_cost_usd: number;  // every attempt of this run, including a resumed one's earlier spend
  refusals: Array<{ tool: string; refused: string }>;
  error: string | null;
  resumed: boolean;            // the thread had already started
}
```

- **Writes are made once.** Each gateway write carries `x-agent-call-id` (`{run_id}:apply`,
  `:supersede`, `:followups`, `:publish`). ally-be stores the answer in `agent_gateway_calls` under a
  unique (agent, runId, callId) and replays it for a repeat, so a retry or a resumed run never writes
  twice. A repeat while the first is still running is refused `call_in_progress`.
- **Resuming.** If ally-be can't reach ally-ai (network error, timeout, 5xx), the run stays `running`
  and the reaper resumes it on the same run id: ally-ai continues the thread from its last
  checkpoint, without paying again for finished steps. Calling a finished run id again returns its
  stored result.
- **ally-be keeps** batch selection, rendering the interpreter input and finishing the answers
  (resolving issues, postponing rechecks, marking processed, the bench refill, rule 7), with the same
  code as the in-process engine. It books `estimated_cost_usd` to the run.

### Deep pass and discovery on the `ai` engine (port chunk 16)

Same endpoint, `kind: 'deep' | 'discovery'`. Off until `strategy_agent_settings.engines` puts the
kind on `ai`. Differences from the fast pass:

```ts
{
  kind: 'deep' | 'discovery';
  token: string;   // strategyAiDeepTools(): every read tool, add_evidence, propose_questions,
                   // publish_version, report_progress, supersede_questions, strategy_context,
                   // apply_revision, record_review, renew_token, ask_code_question
  roles: Record<'researcher' | 'writer' | 'critic' | 'selector' | 'web_researcher', RoleSpec>;
                   // web_researcher only when an Anthropic researcher model is configured;
                   // the critic resolved on a different provider from the writer (rule 10)
  deep: {
    research_tools: Array<{ name: string; description: string; input_schema: object }>;
    research_allowed: boolean;          // budget level allows research
    researcher_max_steps: number;       // 8, 14 in discovery
    precheck_max_steps: number;         // 6
    precheck_top: number;               // 6
    web_searches: number;               // 5, charged up front
    web_search_usd: number;
  };
}
```

- **Phase texts come from ally-be.** Each phase calls the read tool `strategy_context { part:
  'research' | 'writer' | 'critic' | 'questions', reopen? }`, rendered by the in-process engine's own
  code when the phase starts, so both engines read the same text.
- **Deep-only writes** (refused to other run kinds): `apply_revision` (the writer's revision through
  the in-process code; decided elements become reopen proposals, rule 3), `record_review` (the critic's
  issues replace the last critic's), `renew_token` (a fresh 15-minute token, for at most 3 hours from
  the run's start). Call ids: `{run}:ev:*`, `:revision`, `:review`, `:publish`, `:retire`, `:bench`.
- **`propose_questions { keepOrder: true, replaceBench: true }`** benches the drafts in the graph's
  rank order (near-duplicates dropped); drafts research answered are refused (rule 4).
- **ally-be keeps** the answers counter (`answersSinceDeepPass = 0` for a deep pass), the bench
  refill, postponing re-checks the new bench asks about, and `discoveryCompletedAt`.

### Code questions (P8, shared by any agent on the gateway)

`ask_code_question { question, repos? }` (write) reserves $0.50 from the run, records a row in
`agent_code_questions` and dispatches `.github/workflows/agent-code-question.yml` (read-only opencode
on master; at most 2 a run). The runner calls back with the service key:

- `GET /v1/agent-gateway/code-questions/:id/prompt` → `{ id, question, repos }` (running rows only)
- `POST /v1/agent-gateway/code-questions/:id/answer` `{ answer, citations: ['path:line'], confidence }`
- `POST /v1/agent-gateway/code-questions/:id/failed` `{ error }`
- `POST /v1/agent-gateway/code-questions/:id/cost` (opencode-usage.py output) → one `llm_usage` row

The answer is stored on the row and handed to the asking agent's handler; the Strategy Agent stores
it as `code` evidence, which a later pass finds with `evidence_search`.

## Socket

The namespace is `/strategy-agent` (Socket.IO, the same auth as the other admin sockets). Events carry ids only; refetch over REST.

| Event | Payload | Refetch |
|---|---|---|
| `feed.updated` | `{ at }` | `GET /state` |
| `document.updated` | `{ version }` | `GET /document` |
| `state.updated` | `{ at }` | `GET /state` |

The tab also polls `GET /state` every 30 s.
