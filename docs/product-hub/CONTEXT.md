# Product Hub: context for Claude Code

Read this file, then `plan.md`, then the current chunk brief, before any Product Hub work.

<!-- docs-path-lint: planned -->
**Current chunk: 10b, waiting for Gopi's go** (10a and 10c are done: `notes/CHUNK-10A-NOTES.md`, `notes/CHUNK-10C-NOTES.md`) (`chunks/chunk-10.md`: the cut-over). No old Roadmap data is ever removed, changed or corrupted: Hub tables and additive migrations only. Chunks 01–09 are on
`master`; read their
notes in `notes/` for the API, the Hub shell, the Old Roadmap dry run, capture, piece state and
locking, the Opportunity case interview (chunk 06: the Idea agent, question cards, the grading judge
on the shared critic, the eval harness), passing questions (chunk 07: Needs you, who may answer,
reminders and the daily email), and Opportunities (chunk 08: generated with an `OPP-` code, since
chunk 10s only when the idea's owner accepts in its chat once every needed piece locks,
the Roadmap feed, documents, choosing a leader), and Strategy fit and PRD interviews (chunk 09: pieces
take turns, conflicts with a decided strategy statement go to the strategy owner). **Ideas only (plan.md HP10, 2026-12-08):** there are no
notes; every idea has a state (Not started, In interview, Opportunity, Closed), and what were notes are
Not started ideas.

## What we are building

A **Product Hub** in the admin dashboard that replaces the Roadmap. People write ideas. Agents
interview them, and the people they pass questions to, until each of the idea's pieces locks
against agreed criteria. Then its owner accepts in the chat and the idea becomes an Opportunity on
the Roadmap feed (chunk 10s). The aim is for
the team to understand what they build better, not to build faster. `plan.md` has the shape, the
decisions and the chunk order.

## The non-negotiable rules

1. **Hub content lives only in the database.** The repo, the wiki and PRs are public. Never write
   ideas, answers, documents, evidence or prompt outputs into any of them. Prompt seed files are
   generic working bases.
2. **No learner or end-person data reaches a model.** Hub tools are allowlisted in code. Report an
   issue's `reporterContext`, helpline and chat content, roleplay transcripts and CRM contacts are
   never readable by a Hub agent.
3. **Rules are checked in code.** Locking, routing a pass, generating an Opportunity, assigning a
   leader and dispatching to Builder are ally-be code paths with tests. A model grades evidence and
   writes questions. It never decides those.
4. **Never ask what can be looked up.** A question reaches a person only after research failed to
   answer it.
5. **Every claim has a source.** Each met criterion stores the quote or source that meets it.
6. **People's answers win.** An agent may propose reopening a locked piece, as a question. It never
   changes one silently.
7. **The old Roadmap keeps working, unchanged,** until the cut-over chunk.
8. **With `PRODUCT_HUB` off, everything works exactly as it does today.** Migrations are additive
   only. Every new route, job and screen checks the toggle. Each chunk has a test showing that
   with the toggle off the Hub refuses and existing behaviour is unchanged, and its notes say so. The toggle stays off until the owner has tested the Hub.
   `PRODUCT_HUB` is a per-user admin toggle (`admin_feature_toggles`) with no `defaultEnabled` and
   no role grant. Until the owner says otherwise it is on for the owner's user only, and nobody else,
   admins included, can reach any Hub route, screen or job.
9. **Nothing we build gets in anyone else's way.** While the Hub is owner-only:
   - no change to what other people see or use;
   - no email, notification, Slack post, issue or Needs-you item reaches anyone but the owner;
   - no background work runs for users without the toggle;
   - no heavy queries in shared request paths, and no writes to existing tables;
   - model spend is capped under `product_hub_*`.

   Shared code keeps its behaviour, with a test that shows it. The Strategy port follows the same
   rule.

## How to work

- Work only on the current chunk. Anything you notice for a later chunk goes in the chunk notes.
- Read the real code before you design. Follow `ally-be/CLAUDE.md` and the admin dashboard's own
  docs. Use the **Verified commands** in the root `CLAUDE.md`.
- Search the Context Library (root `CLAUDE.md`) before each product judgement, such as labels,
  empty, loading and failure states, thresholds and cadences. Cite the codes you apply in the notes.
- Reuse before you build (`plan.md` HP6). The shared agent parts come from the Strategy Agent port.
  Don't build your own copy.
- Keep existing behaviour and tests unchanged. If an existing test fails, stop and report it.
- Don't add or upgrade dependencies without asking.
- Every model call needs a row in `ally-be/src/llm/constants/ai-task-registry.constants.ts` and an
  `llm_usage` label starting `product_hub_`. Prompts follow `ally-be/docs/adding-a-prompt.md`.
  External calls go through interfaces that tests can fake.
- New entities update `ally-be/DATA_SCHEMA.md` in the same commit. A new module, page or toggle updates
  its card in `helloallytech.github.io/wiki/platform/concepts.md` in the same commit (Dark until
  cut-over).
- **Master only, in small pieces** (owner, 2026-12-07). No feature branches or PRs. Land each chunk
  on `master` as small self-contained commits (`feat(product-hub): chunk NN …`), each behind the Dark
  `PRODUCT_HUB` toggle. Before each push: rebase on `origin/master`, run any migration on local
  Docker Postgres, and run tests, lint and typecheck. Never force-push or skip the pre-push build.
- **Releases go out in small pieces from one place.** Chunk sessions don't release. They report each
  pushed commit, and whether it has a migration, to the session that cuts releases. After each
  release, check that the existing system still works before the next one. The chunk notes carry
  the `Manual:` line the root `CLAUDE.md` requires.
- Run tests, lint, typecheck and build for every app you touched before saying anything is done.
<!-- docs-path-lint: planned -->
- End each chunk with `docs/product-hub/notes/CHUNK-NN-NOTES.md`: code map, decisions, how to test,
  open questions. Then write the next chunk's brief and update the "Current chunk" line above.

## Documents and which one wins

1. The current chunk brief wins for the current task.
2. `plan.md` wins on shape and order. The owner's PRD wins on behaviour. Ask the owner where they
   seem to differ.
3. The code wins over every document on facts about the existing system. Write each mismatch in the
   notes.
