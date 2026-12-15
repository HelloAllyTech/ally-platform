# Chunk 13g: Agent-generated Opportunities (the weekly generator)

**Owner's design, agreed 2026-12-15:** the design doc "Product Hub: agent-generated Opportunities,
design" (Claude Docs). It replaces chunk 13's "Agent-created ideas" and "grouping Not started ideas"
parts and its "do not add a second agent" rule: the Hub agent is rebuilt as **one Deep Agent**, and
narrow, fixed jobs run as normal LangGraph graphs plugged in as its subagents. Chunk 13's
suggestions, heartbeat and digest are not part of this chunk.

**Needs on `master` first:** HP11 (product owner decisions, `product_hub_owner_decisions` with
`origin` and `generatedDraftId`) and the notes contract (`product_hub_notes`, `NotesService.batch`).
Both landed on 2026-12-15.

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–9), `plan.md` HP11 and HP12,
`notes/HP11-PO-DECISIONS-NOTES.md`, `notes/CAPTURE-NOTES-NOTES.md`, and for the Deep Agent pattern
the Debrief PM agent (`ally-ai/app/core/pm_agent/`: `agent.py`, `middleware.py`, `runner.py`).
Load the `deep-agents-core`, `deep-agents-orchestration`, `deep-agents-memory` and
`langgraph-fundamentals` skills before writing agent code.

## Goal

Once a week the Hub agent reads every note, rejection and signal, groups them into themes, and
proposes up to N Opportunities. Each comes as a draft PRD with a two-sentence summary and questions.
The questions go to the right people first; then the product owner accepts (and assigns) or rejects
with feedback, through the same Decisions flow as a manual Opportunity. One note never becomes one
Opportunity: only a theme that meets the evidence bar becomes a draft.

## Goal spec (checked by the reviewer subagent and by ally-be's gate)

- **Objective:** each week, up to N drafts the product owner accepts. Each shows a real problem for
  Ally's users and ties it to a strategy goal, or says plainly it has none.
- **Constraints:** inside the run cap and the monthly budget; Google models only; never reads learner
  or patient data; never a duplicate of an open or accepted Opportunity; a near-duplicate of a
  rejected one only with evidence from a source the rejected one did not use.
- **Acceptance criteria:** lists every signal it used; every claim cites a signal from the run's
  inputs; the theme meets the evidence bar; the PRD draft fills the required sections; every question
  has proposed answers and a named person to ask.
- **Out of scope:** one note → one Opportunity; assigning, building, or changing anything outside its
  own drafts.

## Decisions (owner, 2026-12-15)

- Defaults, all Settings › Hub agent values: off until the owner has tested it; weekly, Monday
  morning IST; N = 5; at most 5 generated drafts waiting with the product owner (a full queue skips
  the run); $30 a month; cap per run = monthly ÷ 4; evidence bar = 2 signals, at least 1 a person's
  note; exploration share 1 in 5; 7 days before unanswered questions go to the product owner; every
  source on, each with its own switch.
- All sources start together; every signal is stored with its `source`, so we learn which help.
- Questions go first to the authors of the cited notes and to experts: people listed for that
  expertise in Settings **and** people who worked on similar Opportunities.
- A draft that fails the reviewer is **dropped**, with the reason in the run report.
- No chat with the agent in this phase.
- The product PM Agent keeps filing to the old Roadmap until the Hub is fully switched on; meanwhile
  the Hub gets copies of its filed recommendations as notes with `source = pm_agent`.
- The 293 open old-Roadmap items: **on hold**, do nothing with them.
- Rejected generated drafts are never reopened; the agent may propose the theme again only with
  new-source evidence.

## The contract between ally-be and ally-ai

ally-be decides what goes in and does every write. The agent only reads and proposes.

**Start a run** (ally-be → ally-ai, on the weekly schedule or "Run now"): ally-be reserves the run's
cap, writes a `product_hub_generation_runs` row, signs a run token for gateway agent
`product_hub_agent` with read tools only plus `submit_drafts`, and posts the packed inputs:

```
runId, runToken, budgetUsd, maxDrafts, explorationShare,
evidenceBar: { minSignals, minPersonNotes },
sources: string[]                       # the enabled source keys
notes: [{ id, source, authorUserId|null, authorName|null, body, createdAt }]
feedback: [{ decisionId, origin, ideaId|null, generatedDraftId|null, feedback, decidedAt }]
opportunities: [{ id, code, title, problem, stage, leaderUserId|null, workerUserIds, rejectedFeedback|null }]
people: [{ userId, name, expertise: string[] }]
strategy: { goals: [{ id, statement }] }
prdSections: string[]                   # required section keys, from prd-document.constants.ts
```

