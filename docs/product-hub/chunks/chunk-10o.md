# Chunk 10o: Research reads checkable sources

**The gap (2026-12-09):** the interview's deep research could read only the code, the wiki and the
capability catalogue. Evidence such as a language's roleplay error rate, a count of bug reports or
what users said in interviews could not be found, so the owner had to type it, and a typed answer
is not a source.

## What changed

- **New research tools** on the Hub's gateway (`interview.constants.ts` `HUB_SOURCE_TOOLS`,
  answered by `interview/research-sources.service.ts`). Read-only, no LLM call behind any:
  - `analytics_usage`: active learners (distinct people who practised a roleplay, [FP-1496]),
    completed roleplays over time, completed roleplays by language by month.
    `PlatformAnalyticsService.getOverview` and `LanguageMixAnalyticsService.getLanguageMix`.
  - `analytics_language_quality`: the language judge's severity-weighted errors per 100 judged AI
    turns, overall, by language and by dimension, with the judge version.
    `LanguageAnalyticsService.getLanguageQuality` (its error log is never read out).
  - `analytics_ai_spend`: estimated AI spend by AI task. `PlatformAnalyticsService.getTokenConsumption`.
  - `manual_search`, `manual_read`, `user_interviews`, `roadmap_search`, `ux_friction`: the Strategy
    Agent's own research tools (`StrategyToolsService.call`, with its data fence).
  - `bug_reports`: bug report counts by stage and the latest titles (first line, 140 characters;
    never the reporter, `reporterContext` or tenant), plus Bug Hunter's open findings.
  Ranges: `30d`, `90d` (default), `12m`. Aggregates are cached 15 minutes per window.
- **Web search** for outside facts. A deep pass with a `web_researcher` role runs Anthropic's
  server-side search (the Strategy Agent's provider and `webResearchTarget` pick, the cheaper
  Haiku), **at most 3 searches a run** ($0.01 each, charged to the run's cap), on the agent's own
  researcher prompt with a note that a web page is never evidence of what Ally's users need.
  ally-ai's code reads the pages from the provider's result blocks and records them through
  `hub_record_web_results` (at most 30 a run); a web finding counts only when it cites one.
  Behind the Hub setting **Research may search the web** (`product_hub_settings.researchWebSearch`,
  default on, Settings › People & decisions).
- **Source classes.** Every item a source tool returns carries a `sourceRef` whose prefix is its
  class: `analytics:`, `manual:`, `interviews:`, `bugs:`, `roadmap:` (old Roadmap items and UX
  signals), `web:`. Code, not the model, puts the cited item's `sourceRef` on the finding
  (`cleanFindings`, `SeenHit.ref`). Code and wiki findings keep their path refs (no prefix).
  Analytics refs read `analytics:<metric> /analytics?tab=…&range=… <from>..<to>`.

## Test organisations

Every analytics query the tools reach applies `analytics/util/test-tenant.util`; bug report counts
apply `excludeTestTenants('o."tenant_id"')` (the column; `tenantId` is only the entity's property, and the first release used it and failed every call). The Strategy Agent's `roleplay_themes` source was **not**
reused: its extraction samples sessions without excluding test organisations.

## Storage

One additive migration, `1995035000000-AddProductHubResearchWebSearch` (a boolean column, default
true). `down` drops it.

## Prompts

The three researcher prompts' defaults (`src/prompts/product_hub/*_researcher.txt`) now name the
new sources and say need evidence comes from analytics, interviews, bugs and UX signals, never code
or the web. The live text is in the Skills Store: the same change must be published there
(`product_hub_interview_researcher`, `product_hub_strategy_fit_researcher`,
`product_hub_prd_researcher`). Until then the tools are offered but the live prompt still says
needs can't be looked up.

## Not changed

Nothing outside the Hub: the Strategy module and the Analytics module only export two and one
existing providers more. The prefixes are chunk 10n's `SOURCE_CLASS_PREFIXES`
(`old-roadmap.rules.ts`), which `two_sources` reads through `sourceClassOf`; `web` is its weak
class. A test checks every ref these tools produce lands in its class there.

## Prod fixes (12-10, after be-v1.344.0)

A deep pass on a PRD read the language-quality and AI-spend analytics, sent findings citing them,
and recorded none (`recorded: 0`); `bug_reports` failed every call; and the open
`independent_evidence` check got no evidence-plan card (`asked: null, gapsLeft: 1`).

- **Findings citing analytics were dropped.** The gateway's data fence (`fenceScrubDeep`) rewrites
  what the model reads: an analytics ref's window `2026-09-11..2026-12-10` is 16 digits, so the
  phone pattern turns it into `[phone]`. `seen` keeps the hit as the tool returned it, so a finding
  citing the ref the model was given never matched. `cleanFindings` now matches a hit as stored or
  as fenced, and an analytics ref by its `analytics:<metric>` head; the finding keeps the real ref.
  `hub_record_research` answers `dropped` and `droppedReasons` (`unknown_check`, `no_text`,
  `no_source`, `source_not_returned`, `over_limit`), and ally-ai puts `sent`, `dropped` and
  `droppedReasons` in the research and web-research steps' logs.
- **Per-language quality.** Each judged language's item names it ("Hindi (hi-IN)"), and
  `analytics_language_quality` takes `languages` (names or codes) to narrow to them, keeping the
  overall rate and the by-dimension item.
- **`bug_reports`** filtered on `o."tenantId"`; the column is `tenant_id`.
  `research-sources.pg.spec.ts` runs the real SQL when `PRODUCT_HUB_TEST_DB` is set (read-only).
- **The evidence-plan card is due even after two asks.** A `two_sources` check with no source whose
  plan card was never asked is left out of `askedEnough` and listed in `evidencePlan`, and
  `checkQuestion` asks the plan card for it, so missing evidence never strands an idea. Once the
  plan card was asked, the check waits as before.
- **Web search moved to Gemini with Google Search grounding** (owner: Google models, not
  Anthropic; prod's Anthropic credit ran out). ally-ai's shared researcher makes up to
  `web_searches` grounded answers (one per question, the rest folded into the last), reads the
  pages from each answer's grounding metadata (`groundingChunks[].web`), records them as seen, then
  submits with no tools, citing only those. Fees: $0.035 a grounded request on Gemini 2.x, $0.014 a
  search query on 3+, reserved first and charged only when a search succeeds. The Strategy Agent's
  in-process web researcher does the same (`StrategyLlmService.research`,
  `ally-be/src/strategy-agent/util/web-grounding.ts`). `webResearchTarget` picks Gemini (Flash when
  cheaper, else Pro, or the owner's Gemini researcher pick). The Anthropic web path is gone.

Manual: none. The Hub is Dark and owner-only.
