# Product Hub: build plan

The Product Hub replaces the admin Roadmap. People write **ideas**. Interviews run by agents fill
in an idea's **pieces** (Opportunity case, Strategy fit, PRD, Design doc, Engineering doc). Each
piece **locks** by itself once its criteria are met. When every piece the idea's type needs is
locked and the idea's owner accepts in its chat (chunk 10s), the Hub generates an **Opportunity**,
which joins the Roadmap feed and gets a leader. Any
single question can be passed to someone with the right expertise, and they see the whole card so
far.

The product requirements live outside this repo with the product owner (the Hub PRD, v3.0), as
does the design canvas. This plan and the chunk briefs restate what each chunk needs in
engineering terms. Where a brief and the PRD disagree, ask the owner.

## 1. Where things live

| ally-be (system of record, every rule) | ally-ai (the thinking, on LangGraph) | ally-web admin (the screens) |
|---|---|---|
| New `product-hub` module: ideas, pieces, criteria, evidence, interviews, questions, passes, Opportunities, Settings, decision log | Interview graphs built on the shared parts from the Strategy Agent port (`docs/strategy-agent/port-langgraph.md` §3): researcher, question engine, critic, run guard | A new **Product Hub** section: Home (chat with mic), Needs you, Roadmap feed, Opportunity and document views, Settings |
| Locking, routing a pass, generating an Opportunity, assigning a leader, dispatching to Builder: code paths, never a model | Acts only through the shared agent gateway with a per-run token. Holds no state that has to outlive a run | Replaces `pages/Roadmap` at cut-over (chunk 10) |
| Hub tools registered on the shared gateway | | |

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| HP1 | **A new `product-hub` module with its own tables.** It reads `roadmap_opportunities`, `roadmap_idea_drafts`, `roadmap_interview_notes` and Builder sessions to assess and import, and never writes to them. Opportunity codes carry on the existing `OPP-` sequence | The Hub replaces Roadmap rather than layering on its flow. Reading the old tables keeps Roadmap working untouched until cut-over |
| HP2 | **Hub content lives only in the database.** Ideas, answers, documents and evidence never go into the repo, the wiki or a PR. Prompt seed files are generic | The repo is public |
| HP3 | **Rules are checked in code.** A piece locks when code finds every required criterion has evidence that meets its "met when" rule. The model only grades whether a quote or source supports a criterion | Same rule as the Strategy Agent (rule 3) and Builder's checks |
| HP4 | **Interview state lives in ally-be tables.** A question can wait days on a person without a graph running. Each graph run starts from the tables. Writes to one idea are serialised (one writer per idea) | Long human waits; no orphaned checkpoints |
| HP5 | **Criteria are versioned.** An idea pins the criteria version of each piece when its interview starts. Changing criteria in Settings makes a new version, and moving an idea onto it is an explicit action | Settings changes must not unlock or relock work silently |
| HP6 | **Reuse before building:** dictation from `roadmap-dictation.service.ts`; similar-idea search from the Roadmap embeddings; the plan gates and brief as the old-Roadmap mapping source; **Builder's design run** for the Engineering doc; the shared code tools and the code question run (port chunks 14 and 16) for code research | PRD decision V3-13; no fifth copy of anything |
| HP7 | **Dark toggle `PRODUCT_HUB`** until cut-over. The old Roadmap stays live and unchanged until chunk 10 | Each chunk can merge to `master` safely |
| HP8 | **Master only, small commits, small releases.** No feature branches or PRs. Each chunk lands on `master` in toggle-gated pieces, and a chunk starts once the chunks it needs are on `master` (§4 marks those that can run in parallel). Releases go out one at a time, with a check that the existing system still works after each | Owner, 2026-12-07: nothing that works today may break |
| HP9 | **Imported ideas ask nothing until someone starts them.** At cut-over an imported idea lands quietly on its person's idea list, with the criteria the dry run found met already filled in. No question is raised, released or scheduled for it. Its interview begins only when its person, or the product owner, starts it. Then research runs first on the idea's own material (description, interview, brief, PRD), and only gaps research could not fill reach a person, Opportunity case first, as for any new idea. An idea nobody starts stays on the list, Not started (HP10), and can be closed at any time | The dry run (2026-12-07) counted 2,779 unmet criteria across 193 imported ideas, about 15 each, and 51 ideas met none. Many will never be picked up, so asking up front spends people's time on ideas they have moved on from. Owner, 2026-12-07 |
| HP10 | **Ideas only, no notes.** There is one kind of thing, an idea, and it has a state: **Not started** (captured, quiet, asks nothing; what notes were), **In interview**, **Opportunity**, or **Closed** (declined or archived, kept for reference). A capture is saved Not started; its person starts the interview now or later. Old Roadmap work that was archived or declined lands as a Closed idea, thin and stale work as a Not started idea. Grouping and searching quiet ideas covers what notes were for | After HP9 a note was just an idea nobody had started, so notes added a concept without a behaviour. Owner, 2026-12-08 |

