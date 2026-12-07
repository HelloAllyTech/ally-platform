# Chunk 13: Eval harness (the port's first chunk)

**Read first:** `CONTEXT.md`, `spec.md` §14, `port-langgraph.md` (above all P4), and the `evals`
skill (`.claude/skills/evals` in the monorepo). This is the spec's old chunk 04, never built, done
now so that every later chunk of the port is measured.

## Goal

A harness that runs the Strategy Agent's thinking against fictional organisations whose "true"
strategy we know, and reports the spec §14 numbers. It runs without ally-be, through a fake gateway
that serves fixture data, so it can drive the LangGraph graphs from chunk 15 on. In this chunk it
drives a **stub agent**, which proves the harness and gives the floor the real agent must beat.

## Build

1. **Fixture organisations** (3 to start, more later), entirely fictional and labelled as such:
   - a hidden strategy in the spec §4 structure (challenge, where to play, how we win, bets, what we
     won't do, measures, assumptions);
   - fake source material for every read tool in `tools/strategy-tools.service.ts`: manual pages, a
     small code tree, analytics answers, friction, bugs, roadmap items, interview summaries, business
     numbers, target organisations;
   - **planted traps:** facts that only research can find (so a question about them should never
     reach the owner), two sources that conflict, and one choice only the owner can make.
   No real Ally data, partner names or strategy text, because the repo is public.
2. **Fake gateway.** Answers the same tool names and shapes as the ally-be gateway in chunk 14,
   from the fixture files, and records every call. Its shapes come from one contract file shared
   with chunk 14's tests, so the two can't drift apart.
3. **Simulated owner.** A model given the hidden strategy that answers question cards in the card
   formats (`engine/strategy-formats.ts`): it picks options, writes "Something else", and sometimes
   says Not sure or Skip at set rates. It answers only what the hidden strategy settles; anything
   else gets Not sure.
4. **Judges** (a different provider from the agent's writer):
   - *Could research have answered this?* Checked against the planted research-only facts first
     (code), and the judge only for the rest.
   - *Question quality:* yes/no per failure type (generic, already answered, leading, double-barrelled),
     with the quote that shows it.
   - *Agreement with the hidden strategy:* per section, with evidence.
5. **Runner and report.** Runs N answer rounds per organisation, k times, and writes a report:
   - questions to converge;
   - share of questions research could have answered (target ≈ 0);
   - question-quality failures per 10 questions;
   - agreement per section;
   - cost per run;
   - planted-trap results;
   - an interval on every rate, and the cases that got worse versus the last report.
6. **The stub agent.** Asks the fixture's generic questions in a fixed order, so the floor is known.

Reports live under `evals/strategy-agent/runs/` and are committed. They hold fixture data only.

## Bars

Propose bars from the stub report and the spec's targets, for example research-answerable share
≤ 5 %, quality failures ≤ 1 per 10, and agreement ≥ the bar on every section. **The owner agrees them
before chunk 16 starts.** Write them in the notes.

## Not in this chunk

Any graph code (chunk 15 on), and any change to ally-be or the current engine.

## Done when

- The harness runs locally and in CI on the stub agent (CI runs a cheap subset), and the report is committed.
- The trap fixtures catch a stub that asks a research-only question.
- `notes/CHUNK-13-NOTES.md` <!-- docs-path-lint: planned --> has the code map, how to run it, the stub numbers, the proposed bars and
  open questions.
