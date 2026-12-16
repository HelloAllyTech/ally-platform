# Chunk 13g, G3 and G4: the Hub agent's ally-be side and its screens

Brief: [`../chunks/chunk-13g.md`](../chunks/chunk-13g.md). G1 (the agent in ally-ai) is built
separately; this branch is ally-be (G3) and the admin screens (G4). Branch `hub-gen-g3g4-be-ui`,
not pushed, not released.

## What it does

Once a week (or on **Run now**) ally-be packs what the Hub knows, reserves the run's spend cap, signs
a run token for the gateway agent `product_hub_agent` and posts the run to ally-ai. The agent reads
through the gateway's read tools and finishes with one `submit_drafts` call. ally-be's gate checks
every draft; passing drafts ask their questions in Decisions, then go to the product owners, who
accept one into an Opportunity (its PRD is the draft) or reject it with a reason. Everything that
didn't make it is in the run's report.

With PRODUCT_HUB off, or Settings › Hub agent off (the default), nothing runs or shows: the weekly
tick returns before reading anything, Run now answers 409, a running run's tools refuse, and no
draft rows exist for any screen to show.

## Code map

ally-be (`ally-be/src/product-hub/`):

| Path | What |
|---|---|
| `../database/migrations/1995960000000-CreateProductHubGenerator.ts` | Additive: `product_hub_generation_runs`, `product_hub_generated_drafts`, `product_hub_draft_signals`; `product_hub_settings."hubAgent"` (jsonb, `{}`); `product_hub_notes."sourceRef"` with a unique partial index. No FK from `owner_decisions."generatedDraftId"` (an FK broke HP11's pg spec, which seeds agent rows without drafts) |
| `generator/generator.service.ts` | Start (tick + Run now), the read tools, `submit_drafts`, questions, moving drafts on, and `GeneratedDraftDecisionPort` (HP11's accept/reject for `origin = agent`). Its header comment is the flow in one place |
| `generator/generator.rules.ts` | Pure: settings with defaults, the cap, the IST schedule, `parseDraft` and `gateDrafts` (schema, citations, recipients, reviewer, evidence bar, duplicates, exploration share, N) |
| `generator/generator.store.ts` | Raw SQL. Accept writes the Opportunity (Accepted for building, led by the chosen person) and PRD version 1 with each section as a Hub agent edit |
| `generator/generator-ai.client.ts` | `POST {AI_SERVICE_API_URL}/api/v1/product-hub/generation-runs`, `x-api-key` |
| `generator/generator-web.ts` | The web read tool: Gemini grounding, at most `WEB_SEARCHES_PER_RUN` (6) a run, usage recorded |
| `generator/generator-gateway.port.ts`, `front-door/hub-agent-tools.service.ts` | The gateway allows one registration per agent, so the generator's tools merge into the Hub agent's existing `product_hub_agent` registration |
| `controller/product-hub-generator.controller.ts` | `v1/product-hub/hub-agent`: runs (list, start, one), questions, pass-options, drafts/:id, answer, pass. Settings: `PATCH v1/product-hub/settings/hub-agent` |
| `owner-decisions/*`, `needs-you/needs-you.service.ts` | Agent rows in the owner's list (title from the draft, `from: null`); draft questions counted in Needs you |
| `opportunities/*` | The Opportunity view gains `generatedDraftId` (additive) |
| `../llm/constants/ai-task-registry.constants.ts` | Rows `product-hub-generator` (ally-ai) and `product-hub-generator-web` (ally-be) |

ally-web (`ally-web/apps/ally-admin-dashboard/src/`):

| Path | What |
|---|---|
| `api/productHubGenerator.ts` | Types and RTK Query hooks |
| `pages/ProductHub/needs-you/DecisionsList.tsx` | Two kinds: "Question on a generated draft" (Answer) and "Generated draft" (Decide) |
| `pages/ProductHub/needs-you/GeneratedDraftPage.tsx` | `needs-you/drafts/:id`: the draft PRD marked "Written by the Hub agent", my question (proposed answers, my own words, Pass to…), why it was written, the answers, and Accept/Reject while it waits on the owners |
| `pages/ProductHub/needs-you/OwnerDecisionPage.tsx` | An agent decision redirects to the draft page |
| `pages/ProductHub/settings/HubAgentSettings.tsx` | The Hub agent tab (editors of Hub Settings only), Run now, the runs list, and the run report (`settings/hub-agent/runs/:id`) |
| `pages/ProductHub/roadmap/PrdDocument.tsx` (`showsAsDocument`) | An Opportunity accepted from a draft shows its PRD as the written document, though it had no interview |
| `pages/ProductHub/copy.ts` (`hubAgentCopy`) | Every label, including stop reasons and drop reasons in plain words |

Canvas: page "Agent-generated opportunities" of the Product Hub design canvas, five boards
(Decisions, the question, the decision, Settings › Hub agent, a run's report).

## Decisions

- **Defaults** are the brief's Decisions section, stored as `hubAgent` jsonb; an empty object means
  every default, so the migration writes nothing per row. Off by default.
- **The contract** is the brief's, camelCase, plus `gatewayUrl`. Packed notes carry
  `source: "person" | "pm_agent"`; a signal citing a person's note uses `source: "notes"` with
  `sourceRef: "note:<id>"` and `noteId`. The local stub got this wrong once (see Open questions).
- **Citations are checked, not trusted:** a note must have been packed into the run; any other
  sourceRef must have been returned by a read tool in this run (remembered on the run row).
  Several sources and at least one person's note before a draft is written, per [FP-2234].
- **Report an issue** gives the agent titles and stage only: no reporter, no reporter context.
- **Drop reasons:** the gate's reasons stay precise (they go back to the agent in the
  `submit_drafts` answer); the run report translates the gate's into plain words and shows the
  agent's own as written.
- **Who is asked:** the recipients the agent names, kept only if they hold the Hub. While the Hub
  is owner-only that usually means the product owners, who get the question instead.
- **The accepted PRD** is version 1 of the PRD document, each section a Hub agent edit with
  `userId: 0` (no person), so nobody reads "Edited by You". Who accepted it is on the
  Opportunity's log.
- **The Hub agent tab** is shown only to people who edit Hub Settings; the runs endpoints refuse
  anyone else.

## How to test

```bash
cd ally-be
npx jest src/product-hub/test/generator src/product-hub/test/product-hub-toggle-off.spec.ts src/product-hub/test/owner-decisions.spec.ts src/product-hub/test/opportunities.spec.ts
PRODUCT_HUB_TEST_DB=postgres://<user>:<password>@localhost:5477/ally_local npx jest src/product-hub/test/generator.pg.spec.ts
cd ../ally-web/apps/ally-admin-dashboard
npx vitest run src/pages/ProductHub
```

Locally end to end (done on 16 Dec): run ally-be on the host with `AI_SERVICE_API_URL` pointing
at a stub that answers the start with 202 and then calls the gateway's `hub_gen_bug_findings` and
`submit_drafts` with one valid draft and one citing a note it never read. Checked: Run now refused
while off; with it on, one draft written and one dropped ("It didn't pass the Hub's checks on its
sources"); the question in Decisions; answering sends the draft to the owners; Accept made an
Opportunity Accepted for building whose PRD shows all eight sections "Edited by Hub agent"; the run
report; switching it off again stopped Run now and emptied the questions.

## Open questions

1. **G1:** read `gatewayUrl` from the start body; cite a person's note as `source: "notes"` (the
   packed note says `"person"`); tool names are `hub_gen_*` and `submit_drafts`.
2. The web tool (Gemini grounding) is covered by unit tests only; no live search was run.
3. Spend is what ally-ai reports in `submit_drafts` (`spendUsd`); a run that never submits counts
   as 0 and releases its reservation.
4. The Opportunity page's other PRD sections (What already exists, and so on) show as empty for an
   accepted draft, as for any document without them.
5. Pre-existing, not this branch: `capture-delete.pg.spec` fails on master (its cascade list
   includes `product_hub_prd_versions`, which the spec never seeds); knip reports
   `ProductHubSendToBuilderDto` and `STEP_TOOLS` from master.

Manual: proposal 4a70f249-dbea-4356-ac7c-a47b814cfb30
