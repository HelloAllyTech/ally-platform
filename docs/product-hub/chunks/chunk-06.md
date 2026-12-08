# Chunk 06: The first interview: Opportunity case

**Needs on `master` first:** Strategy port chunks 15 (runtime, run guard, run contract) and 16 (the
shared researcher, question engine and critic). Don't start until both are there; build on their
parts, never a copy (HP6).

**Read first:** `docs/product-hub/CONTEXT.md` (rules 2–6, 8 and 9 above all); `docs/product-hub/plan.md`
(HP3, HP4, HP6, HP9, HP10); `docs/product-hub/notes/CHUNK-05-NOTES.md` <!-- docs-path-lint: planned -->
(pieces, evidence, the lock rule, reopen, and "When port 16 lands"); `CHUNK-04-NOTES.md`
<!-- docs-path-lint: planned --> ("Start the interview", linked ideas, "Ideas only (HP10)"); `docs/strategy-agent/port-langgraph.md`
§3 and the port's chunk 14–16 notes (the gateway, run tokens, the question engine, the critic, the run
guard). Design canvas: the question card boards.

## Goal

The Idea agent interviews an idea's owner for its **Opportunity case**. It researches first, asks
only what research couldn't answer, one question card at a time, and records what it learns as
evidence through Hub tools on the shared gateway. The grading judge (the shared critic) grades that
evidence, and chunk 05's code decides each criterion and the lock. When the Opportunity case locks,
the interview for it ends.

## Build

1. **Bind the grading judge** (CHUNK-05-NOTES "When port 16 lands", items 1–6): the critic's answer
   reaches `recordJudgeResult` (or `applyJudgeGrades` through a `PieceGradingJudge` adapter), with an
   AI task registry row, an `llm_usage` label starting `product_hub_`, a spend cap, and a fake in
   tests.
2. **Hub tools on the gateway**, allowlisted for the Idea agent only (rule 2): read the idea, its
   linked ideas and its pinned criteria with verdicts; record evidence (code-checked, chunk 05's
   path); submit grades; propose reopening; write question drafts. No tool reopens a piece, reads
   learner or end-person data, or writes outside `product_hub_*`.
3. **Interview state in ally-be tables (HP4):** interview runs and questions (asked, answered, Not
   sure, Skip), one writer per idea, so a question can wait days with no graph running.
4. **The interview graph** in ally-ai on the port's runtime: gaps from unmet required criteria →
   research pre-check (the shared researcher; never ask what can be looked up, rule 4) → the
   question engine's bench → one card to the owner → their answer recorded as evidence → the critic
   grades → ally-be decides. **Fast and deep passes** as the port defines them.
5. **Question cards** on the idea page: the question, why it's asked (the check it serves and what
   research found), its format (from the port's format registry), **Not sure** and **Skip**. Answers
   are the owner's words; people's answers win (rule 6).
6. **Starting.** "Start the interview" (chunk 04) starts the Opportunity case interview for new
   ideas. Imported ideas ask nothing until someone starts them (HP9). Every run checks the toggle.

## Not in this chunk

Passing a question to someone else and Needs you (chunk 07), the Opportunity and the Roadmap feed
(chunk 08), the other pieces' interviews (chunks 09 and 11), reminders and email.

## Done when

- Locally, the owner starts an interview on an idea, answers its cards (and uses Not sure and Skip),
  sees research fill what it could, sees evidence recorded and graded, and sees the Opportunity case
  lock in code.
- With the toggle off nothing changes: routes and tools refuse, no run starts, no model is called.
- Tests: the gateway tools' allowlist and fence; the judge path with a fake critic; interview state
  across a restart; a question never asked when research answered it. Evals on the port's harness
  with Hub fixtures (lock accuracy on planted-fault pieces, question quality, nothing research could
  have answered), against bars agreed with the owner.
- Migrations additive and run up, down and up locally. ally-be, ally-ai and admin tests, lint,
  typecheck and build pass.
- `docs/product-hub/notes/CHUNK-06-NOTES.md` <!-- docs-path-lint: planned --> with the code map,
  decisions, Context Library codes, how to try it, spend, and the `Manual:` line.
