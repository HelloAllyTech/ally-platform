# Chunk 10t: The PRD keeps what the old Roadmap's PRD had

**Status:** built 2026-12-11 on branch `feat/hub-10t-prd-sections` (not pushed, not released).
**Owner's decision (2026-12-11):** the Hub's Opportunity PRD must not lose anything the old
Roadmap's PRD (Builder's `BuilderPrdDocument`, `ally-be/src/builder/type/builder-prd.type.ts`)
captured. Four sections now, written by the existing writer pass (chunk 10p) from what research and
the interview already produced. No new interview checks, no new criteria version, no new questions.
Technical plan, test plan, E2E plan and Builder's coverage checklist come with chunk 11 (design and
engineering, Builder hand-off), not here.

## What changed

### The document (ally-be, `ally-be/src/product-hub/prd-document/`)

New versions read: Summary, Problem, **Users and context**, **What already exists**, Goal and
strategy fit, Scope, User story, **Requirements** (each with its acceptance criteria under it),
**Assumptions**, How we'll know it worked, Evidence, Open questions.

- **Users and context** (old `usersAndContext`): `users.who` and `users.context`. The
  `who_it_affects` check feeds it (`PRD_SECTION_OF_CHECK`); Problem keeps the pain and why now.
- **What already exists** (old `existingBehaviour`): written before any requirement.
  - The writer gets the idea's research findings that are about the product, not about needs:
    findings from the code, the catalogue, the wiki (their refs carry no class) and the Product
    Manual (`manual:`), on the locked Opportunity case and PRD pieces (`isExistingFinding`). Never
    analytics, interviews, bug reports, the old Roadmap, the web, the Context Library or a strategy
    statement. Each is a fact tagged `for: existing`, with a readable source chip.
  - **What the Hub searched** is code's, not the model's: one line per finished (or unreachable)
    lookup of the code, catalogue, wiki, Manual and roles catalog tools in the runs' research trail
    (`researchSteps`, Board I), e.g. "Searched the code: 3 files", "Searched the wiki: nothing found"
    (`searchedLines`, `EXISTING_TOOLS`). No model words, no PII.
  - Code drops any sentence there that says something does not exist (`NOTHING_EXISTS`). With no
    finding, the section says "Research found nothing about this in the places below. That is not
    proof nothing is there: check before building." and lists what was searched; with nothing
    searched either, "The Hub hasn't searched the code, the wiki, the catalogue or the Product Manual
    for this yet." It never says "nothing exists" (the failure the old type's comment records).
- **Requirements** (old `requirements[]` with `acceptanceCriteria` each): `{title, text,
  acceptance[]}`, from the scope and acceptance-criteria facts (`acceptance_criteria` now feeds
  Requirements). Every criterion is checked like any sentence (numbers in the facts, no ids, whole
  sentences). In a new version there is no idea-wide Acceptance criteria list beside them.
- **Assumptions** (old `assumptions[]`): `{text, check}`, "How to check: …". Kept only when the
  assumption cites a fact code marked **taken as true** (`assumed`): an answer given with one tap
  (an option or a confirm, chunk 10q's `answerVia`) on a card whose chips name no research source
  (`answerAssumed`), or a finding below the settle bar (`ANSWER_FIRST.SETTLE_CONFIDENCE`, 0.8). An
  answer in a person's own words is their decision, not an assumption. Code drops an assumption that
  cites only sourced facts.
- **Both writer answer shapes are read** (`readWriterOutput`). An answer with any of `users`,
  `existing`, `requirements`, `assumptions` is the new shape (`layout: 2`); otherwise it is read
  exactly as in 10p (one `acceptance` list, `problem.who`), and the version keeps the old layout. A
  version in the new layout stores `body.layout = 2`, and later versions carry it. The pass still
  lists `acceptance` among the PRD piece's sections, so the old live prompt keeps writing its list
  until the new text is published.
- **The section order is per version** (`docSectionsOf`). Stored versions have no `layout` and
  render, export and edit exactly as before. In the new layout an idea-wide Acceptance criteria list
  shows only while a version still holds one (or a person edited it).
- **Edit, Copy for Claude Code and Download** cover the new sections (`sectionMarkdown`,
  `prdDocumentMarkdown`): requirements print as "**1. Title**", the text, "Acceptance criteria:" and
  the list; assumptions as "- … How to check: …"; What already exists with "**What the Hub
  searched**". Edit accepts only a section the latest version shows (400 otherwise).
- `PRD_SECTIONS_BY_AGENT`: the Opportunity case writes Users and What already exists too; every
  piece writes Assumptions; the PRD piece writes Users, What already exists, Requirements (and still
  `acceptance`, for the old prompt). `PRD_SECTION_OF_CHECK`: `who_it_affects` → users,
  `acceptance_criteria` → requirements.
- Reads only: the store reads the runs' `research` and `researchSteps` (`PrdDocumentStore.research`),
  and the answers read now carries the card's `answerVia`, `sources` and `options`. No migration
  (the body is jsonb), no write to any other table, no entity change (`DATA_SCHEMA.md` unchanged).

### Prompts

- `ally-be/src/prompts/product_hub/prd_writer.txt`: the new sections and the new answer shape;
  `acceptance` is left out in favour of requirements. Same variables
  (`sections`, `title`, `facts`, `bet`); contract description updated.
- `ally-be/src/prompts/product_hub/interview_researcher.txt` and
  `ally-be/src/prompts/product_hub/prd_researcher.txt`: one paragraph asking the researcher to record
  what Ally already has, with sources, and never a finding that says something does not exist. The
  researcher graph runs in ally-ai, but its prompt text comes from ally-be (Skills Store), so ally-ai
  is unchanged. The strategy researcher is unchanged.
- AI task registry: the `product-hub-prd-writer` row's description. Same model (Gemini 2.5 Flash,
  Gemini only), same caps ($0.05 a pass, 2 calls, 12 passes an idea a day).

