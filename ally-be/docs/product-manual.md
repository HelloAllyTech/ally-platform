# Product Manual (admin → Roadmap → Product Manual)

A read-only, searchable, cross-linked guide to the whole product for Ally staff, plus a chat that is
grounded in it and a drafts tray that saves rough ideas to the user's roadmap drafts. The manual lives
**only in the database** — the monorepo and the developer wiki are public — so no manual text is ever
committed. Code, migration and this doc are committed; content is imported.

Scoped in a six-round interview with the product owner (2026-11-25). Decisions that shape everything:

| Decision | Choice |
|---|---|
| Where | Sub-tab under Roadmap, working title **Product Manual**; route `/roadmap/manual[/:slug]` |
| Access | All staff with the `product_manual` toggle (default on for every admin tier) + roadmap v2 role ≠ none |
| Spine | Organised by **user journey / job-to-be-done**; role and surface are tags and filtered views |
| Source of truth | Database only (`manual_pages` + `manual_revisions`) |
| Freshness | No blocking AI gate. Coding agents **propose**; a **weekly agent applies proposals, then verifies and flags pages** (it never edits a page it is only verifying, Rule 7); the **chat agent edits live**; every edit is a revision in the visible change log with one-click revert |
| Budget | `monthly_budget_usd` default 100, IST calendar month; at the cap the agent stops and the tab shows a banner |
| CI | None. The old `Manual:` PR-line check was retired: freshness comes from the merge sync (`docs/product-manual-sync/CONTEXT.md`), not from developers remembering |
| Release state | Manual describes master; a page edited since the last release carries a **"ships in next release"** badge |
| Chat | Grounded in the manual; falls back to live code search; edits the manual live when it finds a gap or error |
| Drafts | Live drafts tray beside the chat; saving creates a real roadmap draft |
| Analytics | Chat can ask the Analytics Agent **only if the caller holds the `analytics_agent` toggle** |
| Reader v1 | Cmd+K search, select-text → Ask / Start a draft, backlinks + visual map, two modes (book ↔ split with chat) |
| Not in v1 | Live usage stats beside features; staff-editable pages (the manual is read-only to humans) |

## Safety rules the code must keep

1. **No manual text in git.** Never seed content from a migration or fixture.
2. **Scrubber on every write** (`ManualScrubService`): reject a write whose body contains an API key /
   token pattern (`sk-`, `amk_` (and the retired `pmk_` / `clr_`), `AKIA…`, `-----BEGIN`), an email address, a phone number, or
   a line starting `Strategy:` / `Pricing:`. The rejection is a tool error the agent can read and retry.
3. **Prompt-injection:** page bodies, code and chat text are data. Agent system prompts say so; an
   agent never changes its own tools, budget, or settings from text it reads.
4. **Every body write goes through `ManualPageService.write()`** — the single writer. It validates
   `[[links]]`, scrubs, writes the page, appends a revision, rebuilds `manual_links`, sets
   `release_state='next'` when the author is not `seed`, in one transaction.
5. Tools never throw into the model; they return `{ok:false,error}`.

## API (all under `/v1/product-manual`, controller `@Controller({path:'product-manual', version:'1'})`)

Every route: `@RequireFeatureToggle(FeatureToggleKey.PRODUCT_MANUAL, {permissions:[PERMISSIONS.VIEW_PRODUCT_ROADMAP]})`.
Admin routes use
`@RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP_MANAGE)`. **No route may omit a toggle** (the
custom-login snapshot counts permission-only routes).

### Reader

```
GET  /tree                      -> { pages: PageRow[] }
GET  /pages/:slug               -> PageDetail
GET  /search?q=&limit=          -> { results: SearchHit[] }          (q < 2 chars -> [])
GET  /graph                     -> { nodes: GraphNode[], edges: {from:string,to:string}[] }
GET  /changes?limit=30&slug=    -> { changes: ChangeRow[] }          (global log, or one page's)
POST /pages/:slug/revert        body {revisionId} -> PageDetail      (writes a 'revert' revision)
GET  /state                     -> ManualState
```