## 3. Before chunk 01

- **Count the old Roadmap.** A read-only prod count of `roadmap_opportunities` by `type`, `stage`,
  `planStage` and `reviewState` (excluding soft-deleted rows), plus how many have a `brief`, a `prd`,
  an `interviewTranscript` and a `builderSessionId`. This sizes chunk 03 and checks the mapping in
  its brief. It needs the owner's OK. **Done 2026-12-07** (read-only, aggregates only; the numbers
  are with the owner, not in this repo). It added the thin-and-stale landing rule to chunk 03.
- **Who edits Settings:** the owner names the first Settings editors (PRD O-5). Chunk 01 needs a
  permission for it.
- **Port status:** chunks 01–04 need nothing from the Strategy Agent port. Chunk 05 onwards needs
  port chunks 14–16 merged.

## 4. Chunks

| # | Chunk | Outcome | Needs | Parallel with |
|---|---|---|---|---|
| 01 | Foundations | Module, toggle, permission; Settings tables (pieces, criteria with versions, types and the types × pieces matrix, expertise tags, people's expertise, decisions settings); defaults seeded; Settings API | none | port 13–14 |
| 02 | Hub shell and Settings screens | Product Hub section behind the toggle with Home, Needs you and Roadmap as empty states; Settings: People & decisions, Pieces & criteria (master–detail), Types | 01 | 03 |
| 03 | Old Roadmap dry run | Code maps each old item's fields onto pieces and criteria; one grading call per item; a review screen; nothing written to ideas; cost measured | 01 | 02 |
| 04 | Ideas and capture | Home chat with mic; "what I understood" step (type, area, similar ideas); save it, or start the interview now; My ideas with a state filter (HP10 merged My notes into it) | 02 | port 15–16 |
| 05 | Piece state and locking | Per-idea piece states, criterion evidence, the lock rule in code, the grading judge on the shared critic, reopen | 04, port 16 | |
| 06 | The first interview: Opportunity case | Idea agent interview on the shared question engine; question cards with formats, Not sure, Skip; research first; fast and deep passes; Hub tools on the gateway | 05, port 15–16 | |
| 07 | Passing questions and Needs you | Pass to…, chains, send back, reminders; the context view with unrelated parts folded; Needs you; notifications and the daily email | 06 | |
| 08 | Opportunities, the Roadmap feed and documents | Opportunity generated when required pieces lock; Roadmap feed; document view, download and Open in Claude Code; choosing a leader, with the product-owner toggle | 07 | |
| 09 | Strategy fit and PRD interviews | Two more interviews on the same engine; Strategy fit reads the Strategy Agent's model; conflicts go to the strategy owner's feed | 08 | 10 |
| 10 | Cut-over | The dry run written for real; items land as ideas (Not started, or Closed when archived or declined; HP10) or Opportunities; imported ideas land quietly and ask nothing until started (HP9); old Roadmap screens retired; toggle Live | 08 | 09 |
| 10c | The Hub agent's front door | One composer for ideas, questions and requests (small-LLM classifier behind one interface, decisions logged); search scoped to what the asker can see (also the top-bar search); read-only answers with links; allowlisted requests carried out as the asker; event inbox and activity log. **Done 2026-12-09** (`notes/CHUNK-10C-NOTES.md`) | 10 | 11 |
| 10d | Opportunity parity with the old Roadmap | Stage (To build, Building, Released), Mark released, inline details, hand over, Not pursuing, archive, comments, PRs and releases on the Opportunity page, through the old Roadmap's services; imported Opportunities read and write their old row; released imports stop needing a leader | 08, 10a | 10c |
| 10e | User interviews in the Hub | Part 1 (with 10d's release): the old Roadmap's interview notes as Interviews in the Hub's panel (list, note, new note, phone), on the old API and rules, no migration; for `PRODUCT_HUB` holders User Interviews leaves the sidebar, the old Roadmap's ⋯ menu and Tools, and `/user-interviews` redirects. Part 2 (later, own release): the Hub reads notes for pains and requests, Supports and possible matches, Make it an idea, "From user interviews" on Opportunities, a Needs you match card, the interview agent searches notes | 10a | 10d |
| 10f | The interview stays a chat | An idea's interview is one chat until it is an Opportunity: the waiting question is the latest message (chips, Pass to, Not sure, Skip inside it), a composer under it answers; Home's composer replies while a question waits ("Start a new idea instead" to start something new) and keeps its thread across pages; the same chat on Home and the idea page. Every composer send goes through one function; behind the Hub setting "The Hub reads each message" (off until its eval passes) the composer agent decides what a message is (answer, new idea, question back, correction, pass, not sure, skip, same as another idea, undo) and acts through the Hub's services, with one line and Undo for anything unexpected (`chunks/chunk-10f.md`) | 10c | 10d, 10e |
| 10j | The Product Manual in the Hub | The old Roadmap's Product Manual as Manual in the Hub's panel (contents tree with search and Role/Surface filters, a page with its status line, History, On this page and Pages that link here, the manual's chat at the bottom), on the old `/v1/product-manual` API and gates, no migration; its settings drawer moves to Hub Settings › Manual for `PRODUCT_ROADMAP_MANAGE`; for `PRODUCT_HUB` holders the old Roadmap's Product Manual tab goes and `/roadmap/manual[/:slug]` redirects (`chunks/chunk-10j.md`) | 10e | the Hub's Bugs and Updates |
| 10k | Product updates in the Hub | The old Roadmap's Product updates as Updates in the Hub's panel (list with All updates, Live and Waiting on release, filters and search; the status strip with Run now and Daily email; an update to correct, its merges, From the automation, and Linked Opportunities from OPP codes in its merges), on the old API and gates (`EDIT_BLOG`, `product_updates`), no migration; for `PRODUCT_HUB` holders the Roadmap tab leaves and `/product-updates` redirects (`chunks/chunk-10k.md`). **Built 2026-12-09** | 10e | Bugs, Manual |
| 10l | Bugs in the Hub, and reporting a bug from the Hub | Bug Hunter's bugs as Bugs in the Hub's panel (bucket picker with counts, filters, search, Report a bug, each bug a page with the reporter's words, evidence, plan, work log, status steps, details and PR), on Bug Hunter's compat API, no migration for it; decisions only with `BUG_HUNTER_V2_VERDICTS`; for `PRODUCT_HUB` holders the old Roadmap's Bugs tab goes and `/roadmap/bugs` redirects. Behind the Hub setting "Home reports bugs" (off until its eval passes) Home's front door files "something's broken" through the bug-reports service straight to Bug Hunter, never an idea (`chunks/chunk-10l.md`) | 10c, 10e | |
| 10m | Answer it myself | A check asked twice that still waits can be taken back by its owner ("Answer it myself" beside Pass to…, and in Pass to… when nobody else can see the Hub): a `take_back` move restarts its ask count, as a bet decline does, and a deep pass asks it again; the owner answers in the chat. Ask limit, judge and passing unchanged; one additive migration widening the moves' kind CHECK (`chunks/chunk-10m.md`) | 07 | |
| 10n | Evidence, or a plan to gather it | Owner, 12-10 (replacing 12-09's two-class rule): `two_sources`, now labelled "Backed by evidence, or a plan to gather it", is met by one checkable source of an Ally-internal kind (alone or with a person's answer), or by an evidence plan, the answer to a card asked once when research finds no source; a person's answer or web sources alone never meet it. The side panel and the Opportunity's PRD say "Backed by: …" or "Evidence to gather: …". No migration; prod's label needs a new PRD criteria version (`chunks/chunk-10n.md`) | 09 | |
| 10o | Research reads checkable sources | The interview researcher reads analytics aggregates (usage, roleplays by language, language-judge errors per 100 AI turns, AI spend by task) through the admin Analytics services, the Product Manual, interview summaries, bug report counts and titles, the old Roadmap and UX signals through the Strategy Agent's tools, and the web (at most 3 searches a deep pass, Hub setting on by default). Each finding's `sourceRef` carries its class (`analytics:`, `web:`, `interviews:`, `bugs:`, `manual:`, `roadmap:`), set by code; test organisations excluded; one additive migration (`chunks/chunk-10o.md`) | 06 | |
| 10p | The PRD as a written document | A Gemini writer pass writes the PRD from the locked interviewed pieces when one locks, locks again or an answer is corrected (first open writes an Opportunity with none); numbers verbatim and checked by code, readable sources, one row per version (`product_hub_prd_versions`). Document view per the boards; the check view dedupes quotes and drops raw ids. Owner, 12-10: the idea's owner, the leader and the product owner edit a section as Markdown, a version per save with author and what changed; a later pass never overwrites an edit ("the Hub has new material · Review"). A correction now carries its evidence to the new words. See `chunks/chunk-10p.md` | 10n | |
| 10q | Answer first, ask least | Every pass researches first; a settle plan per check (settled, held, confirm at 0.55, ask), research alone settles a source check at 0.8; every card proposes 2–5 options with one Recommended (reason, sources) or says why it can't; confirm cards; linked checks asked once (goal/bet, signal/measure, scope/non-goals); rounds of up to 3 questions + 3 confirms, "Send N answers"; "Not quite"; strategy and catalog read tools; Google models only; measure per idea. One migration drops the one-waiting-card index (`chunks/chunk-10q.md`) | 10o | |
| 10r | Research reads the Context Library | The interview researcher searches Ally's Context Library (product, UX, engineering and learning-design guidance, Builder and Bug Hunter lessons) through `context_library_search`, as the `product_hub` use case (Ally's own collections only), to settle how something is done and back proposed answers. Refs are `context:<CODE>`, set by code; `context` is a weak class like `web`, so it never meets `two_sources` alone or with a person's answer; sources read "Context Library · FP-0142". No migration; the three live researcher prompts need the same paragraph (`chunks/chunk-10r.md`) | 10o, 10q | |
| 10s | The owner accepts the Opportunity | Owner, 12-11: an idea becomes an Opportunity only when its owner accepts in the chat. When every needed piece locks, the chat ends with "Make it an Opportunity?", one Accept and what happens; anyone else sees it waits for the owner; the composer stays open. `POST ideas/:id/opportunity` (owner only, 409 when not ready, idempotent) runs the generator under the idea's lock; the tick and "nothing left to ask" no longer make one; a moved-back Opportunity still returns by itself. No migration (`chunks/chunk-10s.md`) | 08, 10f | |
| 10t | The PRD keeps what the old Roadmap's PRD had | Owner, 12-11: the writer pass adds Users and context, What already exists (from research findings in the code, catalogue, wiki and Product Manual, plus code's "What the Hub searched"; never "nothing exists"), Requirements each with its own acceptance criteria (replacing the idea-wide list for new versions), and Assumptions (only facts taken as true without a checkable source, each with how to check it). Both writer answer shapes read; stored versions render as before; edit, Copy for Claude Code and Download cover the new sections. No migration, no new criteria (`chunks/chunk-10t.md`) | 10p | |
| 11 | Design and engineering | Engineering doc from Builder's design run, its questions going to Engineering; Design agent interview; deep code questions through the code question run | 09, port 16 | |
| 12 | Routes and tracking | Leader picks Builder, Bug Hunter or building it themselves; Builder builds against the locked pieces; GitHub watcher links PRs by OPP code. Also brings Builder's controls into the Hub, reusing the old Roadmap's screens: Settings › Builder (Builds switch and auto-release first, then Builders, release policy, Builder agent settings) and a Builder panel entry (cost per run, scoreboard, history, rules, knowledge, evals) | 11 | |
| 13 | The proactive Hub | The Hub agent's second job, on 10c: wake-up classification, heartbeat, notebook, suggestions in Needs you with reaction memory; Agent-created ideas from Report an issue, PM agent, Bug Hunter, UX signals, analytics and Strategy drift, owned by the product owner; grouping Not started ideas that share a pain (HP10); digest | 10c, 12 | |
| 14 | Measure and learn | Hypothesis from locked pieces, measurement plan, after-release review, close-the-loop notes | 12 | 13 |

Chunks 01–10, 10c, 10d, 10e, 10f, 10j, 10k, 10l, 10m, 10n, 10o, 10q, 10r, 10s, 10t and 13 have briefs in `chunks/`. Each later brief is written at the end of the chunk before
it, from this table and the PRD.

## 5. Done means

- The team uses the Hub instead of the old Roadmap (chunk 10), and the old Roadmap pages are gone.
- Every lock, pass, Opportunity and leader change is decided in ally-be code, with tests.
- The interviews meet the Hub eval bars, run on the port's harness (chunk 13 of the port) with Hub
  fixtures: lock accuracy on planted-fault pieces, question quality, and no question research could
  have answered.
- Every model call has an AI task registry row and an `llm_usage` label starting `product_hub_`.

## 6. Live-flow fixes (2026-12-09)

Three gaps that could leave the live flow stalled, fixed apart from chunks 10c and 13:

- **Bet decisions are reminded and emailed.** An open `product_hub_bet_decisions` row gets one
  reminder (a Hub update) after Settings' reminder working days, recorded in its new `remindedAt`
  column, and a line in the decider's daily Needs you email, on chunk 07's 15-minute tick and rules.
- **Failed interview runs restart.** On the same tick, runs a release cut are marked failed for
  every idea, and an idea whose latest run failed, with no card waiting and a check that can still
  be asked, gets a deep `retry` pass. The tick gives up after three failed runs in a row
  (`FAILED_RUNS_BEFORE_GIVING_UP`); the idea page's "Start again" (already there) still works.
  Only for owners holding `PRODUCT_HUB`; each restart is logged.
- **The idea page's pieces summary** counts only pieces an agent writes (`INTERVIEW_AGENTS`), as
  the Opportunity rule does. This was already on master in be-v1.335.0; nothing more was needed.
