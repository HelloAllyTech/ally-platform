# Chunk CM1 — Crisis model check before gpt-4o-mini shuts down (3 Dec 2026, updated 7 Dec)

> Brief for Claude Code. Read `CONTEXT.md`, the design review `Ally Assistants Design.md` ("Crisis subsystem", "ally-ai agent graph" budgets table), `CHUNK-15A-NOTES.md` (classifier v2), the crisis suite (48 cases, 6 languages), then this file. Features row 75. **Due 10 Jan 2027.** <!-- docs-path-lint: planned -->
> **Where:** a new worktree from up-to-date master, branch `fix/agents-v2-cm1`, its own database and ports, off Docker. Mostly ally-ai. Tag commits `[CM1]`.
> **Stops:** (1) the model choice, with the comparison table, before changing any default; (2) anything that changes a crisis reply's wording or when it's sent.
> **Never relaxed:** crisis replies; the keyword backstop when the classifier fails; the 6 s budget.
> **Running beside others (7 Dec):** E2E (main checkout, Docker), MM1 and CP1 (own worktrees) share the AI key; Shehbaz tests by hand on the Docker stack. When E2E announces its quiet eval run, pause the model comparisons until it says it's done.

## Why

OpenAI shuts down GPT-4o, GPT-4o mini, GPT-4.1 and GPT-4.1 mini in the API on **14 Jan 2027**. The crisis classifier's code default is `gpt-4o-mini` (`ally-ai/app/core/config.py`), and TF3 found the crisis check running on it on a fresh database. If production uses the default, every classifier call fails from 14 Jan and only the keyword rules remain.

## 1. Find every use

- Every place either repo names a model that shuts down on 14 Jan (gpt-4o, gpt-4o-mini, gpt-4.1, gpt-4.1-mini and their snapshots): code defaults, config, Skills Store prompt rows and seeds, evals, the grader and judge, the price list, tests. List them with file and line.
- **What production actually uses** for the crisis check and every other kind: write the read-only query or settings check for Shehbaz to run (never run against production yourself).

## 2. Choose the replacement (Stop 1)

- Compare candidates the account can call today (at least the current small models; include classifier v2 from 15a if it differs), on the full crisis suite, **3 runs of 3** each: at-risk and emergency recall (must be 100% of must-pass cases), false positives on look-alikes, p50 and p95 latency (must fit the 6 s budget with the retry), cost per call, and every language in the suite.
- Present one table and a recommendation. No default changes before approval.

## 3. Move

- Change every default and seed to the approved model, in one commit per repo. Keep the keyword backstop exactly as it is.
- **A model that's shut down can never be silently used:** at start-up and daily, check each configured model against the provider's model list (`shutdown_date` where the API gives it); alert Ally 30 days ahead and on any failure. A classifier failure rate above a threshold alerts (throttled, no message text in the alert).
- The other 14 Jan models found in §1 move too, or are listed with an owner and a date.
- Update the price list (M5's prefix rule is FX2's; don't touch it here).

## Tests

- The crisis suite passes 3 runs of 3 on the new model, every language.
- With the classifier forced to fail, keyword cases still get the crisis reply.
- The model check alerts for a model with a shutdown date inside 30 days.

## Done when

- [ ] Every use listed; production's check written for Shehbaz
- [ ] Model approved and moved; suite 3/3; the shutdown check and alert
- [ ] `CHUNK-CM1-NOTES.md`, `PR-CM1.md`, the Progress row; PR opened with `gh`, CI green. Never merge. Deployed and production checked **before 10 Jan**
