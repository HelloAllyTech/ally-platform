# Chunk 08: Opportunities, the Roadmap feed and documents

**Needs on `master` first:** chunk 07 (passing questions, Needs you, reminders and the daily email).

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–6 above all); `docs/product-hub/plan.md` (HP1,
HP3, HP10 and the chunk table); `docs/product-hub/notes/CHUNK-05-NOTES.md` (pieces, locking, who may
reopen); `CHUNK-06-NOTES.md` (the interview and when nothing more is asked); `CHUNK-07-NOTES.md`
(passing, withdrawn cards, people options, the open questions); the revised design canvas
(artifact `82c9089a-b50e-4b90-b77a-e60be1d5fc42`): `project/Roadmap.dc.html`,
`project/Opportunity.dc.html`, `project/Document.dc.html` and `project/Vision.dc.html`.

**Build the screens to those boards.** The Roadmap preview and the Opportunity screen follow the
revised canvas, not the chunk 02 shell. The preview leads with the case paragraph, three evidence
numbers and "Shaped by … · N answers · N days", then the leader choice, then the documents.

## Goal

When an idea's required pieces lock, the Hub turns it into an **Opportunity**: it joins the Roadmap
feed, its documents can be read, downloaded and opened in Claude Code, and it gets a leader. Every step
of that is decided in ally-be code (rule 3), never by a model.

## Build

1. **Generating an Opportunity, in code.** When the last required piece of an idea's type locks, the
   idea moves to the Opportunity state in the same transaction and gets an Opportunity code on the
   existing `OPP-` sequence (HP1: read the sequence, never write old Roadmap tables). Cards still out
   with someone (chunk 07) are withdrawn, and their holders get a "withdrawn" update. A piece reopened
   later moves the idea back, as Settings' reopen rule says. Tests for each.
2. **The Roadmap feed.** The Hub's Roadmap tab lists Opportunities (newest first, by type and area),
   each with its leader, its pieces and when it became one, laid out as `Roadmap.dc.html`. Opening one
   shows its preview as `Opportunity.dc.html`: the case paragraph, three evidence numbers, "Shaped by …
   · N answers · N days" (code counts them from the Hub rows), then the leader choice, then the
   documents. Hub content only; empty state while there
   are none. The old Roadmap stays live and unchanged.
3. **Documents.** Each locked piece renders as a document (`Document.dc.html`) from its evidence and answers (code
   assembles it; a model may only word it, through the Skills Store and the AI task registry). View it
   in the Hub, download it as Markdown, and "Open in Claude Code" (a link or a copyable prompt that
   points at the document through an authenticated read, never by writing it into the repo or a PR,
   rule 1).
4. **Choosing a leader.** Settings' `assign_leader` decision names who chooses (the idea's owner or the
   product owner, with a backup), and `ownerAssignsLeaders` decides whether the owner may choose
   themselves. The person who decides picks from the same people options as passing (toggle holders
   while Dark). Every change is logged. The product-owner toggle described in the plan gates the
   product owner's choices; check `FeatureToggleKey` and Settings before adding a new toggle.
5. **Notifications** through chunk 07's Hub updates and daily email: "your idea is an Opportunity",
   "you lead this Opportunity". Nothing reaches people without the toggle.

## Not in this chunk

Strategy fit and PRD interviews (09), cut-over and importing old Roadmap items (10), routes to Builder
or Bug Hunter (12). The open questions in CHUNK-07-NOTES (email opt-out, confirming a colleague's
answer) unless the owner answers them first.

## Done when

- Locally, an idea whose required pieces lock becomes an Opportunity with an `OPP-` code, appears on
  the Roadmap feed, shows and downloads its documents, and gets a leader chosen by the right person.
- With the toggle off nothing changes: routes refuse, nothing is generated or sent, and the old Roadmap
  is untouched.
- Tests for generation on lock, reopen, the code sequence, withdrawn cards, leader rules and the
  notifications. Migrations additive, run up, down and up. ally-be and admin tests (and ally-ai if a
  wording step lands there), lint, typecheck and build pass.
- `docs/product-hub/notes/CHUNK-08-NOTES.md` <!-- docs-path-lint: planned --> with the code map,
  decisions, Context Library codes, how to try it, spend and the `Manual:` line; chunk 09's brief and
  the "Current chunk" line in CONTEXT.
