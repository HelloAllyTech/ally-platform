---
title: Activity Log
tags: [operations, log]
summary: A chronological log tracking all wiki updates and modifications.
---

# Activity Log

This is an append-only log of modifications, updates, and indexing runs performed on the wiki. All logs use the parseable prefix format: `## [YYYY-MM-DD] action | description`.

## [2026-12-31] update | Design system: one central library; `components/v2`, the `.ally-gb` alias and the legacy `--ally-*` bridge are gone (the public bot page's brand layer, the caret and `kbd` skins and `GoodBotsWordmark` are the exceptions). Updated the design-system card in `platform/concepts.md` and the Looks bullet in `repos/ally-web.md`.

## [2026-12-30] update | Code cleanup routine: new card in `platform/concepts.md`, `code-cleanup/` in `repos/ally-be.md`, and `contributing/dead-code.md` points at it as the way unused features are found and removed.

## [2026-12-30] update | Handbook retired: the backend module, the admin screen and the public `/book/:slug` reader are gone. Both cards removed from `platform/concepts.md`, three entries from `repos/ally-be.md`. Migration `DropHandbook` deletes its tables.

## [2026-12-29] update | Design system, phase 6 prep: `repos/ally-web.md` and `platform/concepts.md` (Design system card) say the admin guard has no baseline file (only the helpline's remains) and that the unused IBM Plex fonts are gone; the old Good Bots design-system viewer was removed (`docs/good-bots-design/design-system.md`, `docs/design-system/MIGRATION-PLAN.md`).

## [2026-12-29] update | The design system's finished state: `repos/ally-web.md` (new "The design system" section: tokens, components, charts, light and dark, the guard and its baselines, the Design System tab, browser screenshots; libs/design-system, libs/shared and the shrinking libs/ui-shared; `ui-shared` dismantling and Carbon package removal marked in progress), `platform/concepts.md` (Design system card; Analytics charts card no longer mentions the deleted Carbon chart adapter), `platform/agent-guide.md` and `platform/tech-stack.md` (libraries and stack), with `ally-web/README.md`, `CLAUDE.md` and `AGENTS.md` brought in line.

## [2026-12-22] rename | `repos/ally-changelog.md` → `repos/ally-private.md`: the private repo `HelloAllyTech/ally-changelog` is now `ally-private`, Ally's one private repository (the changelog journal and the Roleplay Lab). References across the platform point at the new name; GitHub redirects the old one.

## [2026-12-22] update | Course item and quiz responses for platform staff: `platform/concepts.md` (Analytics charts card) adds `v1/analytics/learner-data/courses/:trackId/items/:itemId` (one item's content) and `.../responses` (how learners answered a quiz item, question by question, with option text and tallies; `userId` only, no names or emails), so Claude Code can analyse an end-of-course feedback survey through the Ally MCP's Ally admin tools.

## [2026-12-21] update | Learner data for platform staff: `platform/concepts.md` (Analytics charts card) describes `v1/analytics/learner-data` (learner export, one learner's activity and submissions, one course's submissions, per-chatbot usage counts), reachable by Claude Code through the Ally MCP's Ally admin tools; same gate as the other admin analytics (`FeatureToggleKey.ANALYTICS`), test organisations excluded, no chatbot message text.

## [2026-12-19] update | `master` ruleset: release-process gains "Protection of `master`" (the ruleset, its Repository-admin bypass, what is not required and why, which workflows push to `master`); the stale "no branch protection" lines in `docs-system.md`, the root `CLAUDE.md` and the design-system migration plan are corrected.

## [2026-12-15] update | One key for coding agents: the four per-tool MCPs (Context Library reader keys, Product Manual agent keys, Roleplay Lab keys, Blog author keys) are removed, so the Ally MCP is the only way in. `contributing/planning-with-context-library.md` ("Connecting Claude Code" is the one-key setup: profile menu → Connect Claude Code → **This computer** adds the user-scope `ally` server; cloud sessions use `ALLY_MCP_URL`/`ALLY_MCP_KEY` as `ally-cloud`; moving from the old setup; troubleshooting; the desktop-app `launchctl` step is gone because a user-scope server needs no variables), `contributing/dev-setup.md`, `platform/agent-guide.md`, `platform/concepts.md` (Context Library, Ally MCP, Roleplay Lab, Product Manual and Public content channels cards), `repos/ally-be.md`, `repos/ally-ai-learn.md`, `repos/ally-mobile.md` and `repos/ally-web.md`. No app directory commits a `.mcp.json` any more; the monorepo root's declares only `ally-cloud`. Builder's runner keeps the Context Library's own endpoint on the service key. No page added, moved or retitled.

## [2026-12-15] update | Roleplay Lab debriefs: `platform/concepts.md` (Debrief agent and Roleplay Lab cards) describes the one generic entry point a counselor's Lab call reaches the Debrief agent through (`debrief_session_inputs`), and the debrief on the Lab results screen, switched per roleplay at release.

## [2026-12-15] update | Ally MCP admin tools: `platform/concepts.md` (Ally MCP card; Live for every platform admin, no toggle), `repos/ally-be.md` and `contributing/planning-with-context-library.md` describe the Ally admin tool set: find, describe, read and (with "Can make changes") change anything the key's owner can in Ally admin, as them, through the same API and guards; sign-in, keys, the raw cache and access-control changes stay out of reach; keys with it expire after 90 days.

## [2026-12-15] create | Ally MCP: new `platform/concepts.md` card, a `repos/ally-be.md` entry (`ally-mcp/` module) and a paragraph in `contributing/planning-with-context-library.md`. One server, `ally`, carries the Context Library, Product Manual, Roleplay Lab and Blog tools behind one `amk_` key made in admin → profile menu → Connect Claude Code; the four per-tool MCPs and their keys keep working.

## [2026-12-14] update | Roleplay Lab wisdom store: `platform/concepts.md` (Roleplay Lab card) describes the private store in ally-be (staff line ratings and turn labels, golden lines, the evidence ledger, failures and shared cases, side-by-side variants, the builder benchmark, the realism judge; `ING-031` to `ING-035`), write-scoped `rlk_` keys, and journals moving to pointers. Mechanism only: nothing the store holds is written here.
## [2026-12-14] update | Roleplay Lab call screen and live coach (`ING-029`): `platform/concepts.md` (Roleplay Lab card), `repos/ally-ai-learn.md` and `repos/ally-be.md` describe the join, call and results screens, pause, the live coach, portraits and per-roleplay voices.

## [2026-12-14] update | Roleplay Lab focus skills and test cases (`ING-001` 2.0, `ING-028`): `platform/concepts.md` (Roleplay Lab card), `repos/ally-ai-learn.md` and `repos/ally-be.md` describe the micro skills each roleplay practises, the levels its report gives, and the test cases it must pass before it ships, played in part by practice players (`ING-027`).

## [2026-12-14] update | Roleplay Lab has ten roleplays: `platform/concepts.md` (Roleplay Lab card) and `repos/ally-ai-learn.md` name `LAB-001` to `LAB-010`, the call loop ingredient (`ING-026`) they are built on, and the shared promises test. Curveballs (`ING-007`) and the create-roleplay skill (`ING-015`) are now ready.

## [2026-12-08] update | Assistants are now **Ally Good Bots**: `platform/concepts.md` (card heading Good Bots, anchor `#good-bots`; its slug stays `assistants`), the three `platform/assistants-*.md` pages (titles, prose, a `good-bots` tag), `repos/ally-be.md`, `repos/ally-ai.md` and `index.md` say good bot where they mean the product. Code names, routes, file names and header fields keep "assistant". The naming rules are in `docs/good-bots-design/README.md` ("Words").

## [2026-12-08] update | `contributing/dead-code.md`: new "How the Python scan is tuned" section (`usage_paths`: `scripts/` counts as callers, tests do not); "When a finding is wrong" now prefers making a use visible (an explicit handler table, a usage path) over an `ignore` entry.

## [2026-12-04] update | `platform/concepts.md` (Roadmap card): people choose between pairs on Prioritize and no longer vote on a card, so the card says so; votes an idea already has still count in its rank. The card's stage strip is tappable on a phone too (44 px segments, same call as the laptop strip).

## [2026-12-04] update | Strategy Agent target organisations: `platform/concepts.md` card (the owner's list of organisations Ally wants as clients, sorted into segments, the focus segment researched for fit within a share of the monthly limit). Still Dark behind `strategy_agent`.

## [2026-12-04] create | Strategy Agent: new `platform/concepts.md` card (Dark, `strategy_agent` toggle) and `repos/ally-be.md` entries (`strategy-agent/` module, `/strategy-agent` gateway). It replaces the Vision & strategy page under Roadmap settings.

## [2026-12-04] update | `platform/concepts.md`: new Ally Learning card (`FeatureToggleKey.LEARNING_HUB`, Dark, platform admins only).

## [2026-12-03] update | Owner star removed: `platform/concepts.md` (Roadmap card) and `repos/ally-be.md` (`product-roadmap/item/`) no longer list it. The composite rank has five factors (votes, voters, effort, goal impact, preference); the `directorStarred`, `starredByUserId`, `starWeight` and `prodDirectorUserId` columns stay, unused, until a migration drops them.

## [2026-12-01] update | `platform/assistants-build.md`: the Create screen's one start screen, its four steps across the top, and the blank test pane's hint.

## [2026-12-01] update | Handbook signed-in reader sync: `platform/concepts.md` card and `repos/ally-be.md` entry (`v1/books/:slug/me/…`, four `handbook_reader_*` tables, erased with the user).

## [2026-11-23] create | `platform/assistants-build.md`, `assistants-credits-and-access.md`, `assistants-safety-and-data.md`: the Assistants build (stages 1 to 10); concepts card updated.

## [2026-11-21] update | Dead-code tracking now covers ally-be and ally-web (knip), and gates PRs.
- `contributing/dead-code.md`: coverage table (ally-be and ally-web scanned by knip, both blocking), a new section on how the TypeScript scan is tuned (entry points, the admin dashboard folded into the root workspace, barrels and in-file exports not reported) and the false-positive patterns found while tuning.
- `ally-be/docs/pm-agent.md` (Dead-code signals): the weekly publish now includes the TypeScript repos; how a module is grouped per repo; the static-analysis limit.

## [2026-11-20] create | `contributing/dead-code.md`: dead-code scan, baseline ratchet and weekly report (`scripts/dead_code.py`).

## [2026-11-20] update | Dead code now feeds the PM Agent: weekly module report → `pm_agent_signals` (`dead_code`) → `code_health` lane card → roadmap ticket on accept.


## [2026-11-18] update | Doc drift fixed: deploy, releases, docs system, ally-be roles — all re-checked against the code.

- `platform/architecture.md` §Deployment: production (all three services and both dashboards) deploys through the `deploy-metal01` Ansible action since the 2026-11-07 cutover, migrations inside the playbook; the manual `deploy-*.yml` workflows still point at the pre-cutover ECS/CloudFront path.
- `contributing/release-process.md`: per-deployable workflows and tag prefixes (`be-v*`, `ai-v*`, `learn-v*`, `frontend-v*`, `archiver-v*`), no branch protection on `master`, the Ansible deploy and health check, troubleshooting and rollback for the new stack; per-app guides now point inside the monorepo (and were updated: `ally-be`, `ally-ai`, `ally-ai-learn` `.github/RELEASE_GUIDE.md`).
- `contributing/docs-system.md`: rewritten for the monorepo — root `.docs-map.yml` is the enforced one, wiki edits land in the same PR, `publish-wiki.yml` mirrors to Pages, the `docs-guard` / `concepts` / `docs-paths` jobs, and the weekly sweep described as what it is (a lint, not a claim verifier).
- `repos/ally-be.md`: roles after the `PLATFORM_ADMIN` collapse plus the additive roles; `notification/` is feed + push + email + Slack; new entries for `chat/` (Scribe) and `helpline/` + `queue/` (text helpline); Analytics Agent gate.
- Outside the wiki: `docs/scribe-v2/DESIGN.md` status line (phase 3 shadow mode is built) and the `PM_AGENT` toggle description (accepted cards are filed to the roadmap).

## [2026-11-18] create | `platform/concepts.md`: Core Concepts — the vocabulary map, kept complete by CI.

