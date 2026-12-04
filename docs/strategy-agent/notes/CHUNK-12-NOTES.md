# Strategy Agent: build notes, chunk 12 (target organisations)

The owner asked on 2026-12-04 to give the agent the list of organisations they want as Ally's
clients (about 2,000 mental health non-profits). They chose **strategy only** (segments, a fit
score and note with sources, and a "known contact" flag, but no sales pipeline) and **up to 25%
of the monthly limit** for web research. The list and everything the agent writes about it live
only in the database. None of it is in this file, the repo or the PR.

## What shipped

- **Upload.** The owner uploads a CSV (Roadmap → Strategy → Targets), sees a preview of what would
  be kept, merged, skipped and dropped, then confirms. People columns never reach the database.
- **Sorting.** A sorting run tags every new organisation with a type, region, size and whether it
  trains counsellors, 50 at a time on a cheap model. It then suggests the segment to research
  first.
- **Research.** Hourly, while allowance is left, a research run takes the next 25 organisations in
  the owner's focus segment. It searches the web (up to 3 searches each) and records a fit score
  from 0 to 100, a short note and up to 6 source links. When the web has too little, it records
  "not found" without a score.
- **The agent's other passes** see the segments and the best fits through a new read-only tool,
  `target_orgs`.
- **Known contacts.** The list marks organisations that match a Contacts row. Only someone who also
  holds the `crm_contacts` toggle sees this, and no model ever does.

## Code map

| Area | Where |
|---|---|
| Tables | migration `ally-be/src/database/migrations/1993800000000-CreateStrategyTargets.ts`; `entity/strategy-target-org.entity.ts`, `entity/strategy-target-import.entity.ts`; three settings columns; `ally-be/DATA_SCHEMA.md` §3.29 |
| CSV parsing, columns, dedupe | `util/strategy-targets.util.ts` |
| Submit tools and answer cleaners | `engine/strategy-targets.ts` |
| Import, list, focus, scheduling, sort and research runs, the agent's view | `service/strategy-targets.service.ts` |
| Research allowance | `StrategyAgentBudgetService.targetResearch` and the cap in `admit` (`service/strategy-agent-budget.service.ts`) |
| Third drain lane, one target run at a time | `service/strategy-run.service.ts` (`TARGET_KINDS`, `LOCK_TARGETS`, `activeTargets`) |
| Routes | `controller/strategy-targets.controller.ts`; contract in `docs/strategy-agent/api.md` → Target organisations |
| Agent tool | `target_orgs` in `tools/strategy-tools.service.ts` |
| Prompts | `ally-be/src/prompts/strategy_agent/target_sorter.txt`, `target_focus.txt`, `target_researcher.txt`; contracts in `prompt-contracts.ts`; 3 rows in `ai-task-registry.constants.ts` |
| Admin | `pages/Roadmap/strategy/components/targets/`, `pages/Roadmap/strategy/targets.ts`, the research share in `components/SettingsView.tsx`, endpoints in `api/strategyAgent.ts`, types in `types/strategyAgent.ts` |
| Tests | `ally-be/src/strategy-agent/test/strategy-targets.spec.ts`; `pages/Roadmap/strategy/__tests__/TargetsView.test.tsx`, `targets.test.ts`, and additions to `RoadmapStrategyPage.test.tsx` and `api/__tests__/strategyAgent.test.ts` |

## Decisions made while building

- **People columns are dropped twice over.** A column goes if its header looks like a person
  (name, email, phone, contact, LinkedIn, address, director, title and similar). It also goes if
  at least 20% of its values are emails, phone numbers or profile links, whatever its header says.
  The import records which columns it dropped, so the owner can see it worked. Kept values still
  pass the fence scrubber.
- **The organisation column** is the first header matching organisation, org, NGO, non-profit,
  charity, company, institution, entity or account (with or without "name"), or else a column
  called exactly "Name". Beside an organisation column, a "Name" column is taken to be a person and
  dropped. Without either the upload is refused with a plain message.
- **Duplicates** are matched by the organisation's own website host first, then by folded name
  plus country. A repeat fills gaps on the existing row and never overwrites what is there, except
  that a website of the organisation's own replaces a shared page. Shared hosts never match
  (Facebook, Instagram, LinkedIn, X, YouTube, Google Sites, Linktree, link shorteners and similar):
  small non-profits often list a Facebook page as their website, and matching on the host alone
  would fold all of them into one row. Two rows with the same name and country but two different
  websites stay two organisations. A person's own profile link is never stored as a website. The
  unique index enforces the same identity in the database.
- **Research takes one segment at a time.** Researching 2,000 organisations at about $0.04 each
  would use most of the allowance in one month. So the owner (or the agent's suggestion) picks a
  focus, and only that segment is researched. Within it, organisations that train counsellors come
  first, then the larger ones.
- **The allowance is a share of the monthly limit,** not a separate budget. Target research counts
  towards the $200 like everything else, and stops when its share is used up. It also stops when
  the whole month is no longer `normal`, so the strategy work keeps priority.
- **A failed research attempt is not retried automatically.** It is marked `failed` and shown, so a
  broken page doesn't use the allowance month after month. Removing the list and uploading again
  starts fresh.
- **The research model is Anthropic only,** because web search is the provider's server-side tool.
  Without an Anthropic key the Targets view says so, and sorting still works.
- **Known contacts stay out of every model path.** They are computed in the list endpoint from
  `crm_contacts.organization`, only for a viewer holding `crm_contacts`. A test checks that the
  tools file imports nothing from the CRM.

## How to test

```bash
cd ally-be
npx jest src/strategy-agent            # includes strategy-targets.spec.ts
npm run typecheck && npm run lint
cd ../ally-web
npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/Roadmap apps/ally-admin-dashboard/src/api
```

By hand, with the `strategy_agent` toggle on:

1. Open Roadmap → Strategy → Targets and upload a CSV with an organisation column, a website
   column and a contact-email column.
2. The preview lists the email column as dropped.
3. Confirm. Within a minute a sorting run starts, and when it finishes the segments fill in and a
   suggested focus appears.
4. Use the suggestion and click "Research next batch". With an Anthropic key, fit scores appear as
   each organisation is done.

The migration was applied, reverted and applied again on a scratch database. Its constraints
were checked by hand: the organisation type, the identity index, the research share and one
target run at a time.

## Not built yet

- **Re-researching** an organisation after a while (fits go stale), or retrying failed ones one
  by one.
- **Editing a single organisation,** or removing one, from the view. Today the list is replaced as a
  whole.
- **The Context Library and the Product Manual:** neither MCP was reachable from the build session,
  so no Context Library codes are cited, and no Product Manual proposal was filed. File one before
  the toggle goes to more people.

## Open questions

1. Should the fit score feed the question engine, for example a question when a segment's average
   fit is much higher than the current focus?
2. Should "known contact" also match on website domain (from contact emails), not only on the
   organisation name? That would be more accurate, but it reads more of each contact.
