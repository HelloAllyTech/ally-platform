# Chunk 14: Agent gateway and source tools

**Read first:** `CONTEXT.md` rules 1, 3, 8 and 9; `port-langgraph.md` §2–§3; `notes/CHUNK-13-NOTES.md` (the contract file and the harness's rule-3 fake); `docs/debrief-harness/CONTRACT.md`
§2 (gateway tools and the token); `ally-be/src/debrief/controller/debrief-gateway.controller.ts`,
`ally-be/src/debrief/service/debrief-run-token.service.ts`; `ally-be/src/strategy-agent/tools/strategy-tools.service.ts`
and `util/strategy-fence.util.ts`; for the code tools, `ally-be/src/builder/service/builder-github-read.service.ts`,
`builder/service/builder-interview-tools.service.ts` and `pm-agent/lane/pm-lane-tools.service.ts`.

## Goal

One ally-be route that any agent in ally-ai calls to read Ally's data or write to its own tables,
with the Strategy Agent as its first user. The Debrief gateway shows the pattern. This chunk builds
it as a **shared module**, without changing Debrief.

## Build

1. **A shared gateway module** in ally-be (location decided in the chunk; `llm-agent` is a
   candidate), with:
   - `POST .../tools/:name` with `Authorization: Bearer <run token>`;
   - an HS256 token signed by ally-be with claims `{ agent, runId, tools: [...], exp }` (15 minutes),
     and a secret per agent or one shared secret (decide and record it);
   - checks on every call: signature, expiry, the tool is in the token's list, the run exists and is
     running;
   - **refusals are answers** (`{ refused: "<reason>" }`), logged on the run's step records;
   - each agent registers its tools and fence in its own module.
2. **The Strategy Agent's read tools behind it:** every tool in `strategy-tools.service.ts` keeps its
   name, input and output (`manual_search`, `manual_read`, `code_search`, `code_read`, `code_tree`,
   `wiki_search`, `wiki_read`, `analytics_ask`, `ux_friction`, `known_bugs`, `roadmap_search`,
   `interview_summaries`, `business_numbers`, `roleplay_themes`, `evidence_search`, `target_orgs`).
   The fence and the scrub run in ally-be, exactly as now.
3. **Write tools, scoped to `strategy_*`:** `add_evidence`, `propose_element_change`, `raise_issue`,
   `propose_questions` (drafts for the bench), `publish_version`, `report_progress`. Rule 3 is
   enforced here in code: a change to a `decided` element from the agent is refused, and becomes a
   proposal to reopen it as a question.
4. **One set of code tools (P8).** Code search exists three times today: the Strategy Agent's
   `code_search`/`code_read`/`code_tree`, Builder's interview tools (`github_search_code`,
   `github_read_file`, `github_repo_tree` on `BuilderGithubReadService`) and the PM-agent lanes, which
   reuse Builder's. Make one implementation (start from `BuilderGithubReadService`: it already handles
   line ranges and files over 1 MB) and point all three callers at it. Tool names, inputs and outputs
   stay as each caller has them, so no prompt changes. Add one quick tool that reads the repo
   knowledge packs and capability catalogue `builder-context-refresh` already stores, so "does X
   exist?" is often answered without a search.
5. **The contract file** shared with chunk 13's fake gateway: `evals/strategy-agent/contract/gateway-tools.json`
   (built in chunk 13: one schema per tool for input and result, plus the refusal and failure
   shapes, in a small JSON Schema subset; see `docs/strategy-agent/notes/CHUNK-13-NOTES.md`). Add
   ally-be tests that read it: every registered tool is in the file and each tool's result for a
   test input fits its schema. The read tools' shapes were copied from today's code. The six write
   tools are provisional: build them to the file, or change the file and the harness's tests
   (`ally-ai/tests/core/strategy_eval/`) in the same PR.
6. **Fence tests move with the tools:** no gateway tool can reach a denied table or column
   (`spec.md` §5.2), and an unknown tool or a tool outside the token is refused.

## Not in this chunk

Any ally-ai code, any change to the current engine's behaviour, and any change to Debrief.
The current engine keeps calling the tools in-process.

## Done when

- Calling each tool with a valid token returns what the in-process tool returns for the same input
  (a test per tool), and tools outside the token are refused.
- Writes respect rule 3 (tested).
- Builder's interview-tool tests and the PM-agent lane tests pass unchanged on the merged code tools,
  and only one code-search implementation is left in ally-be.
- Debrief's gateway tests pass unchanged.
- `ally-be/DATA_SCHEMA.md` and the concept card are updated if anything new is stored or gated.
- `notes/CHUNK-14-NOTES.md` <!-- docs-path-lint: planned --> covers the module layout, the token decision, how the Hub will register
  its tools, and open questions.