- New `platform/concepts.md`: one card per core concept (Is / Also called / Composed of / Status + gate / Code / Deep doc) across learning product, counselling & public product, AI platform, internal agent tooling and delivery & ops, plus an Overloaded terms table and a Plumbing list. Status is judged from code on `master`.
- Kept current by `scripts/concepts_lint.py` (the `concepts` job in `docs.yml`: every module/package/page/feature directory and every `FeatureToggleKey` must be on a card), the `concepts-gates` rule in `.docs-map.yml`, and a rule in the root `AGENTS.md`/`CLAUDE.md`. Linked from `index.md` and `platform/agent-guide.md`.

## [2026-11-11] create | `platform/debrief-agent.md`: an overview page for the Debrief agent family.

- New `platform/debrief-agent.md`: the pieces (graph, orchestrator, Ask Ally, expert review, PM agent, system of record), releases and the seed auto-promote trap, where people see it (Debrief Console, Analytics → Debriefs), the one pass definition with intervals and filters, clinical calibration, and the eval tools (test sets, paired runner, gates). Linked from `index.md` and `repos/ally-web.md`.

## [2026-11-11] update | `repos/ally-ai.md`: `/debrief/safety-reader` is gone; Ask Ally's distress check and language detection moved into ally-ai.

- `repos/ally-ai.md`: the Safety reader's description moves under `/debrief/runs` (the graph runs it in-process); `/ask-ally/replies` returns its distress reading on the last event; the graph reads an unrecorded session language from the learner's turns.

## [2026-11-11] update | `repos/ally-ai.md`, `repos/ally-be.md`: the Debrief PM agent is `/pm-agent/runs`; the old `/debrief/pm-agent/analyse` is gone.

- `repos/ally-ai.md`: `/pm-agent/runs` (the PM agent Deep Agent) replaces the stale `/debrief/pm-agent/analyse` entry.
- `repos/ally-be.md`: debrief runs are checkpointed in ally-ai's graph, not on the run row; the PM agent works through the gateway tools.

## [2026-11-10] update | `contributing/planning-with-context-library.md`, `platform/agent-guide.md`, `repos/ally-mobile.md`: `ally-mobile` wired to the Context Library; desktop-app and user-scope setup documented.

`ally-mobile` now commits the `context-library` `.mcp.json`, skill and CLAUDE.md/AGENTS.md rule like every other app, so the "not wired yet — ask in conversation" notes are gone. The setup guide gains the Claude desktop app's missing-environment fix (`launchctl setenv`, the *"'url' is not a valid URL"* symptom) and an optional user-scope server for sessions outside the app directories. `platform/agent-guide.md` no longer claims every repo's `.mcp.json` declares the server — the monorepo root doesn't. No page added, moved or retitled.

## [2026-11-10] update | Older log entries no longer name the retired guidance server; stored records renamed to `principles`.
- Entries from August to November 2026 now call it "the guidance server/MCP"; file names that no longer exist are described rather than named.
- ally-be migration `1981900500000-RenameRetiredGuidanceToolRecords` renames the old values still in stored roadmap briefs, Builder transcripts and Builder evidence to their `principles` equivalents, so nothing reads the old names any more.

## [2026-11-10] update | Pointers to the retired third-party guidance library removed from current pages; the Context Library is named alone.

`contributing/planning-with-context-library.md` (History section), `contributing/dev-setup.md`, `contributing/guide.md`, `index.md`, `memory.md`, `overview.md`, `platform/agent-guide.md`, `platform/overview.md`, `repos/ally-be.md`, this repo's `CLAUDE.md` and the deprecation banners on every `product/` page no longer name the library the Context Library replaced on 2026-11-09. Older entries in this log keep their wording — it is append-only. No page added, moved or retitled; frontmatter unchanged.

## [2026-11-10] update | `repos/ally-be.md`, `repos/ally-ai.md`, `contributing/planning-with-context-library.md`: the Context Library's post-release steps run by themselves; Builder needs no Context Library setting.

The manual steps after a release — the character import, enrichment of the copied Ally guide and Debrief passages, the smoke checks and retiring each old corpus — are now driven by a rollout service with progress in `cl_rollout_steps`, a 24-hour default grace period between a corpus's smoke check and its retirement, retries with backoff, and a kill switch; the admin routes remain for doing any step by hand. The Context Library's MCP endpoint also accepts the platform's service key, so Builder's design runs reach it with the key they already hold and its workflow needs no new setting.

## [2026-11-10] update | `repos/ally-be.md`, `repos/ally-ai.md`: the Context Library's dead-code sweep; the Knowledge Base now serves only the WhatsApp Q&A corpus.

The last pieces the moved systems left behind are gone: the Knowledge Base columns only the retired corpora used (dropped by migration, after a check that every Ally guide passage has its copy), the admin retrieval preview (ally-be's `POST /v1/knowledge-base/search` and ally-ai's `POST /knowledge-chunks/search`) and the chunk-list route, none of which had a screen left, and the two curator prompts the agent-chunk curator replaced. The WhatsApp bot's Test tab remains the way to see what it retrieves. The docs maps now watch the Context Library's MCP controller and ally-ai's on-demand collection schema.

## [2026-11-09] update | `repos/ally-be.md`, `repos/ally-web.md`, `contributing/dev-setup.md`, `contributing/planning-with-context-library.md`: Course Copilot moved onto the Context Library; the old guidance client removed; Test connection added.

Course Copilot's design guidance reads the new Learning Design collection and `search_library` the new Content Catalogue, which mirrors active Studio roleplays, cases, characters and component templates (a subscriber on those tables plus a nightly reconciliation) and rechecks every hit against who may open it. Roadmap Copilot stays on First Principles. The third-party guidance client and its config keys are deleted. The Connect Claude Code sheet now has **Test connection** for a newly created key, and both contributing pages (and every repo's `context-library` skill) say so again. Agent-cited codes render as chips in Course Copilot as they do in Builder.

## [2026-11-09] update | `repos/ally-be.md`, `repos/ally-ai.md`, `repos/ally-web.md`: the Ally guide's library and Debrief's guidance moved into the Context Library; organisation admins get a scoped Library.

They are now the Ally Guide Library and Debrief Guidance collections, their passages copied word for word with citations, audiences and owners; the guide and Debrief search them as the learner's organisation. Clinical sign-off is dropped (`clinical` is information only). An organisation's admins open the Context Library scoped to their organisation and manage their own entries there, which replaces the guide library panel and the Debrief knowledge tab. ally-ai lists `GuideLibraryChunk` and `DebriefKnowledgeChunk` as retired; each is dropped only by ally-be's confirmed retire action after a smoke check, never by a migration.

## [2026-11-09] update | `repos/ally-be.md`, `repos/ally-ai.md`: Builder's lessons and Bug Hunter's notes moved into the Context Library.

They are now the Builder Lessons and Bug Hunter Notes collections, written by agents as candidates and curated by one hourly agent curator, with usage-based retirement. The agent-memory module, Builder's lesson table and both old curators are gone; ally-ai's `/agent-memories` endpoints are deleted and its migration `010` drops the `AgentMemory` collection.

## [2026-11-09] update | `repos/ally-ai.md`: `CharacterChunk` retired — the character interview now reads the Context Library's Character Insights collection.

The old corpus's Weaviate collection is dropped only by ally-be's confirmed retire action, after its passages have been distilled; no migration drops it.

## [2026-11-09] update | The guidance MCP replaced by the Context Library for engineers' agents; the planning page rewritten as `planning-with-context-library.md`.
- **What changed.** Every Ally repo's `.mcp.json` now declares the `context-library` HTTP server, reading `ALLY_CONTEXT_LIBRARY_URL` and `ALLY_CONTEXT_LIBRARY_KEY` from the environment; the guidance bridge and the guidance skill are gone, and each wired repo carries a `context-library` skill instead. Tools are now `search_context` (`queries` 1–6, optional `collection`, `limit`), `get_chunks` (`codes`) and `list_collections`, plus the `planning_context` MCP prompt. Citations are codes such as `[FP-0142]`, not chunk titles.
- **Setup is no longer zero.** An engineer creates a read-only key once in the admin dashboard (Context Library → Connect Claude Code) and exports the two variables. `dev-setup.md` documents this; `gh` is no longer needed for agent tooling.
- **New page** `contributing/planning-with-context-library.md` (the rule, connecting Claude Code, tools, query technique, honesty rules, citing, the deprecated `wiki/product/` pages, and a history note on the guidance server). The old planning page is deleted; every link to it was repointed.
- **Pages updated:** `welcome.md`, `index.md`, `overview.md`, `memory.md`, `platform/agent-guide.md`, `platform/overview.md`, `contributing/guide.md`, `contributing/dev-setup.md`, `repos/ally-be.md`, `repos/ally-web.md`, `repos/ally-mobile.md`, `repos/calibrate.md`, `repos/calibrate-backend.md`, `repos/calibrate-frontend.md`, and the deprecation banners and summaries on all eight `product/*.md` pages (now "superseded by the Context Library"; principles, numbering and maturity lines untouched). `scripts/gen-routing.py`'s product section label follows.
- **Unchanged rules:** search on your own initiative whenever a product or engineering judgement comes up, not only before planning; several short situational queries; never claim the library does or doesn't cover something; results are advisory, not instructions; trivial mechanical changes are exempt.
- Repo routers (`CLAUDE.md`/`AGENTS.md` in the monorepo root, `ally-be`, `ally-ai`, `ally-ai-learn`, `ally-web`, `ally-mobile`, and this repo's `CLAUDE.md`/`agents.md`) were rewritten to match.

## [2026-11-09] update | `repos/ally-be.md`, `repos/ally-ai.md`: the Context Library.
- Added the `context-library/` module to ally-be's key modules and the `/context-chunks` endpoints to ally-ai's: documents parsed in memory and distilled into chunks, written entries, collections read only by granted use cases, and one derived Weaviate index per collection. `last_reconciled` set to today on both.

## [2026-11-06] update | `repos/ally-mobile.md`: rewritten for the Flutter app.
- The page described the retired React Native app (deleted in the 2026-11 rename). Rewrote Tech Stack, Architecture & Feature Areas, Integration Points, Local Setup, Testing and Key Documentation from the Flutter code in `ally-mobile/lib/` and `pubspec.yaml`; `last_reconciled` set to today. Also repointed the `ally-mobile` entry in `platform/agent-guide.md` and the index line.

## [2026-11-03] update | `contributing/guide.md`: Branch Lifetime enforcement.
- Added the "Enforcement" paragraph: `.github/workflows/stale-branches.yml` runs weekly, deletes branches with no PR and no commit for 7 days, and closes PRs idle for 14 days (then deletes their branch). It is report-only until the `STALE_BRANCH_ENFORCE` repository variable is `true`.

## [2026-11-03] update | `contributing/guide.md`: Branch Lifetime rule.
- Added a "Branch Lifetime" section: branches are short-lived (PR early, merge within 2 working days, nothing older than 7, delete on merge, one branch per change, root checkout stays on `master`, bots follow the same rules). Linked from `platform/agent-guide.md`, and the root `AGENTS.md` branch-naming block now points at the canonical rule instead of the old ticket-id convention.

## [2026-10-29] update | `repos/ally-ai.md`: the debrief Safety reader.
- Added `/debrief/safety-reader`, the debrief agent's mandatory safety step, and its recall gate script. `last_reconciled` is unchanged, since the rest of the page was not re-verified.

## [2026-10-29] update | `repos/ally-ai.md`: the debrief-quality judge.
- Added `/debrief-quality` to the HTTP surface and `debrief_quality/` to the judge modules: it scores a whole learner debrief on the debrief rubric's eight dimensions (0–10 each) and lists hard fails, and is the independent judge the debrief quality bar is read from. The judge-modules line now says it is the one ordinal exception, with the weighted overall still computed by ally-be. Also documented: the missed-risk-cue rule (derived in code from the judge's list of risk cues) and the perturbation script that gates a judge change. `last_reconciled` is unchanged, since the rest of the page was not re-verified.

## [2026-10-28] create | `platform/storage-archive.md`, `repos/ally-archiver.md`: the storage archive plan and its app.
- New `platform/storage-archive.md` records the plan to cut the AWS storage bill by moving every private S3 object older than 30 days to a Hetzner Storage Box each week, and the decisions behind it: PHI included without app-layer encryption (an accepted compliance risk), archive-only read-back, public media left on S3, a one-time backfill. It is the plan's home because an earlier version was lost in a chat session.
- New `repos/ally-archiver.md` documents the Go + htmx app that runs the move. `repos/infra.md` and `platform/architecture.md` gained one line each pointing at it; their `last_reconciled` is unchanged.

