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
  roles: Array<{ role: string; label: string; defaultTier: 'fast' | 'reasoning' }>;
}
```

### `PATCH /v1/strategy-agent/settings`

Takes any subset of the editable fields above. Returns the same shape as `GET`.

### `GET /v1/strategy-agent/budget`

Returns `StrategyBudgetView`.

### `GET /v1/strategy-agent/runs?limit=20`

Returns `{ runs: Array<{ id, kind, trigger, status, spentUsd, error, startedAt, finishedAt, createdAt }> }`.

## Socket

The namespace is `/strategy-agent` (Socket.IO, the same auth as the other admin sockets). Events carry ids only; refetch over REST.

| Event | Payload | Refetch |
|---|---|---|
| `feed.updated` | `{ at }` | `GET /state` |
| `document.updated` | `{ version }` | `GET /document` |
| `state.updated` | `{ at }` | `GET /state` |

The tab also polls `GET /state` every 30 s.
