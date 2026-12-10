# Chunk 10c: The Hub agent's front door

**Needs on `master` first:** chunk 10b (cut-over), or the owner's go to build it before cut-over.
The interview fixes of 2026-12-09 (bet decisions, next needed piece) and the UI clean-up are on `master`.

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–9 above all); `docs/product-hub/plan.md` (HP3,
HP4, HP6, HP10); the PRD v3.1 sections the owner gives you (§10 The Hub agent, §14.2 Home, §17, §18);
`notes/CHUNK-04-NOTES.md` (capture, similar ideas), `notes/CHUNK-06-NOTES.md` (the gateway tools, the
eval harness), `notes/CHUNK-07-NOTES.md` (Needs you, who may answer), `notes/CHUNK-08-NOTES.md`
(Opportunities, the Roadmap feed), `notes/CHUNK-10A-NOTES.md` (the old Roadmap copy). Load the
`langgraph-fundamentals` and `langchain-fundamentals` skills before writing agent code.

## Goal

The Home composer becomes the Hub's front door. People type anything into **one box with one send
button**. The Hub reads it as an **idea** (capture, as today), a **question** (an answer with links)
or a **request** (carried out through the Hub's own actions, as that person), and says how it read it,
with one-click undo. Behind it, an **event inbox** records what happens in the Hub and gives each idea
and Opportunity an activity log. The same search powers the top-bar search.

This is the first job of the **Hub agent**. Chunk 13 adds its proactive job on top. Build it so that
chunk 13 extends this agent rather than adding a second one.

## Build

1. **Event inbox (ally-be).** One Hub table of events, written in the same transaction as the thing it
   records: idea created and state changes, interview run started, finished or failed, question asked,
   answered, passed or sent back, check met, piece locked or reopened, bet decision raised or decided,
   Opportunity generated, leader chosen, old Roadmap refresh. Each event has an idea id and/or
   Opportunity id, a kind, an actor (person, agent or code), a small JSON payload of ids and labels (no
   free text a model wrote), and a time. Additive migration only. It is a record, not a source of truth:
   no rule may read it to decide anything.
2. **Activity log.** On the idea page and the Opportunity page, a compact, readable list from the
   inbox, behind the existing Details panel. No new tab.
3. **Search (ally-be).** One endpoint over ideas, Opportunities (title, OPP code, summary, pieces'
   locked text) and the old Roadmap copy. Reuse the similar-idea embeddings from chunk 04 (HP6). Results
   are **filtered to what the asker can see**: private ideas only for their author and the product
   owner, nothing beyond the Hub. The top-bar search uses it, with jumps by OPP code or title.
4. **The classifier.** One interface in ally-be, `HubClassifier.classify(kind, input) → { label,
   confidence }`. Today's implementation is a small LLM (gpt-4o-mini, structured output, a fixed label
   set, no free reasoning), with a registry row in `ai-task-registry.constants.ts`, a `product_hub_`
   usage label and a backup model. Never a gpt-5 model (shut down 2026-12-11). First kind:
   `composer_intent` → `idea | question | request`. Below a set confidence the label is `question`.
   **Log every decision** (input hash, label, confidence, model, and later what the person did: undo,
   switch or nothing) in a Hub table, so a system decision model can replace the LLM later and be
   tested on real traffic.
5. **The Hub agent (ally-ai, LangGraph).** One agent on the shared gateway with read tools only for
   answering: search, read an idea, read an Opportunity and its documents, read the activity log, read
   what is waiting on a person, read the old Roadmap copy. Every tool call carries the asker's identity,
   and ally-be filters by what that person can see (PRD principle 10). Answers cite what they used, as
   links. No web search and no external sources in this chunk.
6. **Requests as actions.** An allowlist in ally-be of Hub actions the agent may call **for the
   asker, with the asker's permissions**: start the interview on my idea, pass this question to a person,
   close my idea, link two ideas. Each calls the same service method the UI uses, so every rule still
   holds. The reply says what was done and offers **Undo** where the action can be undone. Anything not
   on the allowlist gets a plain "I can't do that yet" with a link to where the person can.
7. **The composer (admin).** One box, one send button, the mic inside the box, and a rotating grey
   placeholder of short examples (an idea, a question, a request). Keep the box's hidden label for screen
   readers. After sending:
   - an idea → today's "what I understood" reply, plus **This was a question**;
   - a question → the answer with links, plus **Save as an idea**;
   - a request → what was done, plus **Undo**.
   No mode switch, toggle or tab.
8. **Prompts and spend.** Skills Store prompts with generic seeds and contracts; the agent's runs under
   a Hub agent cap within the Hub budget; per-run caps as for the interviews.
9. **Evals.** Extend the offline harness:
   - a `composer_intent` set of 50–100 generic cases;
   - answer cases with planted private ideas, which must never appear in another person's answer;
   - request cases that must be refused when the asker lacks the permission;
   - "answer cites its source" checks.

## Not in this chunk

The proactive job (chunk 13): heartbeat, wake-up classification of events, notebook, suggestions,
agent-created ideas, external sources, web search, the digest. Replies in Opportunity Comment threads.
Files dropped into the composer.

## Done when

- Locally, the Home box answers "do we already have something for X?", "what's waiting on me?" and
  "why is OPP-… stuck?" with correct links; saves ideas as before; carries out each allowlisted request;
  and every reading can be undone in one click.
- Another person's private idea never appears in an answer or a search result (tested).
- With `PRODUCT_HUB` off, nothing changes: no route, job or screen responds, and the toggle-off spec
  covers every new route.
- The inbox is written for every event kind listed, in the same transaction, and no rule reads it.
- ally-be, ally-ai and admin tests, lint, typecheck and build pass; migrations additive, run up, down
  and up on local Docker Postgres.
- `docs/product-hub/notes/CHUNK-10C-NOTES.md` <!-- docs-path-lint: planned --> with the code map,
  decisions, how to test, the classifier's eval numbers and open questions.
