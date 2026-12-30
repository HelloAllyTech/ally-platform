# Chunk 19: Learn from every question

**Read first:** `CONTEXT.md`, above all rules 2 (strategy content lives only in the database), 4
(never ask what you can look up) and 5 (every claim has a source); `spec.md` §7.3 (cards) and §16
(anchoring); `ally-be/src/strategy-agent/engine/strategy-schemas.ts` (the draft tool and its
cleaner) and `pages/Roadmap/strategy/components/StrategyQuestionCard.tsx`. <!-- docs-path-lint: ignore -->

## Goal

The owner asked on 2026-12-07: the agent should not just ask questions. Every question is also a
chance for the owner to learn something, about AI, technology, product, Ally, Ally's users, UX,
best practices, principles or insights.

So every card carries an **insight**: one thing worth knowing that helps the owner think about
that question. Questions stay the point. The insight sits beside them and never changes which
question is asked or how the owner answers.

## Build

1. **The insight on a draft.** The question drafter's submit tool (and the interpreter's
   follow-ups, which use the same draft shape) gets an `insight`: a kind (`ai`, `technology`,
   `product`, `ux`, `strategy`, `principle`, `ally`, `users`, `market`), a one-sentence takeaway, a
   short detail, an optional named concept, and evidence ids.
2. **Rules in code** (the cleaner), not only in the prompt:
   - an `ally`, `users` or `market` insight cites evidence that exists, or it is dropped (rule 5);
   - an insight that cites nothing carries no percentages (made-up figures);
   - an unusable insight is dropped, **never the question**;
   - insights don't change ranking: questions are judged on their own.
3. **Rules in the prompt:** teach, never steer (the insight never favours an option, §16
   anchoring); plain words for a founder who isn't a specialist; no invented names, figures,
   quotes or citations; something not already taught, with the kinds varied. The drafter is sent
   what recent cards taught (`<taught>`).
4. **Storage:** a nullable `insight` jsonb column on `strategy_questions`. Older cards keep null.
5. **The card:** a "Worth knowing" block with the kind, the takeaway, and "Tell me more" for the
   detail and its sources. An insight with no sources says it is general knowledge. An `ally`,
   `users` or `market` insight whose evidence can no longer be found is hidden.
6. **The port:** the shared contract (`evals/strategy-agent/contract/gateway-tools.json`) gains an
   optional `insight` on `propose_questions`, with a harness test, and chunk 16's brief carries
   the rules.
7. **Docs:** `spec.md` §7.3 and §11, `api.md`, `ally-be/DATA_SCHEMA.md` §3.29, the concept card.

## Not in this chunk

- Feedback on an insight ("I knew this", "useful"), and a page of everything learned so far.
- Any insight on the Strategy document itself, the digest email or the Targets view.
- Changing the eval judges (chunk 16 adds the steering check).

## Done when

- Tests cover the cleaner's rules, that a bad insight never costs a question, that insights don't
  change the rank, that both draft tools require an insight, that the drafter sees what was taught
  and that a failure to read it never stops a fast pass, the view's sourced-insight guard, and the
  card's block (takeaway, disclosure, sources, general knowledge, unknown kinds, no insight).
- The strategy-agent jest suites, typecheck and lint pass in `ally-be`; vitest, tsc, eslint and
  prettier in `ally-web`; the harness tests in `ally-ai`.
- The migration runs up and down.
- `python3 scripts/concepts_lint.py` and `node scripts/docs-path-lint.mjs` pass.
