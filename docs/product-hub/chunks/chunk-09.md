# Chunk 09: Strategy fit and PRD interviews

**Needs on `master` first:** chunk 08 (Opportunities, the Roadmap feed, documents and the leader).
Can run alongside chunk 10 (cut-over); agree with that session who touches the interview engine.

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–6 above all); `docs/product-hub/plan.md` (HP3,
HP4, HP6, HP9 and the chunk table); `notes/CHUNK-05-NOTES.md` (pieces, locking, reopen);
`notes/CHUNK-06-NOTES.md` (the Idea agent, the question engine, the grading judge, the gateway tools,
the eval harness); `notes/CHUNK-07-NOTES.md` (passing, who may answer); `notes/CHUNK-08-NOTES.md`
(generation on lock, documents); the Strategy Agent's notes in `docs/strategy-agent/` (its model,
sections and statements, the owner's question feed, the agent gateway). The design canvas (artifact
`82c9089a-b50e-4b90-b77a-e60be1d5fc42`): the idea page boards for an interview, and any Strategy fit or
PRD board it has.

## Goal

Two more pieces get their own interviews on the same engine as the Opportunity case: **Strategy fit**
and **PRD**. Strategy fit reads the Strategy Agent's current model; where an idea conflicts with a
decided statement, the conflict goes to the strategy owner's question feed instead of being settled in
the interview. When those pieces lock, chunk 08 turns the idea into an Opportunity as before.

## Build

1. **Run the engine per piece.** Chunk 06's runner interviews the Opportunity case only. Let an
   interview run name its piece: the agent, its criteria and its tools come from Settings' piece
   (`agent` field). Order: a piece's interview starts once the pieces it builds on are locked (Strategy
   fit and PRD after the Opportunity case). One run per idea at a time and one waiting card per idea
   stay as they are (HP4). Tests for ordering and for nothing changing on the Opportunity case.
2. **Strategy fit.** A Strategy agent on the shared agent parts (researcher, question engine, critic).
   Its research reads the Strategy Agent's latest version through the gateway (read-only: statements
   with their state, unknown / hypothesis / decided) and grades evidence against Strategy fit's
   criteria. Code decides met, as for every piece (HP3).
3. **Conflicts go to the strategy owner.** When research finds the idea contradicts a *decided*
   statement, the interview does not argue it: it files a question card on the Strategy Agent's owner
   feed (through its existing card path, toggle-gated) and the criterion waits. The owner's answer
   comes back as evidence. Hypotheses and unknowns are just evidence, never conflicts.
4. **PRD.** A PRD interview (the PM agent persona from Settings) on the same engine, reading the locked
   Opportunity case and Strategy fit as context; questions it can't answer from research go to the
   owner and can be passed (chunk 07).
5. **Prompts and spend.** Every model call: a Skills Store prompt with a generic seed, a contract, and
   a registry row in `ai-task-registry.constants.ts` with a `product_hub_` label; runs under chunk 06's
   per-run caps. Measure the cost of a full Strategy fit and PRD interview on fixtures.
6. **Evals.** Extend chunk 06's offline harness (fictional ideas, a fake gateway, a simulated owner) to
   both pieces, including a fixture that conflicts with a decided statement.

## Not in this chunk

Cut-over (10), Design and Engineering docs (11), routes (12). Model wording for the chunk 08 case
paragraph, unless the owner asks for it. The open questions in CHUNK-08-NOTES unless answered first.

## Done when

- Locally, an idea whose Opportunity case locked moves on to Strategy fit and PRD interviews; a
  conflict with a decided strategy statement shows up in the Strategy Agent owner's feed; when every
  needed piece locks, it becomes an Opportunity with all its documents.
- With the toggle off nothing changes, and the Strategy Agent behaves as today for anyone without
  `PRODUCT_HUB`.
- Tests for piece ordering, the conflict path, counts and caps; ally-ai eval runs on fixtures; ally-be,
  ally-ai and admin tests, lint, typecheck and build pass; any migration additive, run up, down and up.
- `docs/product-hub/notes/CHUNK-09-NOTES.md` <!-- docs-path-lint: planned --> with the code map,
  decisions, Context Library codes, how to try it, spend and the `Manual:` line; chunk 10's or 11's
  brief as agreed, and the "Current chunk" line in CONTEXT.