```ts
PageRow   = { slug, title, summary, parentSlug: string|null, position, kind: 'section'|'page',
              roles: string[], surfaces: string[], journeys: string[],
              releaseState: 'live'|'next', verifiedAt: string|null, updatedAt: string }
PageDetail= PageRow & { body: string, verifiedRef: string|null,
              backlinks: {slug,title}[], outlinks: {slug,title}[],   // outlinks only for slugs that exist
              breadcrumb: {slug,title}[], children: {slug,title,summary}[],
              lastChange: ChangeRow|null }
SearchHit = { slug, title, parentTitle: string|null, snippet: string /* HTML, only <mark> allowed */, rank }
GraphNode = { slug, title, parentSlug: string|null, kind }
ChangeRow = { id, slug, pageTitle, at, authorKind, authorLabel: string, reason, revertOf: string|null }
ManualState = {
  agentState: 'disabled'|'idle'|'running'|'budget_exhausted',
  banner: string|null,            // user-facing sentence when paused/exhausted, else null
  budget: { monthlyBudgetUsd, spentUsd, reservedUsd },
  lastRun: ManualLastRun|null, nextRunAt: string|null,
  openProposals: number, openGaps: number,
  analyticsAvailable: boolean,    // caller holds analytics_agent
  canAdminister: boolean,         // caller holds product_roadmap_manage
}
```

Search uses `websearch_to_tsquery('english', $q)` against `search_vector`, ranked with `ts_rank_cd`,
`ts_headline(... StartSel='<mark>', StopSel='</mark>', MaxFragments=1, MaxWords=24)`. The headline is
built from escaped text so only `<mark>` survives. Fall back to `ILIKE` on title when the tsquery is
empty (a query of only stop-words).

### Chat

```
GET    /conversations           -> { conversations: {id,title,updatedAt}[] }       (caller's own, newest first)
GET    /conversations/:id       -> Conversation  (messages + drafts)               (404 if not the caller's)
DELETE /conversations/:id       -> 204
POST   /chat/stream             body { conversationId?: string, message: string,
                                       context?: { pageSlug?: string, selection?: string } }
                                -> text/event-stream
POST   /drafts                  body { conversationId, draftId, text?, title? } -> { code: string }
POST   /drafts/dismiss          body { conversationId, draftId } -> 204
```

`message` ≤ 4000 chars, `selection` ≤ 1500. One conversation = one SSE stream at a time (Redis lock
`product-manual:chat:<id>`, 5 min TTL, else 409).