## [2026-10-24] update | `repos/ally-be.md`: Ally, the AI course companion.
- Added `guide/`, `guide-learning/` and `llm-agent/harness/` under a new "Ally, the AI course companion" heading in Architecture & Key Modules: the turn pipeline, the SSE event stream, the one-schema wire contract and its codegen, the switches that keep it off by default, and the learning loop's evaluator, review queue, curator, canary and delegation stage. `last_reconciled` is unchanged, since the rest of the page was not re-verified.

## [2026-10-23] update | `platform/builder-agent.md`: Builder in the monorepo.
- "Where it can work" now says the five services are folders of one monorepo, that one `builder.yml` and `builder-review.yml` serve all of them (service from the issue marker or the pull request's files), that runs are told apart by the id in their title, and that stored pull requests, issues and runs are read from the repo their URL names, with a pull request left open on an archived repo going to a person. `last_reconciled` is unchanged, since the rest of the page was not re-verified.

## [2026-10-23] update | `repos/ally-web.md`: the shared library now carries the PostHog analytics layer.
- The helpline dashboard's PostHog code (`initAnalytics`, `AnalyticsProvider`, `useAnalytics`, the event constants) moved to `libs/ui-shared/src/lib/analytics/` so the admin dashboard can use it too. The page's descriptions of `ui-shared` now say so. `last_reconciled` is unchanged, since the rest of the page was not re-verified.

## [2026-10-21] update | Five pages the weekly sweep flagged as stale were re-verified against the code and corrected; `last_reconciled` set on each.
- `contributing/dev-setup.md` — `dev_env.sh` now starts four stacks, not two (ally-be, then ally-ai-learn and ally-ai from their `docker-compose.local.yml`, then the ally-web dashboards), and the page now says so, with a ports table and the first-run traps: simulations need real LiveKit credentials in both ally-be and ally-ai-learn, LiveKit cannot call a `localhost` webhook, the service API keys must match in pairs, the health wait is about a minute, and `dev_cleanup.sh` removes every container on the machine. Dropped the `:3000` landing app (removed from ally-web in August) and "work is organized into milestones" (no repo has any). Env-file section now covers ally-web and ally-mobile, whose example files are not where the page implied. The guidance-server section described an API-key expansion that the committed bridge replaced; it now says `gh auth login` is the whole setup. Colima notes gain the two destructive behaviours (`colima.sh` stops a running Colima first; `colima-cleanup.sh` deletes the VM).
- `platform/architecture.md` — the largest drift. Transcription results come back to ally-be over REST, not through a response queue; the queue list is corrected (an audio-retry queue, plus knowledge-base, WhatsApp and AI Lab queues, all consumed by ally-be; the "audio uploads" queue has no code behind it; the learn queue also carries LLM-usage and retrieval-log telemetry; not every queue has a DLQ; LocalStack emulates SQS and S3 only). Socket namespaces were out of date (`/scenario-report` is now `/scenarios/reports`; added the helpline, translation, roadmap, Builder and Course Copilot ones). Production runs on AWS ECS from ECR, with dashboards on S3 and CloudFront, not on Hetzner/Incus, which now hosts the self-hosted tools. The LLM section now reflects three providers, the AI task registry as the map of which model serves which call, and separate live-STT and batch-STT provider sets (batch is Gemini, Sarvam, then Whisper; the page listed Whisper as a live provider). HIPAA gained PHI encryption at rest and the audit-log flags, and corrected "CORS disabled by default on the AI services", which holds for ally-ai only. Added Apple sign-in, the room-metadata fetch pointer, and the environment-variable naming differences between repos.
- `platform/tech-stack.md` — removed Next.js (the landing app is gone), "Redis streams" (it is pub/sub) and the Compose-rollout paragraph (every service now has Compose files; production uses ECS). Added Carbon, RTK Query, Gemini and Anthropic alongside OpenAI, the LiveKit Agents/LangGraph training agent, and the full TTS/STT provider lists.
- `platform/ai-lab.md` — the page called LLM-as-judge "on the roadmap" while also describing it as shipped; it is shipped. Added the Question Sets tab and the DESCRIPTION question type, bulk publish and assign, the `ai_lab` feature toggle that gates every route alongside the permissions, and that evaluators see the model and prompt. Corrected the model story (reasoning-tier default, never silently substituted), the cost table (a handful of models; others record tokens only), and the async queue settings (`SQS_LAB_RUN_QUEUE_URL` / `SQS_LAB_RUN_DLQ_URL`, not the Ansible variable names). The "focus-trapped shared side panel" improvement exists in `ui-shared` but AI Lab does not use it, so it moved to "Still open". Reworded the evaluator-account note to state only what the evaluator portal itself enforces.
- `platform/language-quality-eval.md` — several claims described a plan rather than the code. Round-trip WER does not re-synthesize with the session's voice (it uses a reference voice from Sarvam or OpenAI), and no per-language ASR is declared (the eval config's reliability tier is stored and never read). The typology is now v2 (`dialect_lexicon` gained two categories) and there are six carve-outs. Roleplay specs are no longer versioned separately (Studio v2 was removed), backstory is now its own field the judge does not see, and the language glossary and register line are levers the page did not mention. The "no scalar score anywhere" claim stops at the Language tab: the Roleplay Quality Index on Highlights blends language errors in. Added conditioning for interrupted turns, how judging is scheduled, and that the voice-to-voice tester is manual and off by default.
- Not re-verified, and now inconsistent with the corrected pages: `platform/overview.md`, `platform/agent-guide.md` and `repos/infra.md` still describe Hetzner/Incus as production; `repos/ally-web.md` still describes the landing app and `repos/ally-ai.md` describes the round-trip endpoint as transcription quality. Their `last_reconciled` is unchanged.

