A test case an ingredient gives to every roleplay that pins it. Shared cases are written when the same kind of failure keeps coming back across roleplays, so that a problem fixed once in an ingredient stays fixed everywhere it is used.

## Where they come from

Every failure becomes a classified record in the wisdom store (ING-033), in one taxonomy: a "not real" rating, staff feedback and comments (classified by Claude Code), a failing test case, a long-call slip, a variant or a benchmark. When one kind recurs, three or more times across two or more roleplays that pin the same ingredient, the store proposes a shared case for that ingredient (`lab_failure_summary` on the Lab's MCP). Claude Code reviews the proposal, and if it holds, writes the case as code in `shared_cases.py`.

`poetry run python -m app.core.roleplay_lab.wisdom.failures --cases LAB-002` records a roleplay's failing cases; `--longcall report.json` records the slips of a long-call report.

## A shared case

A shared case is a function that builds an ordinary test case (ING-028) for any roleplay pinning its ingredient, from that roleplay's own character and story, so it is instantiated for every roleplay that pins the ingredient today and every one that pins it later. Its id is the roleplay's code and the shared case's number: `LAB-002-S01`. It cites the failures that proposed it.

## Passing

Shared cases run with real models like a roleplay's own cases, and their results go beside its `TESTS.json` in `SHARED_TESTS.json`, stamped with the roleplay's fingerprint and the shared case's own:

`poetry run python -m app.core.roleplay_lab.wisdom.shared_runner LAB-002`

A plain test fails while a roleplay's shared cases are missing, stale or failing. A new shared case therefore means running it for every roleplay that pins its ingredient before it ships.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not.

### ING-032-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: failure records in one taxonomy, a proposal when a kind recurs across roleplays sharing an ingredient, and shared cases as code with their own results file and check. No shared case is written yet.
- **Because:** The same failure showing in several roleplays was fixed one roleplay at a time, and nothing stopped it coming back in the next roleplay built on the same ingredient.
- **Expected:** The first proposals come once staff ratings and failure records collect; each accepted one becomes a shared case that every pinning roleplay passes.
- **Result:** Unmeasured: no failures recorded yet.
- **Learned:** Nothing yet.