**Finish a run** (ally-ai → ally-be): exactly one `submit_drafts` gateway call:

```
runId, spendUsd,
drafts: [{
  themeKey, title, summary,             # summary: at most 2 sentences
  prd: { <sectionKey>: markdown },
  signals: [{ ref, source, sourceRef, noteId|null, seenAt, quote|null }],
  claims: [{ section, text, signalRefs: ref[] }],
  questions: [{ text, proposedAnswers: string[2..4], recipients: [{ userId, why: author|expertise|similar_work }] }],
  reviewer: { supported, notDuplicate, fitsStrategy, notes },
  exploration: boolean
}],
watching: [{ themeKey, summary, missing }],
report: { inputs, themes, belowBar, dropped: [{ themeKey, reason }] }
```

ally-be's gate checks the schema; that every `noteId`, `sourceRef` and recipient was in the run's
inputs or came back from a gateway tool in this run; duplicates; the goal-spec criteria; and the cap
of N. It writes the passing drafts (state `asking`) and their signals, sends the questions out
through the Hub's existing question and pass machinery with the draft as subject, and puts every
failure in the run report. The agent's memory (themes it is watching, what it learned from
decisions, rejection feedback in its own words) lives in the LangGraph Postgres store under its own
namespace.

## Pieces

| # | What | Where | Starts |
|---|---|---|---|
| G1 | The Hub Deep Agent and the generator: `create_deep_agent` builder, grouping (cluster by meaning in code, a model names each group), researcher (one per theme, side by side), drafter and reviewer subagents, the run guard (prices each call, writes `llm_usage`, stops before the cap, no LangSmith), memory, the `submit_drafts` client, the run endpoint, evals on the fake gateway | ally-ai `app/core/product_hub/` | now |
| G2 | Product PM Agent port: the TypeScript pipeline in `ally-be/src/pm-agent/` rebuilt as a LangGraph graph that returns findings and files nothing; run in shadow beside the TypeScript one and compared | ally-ai, its own folder | now |
| G3 | ally-be generator side: the three tables, the packer and weekly schedule, Run now, the gate and writes, the new read tools (Bug Hunter findings, UX signals, Report an issue without reporter details, PM Agent findings, web through Gemini grounding), the owner-decision wiring for `origin = agent`, PM Agent filings copied in as notes, Settings › Hub agent, AI task registry rows | ally-be | now |
| G4 | Screens: "Question on a generated draft" and "Generated draft" (marked as written by the Hub agent) in Decisions, Settings › Hub agent, the run report. Boards first on the canvas page "Agent-generated opportunities", then built to match | ally-web | with G3 |
| G5 | Home answers on the same agent: Home questions call the answer graph directly; the Deep Agent uses that graph as its researcher | ally-ai | after G1 |
| G6 | Retire the TypeScript PM Agent: its findings arrive through G2; its old Roadmap filing stops | both | after G2 is live and compared **and** the Hub is fully switched on |

**New tables (G3, one additive migration):** `product_hub_generation_runs` (status, cap and spend,
input counts, stop reason, report), `product_hub_generated_drafts` (run, title, summary, PRD draft,
state `asking | with_owner | accepted | rejected | dropped`, reviewer verdict, signal mix, exploration
flag), `product_hub_draft_signals` (draft × signal: `source`, `sourceRef`, note id, seen at).

## Evals (G1, on planted inputs through the fake gateway)

No single-note drafts; themes found (several people, one pain → one draft); many-to-many (a note
bearing on two themes is cited by both); no duplicates (open: never; rejected: only with new-source
evidence); rejection learned; every claim sourced; questions usable; stays quiet with no new signals;
budget holds with a tiny cap; cost per run recorded for a full planted week.

## Rules for this chunk

- CONTEXT.md rules 1–9 hold. With `PRODUCT_HUB` off or the Hub agent setting off, nothing runs.
- While the Hub is owner-only, questions and drafts reach the owner only.
- Additive migrations only. Every model call has an AI task registry row. Google models only.
- Each piece ends with notes in `docs/product-hub/notes/` <!-- docs-path-lint: planned --> (code map,
  decisions, how to test, open questions) and is tested locally before it is committed.