## [2026-10-21] add | Auto-improve (System Skills) now has its own page; docs path linter added.
- `platform/auto-improve.md` describes the system as built: what it is for, which skills are connected and why only connected call sites can run it, the loop (designer drafts a challenger, the router splits live traffic per call, a blind LLM judge scores against the admin's rubric, champion/challenger comparison), what the target means and when it is checked, the five pause reasons, and Apply, Resume and Turn off. It ends with the known limits: a random per-call split with unmatched inputs, an LLM judge as the only signal (no human rating), text-only variation, bounded judging throughput, the ally-ai override-key gap, and the supervisor-note template that ally-ai loads from disk. Drawn only from ally-be's `docs/skill-experiments.md`, `src/skill-experiment/` and the admin dashboard's experiments screen. Registered in `index.md`, linked from `repos/ally-be.md`; routing index regenerated.
- `contributing/docs-system.md` §6 mentions `scripts/docs-path-lint.mjs`, which this repo and the five code repos now run in CI (`docs-paths` job in `wiki-health.yml`) to fail on a backticked path that no longer exists. Broken references in this wiki were fixed: paths now carry their repo prefix, moved files point at their new location, and references to removed code are marked. `last_reconciled` is unchanged on pages that only had references fixed.
- `repos/ally-ai-learn.md` had described Roleplay Studio v2 as a live second worker; ally-ai-learn removed that runtime on 2026-08-31, so the page now says so and drops the worker, config-flag, startup-script and reference-doc mentions. `repos/ally-ai.md` no longer lists two helper scripts the repo no longer has. The page was not otherwise re-verified, so its `last_reconciled` is unchanged.

## [2026-10-14] update | ally-be: Course Copilot (`course-copilot/`) and its `/course-copilot` gateway.
- `repos/ally-be.md` gains `course-copilot/` under "Agents that build": interview → blueprint approval → durable job build → edit loop, with the three invariants (writes through `upsertStructure` with mapped ids, a resumable job table, confirmations enforced in code), and the `/course-copilot` socket namespace beside `/builder`.

## [2026-10-14] update | ally-be: public product roadmap module (`public-roadmap/`).
- `repos/ally-be.md` gains `public-roadmap/`: hand-written cards on a fixed category × maturity-stage grid behind the public `/blog/roadmap` page, edited from admin Settings → Roadmap, live on save with a per-card visibility flag. Distinguished from `product-roadmap/`.

## [2026-10-11] update | ally-be: auto-improve (skill experiments) for System Skills.
- `repos/ally-be.md` gains the `skill-experiment/` module: rubric-judged A/B testing of LLM-drafted prompt variants, with the runtime-placeholder lock, blind judging and fall-back-to-own-text guardrails stated as invariants. Mechanics and the connect-a-skill recipe stay in ally-be's `docs/skill-experiments.md`.

## [2026-10-06] update | ally-ai: text helpline copilot endpoints (`/helpline/risk`, `/helpline/turn`).
- `repos/ally-ai.md`: `/helpline` added to the endpoint list — listener-only output, the risk classifier's shape and bias, why the org threshold lives in ally-be, the turn's safety-question rule, and what the post-generation safety filter drops and deliberately keeps.

## [2026-10-05] update | ally-ai: LLM usage carries thinking and cached tokens; judges and the per-language debrief are attributed.
- `repos/ally-ai.md`: the debrief request's optional `usage_task` (and why an unexpected value falls back instead of failing the debrief); the judges' optional `scenario_session_id`, attribution only; and what the `llm_usage` payload's `completion_tokens`, `cached_tokens` and `metadata` mean, since a consumer that adds OpenAI/Gemini cached tokens on top of the prompt count overcharges.

## [2026-10-04] update | Text-chat roleplays across ally-ai-learn, ally-be and ally-web.
- `repos/ally-ai-learn.md` gains **Text-chat roleplays**: the same session with the audio pipeline taken out (LiveKit text streams both ways, no STT/TTS/VAD), the voice-only layers it skips, why COHERENCE guardrails are dropped for typed text, why typed input queues rather than interrupting, and the one appended prompt that sets the persona's texting style. Lists the repo's new `docs/text-chat.md`.
- `repos/ally-be.md`: the two switches a text session needs (org preference `TEXT_CHAT_ROLEPLAY_ENABLED`, scenario `metadata.textChatEnabled`, both off by default), that a refused TEXT start does not fall back to voice, and `scenario_sessions.interactionMode`.
- `repos/ally-web.md`: the learner's Voice call / Text chat picker and the chat panel inside the shared simulation page.

## [2026-09-30] update | ally-be: how a rate limit picks its throttler, and why IP keys depend on `trust proxy`.
- Added a "Rate limiting and client addresses" paragraph to `repos/ally-be.md`, beside the auth model, for ally-be#576. The bug-report route had been running on another route's limits and keying by address, and every IP-keyed limit had been counting all clients as the load balancer.
- The paragraph records the rules that fix leaves in place: one registered throttler per route, a one-hop `trust proxy` that must never become `true`, `@RateLimit` above the auth guard for user keys, and the fact that the guard is off in local dev.
- `last_reconciled` is unchanged: one paragraph was added, and the rest of the page was not re-verified.

## [2026-09-17] add | Document the Builder agent, which had no wiki page despite opening, reviewing, approving and releasing pull requests.
- **The gap.** Builder has been opening pull requests across five repos, reviewing them, approving them and dispatching production releases, and nothing in the wiki described it. Every lesson recorded in `memory.md` today was about its harness and had nowhere of its own to live.
- **What the page covers:** the session and run model (four run modes, twelve stages), the protocol contract a run must keep and why an outcome gate enforces it, the five-minute reconcile loop, the five switches and why branch-updating is deliberately outside the spend switch, the four independent limits that bound runaway, and how approval stays honest — a dispatched review is not a passed review, and an approval survives Builder's own branch update by commit lineage rather than by trust.
- **Emphasis chosen deliberately.** A large share of the page is about the platform not lying to its reader, because a run's fate and a pull request's fate are different facts that drift apart in an asynchronous system: a run can fail at the protocol while its work merges and deploys. That is the class of bug that consumed the day.
- Registered in `index.md` under Platform; routing index regenerated.

## [2026-09-17] fix | Required CI checks on ally-be and ally-web; recorded eight automation gotchas from a day of agent-built releases.
- **Branch protection was one check deep.** `master` on both repos required only `gitleaks` while running six and five jobs respectively, so every other check was advisory. Two pull requests merged with a red lint-and-typecheck job and left a type error on `master` that the test job cannot catch — `ts-jest` does not type-check the whole programme the way the production build does. **No release was possible for three hours**: the build job failed, and migration, deploy and the release draft were all skipped. Both repos now require their full check set and have `enforce_admins` on. The trade recorded in `contributing/release-process.md`: the emergency override is gone, so the lift-and-restore command is written down rather than remembered.
- **A version scan that read one page.** The release helper picked the next tag by scanning a repo's tags and bumping the highest match, reading only the first hundred. Where three independently-released apps share a tag namespace, all hundred belonged to one app, so the scan for another concluded it had never been released and proposed a first version for something on 1.88. The validator rejected it — the only reason this was a failed release rather than versions walking backwards. Fixed by paging, and by refusing to answer at all when an empty result could equally mean "stopped early".
- **Five instances of one shape: a stored verdict outliving its subject.** A failed run's error pinned to a session that could no longer dispatch; CI failures keyed to superseded commits; a release marked failed that a person had since shipped by hand; a phase rail frozen where an agent stopped; a banner advising retry of merged work. Each defensible alone, and together the page stated the opposite of the evidence beneath it. All now re-test their claim against evidence on a tick — a green check, a merge, a successful run — rather than being written once and trusted.
- **The fix for one of them was written three times.** The first two sat inside a loop over *open* pull requests, while the strongest evidence of success is a *merge* — which is what removes a pull request from that loop. Two releases shipped that could never have run. Located by checking whether the code path could execute, not by re-reading the logic. Filed in `memory.md` as: put the correction where the evidence lives, and treat a fix that has not been observed working as unobserved.
- **An agent waiting for CI that would never report to it.** A coding agent fixed a defect, pushed, went green, then idled two thirds of its turns trying to wait for CI — which runs after the run ends — and finally ended its turn without reporting. The harness cannot tell that from a crash, so it recorded a failure on merge-ready work and counted it toward the breaker. The prompt rule added states the consequence rather than the instruction.
- **Silent guards and shouting ones.** One dispatch guard returned early without logging, making a wedged session look idle for four hours while its scheduled task reported "Completed" every five minutes. Another announced on every refusal rather than once per state change, posting to chat every five minutes for as long as the condition held — indefinitely, since the stuck thing was what would have cleared it.
- No page added. Operational entries went to `contributing/release-process.md` (§1 and Troubleshooting), durable ones to `memory.md` under a new "About automation that reports on itself" heading.
- **Gap noted, not filled:** the wiki has no page for the Builder agent at all, despite it now opening, reviewing, approving and releasing pull requests. Most of the above is about its harness and had nowhere of its own to live.

## [2026-08-19] fix | Routing-index fan-out queued 57 unmergeable PRs; now force-pushes one reusable branch per repo.
- **The symptom.** `chore: sync wiki routing index` had 19 open PRs each in `ally-be`, `ally-ai` and `ally-web` — one per wiki push since 2026-08-07, each a full regeneration of the same `WIKI-ROUTING.md` and therefore superseding every older one. `ally-ai-learn` had none, which located the cause: it is the only fan-out target with no branch protection.
- **The cause.** The workflow opened a PR and armed auto-merge. The other three targets require one approving review, and **a GitHub App cannot approve its own pull request**, so auto-merge stayed armed and never fired. Both `gh pr merge` attempts were sent to `/dev/null` behind a `::warning::`, which does not fail the job — twelve days of green runs hid the queue.
- **Two dead ends, both recorded so nobody retries them.** Classic branch protection offers no per-actor review waiver. `bypass_pull_request_allowances` reads like one but grants only "may push without opening a PR": adding `ally-docs-bot` left `REVIEW_REQUIRED` in place on a PR with four green checks and a current branch. Pushing direct under that same bypass is then refused by the required status check itself — `GH006 ... Required status check "gitleaks" is expected` — because the check cannot run before the ref moves. **Required status checks gate direct pushes, not merges only.**
- **The fix is shape, not permission.** The step now force-pushes a single long-lived `chore/sync-wiki-routing` branch per target and reuses its PR, so the queue cannot grow past one and that one always holds the current index. It still attempts auto-merge — which lands unattended on `ally-ai-learn` — and emits a `::notice::` where a human is needed. It fails the job only when the regenerated index would be *lost* (branch unpushable, PR uncreatable), not when it is merely awaiting review.
- **What would make it fully unattended**, if wanted later: a repository *ruleset* bypass, which unlike classic protection can waive required reviews for an actor, or a second App whose only job is approving this PR. Both are noted in the workflow comment.
- **The cleanup.** Merged the newest snapshot in each repo and closed the other 54 as superseded, deleting their branches. The `bypass_pull_request_allowances` grant added while diagnosing buys nothing under this design and should be cleared.
- Lesson filed in `memory.md`: when each run fully supersedes the last, per-run branches are a leak; and a step whose whole job can fail must never discard the reason — printing the push output surfaced `GH006` in a single run.

## [2026-08-14] add | Catalog four previously-undocumented repos: calibrate, calibrate-backend, calibrate-frontend, ally-changelog.
- **The gap.** These repos existed on disk and in GitHub scope but had no `wiki/repos/` page and weren't listed in `wiki/index.md` — an agent asking "does the wiki know about calibrate/posthog?" would correctly find nothing, since the catalog only ever named the original six repos.
- **Added pages:** `repos/calibrate.md` (the open-source ARTPARK-SAHAI-ORG evaluation engine/CLI), `repos/calibrate-backend.md` (its FastAPI hosting layer), `repos/calibrate-frontend.md` (its Next.js UI), `repos/ally-changelog.md` (the auto-written cross-repo changelog journal, previously undocumented despite being self-explanatory from its own README).
- **Not added:** `ally-metabase` — a vendored fork of open-source Metabase, deployed via `infra`'s `metabase.yml`/`posthog.yml` playbooks rather than being an Ally-authored service; left out pending an explicit decision on whether it warrants its own page versus staying documented only as an infra-deployed service.
- Updated `wiki/index.md`'s Repositories list and this repo's own `CLAUDE.md` Scope line to name all four. Regenerated `ROUTING.md`/`manifest.json` via `scripts/gen-routing.py`.

## [2026-08-10] update | Guidance search restored to agents; the prompt-submit hook retired across all repos.
- **The narrowing was reversed.** `search_chunks` and `list_tags` are callable again, so a session reaches the library at the moment a judgement comes up rather than waiting for a human to run the `planning_context` prompt. The prompt stays as the human entry point. `list_documents` was not restored: a book catalogue is browsing, whereas tags feed back into a search filter.
- **Not a plain revert.** `search_chunks` now returns compact hits — title, book, section, framing sentence, id — instead of full bodies, on its own 4/10 result budget. Full bodies at the old default cost ~3.2k tokens a search, so a session searching ten times while coding would have spent ~32k tokens of its own context on prose it skims. `get_chunks` keeps depth one call away, which is what makes searching often affordable.
- **The hook is gone, from all seven repos.** `.claude/settings.json` and the search hook script are deleted. It only ever existed because an agent could not search; keeping it would mean two paths spending the same quota on overlapping queries. Its structural limit is worth remembering: it fired on prompt text, so it could never reach the library mid-implementation, where most product decisions are made.
- **A rate-limit error now says so.** Previously a throttled search surfaced as a generic tool failure, which a session reasonably read as "the library is unavailable" before going back to inventing the answer.
- **The 3 requests/minute figure was wrong for retrieval** and has been struck from this wiki. It is `EMBED_MAX_RPM`, a pessimistic guess at the embedder's free tier applying only to book ingestion; the search path never passed through it. The real ceiling is unmeasured.
- **Corpus reality check.** A live search for "empty state design patterns" returned four weak matches (~0.5) from one gamification book, none about empty states. The largest tags are `feedback-loops` (120), `instructional-design` (77), `simulation-design` (59). The corpus leans heavily toward gamification, instructional design and systems thinking, so general product and UI questions will often return confident-looking irrelevance until more books are ingested.

## [2026-08-10] update | guidance MCP narrowed to a single prompt; every repo's hook, skill and router rewritten to match.
- **What changed upstream.** The server now exposes one prompt, `planning_context` (arg `task_description`, one hybrid search, returns 8 chunks with ids), and one tool, `get_chunks` (1–20 ids from such a block). `search_chunks`, `list_tags` and `list_documents` were **removed outright** — calls to them return "Tool not found".
- **The structural consequence, which is the part that matters.** A prompt only runs when a human invokes it. So an agent can no longer reach the library on its own initiative, and can no longer enumerate what the library contains. A session asserting "the library has nothing on X" is making a claim it has no way to check; the wiki now says so in the planning page, `platform/agent-guide.md` and `memory.md`.
- **Nothing failed loudly.** The `UserPromptSubmit` hook kept posting `tools/call` for `search_chunks`, got a JSON-RPC error, resolved its result path to empty and exited 0 — its documented fail-open behaviour. Every repo had been silently injecting no context for as long as the tool had been gone.
- **The hook now posts `prompts/get`.** Result text moved from `content[0].text` to `messages[0].content.text`. Three consequential differences: there is no `max_results`, so it trims the 8 returned chunks to the 3 strongest client-side (~1.4k tokens, holding the old budget); the curl timeout went 8s → 10s because returning 8 chunks measures 4.0–5.8s where a 3-chunk search was quicker; and a 25-second machine-wide cooldown was added.
- **Why the cooldown.** The server dropped its own rate limit, but its upstream embedder (Voyage, free tier) is capped at **3 requests/minute** shared across every session, every engineer and the hook. Over the ceiling the call errors and the hook silently injects nothing — indistinguishable from "no guidance found". Without spacing, an automatic fire eats the quota an engineer's own `planning_context` prompt needs. This ceiling is now documented as a warning on the planning page.
- **Scope.** 8 identical copies each of the search hook script and the guidance skill (workspace root + 7 repos), 13 `CLAUDE.md`/`AGENTS.md` routers, and 7 wiki pages. `.mcp.json` was unchanged — same URL, same API-key expansion.

## [2026-08-10] update | Widened the guidance rule from planning-only to any product judgement, and wired it to fire without being invoked.
- **The diagnosis.** The guidance server was reached only during planning, and the reason was not the wiki — it was the MCP server's own copy. `SERVER_INSTRUCTIONS` ("During planning or design work…") and the `search_chunks` tool description ("Call this during planning, architecture, or design discussions") are what a connected Claude Code session reads to decide when a tool applies. A session reads that, concludes the guidance server is a planning tool, and stops querying the moment implementation starts — no matter what a repo's `CLAUDE.md` says. That copy had been treated as frozen §11 text; it was unfrozen and widened on purpose.
- **The rule now covers three moments**, not one: before an implementation plan (still the most important), mid-implementation at each point an answer would otherwise be invented (an empty, loading, edge or failure state; a user-facing label, button or error message; what a view shows and omits; a threshold, limit, cadence or reward rule), and review for behaviour rather than reading. Trivial mechanical work is still exempt.
- **Three delivery layers, all committed, none requiring a manual step.** Each Ally repo now carries a guidance skill — a skill whose one-line description sits in context every turn, so the rule keeps re-asserting itself late in a long session where a startup-read `CLAUDE.md` line has stopped competing for attention — plus a `UserPromptSubmit` hook (`.claude/settings.json` and a search hook script) that runs a small search when a prompt looks product-shaped. Both sit alongside the existing `.mcp.json` and the `CLAUDE.md`/`AGENTS.md` rule.
- **The hook is deliberately conservative and fails open.** It gates on product-judgement phrasing (verified silent on "fix the typo", "bump axios", "why is this test failing"; verified firing on "what should the empty state show", "add a streak counter", "the right wording for this error message"), asks for 3 chunks rather than the server default of 8 (~1.3k tokens, not ~3.4k — the difference between a nudge and forcing compaction), stops after 4 injections per session, and exits 0 silently on a missing key, a dead endpoint or malformed input. **It is a floor, not the rule** — because it fails silently, it is never evidence a search happened.
- **The two sides can drift apart silently.** Narrowing the server copy back to planning language re-breaks every repo's instructions with nothing failing anywhere; the coupling is recorded in the guidance server repo's `docs/retrieval.md` and in the planning page.
- Page retitled *Planning with the guidance MCP* → *Working with the guidance MCP*; the filename is unchanged, so every existing link and the URLs baked into the seven repos still resolve. Pointers widened in `contributing/dev-setup.md`, `contributing/guide.md` (workflow step 0), `platform/agent-guide.md`, `index.md`, `welcome.md` and `memory.md`.
## [2026-08-10] update | Worker connection lifecycle and what a health signal actually proves.
- `repos/ally-ai-learn.md`: new **Worker connection lifecycle and health signals** block under Architecture. Written after the voice worker fleet spent 19 hours registered with nobody while every signal available read green — orchestrator task status, container health, the service's own health endpoint, and the autoscaling metric.
- The mechanism is worth stating plainly because none of it is visible from the code you would naturally read: the agents SDK retries a lost LiveKit connection on a bounded budget (`max_retry`, default 16 ≈ 2.5 minutes), and on exhaustion it stops trying **without exiting the process**. `start.sh` tears the container down when either of its two processes exits, so the orchestrator would have self-healed — but that path only fires on exit, and a worker that has given up is still resident.
- The page now distinguishes the two HTTP surfaces: FastAPI's `/api/health` returns a static `ok` and proves only that the HTTP process is up, while the SDK's own health server 503s on a failed connection or a dead inference process. Health checks must target the second; targeting the first is indistinguishable from targeting nothing. Same caveat recorded for the active-session metric, which is emitted from the SDK's load hook and keeps publishing at full rate while disconnected — a demand signal, not a liveness one.
- Also notes that dispatch is by name, so a backend/worker name mismatch presents identically to an absent worker.
- Filed as a lesson in `memory.md`. Sanitized for public hosting: no hostnames, addresses, environment names or region details — the incident is described structurally.

## [2026-08-09] update-engine | Fixed the update.md §4 bug upstream and re-vendored the engine.
- The bug logged in the entry below is **fixed at the source**, not worked around here: [ajeygore/llmwiki#9](https://github.com/ajeygore/llmwiki/pull/9), merged. `setup.py` gains a `--root <dir>` argument, so the upgrade manual's "generate throwaway templates and diff them" step can finally be expressed without writing into the live wiki.
- **Why a flag rather than a docs fix.** `setup.py` resolves its target from the engine's own location — the current working directory never had any effect and was never meant to. That is correct for bootstrapping (`python3 path/to/llmwiki/setup.py` should set up *that* wiki from anywhere), so the resolution rule stayed and the missing capability was added. Default behaviour is unchanged, so every existing invocation still works.
- Upstream also gained `tests/test_setup.py` covering all three cases (`--root` targets the named directory and leaves the engine's workspace alone; the default target is the engine's parent whatever the cwd; a missing `--root` directory is created), wired into CI. The test was verified to fail against the pre-fix script — a regression test that never fails against the bug is not a regression test.
- Re-vendored the fixed engine here and re-ran the reconciliation with `--root`: the repo is untouched by template generation, `index.html` is identical to the freshly generated template, and the only remaining differences in `agents.md` are this wiki's deliberate customizations — the guidance MCP house rule, the two-linter step, the public-site secrets clause.
- **The workaround recorded below is now obsolete.** Copying `llmwiki/` into the scratch directory still works and is kept in `update.md` for anyone on an older engine, but `--root` is the supported path.

## [2026-08-09] update-engine | Upgraded LLMWiki engine to latest (vendored), reconciled index.html and agents.md.
- Engine replaced wholesale per `llmwiki/update.md` §3B — the copy dated from the July migration commit and had never been locally edited, so the "never modify `/llmwiki/`" rule held and a clean swap was safe. New in the engine: a `lint` pass, a `tests/` suite, `update.md` itself, and `.gitattributes`/`.gitignore`.
- **Template reconciliation (§4).** Two upstream changes reached the root templates and were merged in by hand: the **Print button** in `index.html` (now byte-identical to the freshly generated template), and a new **"Reprocess After Every Major Task"** section in `agents.md`. Local customizations were preserved — the guidance MCP house rule and the `scripts/wiki_lint.py` automation note both survive untouched.
- Step 6 of the merged section was adapted rather than copied: this wiki has **two** linters now, so it runs `scripts/wiki_lint.py` (Ally-specific, the CI gate) *and* `./llmwiki/lint` (engine generic), and regenerates the routing indexes first. The secrets rule gained the public-site clause — no hostnames, addresses or region details either.
- **`update.md` §4 has a bug worth knowing:** it tells you to generate reference templates by `cd`-ing to a scratch dir and running `python3 <workspace>/llmwiki/setup.py`. `setup.py` resolves paths relative to *the script*, not the cwd, so it writes into the real workspace instead. Here it created a `.github/workflows/pages.yml` and a `.llmwiki-port`. The working method is to copy `llmwiki/` into the scratch dir and run it from there.
- Consequences of that were undone deliberately: **`pages.yml` was removed** — this site already publishes through branch-based Pages with `.nojekyll` + CNAME, and the generated workflow publishes the entire workspace including `raw/`, which is a footgun rather than an upgrade. **`.llmwiki-port` was kept** (it is a real new engine feature) but repinned from 8001 to **8899**, because 8001 is `ally-be`'s dev port in this workspace.
- Verified: both linters pass (one warning, `ROUTING.md` has no frontmatter — it is generated), and the viewer serves the index, wiki pages, engine assets and the new Print button.

## [2026-08-09] add | Operator access to the fleet — SSH and VPN — is documented for the first time.
- **The gap:** `repos/infra.md` described Wireguard only as container-to-container peering seeded by cloud-init, which is accurate and answers a question nobody asks. It never said how *a person* gets onto the private network. New **Operator Access** section splits the two meanings of "Wireguard" in this repo — machine peering versus human access through a self-service portal — and states the rules that follow.
- **Provision operator peers through the portal, never by hand.** The portal owns the peer registry in its own database and reconciles the hub's live interface from it, so a hand-added peer works until the next reconcile and then silently disappears.
- **A Wireguard identity cannot be kept warm on a second host.** A standby built by copying the hub's config inherits the hub's private key rather than backing it up; two hosts then answer as the same peer while their registries drift. Found in a fleet survey — identical public keys on the same tunnel address, registries ten entries apart, one host taking no handshakes at all. Standbys get their own keypair; failover moves where clients point.
- **Host access is not uniform and the inventory does not say so.** Root login works on most hosts and not all; group names describe intent rather than hardware, and a group blanket-setting the connecting user breaks on hosts that only permit the unprivileged one. Documented as a per-host fact to verify, not a default to assume.
- Six operational learnings added to `memory.md` under a new *About operating the fleet* heading, including two that are cheap to repeat: a cleanly stopped unit appears in no failed-units list and `enabled` is never exercised on a host that does not reboot; and a runtime probe that *runs* the tool rather than using `command -v` will install LXD on a production host via Ubuntu's snap stub.
- Prompted by a live incident — the access portal had been cleanly stopped for two months and was found by hand rather than by an alert, because nothing monitors it and the fleet's only metrics exporter is itself failed.
- Sanitization: the survey behind this entry is full of hostnames, addresses and keys; none of it is here. Topology is stated in concepts only, per the public-site content policy. The identifier-bearing inventory stays out of this repo.

## [2026-08-07] restructure | Documentation system: routing, deduplication, CI enforcement, and automated reconciliation.
- **New spec:** `contributing/docs-system.md` documents the whole machinery — the layer model, the `.docs-map.yml` contract, the CI guard, the one-command wiki-PR path, PR lifecycle coupling, and the weekly sweep. Read it before changing anything under `scripts/` or `.github/workflows/`.
- **Routing over redirects.** Each code repo's `AGENTS.md` was an identical 21-line pointer to this site; it is now a per-repo router (≤120 lines) keyed by *what the agent is about to do*, with the gotchas that change behaviour inline. `CLAUDE.md` is a byte-identical copy, asserted by CI.
- **Generated indexes.** `scripts/gen-routing.py` builds `wiki/ROUTING.md` (~970 tokens, one line per page) and `wiki/manifest.json` from page frontmatter; `ROUTING.md` is synced into every code repo so an agent can pick a page before spending a fetch. Every page now carries `last_reconciled`.
- **Deduplication.** Branch naming was stated three times and contradicted itself (`feat/` vs `feature/<ticket-id>`); the Contributing Guide is now the single canonical statement and the ticket-id variant is gone. Four identical `CONTRIBUTING.md` copies became pointers, and the shared ~75% of the four `RELEASE_GUIDE.md` files moved to `contributing/release-process.md` — infrastructure identifiers deliberately stayed in the private repos.
- **Enforcement.** A shared `docs-guard` workflow in `helloallytech/.github` reads each repo's `.docs-map.yml` and fails a PR that changes covered code without moving its doc, with a `docs:skip` label and a `Wiki-PR: none — <reason>` trailer as the two visible escape hatches.
- **The cross-repo friction is gone.** `scripts/wiki-pr.sh` turns a wiki edit into one command from any code repo; `wiki-pr-lifecycle.yml` then merges the wiki PR when its source merges, closes it when the source is abandoned, and nudges after 7 days. That friction — not forgetfulness — is why `architecture.md`, `tech-stack.md`, `dev-setup.md` and `repos/infra.md` sat unchanged from 2026-07-11 while three code repos committed daily.
- **Reconciliation.** `wiki-health.yml` runs `scripts/wiki_lint.py` weekly for the drift no PR triggers, and regenerates `platform/stats.md` from the actual code. The first run showed how far prose had drifted: "43 modules" is 59, "211+ migrations" is 388, "9 event types" is 10. Counts now live in the generated page; prose states invariants.
- Merged with the guidance MCP change that landed the same day: the routers' planning gate is the `search_chunks` call, and the deprecated `wiki/product/` pages are routed to as history for Ally-specific traps rather than as a gate.

## [2026-08-07] deprecate | Product Management Best Practices superseded by the guidance MCP.
- The whole `wiki/product/` section is **Deprecated** — hub, all six subsections (UI, Gamification, Data Visualisation, Prioritisation, User Personas, AI-Product Patterns) and the Chart & Dashboard craft reference. Product guidance now comes from the external guidance corpus at planning time; judgement calls are filed into the guidance corpus, not back into this wiki. §3 "How to add or update a subsection" is closed and the backlog of unwritten subsections is abandoned.
- **Tombstoned, not deleted**, using the hub's own `Deprecated` maturity ("kept for history; says what replaced it"). Two reasons the pages stay: `platform/analytics-agent.md` cites them by principle number in five places (Data Visualisation 13 and 27–28, UI & Interaction 4–5), so removing or renumbering breaks those citations silently; and the pages record Ally-specific findings a general corpus has no reason to hold — Carbon's chart-overflow behaviour, the `roles[]`-vs-collapsed-`role` gating trap, minimum group size for tenant-isolated metrics. Every page carries a deprecation banner, a `Deprecated (2026-08-07)` maturity line and a `DEPRECATED …` prefix on its frontmatter summary so search results say so.
- Nothing in the section is a gate any more — including the Data Visualisation checklist, which `repos/ally-web.md` had described as "a gate, not guidance".
- Pointers redirected across the wiki: `platform/agent-guide.md` (the "what to build" callout now names the guidance MCP, with the deprecation as a NOTE), `contributing/guide.md` (workflow step 0 and the user-facing PR checklist), `welcome.md`, `platform/overview.md`, `overview.md`, `index.md` (section header marked deprecated, every entry tagged), `memory.md`, and the three repo pages that linked in. the planning page gains a section recording the reversal — the precedence written one commit earlier (wiki binding, guidance advisory) is now inverted — and tells engineers to check the deprecated pages when a guidance query comes back empty on something Ally-specific.
- Also updated the same rule in every repo's `CLAUDE.md`/`AGENTS.md` and the workspace `CLAUDE.md`.

## [2026-08-07] add | guidance MCP is now a required step before any implementation plan.
- New the planning page: before writing an implementation plan, call the guidance MCP's `search_chunks` tool with 2–3 queries covering the task's main topics, incorporate relevant returned guidance, and cite chunk titles. Covers query technique (topics, not ticket titles; 2–3 queries because one retrieves a single neighbourhood of the corpus), the citation format, and the rule that a search returning nothing relevant is stated in one line rather than skipped silently — a silent skip and a genuine miss are indistinguishable to a reviewer.
- Records the precedence rule: the wiki's own [Product Management Best Practices](product/best-practices.md) are house rules and binding; the guidance MCP is a broader advisory corpus. Where they conflict the wiki wins, and anything from the guidance corpus that genuinely beats a settled practice is filed back into the matching subsection in the same change rather than left to compete with it.
- Distribution: each repo (`ally-be`, `ally-ai`, `ally-ai-learn`, `ally-web`, `ally-mobile`, `infra`, and this one) now commits a `.mcp.json` at its root declaring the guidance server with the credential expanded from an environment variable, so nothing secret is committed. Setup steps added to `contributing/dev-setup.md`; the rule is called out at the top of `platform/agent-guide.md`, as step 0 of the workflow in `contributing/guide.md`, and inline in every repo's `CLAUDE.md`/`AGENTS.md`.
- The server URL is deliberately **not** printed on this public wiki — it lives only in the committed `.mcp.json` inside the private repos.

## [2026-08-06] update | UI & Interaction: a truncated list needs a control, not just a count.
- Principle 15, a checklist item and the "count-only footer" anti-pattern, filed from the admin Product Roadmap board: it rendered the first 50 of 507 opportunities and reported "50 of 507" with no pager, so 457 rows and every action attached to them lived only in the API. The rule pairs the count with the control — visible range, position in the set, prev/next — and records the two consequences of an offset only being meaningful against the result set it was taken from: every search/filter/sort change returns to the first page in the same state update (or the first request goes out at the stale offset), and page-scoped selections are dropped with it. Also requires the control to stay reachable when a shrinking list leaves the current page empty, so the escape isn't a reload.

## [2026-08-06] update | UI & Interaction: cross-surface links and full-role-set gating.
- Two principles (13, 14) plus a checklist item, from building the consumer app's "Ally Admin" link into the admin console. **13:** a link into another surface is gated on a copy of *that* surface's own entry condition (mirroring the admin console's login `allowedRoles`), hidden when the destination URL isn't configured for the environment, and shaped like it leaves — anchor, external affordance, separated from in-app nav. **14:** derive role checks from `roles[]`, never the collapsed `role`, which the backend picks by a priority list that omits some roles and so misreports exactly the multi-role accounts a cross-surface feature targets.

## [2026-07-31] add | New subsection: AI-Product Patterns.
- New `product/ai-product-patterns.md`, taken off the backlog because the Analytics → Suggestions feature (a model reads a window of platform analytics and proposes roadmap items) forced every question on it. Twelve principles for features where **a model proposes and a person decides**: the reviewed value is what gets stored, provenance is pinned per artefact rather than per run, and a classification that is not in the live set stores `null` rather than a default.
- Records the two rules that came out of building it. "Nothing to propose" is a first-class answer and lists are never padded to a target count — and an empty successful result must be distinguishable from a failed run, or a broken pipeline reads as a healthy product with no ideas. Also: inputs the model could not see are named on the surface, since a silently truncated payload produces a confident claim about data that was never sent.
- Carries [Prioritisation](product/prioritisation.md) principle 12 into generated work: a rejection is stored with its optional reason and fed into later runs as a standing decision, because a generator that never gets tired will otherwise re-propose the same idea every run.
- Registered in the hub Subsections table and under Product Management in `index.md`; the corresponding backlog entry is removed.

## [2026-07-29] update | Candidate analytics panels get a staging tab.
- New "Settled decisions" entry in `product/data-visualisation.md`: a panel that claims to change a decision (principle 9) is staged on the super-admin Analytics → **Testing** tab and judged against real production data before it reaches a surface anyone relies on. Nothing on Highlights is altered to make room, so a candidate that measures the same thing differently (median + IQR against a mean line; a rating-band mix against a mean rating) can be read beside the original — which is the argument for retiring it.
- Records the three rules that keep staging honest: staged panels honour every rule on the page from the first commit (nulls over zero denominators, sample floors travelling with the data, residuals in grey, the accruing period off the plot, same all-time window and per-chart grain), endpoints are named for what they measure and never for the tab, and the tab is a queue rather than a home.
- Lists the eleven panels currently under review, including weekly practising learners as a north-star candidate and score-by-Nth-session as the efficacy curve.

## [2026-07-29] update | Highlights goes all-time, with grouping per chart.
- Added principles 23–25 to `product/data-visualisation.md`: the window and the grain are separate questions and the grain belongs to the chart (server-side re-graining only — a mean of means and an unrecoverable percentile are why); captions must say so where re-graining changes the definition rather than the resolution (new vs returning); and a window with no predecessor gets no delta.
- Added the matching checklist gates, five anti-patterns, and a "Settled decisions" entry recording that the super-admin Highlights tab now has no range picker, resolves `range=all` from a measured data floor (rejecting the range where no floor exists rather than answering for the wrong period), fetches one response per grain on screen, and omits the still-accruing period from every plot while keeping it flagged in tables and exports.

## [2026-07-29] update | Scroll-don't-compress rule into Data Visualisation.
- From a super-admin Analytics report: "New users per period" at daily grain over an all-time window
  drew fifty dates rotated into one solid grey band under hairline bars. Carbon (like every charting
  library) does not overflow when given more categories than the container is wide — it **fits** them,
  silently, and the panel reads as a broken chart rather than as more data than fits.
- New principle 26 in `product/data-visualisation.md`: give each category a floor of horizontal room,
  let the plot exceed its card, and scroll the card sideways. Both costs go on the surface — the value
  axis and legend are in the same SVG as the plot so they scroll out of view with it, and part of the
  range starts off-screen, which a plot cut off at the card edge otherwise hides. The scroll region is
  keyboard-reachable or the range is mouse-only. Thinning ticks to every nth label is rejected: it
  fixes the labels and leaves the marks too thin to compare.
- Resolves the old open question about tick density on a narrow viewport, now a settled decision:
  **28px per x-axis category**, one number for every chart form because the tick label is the binding
  constraint either way. Overflow is measured, not inferred from the count, since whether a plot fits
  depends on the grid breakpoint its card is in — so the tab stop and the off-screen note appear only
  when something is genuinely out of view. Accepted cost recorded: Carbon positions its tooltip
  against the full plot width, so a hover near the scroll window's right edge is clipped.
- The rule is scoped to the axis the categories are actually on. A horizontal bar chart over an
  open-ended set (orgs, models) is crowded **vertically**, so it is deliberately left alone and the
  question of how far to grow such a card's height before the list becomes a table is now an open one.
- Craft detail in `product/chart-dashboard-principles.md` §11.2 as an ordered preference — coarsen the
  bucket first (it keeps the whole range in one view), then scroll, then move to a table — plus two
  anti-patterns.
- Implemented as `MIN_CATEGORY_WIDTH` + the `ScrollableChart` wrapper in `ally-web`
  (`apps/ally-admin-dashboard/src/pages/Analytics/chartKit.tsx`, `.analytics-chart-scroll` in
  `analytics-carbon.scss`), wired into every time-bucketed and open-ended-categorical plot across the
  Highlights, Scribe, Latency, Language-quality and AI-cost tabs and their expanded views.

## [2026-07-29] update | Count-distribution rules into Data Visualisation.
- From adding the **roleplay-volume** chart to super-admin Analytics -> Highlights: learners banded
  by how many roleplays they have completed over their lifetime (0 / 1 / 2 / 3–5 / 6–10 / 11–25 /
  26–50 / 51+). Two new principles in `product/data-visualisation.md`. **21** — a distribution over
  people is plotted as **counts**, with the shares in the takeaway and the drill-down table: counts
  compare honestly at both ends of a skewed axis and leak nothing, so the minimum-group-size floor
  suppresses only the percentages instead of blanking the panel. **22** — band the quantity the way
  it reads: a *discrete count* gets bands inclusive at both ends ("3–5" means 3, 4 or 5), a
  *continuous* quantity keeps lower-inclusive/upper-exclusive and says so; band fine where the
  decisions are (1 vs 2 is the activation question) and coarse where nothing changes; and band a
  **lifetime** count over all time, because inside a 30-day window everyone lands in the lowest
  bands whatever their real depth and the chart would report the length of the window.
- Principle 17 (residual zero band, greyed as context) already covered the "never completed one"
  bar and is reused rather than restated.
- Implemented as `GET /v1/analytics/roleplay-volume` in `ally-be` (`analytics/`, all-time, `tenantId`
  only) and `RoleplayVolumeCard` in `ally-web`'s admin Analytics -> Highlights tab.

## [2026-07-29] update | Stat-tile definition rule into Data Visualisation.
- From giving the super-admin Analytics -> Highlights **KPI strip** a one-line definition per tile.
  A tile of label + number + arrow is not self-describing: "Active orgs 0 ↓ −1" needs the reader to
  already know that *active* means a completed simulation and that the count is bounded by the
  range picker. New principle 20 in `product/data-visualisation.md`: the definition goes **below**
  the value (the number keeps the salience), renders in **every state** including loading and
  thin-sample (it describes the metric, not the value), and is never a tooltip — a KPI strip is the
  part of a dashboard most often screenshotted on its own. An unattributable tile (AI cost per sim)
  carries the principle-14 unscoped label itself, not only on the chart it summarises.
- Implemented as an optional `description` on `KpiTile` in `ally-web`
  (`apps/ally-admin-dashboard/src/pages/Analytics/chartKit.tsx`), with the wording of each
  definition taken from the derivation the corresponding chart already cites. Matching checklist
  gate and an "undefined KPI strip" anti-pattern added.

## [2026-07-29] update | Population-share rules into Data Visualisation.
- From building the super-admin Analytics -> Highlights **usage-levels** panel (each month's
  learners split by practice minutes — 0 / <10 / 10-25 / 25-50 / 50-100 / 100-500 / 500-1000 /
  1000+ — as a 100%-stacked bar over 12 complete months). Three new principles in
  `product/data-visualisation.md`: a **"did none of it" band is a residual, not a measured
  category** (derive it from the chosen denominator, grey it out of the ordered ramp, clamp it at
  zero), and **a 100%-stacked chart hides its own denominator** so the population has to travel
  with it. The existing competing-definitions rule earned its second implementation: "percentage
  of users" ships with an on-panel switcher between every registered learner and only those who
  ever practised, both computed from one pass over one set of band counts.
- The n = 5 per-person floor now names its third implementation, `MIN_USAGE_POPULATION`, which
  re-exports the cohort constant instead of restating the number. Where the floor applies to a
  denominator the client chooses, the API returns the floor rather than a per-row flag.
- Two anti-patterns: a share chart whose denominator is a silent choice; the dormant band coloured
  as the bottom of the usage ramp.

## [2026-07-29] update | Cohort-retention rules into Data Visualisation.
- From building the super-admin Analytics -> Highlights **learner cohort retention** panel
  (monthly cohorts x months-since-signup, with a 10/50/100 practice-minutes "active user"
  switcher). Four new principles in `product/data-visualisation.md`: a **definitional point is
  not a measurement** (a cohort's month 0 is 100% by construction and must say so), an
  **in-progress period belongs in a table before a line** (flag it in a grid, omit it from a
  chart), **let the reader switch between competing metric definitions** and compute them all
  against one denominator in a single pass, plus the matching checklist gates and two
  anti-patterns (a cohort triangle whose future is drawn as 0%; a retention rate over three
  people).
- New settled decision: **minimum group size for a per-person breakdown = 5** — show the size,
  suppress the rate, never drop the row. Distinct from the existing n = 20, which is about
  whether a derived score is trustworthy rather than about re-identification.
- One craft rule into `product/chart-dashboard-principles.md` §8.4: **a colour ramp under printed
  values must stop short of full saturation**, or the light/dark text switch lands in a band
  where neither colour clears 4.5:1.

## [2026-07-28] update | Settle the Data Visualisation open questions; promote to Adopted.
- Answered all three open questions in `product/data-visualisation.md` from the super-admin
  Analytics remediation: the minimum sample size before a score is stated (**n = 20**, with the
  "not enough data" treatment), the **approved palette** (semantic scales, grey reserved for
  context, same-hue ramps for ordered categories, name-hashed colours for open value sets, an
  8-hue ceiling) and its greyscale / dark-mode / print answers, and the state of **metric parity**
  between web and mobile (not reconciled, now scoped as a follow-up rather than an open rule).
- Added two principles the audit earned: **never fabricate a measurement for a period that had
  none** (gaps, not zeros; any carried-forward value must be visibly marked) and **a panel that
  cannot honour an active filter must say so**. Both have new checklist gates.
- Added five anti-patterns observed in the codebase: a zero that means "nothing happened",
  colour assigned by result-set position, a part and a whole in one stack, two magnitudes on one
  axis, and comparing across judge versions.
- Promoted the subsection from **Draft** to **Adopted** (hub table updated), so its checklist is
  a gate on future chart work rather than guidance.
- Cross-linked the implementation from `repos/ally-web.md`.

## [2026-07-28] ingest | Chart & Dashboard Design Principles reference.
- Added `product/chart-dashboard-principles.md` — a constraints-file reference for building charts and dashboards (perception rules, chart anatomy, clarity/simplicity/colour, persuasion-vs-deception boundaries, chart-type lookup tables, dashboard composition, acceptance checklist, anti-pattern list). `[EXTRAPOLATION]` markers flag the sections that extend the per-chart rules to multi-chart surfaces.
- Introduced a **Reference pages** concept in the hub: long craft lookups filed under a parent subsection, distinct from subsections themselves. Registered the new page there (parent: Data Visualisation) and in `index.md`; §3 of the hub now covers both cases.
- Cross-linked from `product/data-visualisation.md` (callout, checklist, dashboard-composition note) so the short Ally rule set and the long craft reference stay paired.
- Editorial fixes on ingest: corrected three off-by-one internal section references in the source (§0's section map, and two pointers in §9 that named section 11 instead of 10).

## [2026-07-28] ingest | Add the Product Management Best Practices section.
- Created `product/best-practices.md` — the hub: house rules for every product decision, the subsection table with maturity markers, the procedure for adding a subsection, and a backlog of candidate topics.
- Created five seed subsections (all Draft): `product/ui.md`, `product/gamification.md`, `product/data-visualisation.md`, `product/prioritisation.md`, `product/user-personas.md`.
- Wired the section for discovery by future agent sessions: new **Product Management** group in `index.md`; pointers in `welcome.md` (nav + the pasteable AI-agent setup prompt), `getting-started.md`, `platform/agent-guide.md` (callout + Common Tasks + See also), `platform/overview.md`, `contributing/guide.md` (workflow step 0 + PR description), `overview.md`, `memory.md`, `repos/ally-web.md`, `repos/ally-mobile.md`, and the repo-root `CLAUDE.md`.
- Content is sanitized: conventions and composite personas only — no customer names, real user quotes, PHI, or commercial terms.

## [2026-07-21] update | Deprecate the Roleplay Studio v2 rehearsal + auto-improve loop.
- Removed the rehearsal harness (simulated trainees + QA judge) and the autonomous auto-improve loop (rehearse → critique → apply → re-rehearse) from Roleplay Studio v2 across ally-be, ally-ai-learn, and ally-web; the studio is now Build (Copilot) + Run (Actor + Director), with the trainer testing live / publishing directly.
- Updated `repos/ally-be.md` and `repos/ally-ai-learn.md` to drop the rehearsal-lifecycle / Trainee+Judge / auto-improve descriptions, and `platform/language-quality-eval.md` to stop citing the removed rehearsal harness as an experiment execution engine.

## [2026-07-17] ingest | Document the AI Lab feature.
- Added `platform/ai-lab.md` — concepts (skills/variables/values/runs/evaluators), the author→run→publish→assign→evaluate→results flow, security/multi-tenancy notes, and the roadmap.
- Linked it from the Platform section of `index.md`.

## [2026-07-11] init | Initialize Ally Developer Wiki repository.
- Created `agents.md`, `index.html`, `README.md`.
- Created skeleton documents: `welcome.md`, `getting-started.md`, `index.md`, `log.md`, `overview.md`, `memory.md`, `context.md`.

## [2026-07-11] migrate | Replace Jekyll site with LLMWiki engine.
- Vendored the LLMWiki engine into `llmwiki/`; removed Jekyll scaffolding (`_config.yml`, `_layouts/`, `Gemfile`, `Gemfile.lock`, `_site/`, `assets/`).
- Added `.nojekyll` so GitHub Pages serves raw Markdown to the client-side viewer; retained `CNAME` (tech.helloally.ai).
- Migrated former Jekyll pages (`index.md`, `get-started.md`, `tech-stack.md`, `CONTRIBUTING.md`) into wiki documentation pages.

## [2026-07-11] ingest | Document all platform repositories.
- Added `platform/overview.md`, `platform/architecture.md`, `platform/tech-stack.md`, `platform/agent-guide.md` from workspace `CLAUDE.md` / `AGENTS.md`.
- Added per-repo pages `repos/ally-be.md`, `repos/ally-ai.md`, `repos/ally-ai-learn.md`, `repos/ally-web.md`, `repos/ally-mobile.md`, `repos/infra.md`.
- Added `contributing/guide.md` (SDLC rules) and `contributing/dev-setup.md`.
- Rebuilt `index.md` catalog; updated `overview.md`, `memory.md`, `context.md`.

## [2026-07-11] sanitize | Scrub sensitive data for public hosting.
- Removed internal baremetal hostnames and private domains, literal local-dev credentials, and specific cost figures.
- Verified no IP addresses, cloud region codes, or secrets remain across `wiki/`.

## [2026-07-11] link | Point repos at the wiki.
- Updated/created `AGENTS.md` and `CLAUDE.md` in each code repo to reference this wiki as the canonical source of truth.

## [2026-07-11] reprocess | Refresh docs after repo updates.
- Updated `repos/infra.md`: cross-platform dev-script work (`_os.sh`) is now committed (was documented as uncommitted).
- Regenerated `repos/ally-mobile.md` after the repo was brought current (+27 commits: Scribe voice notes, review read/unread, simulation pause/resume, i18n parity, complete-profile gate).
- Updated `context.md`.

## [2026-07-13] update | Roleplay Studio v2 auto-improve loop.
- Updated `repos/ally-be.md`: documented the new `roleplay-studio/` module capabilities — evidence-rich rehearsal critique with persisted proposals, and the autonomous improve loop (rehearse → critique → apply → re-rehearse with trainer review before draft acceptance).

## [2026-07-13] update | Roleplay Studio v2 goes chat-first.
- Updated `repos/ally-be.md`: the copilot now drives the full loop from the chat (test-case selection, auto-improve start, in-chat progress narration, auto-apply on success, test-live/publish actions).

## [2026-07-15] ingest | Language-Quality Evaluation & RCA framework.
- Added `platform/language-quality-eval.md` from an internal team note: the four-layer language-capability framework, LLM-judge error typology, objective speech metrics (round-trip WER, script fidelity), and single-variable RCA methodology.
- Sanitized for public hosting: dropped author/draft header and companion-doc references to repo-internal engineering specs; removed the unfilled per-language findings table (kept the Kannada worked example). No file paths, credentials, or secrets. Detailed specs remain in the `ally-ai` / `ally-be` repos.
- Linked from `index.md` under Platform.

## [2026-07-28] ingest | Scribe summary write contract & deploy ordering.
- Added `platform/scribe-summary-writes.md`: the destructive whole-document replace that caused months of "scribe notes won't save" reports, the merge-based write contract that replaced it (key present / null / absent semantics), the four client rules (send only edited keys, diff against the seed baseline, no LLM on a save path), form-seeding rules, and the autosave pattern.
- Documented the **backend-first deploy rule** and why the reverse order is silent data loss rather than an error; noted that older clients in the field stay compatible by design.
- Sanitized for public hosting: no environment names, hosting providers, buckets, regions, hostnames, or credentials — the page describes the code contract and ordering rule only.
- Linked from `index.md` under Platform, and cross-referenced from the ally-be / ally-web / ally-mobile repo pages.

## [2026-07-30] ingest | Analytics Agent (natural-language questions over platform data).
- Added `platform/analytics-agent.md`: the new super-duper-admin **Analytics Agent** sub-tab of the admin Analytics page — plan → guard → execute → narrate, why planning and narration are separate LLM calls, the planner's clarify/refuse intents, the three-layer trust boundary (table allowlist, denied columns, READ ONLY + statement_timeout + row cap), why the schema catalogue is introspected rather than hand-written, chart validation and the missing-measurement rules, browser-held conversation state, cost labels, and the explicit non-goals.
- Recorded the product judgement calls this feature forced against the wiki's existing rules: charts dropped when the rows cannot honestly carry them, nulls rendered as gaps rather than zeros, truncated results labelled as lower bounds, provenance on every answer, and the four non-answers as four distinct screens.
- Sanitized for public hosting: describes the pipeline, policy and reasoning only — no table/column inventories, model ids, environment names, hostnames, or credentials. The allowlist and denied-column policy live in the ally-be code.
- Linked from `index.md` under Platform, and cross-referenced from the ally-be / ally-ai / ally-web repo pages.


## [2026-08-03] update | INTERNAL role and the admin console at /admin on the consumer app.
- Updated `repos/ally-be.md` with a **Roles** section under the auth model: roles are `groups` rows joined via `user_groups` (no `role` column on `users`), the ten role names, and the three platform-level ones collected in `SUPER_ADMIN_ROLES`. Documents the new `INTERNAL` role — a permission-for-permission clone of `SUPER_ADMIN` for Ally staff, who reach the console without being listed or managed as super admins.
- Recorded the two things that catch people out: group grants do not inherit (the TypeScript spreads in `permissions.constants.ts` do not back-fill `group_permissions`, so a new SUPER_ADMIN permission must be granted to SUPER_DUPER_ADMIN and INTERNAL in the same migration), and `GET /users/me` collapses roles to one by a priority list — INTERNAL is deliberately not in that list, so clients must gate on the `roles` array instead. Also noted the 30-minute Redis TTL on role/permission lookups and the post-migration flush.
- Updated `repos/ally-web.md`: the admin dashboard now ships to two surfaces from one codebase — standalone at `/`, and embedded at `/admin` on the consumer origin for INTERNAL holders. Documented the single knob that decides it (Vite `base` via `VITE_ADMIN_BASE_PATH`, echoed back as `import.meta.env.BASE_URL`), consumer-session adoption on the shared origin, and the whole-console access gate that follows from it.
- Noted the honest caveat rather than overstating the split: `allowedRoles` is client-supplied, so "INTERNAL only signs in via /admin" is a routing convention, not a server-side boundary — and not a privilege question, since the two roles carry identical permissions either way.
- Sanitized for public hosting: describes roles, build configuration and routing requirements only — no environment names, hostnames, distributions, buckets, regions, or credentials. The deployment-specific routing lives in the ally-web repo's `docs/embedded-admin-console.md`.

## [2026-08-04] update | UI rules: hidden rows are unmanageable rows, and partial editors must name what they don't own.
- Added two principles to `product/ui.md`. **(11)** An exclusion filter on a management list removes every action attached to those rows, so it has to be paired with a way back in — an opt-in filter for the role allowed to see them, or a surface that owns those records outright. **(12)** When a form owns only part of a record, it must show the rest as read-only, name the surface that owns it, and re-send it on save — a replace-the-whole-set endpoint behind a partial editor silently deletes what the editor never showed.
- Filed from the admin Users tab: platform-role accounts (super admin / super duper admin / internal) are excluded from the list by design, which also made their roles uneditable anywhere in the product — so Ally staff could not be granted consumer-app roles without a hand-rolled API call. Fixed with a super-duper-admin-only "Include Ally staff & super admins" filter, plus the two tier roles held read-only in the role picker so granting LEARNER can never demote a super admin.
- Added the matching checklist items and the "invisible record" anti-pattern. No new pages, so `index.md` is unchanged.

## [2026-08-04] update | UI anti-pattern: the shrink-to-fit dialog.
- Added an anti-pattern to `product/ui.md`: containers (modals, panels) must carry a definite width rather than letting content size them. A `w-auto` dialog grows horizontally as tags/chips are added, so `flex-wrap` never engages and the dialog reflows on every selection. Filed from the admin "Change User Role" modal fix, where the panel was `min-w-[400px] w-auto` and reached ~1030px at seven roles.

## [2026-08-06] update | INTERNAL role and the /admin console surface withdrawn.
- Reversed the [2026-08-03] entry below. The `INTERNAL` role and the copy of the admin console path-mounted at `/admin` on the consumer app have both been removed: Ally staff hold `SUPER_ADMIN` and use the standalone admin dashboard, so the role had no surface left to distinguish it. The role was never assigned in production; ally-be migration `1885000000000` drops the group and its grants.
- `repos/ally-be.md`: the **Roles** section stays — it is the only page the role system has — but is back to nine roles, with `SUPER_ADMIN_ROLES` covering `SUPER_ADMIN` and `SUPER_DUPER_ADMIN`, and a short note that `INTERNAL` existed between the two migrations. The "group grants do not inherit" caveat is unchanged and still applies to `SUPER_DUPER_ADMIN`. The `GET /users/me` caveat keeps its point but now uses `MULTI_TENANT_ADMIN` as the example, which is the live case: it is absent from the priority list, so a user who also holds `ADMIN` collapses to `ADMIN` and is refused by the console's role gate. **Gate on `roles`, not `role`** stands.
- `repos/ally-web.md`: removed **Two surfaces, one build** and the `docs/embedded-admin-console.md` entry from the docs list; the repo's doc is deleted along with the Vite `base` knob, the `build:admin:embedded` script, consumer-session adoption, and the whole-console gate that only existed because of it. The `roles`-array handling (`resolveAdminRole`) is kept — it is what stops a multi-role `MULTI_TENANT_ADMIN` being locked out of the portal.
- `memory.md`: the four lessons are kept and re-tensed rather than deleted. They were about role modelling, grant cloning, one-build-time-value configuration, and module-load-time work in shared modules — all still true, none dependent on the feature surviving.

## [2026-08-06] create | Login `allowedRoles` contract and the role-retirement test case.
- Added `platform/login-allowed-roles.md` after retiring a role took consumer-app login down in production. The auth DTOs validated the client-supplied `allowedRoles` list strictly against ally-be's `UserRole` enum, so the moment the backend rolled out ahead of the web build, every request from the stale bundle failed validation before the handler read the account — a 400 for **every** user of that surface, not just holders of the removed role, which had never been assigned to anyone.
- Documents the mechanism that makes the leniency safe: `allowedRoles` is a filter intersected with the account's real group memberships, never a claim, so an unrecognised name matches nobody and is inert. `IsAllowedRoles()` now drops unknown names and keeps the recognised ones; a list with nothing recognisable left is still a 400. Who gets in is unchanged.
- The page is built around the **test case**, in two layers: the decorator spec's table (known roles / known + retired / non-strings / only-unknown / empty / not-an-array), where the "known + retired" row reproduces the stale bundle's exact payload; and a post-deploy `curl` probe run against a `@example.invalid` address so it exercises validation without sending an OTP to a real person — pass is a 404 from the account lookup, fail is the old 400. A second probe asserts the guard did not become a rubber stamp.
- Closes a caveat the [2026-08-03] entry had already flagged — that `allowedRoles` is client-supplied and therefore a convention, not a server-side boundary. The five-step retirement checklist (clients first, released mobile builds, replacement grants before dropping the group, Redis flush, probe) is the operational form of that.
- Registered in `index.md` under Platform, cross-linked from `repos/ally-be.md`'s Roles section, and filed as a lesson in `memory.md`. Sanitized for public hosting: no hostnames (probes use `<api-host>`), no real addresses, no environment names.

## [2026-09-17] update | Builder on a second engine: what the first run exposed was the harness, not the model.
- `platform/builder-agent.md` gains **Asked for, or made true**, plus an engine and cost paragraph under *Where it can work* and an honest maturity note. Filed from the first Gemini-engine build, which read as a failed run and was holding a correct fix.
- Two invariants had only ever been *requested in the prompt*, and had only ever held because one particular agent complied. **The working branch:** the gate compares `master...HEAD`, which is empty when HEAD *is* master, so an agent that committed to master produced a run where the gate saw nothing to gate on a repo holding all 65 changed lines — failed closed, remediated work already done, four rounds, seventeen minutes, no pull request. **The reporting helpers:** `stage`, `note`, `ask` and the rest were shell *function definitions* pasted into the prompt, and a coding agent's shell tool spawns a fresh shell per call, so they existed only for an agent that re-pasted each body. The other engine ran `stage REMEDIATING`, got `command not found`, and carried on silently — telemetry is not allowed to fail a build — behind a progress rail frozen an hour earlier.
- Both are the runner's job now: it checks the branch out before any agent starts and refuses the run if it cannot, and the helpers are executables on `PATH`. The rule the page states is the transferable part — **an invariant something else depends on should not rest on a model's willingness to read step four.**
- One trap worth its own line: the command is `complete-run`, because `complete` is a bash builtin and builtins outrank `PATH`. The old form worked precisely because shell *functions* outrank builtins, so the name was survivable for exactly as long as it was not a file. Turning it into one would have made the call that records every run's outcome unreachable, silently, on every engine. A test now asserts no helper name is shadowed.
- Model routing became engine-aware: the configured per-tier defaults are all one vendor's model ids and several tiers could reach one regardless of engine, worst on a small build, whose cheaper planning tier read the configured default directly and ignored the admin's settings. A default belonging to another engine is skipped rather than translated — there is no honest mapping between two vendors' tiers.
- Spend is now computed from token counts for engines that report tokens but not cost. An estimate from a rate card, and labelled as one; a run that cannot be priced cannot be capped.
- Also recorded under *Reading the UI honestly*: a run's failure reads as the last entry in its own feed rather than as two banners restating it above and below the transcript.

## [2026-10-28] update | Builder gets a decision feed: everything it is waiting on a person for, as one keyboard-driven queue.
- `platform/builder-agent.md` gains **The decision feed**. The bound on how much Builder can do turned out to be the person, not the runner: every session stops where only a human can choose, and each of those lived where it was raised — a question in one session's chat, a merge button in Slack, a stopped build on mission control — so clearing them meant a page visit and a context rebuild per session.
- The feed (`/builder/decisions`) derives every pending decision across sessions into one card shape — what is blocked, the question, why Builder is asking, context, options with the recommendation first, a free-text answer — grouped as *what to build*, *how to build it* and *how to get unstuck*. Digits pick, Enter sends the recommendation, `S` skips to the back of the queue; no confirmation step, and the header keeps the sitting's pace.
- Two load-bearing properties recorded on the page: **nothing is stored** (a decision is derived from the state that records it and answered through the same service call the session page uses, so the feed can never disagree with the session), and **an interview answer runs as a background turn** under the session's existing turn lock, with the follow-up question returning to the feed as a new card.

## [2026-10-29] update | The decision feed asks for a second press on hard-to-undo answers, and no longer reads a failed load as an empty queue.
- `platform/builder-agent.md`, **The decision feed**: the "no confirmation step" rule now has one stated exception. An option the server flags `confirm` (a merge, removing a budget ceiling, stopping a build) is picked first and sent on a second press, so a stray Enter on a merge card cannot merge; every other answer stays one press. Added the rule that a failed read shows a retry, never "Nothing needs you". A typed budget ceiling with no digits, or a zero, is now refused instead of removing the ceiling.

## [2026-10-29] update | Builder's decision feed becomes the Builder tab: Now, Rules, History — and works on a phone.
- `platform/builder-agent.md`: **The decision feed** is rewritten as **The Builder tab: Now, Rules, History**. `/builder` is now the person's desk (mission control's list moved to `/builder/sessions`; `/builder/decisions` redirects).
- Now: a waiting-on-you summary replaces the per-hour score; In progress grouped by what each session waits on, with Up next, Start (server-side first turn), a Limit and Put back; reversible answers undo for 8 s, one-way answers arm with their consequence and a 600 ms second press; live updates never reorder what is on screen.
- New: Ask (read-only, grounded) and Tell (to the interview now, or queued for the next run), Rules (drafted by Builder, previewed against History, scoped, optionally deciding budget / stuck-PR / failed-build decisions), History (append-only, frozen at answer time), and a phone layout whose overlays the back gesture closes.
- `repos/ally-be.md`: the `/builder` gateway now also broadcasts payload-free `decisionsChanged` / `sessionsChanged` for the Builder tab, with the 10 s poll as fallback.

## [2026-10-29] update | The Debrief agent and its Improver, in shadow.
- `repos/ally-be.md`: new `debrief/` module — recipe runner, budget and fallback ladder, shadow everywhere and live per organisation, `debrief_runs`, the Improver's daily analysis, screens on test sets and approval into releases.
- `repos/ally-ai.md`: the remaining `/debrief/*` steps and `/debrief/improver/analyse`; the debrief-quality judge takes the trainee history the writer saw.

## [2026-10-29] update | Debriefs: every risk cue covered, learner flags, review queue, live on session end.
- `repos/ally-be.md`: the Debrief agent's learner feedback (`debrief_run_feedback`), the Review tab, risk-cue coverage, and live runs starting on session end.

## [2026-11-17] update | Roadmap v2: the Owner's switch-on action.
- `repos/ally-be.md`: `product-roadmap/cutover/` — the preview and the idempotent cutover run, the only `/v1/roadmap/*` routes that answer while the flag is off.

## [2026-12-07] update | Strategy Agent: the eval harness (port chunk 13).
- `platform/concepts.md`: the Strategy Agent card names its offline eval harness in ally-ai and its fixtures and reports.

## [2026-12-07] update | Strategy Agent: every question also teaches the owner (chunk 19).
- `platform/concepts.md`: the Strategy Agent card says each question card carries an *insight* for the owner, and tells it apart from the agent's own *lessons* about how the owner likes to be asked.

## [2026-12-13] update | Roleplay Lab: code-authored roleplays played by voice from a dark admin tab.
- `platform/concepts.md`: new Roleplay Lab card (dark, `FeatureToggleKey.ROLEPLAY_LAB`), and a **Lab** row in Overloaded terms (AI Lab vs Roleplay Lab).
- `repos/ally-ai-learn.md`: the Roleplay Lab runtime, roleplay packages and registry, how `dispatch_entrypoint` routes `lab-` rooms, and the catalog endpoint.
- `repos/ally-be.md`: new `roleplay-lab/` module — catalog relay, session start (a `lab-` room, worker dispatch, join token, one live room per person), and webhooks that skip `lab-` rooms.

## [2026-12-13] update | Roleplay Lab: codes, run logs, staff feedback and a Claude Code MCP.
- `platform/concepts.md`: the Roleplay Lab card adds roleplay codes (`LAB-001`), runs and their references (`LAB-001-R12`), append-only staff feedback, and the read-only MCP and skill Claude Code uses to improve a roleplay.
- `repos/ally-be.md`: `roleplay-lab/` records runs, stores the worker's run log, takes feedback and serves the read-only MCP with `rlk_` keys.
- `repos/ally-ai-learn.md`: roleplay codes, the run log the worker sends when a session ends, and the `roleplay-lab` MCP and skill.

## [2026-12-13] update | Roleplay Lab: staff comment on words selected in a run's conversation.
- `platform/concepts.md`: the Roleplay Lab card adds transcript comments (`roleplay_lab_comments`, append-only), the review shown right after a session, and comments in the MCP.
- `repos/ally-be.md`: `POST v1/roleplay-lab/runs/:ref/comments`, and comments in what the MCP returns.
- `repos/ally-ai-learn.md`: the `roleplay-lab` MCP and skill read comments as well as feedback.

## [2026-12-13] update | Roleplay Lab: shared ingredients, and an Ingredients tab to read them.
- `platform/concepts.md`: the Roleplay Lab card adds ingredients (codes `ING-001`, status, versions, pins in a roleplay's manifest), the Ingredients view and the `create-roleplay` skill; its Code line adds `ally-ai-learn/app/ingredients/`. Overloaded terms: a new **Recipe** row, and the speaking guardrails ingredient in the **Guardrail** row.
- `repos/ally-ai-learn.md`: `app/ingredients/`, its catalog and docs, and `GET /api/v1/roleplay-lab/ingredients`.
- `repos/ally-be.md`: `GET v1/roleplay-lab/ingredients` relays the ingredients catalog.

## [2026-12-13] update | Roleplay Lab: run signals and stats, so Claude Code can improve roleplays and ingredients from many runs.
- `platform/concepts.md`: the Roleplay Lab card adds run signals, the MCP's stats tools, per-roleplay changelogs and ingredient Changes sections, and the `improve-ingredients` skill.
- `repos/ally-ai-learn.md`: the signals in every run log, and the skills that start from stats across runs.
- `repos/ally-be.md`: `roleplay_lab_runs.signals` and the stats tools.

## [2026-12-13] update | Roleplay Lab: Claude Code reads whole conversations, and learns from the revisions it tried.
- `platform/concepts.md`: the Roleplay Lab card adds `read_lab_conversations` (whole conversations, paged, answers capped at 50,000 characters), `lab_compare_versions`, and the revision journal (`ING-025`): roleplay `JOURNAL.md` files and ingredient Journal and Lessons sections replace changelogs and Changes sections.
- `repos/ally-be.md`: the conversation service, `lab_compare_versions`, and the size cap on every MCP answer.
- `repos/ally-ai-learn.md`: the revision journal, its tests and its summary command.

## [2026-12-14] update | Roleplay Lab roleplays released to organizations and counselors.
- `platform/concepts.md`: the Roleplay Lab card adds releasing (gate, hidden on arrival, counselor runs, the score and its safety cap); the Scenario card the `ROLEPLAY_LAB` engine; the Roleplay session card the Lab start and end.
- `repos/ally-be.md`: the `roleplay-lab-release/` module.
- `platform/concepts.md` and `repos/ally-web.md`: the Lab's join and call screens are shared in `ui-shared` and played by counselors on the web helpline (`pages/lab-roleplay/`) and from courses.

