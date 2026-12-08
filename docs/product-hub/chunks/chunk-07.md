# Chunk 07: Passing questions and Needs you

**Needs on `master` first:** chunk 06 (the Opportunity case interview, its question cards and the
interview tables).

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–6 above all); `docs/product-hub/plan.md` (HP3,
HP4, HP9, HP10 and the chunk table); `docs/product-hub/notes/CHUNK-06-NOTES.md` (the interview, cards,
`askedEnough`, the eval harness); `CHUNK-05-NOTES.md` ("When port 16 lands", item 4: who may answer a
check); `CHUNK-02-NOTES.md` (the Needs you empty state); the design canvas's Needs you and pass boards.

## Goal

A question an owner can't answer travels to the person who can. The owner passes a card to someone
("Pass to…"); that person sees it in **Needs you** with only the context they need, answers it, passes
it on (a chain) or sends it back. Their answer counts only where Settings says they may answer that
check. Reminders and a daily email keep cards from waiting forever.

## Build

1. **Passing, in ally-be code (rule 3).** Pass to a person (people options from Settings), pass on
   (chains, with a length limit), send back with a reason. One holder per card at a time; every move
   recorded. A check that was asked twice (`askedEnough`) is offered for passing first.
2. **Who may answer.** The judge's sources include an answer only from someone allowed to answer that
   check (`answeredBy`: idea owner, an expertise tag, the piece's expertise), or carry its `counts`
   through (CHUNK-05-NOTES item 4). Tests for both.
3. **Needs you.** The cards waiting on me, oldest first, each with the idea's context folded to what the
   question needs (rule 2: no learner or end-person data; Hub content only). Answer, Not sure, Skip,
   Pass on, Send back. Answering starts the interview's fast pass on that idea, as an owner's answer
   does.
4. **Reminders and the daily email.** A reminder after a card waits N days (Settings), one daily email
   per person listing what waits on them; nothing for people without the toggle while the Hub is Dark.
   Cadence and wording checked against the Context Library.
5. **Notifications** for a card passed to me and a card sent back to me.

## Not in this chunk

The Opportunity and the Roadmap feed (08), the other pieces' interviews (09, 11), cut-over (10).

## Done when

- Locally, the owner passes a card, the other person answers it in Needs you, and the answer counts
  (or doesn't) by the Settings rule; a chain and a send-back both work; reminders fire on a short test
  cadence.
- With the toggle off nothing changes: routes refuse, nothing is sent, no run starts.
- Tests for passing, chains, send back, the counts rule, reminders and the email (no real email in
  tests). Migrations additive, run up, down and up. ally-be, ally-ai and admin tests, lint, typecheck
  and build pass.
- `docs/product-hub/notes/CHUNK-07-NOTES.md` <!-- docs-path-lint: planned --> with the code map,
  decisions, Context Library codes, how to try it, spend and the `Manual:` line; chunk 08's brief and
  the "Current chunk" line in CONTEXT.
