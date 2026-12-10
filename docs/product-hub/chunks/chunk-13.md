# Chunk 13: The proactive Hub

**Needs on `master` first:** chunk 10c (the Hub agent's front door: event inbox, classifier interface,
the agent and its read tools) and chunk 12. This chunk gives the **same** agent its second job. Do not
add a second agent.

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–9, rule 9 above all: while the Hub is
owner-only, nothing reaches anyone but the owner); `docs/product-hub/plan.md`; the PRD v3.1 sections the
owner gives you (§10 The Hub agent, §14.3 Needs you, §17, §18); `notes/CHUNK-10C-NOTES.md`, <!-- docs-path-lint: planned -->
`notes/CHUNK-07-NOTES.md` (Needs you, reminders, the daily email).

## Goal

The Hub agent watches what happens across the Hub and across Ally, and turns it into **ideas,
evidence and suggestions**, so that well-understood Opportunities keep coming without flooding anyone.
It starts shy, and it does more only where people accept what it suggests.

## Build, in releasable steps

1. **Wake-up classification.** Every inbox event goes first through code rules (a fixed list: some
   kinds never wake the agent, some always do), then through the `HubClassifier` for what's left:
   `event_wake` → `now | later | ignore`. Below a set confidence, `later`. Log every decision, as in 10c.
2. **Heartbeat.** On the Hub's existing 15-minute tick, the agent reads its queued `later` events in
   one run. It can set its own wake-ups ("when this reminder is due", "+14 days after release") in a Hub
   table that the tick reads. Nothing runs for anyone without the toggle.
3. **Notebook.** Hub tables for the agent's working memory: themes it is watching, each with its
   signals (event or source ids) and a status (watching, enough, turned into idea N, dropped), and what
   people rejected. Rebuilt into context each run; never a long conversation. Read-only view for the
   product owner under Settings › Agents.
4. **Suggestions.** One `suggest` tool and one Hub table: a suggestion has a kind, a target person, the
   ids it is about, a reason, and an outcome (accepted, dismissed, ignored, expired). Shown in Needs you
   under **Suggested by the Hub**, each with Accept and Dismiss. Accept calls the same Hub action a
   person would. Start with three kinds:
   - a duplicate or related idea (link or merge);
   - a decision or passed question stuck past the reminder;
   - an interview run that failed twice.
   Kinds are an allowlist in code. A daily cap per person, and while the Hub is owner-only, suggestions
   reach the owner only.
5. **Reaction memory.** Before suggesting, the agent checks earlier outcomes for the same kind and ids,
   and does not repeat a dismissed suggestion unless something new happened. An Analytics chart shows the
   acceptance rate per kind (metrics are charts under Analytics, not tables).
6. **Agent-created ideas.** When a theme has enough evidence, the agent first searches existing ideas
   and Opportunities. A near-match gets the evidence instead. Otherwise it creates an idea owned by the
   product owner, with its evidence and why it matters, and the idea then goes through the normal
   interviews. At most a daily number of ideas (default 5) go into the product owner's daily digest; the
   rest wait under **Suggested by the Hub**. An agent idea nobody starts within a set time (default 30
   days) closes itself, keeping its evidence.
7. **Sources, one release each,** as read tools on the gateway, each behind its own Settings switch:
   - Report an issue (PII-scrubbed, without reporter details);
   - Bug Hunter and UX Signals findings;
   - analytics aggregates;
   - Strategy drift;
   - accepted PM Agent recommendations;
   - web search (untrusted text, cited by URL).
   Never the sources the Hub never reads (CONTEXT rule 2). Untrusted text is data and never steers an
   action.
8. **The digest.** The daily email from chunk 07 gets a short section the agent writes: what's waiting,
   prioritised and explained, within the cap. Code still decides who gets it and when.
9. **Evals.**
   - `event_wake` cases;
   - "stayed quiet" cases (an event that concerns nobody the agent serves must produce nothing);
   - "never produces a document nobody asked for";
   - "doesn't miss a real trigger" (a decision waiting 3 days);
   - "no duplicate idea" (dedupe recall on planted near-duplicates);
   - a cost check per heartbeat.

## Not in this chunk

Messages outside the Hub (Slack, WhatsApp). Locking, generating Opportunities, assigning leaders or
dispatching to Builder: never the agent's. Moving the classifier to a system decision model (later,
behind the same interface, tested on the decision log).

## Done when

- Locally, a planted duplicate idea, a stuck decision and a twice-failed run each produce one
  suggestion for the right person; Accept works through the normal Hub action; Dismiss stops a repeat.
- From planted signals in one source, the agent builds a theme and creates one idea owned by the product
  owner, or adds the evidence to an existing match, and never both.
- Caps and auto-close hold. With the toggle off, nothing runs, nothing is sent, and nothing changes.
- Tests, evals, lint, typecheck and build pass; migrations additive, run up, down and up.
- `docs/product-hub/notes/CHUNK-13-NOTES.md` <!-- docs-path-lint: planned --> with the code map,
  decisions, the acceptance-rate chart, eval numbers and open questions.