SSE events (JSON `data:`; the frontend's `readSse` parses `event:` + `data:`):

| event | data |
|---|---|
| `meta` | `{ conversationId, messageId }` — first |
| `activity` | `{ id, label }` e.g. "Reading Running a roleplay" |
| `activity_done` | `{ id, summary, ok }` |
| `token` | `{ text }` — answer text delta |
| `citation` | `{ slug, title }` — a manual page the answer drew on |
| `draft` | `{ id, title, text, relatedPages: {slug,title}[] }` — a tray card (not yet saved) |
| `page_edited` | `{ slug, title, revisionId, reason }` — agent edited live |
| `error` | `{ message }` — then stream ends |
| `done` | `{ messageId }` — last |

`POST /drafts` calls `RoadmapDraftService.create(userId, {text, captureMode:'typed'})`; the text is the
draft body followed by a blank line and `Related manual pages: <slug>, <slug>` when there are any.
It stores `savedCode` on the tray card. A user without the roadmap `idea` role gets the service's 403.

### Admin

```
GET   /admin/settings          -> { enabled, monthlyBudgetUsd, ... }          (PRODUCT_ROADMAP_MANAGE)
PATCH /admin/settings          body { enabled?, monthlyBudgetUsd? (1..2000) }
POST  /admin/run               -> { runId }   run-now; same budget guards; 409 if already running
GET   /admin/runs?limit=10     -> { runs: Run[] }
GET   /admin/proposals?status= -> { proposals: Proposal[] }
POST  /admin/proposals/:id/dismiss
POST  /admin/import            body { pages: ImportPage[], mode?: 'upsert' } -> { created, updated, unchanged, errors: string[] }
POST  /admin/mark-released     -> { cleared: number }   release_state 'next' -> 'live' for every page
```

`ImportPage = { slug, title, summary?, parentSlug?, position?, kind?, body?, roles?, surfaces?, journeys? }`.
Import goes through `ManualPageService.write()` with `authorKind:'seed'` (does not set `next`); it
upserts by slug, skips identical text, returns per-page errors rather than aborting. Max 200 pages per
call, 200 KB per body.

### Proposal tools (coding agents)

Coding agents reach the manual through the one Ally MCP (`POST /v1/ally-mcp/mcp`, `src/ally-mcp`), with a
personal `amk_` key made in the admin profile menu → **Connect Claude Code** with the Product Manual ticked
(the owner needs the Roadmap Manage toggle; checked on every request). The tools live in
`ManualMcpToolsService`, which the Ally MCP routes each call to. The manual's own `POST
/v1/product-manual/mcp` and its `pmk_` keys (`manual_agent_keys`) were retired by migration
`1996000000000-DropPerToolMcpKeys`; a proposal's `key_id` now records the `amk_` key's id.

Tools: `search_manual {query}`, `read_manual_page {slug}`, `list_manual_pages {}`,
`propose_manual_change {kind: 'edit'|'new_page'|'gap', pageSlug?, summary, detail?, prRef?}` →
`{ok, proposalId, trailer: "Manual: proposal <id>"}` (the trailer is no longer required in a PR; a proposal is now just an optional note of intent). **No tool edits a page.**

## Agents

Two LLM tasks, both new `LlmTask` members with rows in `ai-task-registry.constants.ts` (tier REASONING,
provider/model resolved through `LlmTargetResolverService`, same as the PM agent):

- `PRODUCT_MANUAL_CHAT = 'product_manual_chat'` — the chat agent.
- `PRODUCT_MANUAL_AGENT = 'product_manual_agent'` — the weekly agent.

Spend is read from `llm_usage` where `task LIKE 'product_manual\_%'` for the IST month
(`ManualBudgetService`, modelled on `PmAgentBudgetService`), so chat spend and weekly spend share
one cap. The chat refuses to start a turn when the month is exhausted **for its edit tool only** —
reading and answering stay available (cheap), edits are withheld and the agent says so.

### Chat agent tools (`ManualChatToolsService`)

`search_manual`, `read_manual_page`, `search_roadmap` (overlap + status via `RoadmapItemReadService`,
the seven stage words: Rough idea / Drafted / Planning / Planned / Building / Released / Not pursuing; codes as IDEA-nnnn), `github_search_code`,
`github_read_file`, `github_repo_tree` (via `BuilderGithubReadService`, monorepo allow-list),
`analytics_ask` (only when the caller holds `analytics_agent`; 90 s deadline; via a new
`AnalyticsAgentService`-side helper), `edit_manual_page {slug, newBody, reason, sources[]}` (live edit via
the single writer, emits `page_edited`), `create_manual_page`, `propose_draft {title, text,
relatedSlugs[]}` (emits `draft`; nothing persisted), `log_gap {question, pageSlug?}` (writes a `gap`
proposal). Max 10 tool iterations per turn.

System prompt rules: answer from the manual first and cite pages; if the manual is silent or looks
wrong, search the code, answer from what the code says, **say which part came from code**, then fix the
page; think like a product partner (ask one sharp question, name trade-offs, check
`search_roadmap` before proposing a draft); drafts are rough — never expand into a full opportunity;
never write secrets, strategy or personal data into a page.

### Weekly agent (`ManualWeeklyAgentService`)

A **daily proposals-only pass** (`product-manual-daily-proposals`, shared `daily` tick, 00:05 UTC) applies open proposals so a change does not wait for Monday: it does nothing while the agent is off or the queue is empty, checks no page, and shares the run lock (it never overlaps the weekly run). The full run is registered on the shared `weekly` scheduled-task tick (Mondays 02:00 UTC) via
`scheduledTaskRegistry.register('weekly', 'product-manual-weekly', …)`. A run: advisory lock + the
`uq_manual_runs_one_running` index; skip if disabled or budget exhausted (records a `skipped` run);
per-run cap = `min(remaining month, monthly/4)`; work order = **every open proposal that is due** (`ManualProposalService.listDue`: untried ones oldest first, then ones the agent left open more than `PROPOSAL_RETRY_DAYS` (3) ago; own cap `MAX_PROPOSALS_PER_RUN`, not counted against the page allowance), then pages: those with the oldest
`verified_at` (never-verified first), then pages whose last revision is older than the newest code in the
matching surface. **Pages are verify-only (Rule 7); proposals are applied.** For a proposal item the agent gets the edit tools, reads the page and the code, writes only what the proposal states, then `apply_proposal`. It dismisses one only on evidence and otherwise leaves it open (rule 8). For each page: read the code it describes, then
`mark_verified`, or `flag_discrepancy` for one sentence the code contradicts. On a page item it has no edit tool.
Stops cleanly when the cap is reached; leaves a one-paragraph summary on the run and on
`manual_settings.last_run`. `POST /admin/run` runs the same code.

Each work item is handed the page text, the likely code folders for its surfaces and a step budget
(`MANUAL_WEEKLY_LIMITS`: 16 steps, at most 8 code lookups), so no step is spent reading the page. A page is
"checked" only when the agent calls `mark_verified`; a flagged page (`outcome: 'flagged'`) is not. Each item's outcome is kept in
`manual_runs.item_log` (with the ordered list of tools it called) and returned as `itemLog` by `GET /admin/runs`; the first production run verified
nothing at 8 steps a page and only totals were stored, so the reason could not be read back.

The lookup limits are enforced in code, not left to the prompt: after 8 code lookups or 3 manual lookups for a
page (`MAX_CODE_LOOKUPS_PER_PAGE`, `MAX_MANUAL_LOOKUPS_PER_PAGE`) a further lookup is refused with an instruction to
decide (`mark_verified`, `flag_discrepancy`, or stop and say what could not be found). Every attempt counts,
including a failing one; edits, `mark_verified` and proposal tools are never limited. The second production run
(12 steps, prompt-only limit) used every step on 22 of 25 pages and checked none. With the limit enforced at 4 code
lookups the third run checked 7 of 25 and 18 ran out of lookups, so the budget is now 8 (cost about doubles, to roughly
$0.40 a run). A page the agent works on is stamped `last_attempt_at`; pages tried in the last 14 days
(`ATTEMPT_COOLDOWN_DAYS`) queue behind untried ones, so pages it cannot finish stop blocking the rest. They are retried
after, never dropped.

## Frontend (ally-web admin dashboard)

The admin dashboard's page lives in the `pages/Roadmap/manual/` folder of `ally-web`. Carbon + IBM Plex
Serif (`.ally-v2` tokens), framer-motion through the shared motion helpers (always honouring the reduced-motion
preference), SSE through the shared chat-stream reader, and one RTK Query slice (`ApiEndpoints.PRODUCT_MANUAL`,
`TAG_TYPES.PRODUCT_MANUAL*`). The contract above is the only coupling to the backend.

## Files

```
ally-be/src/product-manual/
  entity/                          seven entities
  product-manual.module.ts         core: page writer, search, graph, changes, scrub, budget, state, settings,
                                   import, proposals; reader + admin controllers
  product-manual-agent.module.ts   agents: chat (SSE), conversations, shared loop runner, weekly agent,
                                   scheduler registration, run-now; imports the core module
  controller/  service/  dto/  constants/  util/  type/  test/
ally-be/src/database/migrations/1988600000000-CreateProductManual.ts
```

## Shapes the first draft left open

- `GET /conversations/:id` → `{ id, title, createdAt, updatedAt, messages, drafts }`. A message is
  `{ id, role, text, at, citations?, edits? }` (the body field is `text`); `edits` are
  `{ slug, title, revisionId, reason }`. Activity lines exist only in the live stream and are not stored.
- `ChangeRow.id` is the revision id; `POST /pages/:slug/revert` restores **that** revision's text as a new
  revision (history is never rewritten).
- Search `snippet` is text with `<mark>` markers, HTML-escaped: decode `&amp; &lt; &gt; &quot; &#39;`.

## Rules proven by live testing

These came from running the agents against the real model, not from reading code. Keep them when editing a prompt:

1. **No code access, no unsupported edits.** Without a GitHub token the weekly agent checks nothing (it was proposals-only
   before Rule 7) and the run says so; proposals and `gap` questions stay open.
2. **Evidence rule.** An edit that is not applying a proposal must cite a code file the agent actually read in
   this run or turn. Chat edit tools are not offered at all without code access.
3. **Truth, not polish.** "Needs confirmation:" lines are deliberate open questions; the agents never delete or
   tidy them unless they verified the answer in code. No renaming, retoning or restructuring for taste.
4. Tools that are not configured are not offered; a failing tool call is never retried with the same input.
5. A draft proposed in chat is a card in the tray; nothing reaches the roadmap until the user presses Save.
6. **An edit can't drop most of a page.** `edit_manual_page` replaces the whole body, and the fourth production run
   applied a proposal by sending the proposal's own text as the body: a 5,222-character page became 830. An edit to a
   page of 8+ lines (or 600+ characters) is now refused unless at least 60% of its non-empty lines survive and it keeps
   at least half its length (`pageLossRefusal` in `src/product-manual/util/manual-edit-guard.util.ts`). Small pages are
   free to rewrite; a real change (a row, a paragraph, a section) passes. Revert and import do not go through the tool.
7. **The weekly agent only verifies pages; it never edits one it is verifying.** Six of six live production edits were wrong: it judged a claim
   against one surface (web only, ignoring mobile), took "I did not find it" as "it is not there", and deleted true
   statements. So it has no `edit_manual_page`/`create_manual_page`, and it does not apply or dismiss proposals while verifying a page. Applying a **proposal** (a stated change, 2026-12-07) is allowed again: the proposal supplies the claim, so the model is no longer judging the page on its own reading of the code.
   When code it read contradicts one exact sentence it calls `flag_discrepancy` (exact sentence from the page, what the
   code shows, surfaces checked, files read this run), which files an `edit` proposal with `source = 'weekly_agent'`,
   deduplicated, for an admin; a page it flagged is never marked verified. Page changes come from the chat (an admin
   in the room) and from admins applying proposals. Re-running this against the live model is the only real test of
   the prompt.
8. **A proposal the agent cannot settle stays open.** The first daily pass (2026-12-08) dismissed 39 of 69 work items:
   31 straight after the lookup budget ran out, some having read no file (their code searches failed), and four after
   its own edit applying the proposal was refused. Valid proposals for released work were lost, with no reason stored
   and no way to reopen one. So `dismiss_proposal` now needs a `basis` and proves it (`checkDismissal` in
   `src/product-manual/service/manual-chat-tools.service.ts`): `already_on_page` with a sentence that is on the page as
   written, or `contradicted_by_code` citing a file read with `github_read_file` while working that proposal (not an
   earlier item of the run), refused once a lookup was refused for the budget. It is refused outright after any edit
   attempt on that item: the model judged it true. The basis, reason and evidence are stored in
   `manual_proposals.resolution_note`. Anything else leaves the proposal open: the run counts the attempt and
   `listDue` holds it back for `PROPOSAL_RETRY_DAYS`, behind proposals not yet tried. An admin can still dismiss any
   proposal by hand.

## Operating it

- **Release order:** ally-be first (migration `1988600000000`), then the admin app. The agent starts **off**; an
  admin turns it on in the manual's settings drawer. For verification work it needs `GITHUB_TOKEN`.
- **Content** is imported, never committed: `POST /v1/product-manual/admin/import` with `{ pages: [...] }`.
- **Coding agents:** make an Ally MCP key (admin profile menu → **Connect Claude Code**, Product Manual
  ticked) and run its **This computer** command, which adds the `ally` server at user scope; a cloud
  session uses the root `.mcp.json`'s `ally-cloud` server (`ALLY_MCP_URL`, `ALLY_MCP_KEY`). No PR line is
  needed: every merge to `master` is synced to the manual by the merge sync.
- **"Ships in next release"** clears with `POST /v1/product-manual/admin/mark-released`; no release workflow
  calls it yet.

Slug rules: `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 120. Link rule: `[[slug]]` / `[[slug|label]]`; a link to a
missing slug is allowed on write (the target may be about to exist) but is reported by `GET /pages/:slug`
as absent from `outlinks` and rendered by the frontend as plain text.

## Deviations

Core half (reader, admin, services), as built. Where the contract was silent or a detail had to give:

- **Breadcrumb** is the ancestors only, top-level first; it does not include the page itself (the page's own title is already the heading).
- **Banner** is `null` when the agent is `disabled` (it ships off, so that is a state, not a warning); the only banner is the budget-exhausted one. **`nextRunAt`** is `null` while disabled, otherwise the next Monday 02:00 UTC.
- **Revert** needs the roadmap Idea role or above (a read-only Viewer gets 403); every other reader route needs any role but `none`.
- **Errors from `ManualWriteError`**: `not_found` 404, `too_large` 413, `scrubbed` 422, `invalid` / `invalid_slug` 400. `POST /admin/proposals/:id/dismiss` answers 204 (404 when the proposal is not open). `POST /pages/:slug/revert` and the two admin POSTs answer 200.
- **Admin routes** live under `product-manual/admin` (`@Controller({ path: 'product-manual/admin' })`); the agent half registers `run` there too, the URL is the same.
- **Search headline**: `ts_headline` is given private control-character markers instead of `<mark>`; the fragment is HTML-escaped and only then are the markers turned into `<mark>` / `</mark>`. Output matches the contract (only `<mark>` survives); it cannot be forged by page text.
- **Spend** is every `llm_usage` row with `task LIKE 'product\_manual\_%'` (a superset of `product_manual_chat` and `product_manual_agent`). **Reserved** is the open part of running runs (`reserved_usd - spent_usd`), so spend already in `llm_usage` is not counted twice.
- **`ManualAuthor.revertOf`** (optional) carries the revision a revert copies. A metadata-only write (parent, position, tags) returns `changed: true, revision: null` and does not mark the page "next".
- **Import** is a single pass: `write()` does not need a parent to exist and stores links to missing slugs, so order within a batch does not matter. Express's JSON body limit (1 MB) bounds a real batch well below 200 pages of 200 KB.
- **Settings type**: `ManualSettingsService.get/update` return `ManualSettingsView` (numbers as numbers) from `src/product-manual/type/manual.types.ts`; the entity keeps the name `ManualSettings`. Extras for the agent half: `ManualSettingsService.recordLastRun`, `ManualPageService.markAllReleased`, `ManualStateService.listRuns`, `ManualChangesService.list`.