### Admin (`ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/roadmap/PrdDocument.tsx`)

The document view renders the sections in the order ally-be sends (`doc.sections`), so an old
version keeps its own. Users uses Problem's label-and-paragraph rows ("Who is affected", "Their
situation"); What already exists is its paragraph and list, then "What the Hub searched" in small
text; Requirements is a numbered list, each with its "Acceptance criteria" under it; Assumptions a
list, each with "How to check: …". Section links name the new sections. Copy in `prdDocCopy`.

## Decisions

- **Code, not the model, says what was searched.** The trail lines already exist and carry no model
  words; asking the writer to list searches would be unverifiable.
- **"Taken as true" is decided in code** from how a card was answered and what backed it, so an
  assumption can't be a sourced fact restated. Low-confidence findings below 0.8 count, as the brief
  asked; a code finding the researcher was unsure applies here is shown as an assumption with how to
  check it, which is the point of the section.
- **Shape detection by keys**, plus a sticky `layout`, rather than a prompt version number: works
  the moment the new text is published and survives a partial pass that writes only some sections.
- **No new criteria**, per the owner's "answer first, ask least": nothing new is asked.

## How to test

- ally-be: `npx jest src/product-hub/test/prd-document.spec.ts` ("the sections the old Roadmap PRD
  had (chunk 10t)": existing findings only from product sources; what was searched; taken-as-true
  marks; requirement criteria under their requirement and number-checked; assumptions only from
  taken-as-true facts; "nothing exists" dropped and what was searched said instead; the old shape
  read as before; per-version order; the export; the service writing a layout-2 version from the
  research it reads and editing a new section; an old version and a stored 10p body rendering
  exactly as before; the prompt texts).
- Admin: `npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/ProductHub`
  ("The PRD's new sections (chunk 10t)").
- Locally: on an Opportunity with a version, Retry (or lock a piece again) once the new writer text
  is in the Skills Store: the new version reads in the new order.

## After deploy

1. Deploy ally-be, then the admin dashboard. No migration. With the old live writer prompt nothing
   changes (old shape, old layout).
2. Then publish the three prompt texts to the Skills Store (`product_hub_prd_writer`,
   `product_hub_interview_researcher`, `product_hub_prd_researcher`). The writer needs no new
   variable, so either order is safe, but publishing after the deploy is what turns the new layout on.
   An admin older than this one shows a new-layout version's new sections as their headings with
   "Nothing in the answers covers this yet.", so release the admin before publishing the prompts.
3. Existing Opportunities get the new sections on their next pass (a lock, a relock, a correction or
   Retry); stored versions are never rewritten.

Behind `PRODUCT_HUB` only; with it off every route refuses and no pass runs (unchanged from 10p).

## Open questions

- Should Requirements get stable ids ("R1") for the Builder hand-off in chunk 11? Left out: ids in
  the text are dropped by the writer checks; code could number them at hand-off.
- Low-confidence product findings show both under What already exists and, when the writer chooses,
  as an assumption. If that reads as noise, raise the bar for findings to the confirm bar (0.55).
- What already exists reads research of every run of the idea for its search lines, not only runs on
  locked pieces; a search during a piece still open shows as searched.

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees anything new. The Manual has no Hub page yet (cut-over).
