# Chunk 10r: Research reads the Context Library

**The gap (2026-12-11):** the interview researcher could look up what Ally has and what its users
do (chunk 10o), but not how a thing is best done. "How should we measure success?", "what scope?",
"what are the risks?" went to a person even when Ally's own guidance answers them, so fewer
questions closed by research and fewer cards came with a recommended answer (chunk 10q).

## What changed

- **A research tool, `context_library_search`** (`interview.constants.ts` `HUB_SOURCE_TOOLS`,
  its definition in `HUB_SOURCE_TOOL_DEFS`, answered by `HubResearchSources` in
  `interview/research-sources.service.ts`). It takes `queries` (1 to 4 short situational
  searches) and returns compact items: the code, a title (`Context Library <CODE>: <statement>`),
  the collection's card as text, the band, and `sourceRef: context:<CODE>`, set by code. At most
  8 items a search and 4 searches a run (`CONTEXT_RESULTS_LIMIT`, `CONTEXT_SEARCHES_PER_RUN`,
  counted in process). A failed search answers `ok: false` and says it tells nothing about what
  the library holds. The research trail reads "Searched the Context Library · 2 guidance items
  (FP-0142, BL-0007)".
- **Retrieval:** `RetrievalContextLibrary` calls `ContextRetrievalService.search` as a new use
  case, **`product_hub`** (`context-use-cases.constants.ts`): by default the engineers' set of
  Ally's own guidance (First Principles, Learning Design, Builder Lessons, Bug Hunter Notes,
  Product Outcomes). The Ally Guide Library, the Content Catalogue (the two collections that hold
  organisations' items), Debrief Guidance and Character Insights lock it out on their profiles
  (`neverGrantTo`), so Settings can never grant them. No grant rows: a use case without rows reads
  its defaults, and Context Library → Settings can change them. Searches are logged in
  `cl_retrievals` under `product_hub` with session `product_hub:<runId>`.
- **No model call of the Hub's own.** The search is `fast` (retrieval and fusion only, no
  `context-library-rerank` call). The only model call behind it is ally-ai's query embedding, the
  shared `corpus-embedding` row (OpenAI `text-embedding-3-small`) that every library search uses;
  it has no `product_hub_` usage label, and none can be passed without new plumbing in the
  retrieval service.
- **Readable source:** wherever a finding's source is shown, `context:FP-0142` reads
  "Context Library · FP-0142": the idea's checks and the case-so-far panel (admin
  `pages/ProductHub/sourceRefs.ts`, linked to `/context-library?chunk=FP-0142`), "Backed by"
  (`contextLabel` in `old-roadmap.rules.ts`) and the PRD document's sources (`sourceOf`, with the
  same link).

## The rule

Context Library items are general best practice, not evidence about Ally's users. `context` is
in `SOURCE_CLASS_PREFIXES` and in `WEAK_SOURCE_CLASSES` beside `web`: an item may back findings
and proposed answers on any check (a `source` or `answer_and_source` rule counts it as a source),
but `two_sources` ("Backed by evidence, or a plan to gather it") is never met by Context Library
sources alone, with web sources, or with a person's answer. ally-ai's
`app/core/product_hub/fake_gateway.py` mirrors the two lists (its test in
`tests/core/product_hub/test_interview.py`); ally-ai's tools need no change, since they come from
the gateway.

## Prompts

The three researcher defaults (`ally-be/src/prompts/product_hub/interview_researcher.txt`,
`strategy_fit_researcher.txt`, `prd_researcher.txt`) gain one paragraph: what the Context Library
holds, to use it for how (approach, scope, measuring success, risks) and to back a proposed answer,
and never as evidence that users need something. The live text is in the Skills Store: the same
paragraph must be added to `product_hub_interview_researcher`, `product_hub_strategy_fit_researcher`
and `product_hub_prd_researcher` (`prompts` CLI, `ally-be/docs/prompts-api.md`). No variable
changes, so the text can be published before or after the deploy; until it is, the tool is offered
but the live prompt doesn't mention it.

## How to test

- `cd ally-be && npx jest src/product-hub/test/context-library-source.spec.ts
  src/context-library/profiles` (the rule, shaping, the fence, the per-run cap, the use case and
  its locks, other use cases unchanged).
- Admin: `npx vitest run --config apps/ally-admin-dashboard/vite.config.ts
  apps/ally-admin-dashboard/src/pages/ProductHub` (`sourceRefs.test.ts`).
- Live: start a deep pass on an idea with a "how will we measure success" check; the trail shows
  "Searched the Context Library", and a finding citing an item shows "Context Library · <CODE>".
  The evidence check stays open unless an Ally-internal source or an evidence plan backs it.

## Storage

No migration. No writes to existing tables beyond the Context Library's own search log.

Manual: none — research source only (the Hub is Dark and owner-only; the Manual has no Hub page).
