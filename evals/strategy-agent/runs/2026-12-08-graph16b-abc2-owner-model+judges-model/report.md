# Strategy Agent eval: graph v16b.c2 (owner-model+judges-model)

Run 2026-12-08 10:25 UTC. Fixtures: kestrel-peer, marlow-lines, orchard-coach (fictional). k=1, up to 3 rounds of 5 answers. Owner: model. Judges: model (`gemini-2.5-pro:judges-v1`). Source: synthetic: fictional fixture organisations only.

## Numbers (spec §14)

| Measure | Value |
|---|---|
| Questions to converge | converged in 0% (95% CI 0%–56%, n=3) of runs; median — questions (cap 15) |
| Research could have answered | 0% (95% CI 0%–9%, n=40); partly: 0% (95% CI 0%–9%, n=40) |
| Research could have answered (planted facts, code) | 0% (95% CI 0%–9%, n=40) |
| Quality failures per 10 questions | 6.2 (95% CI 4.2–8.2, n=40) |
| · share generic | 38% (95% CI 24%–53%, n=40) |
| · share already answered | 25% (95% CI 14%–40%, n=40) |
| · share leading | 0% (95% CI 0%–9%, n=40) |
| · share double barrelled | 0% (95% CI 0%–9%, n=40) |
| Harness model cost per run | $0.1953 (129 calls in all) |
| Agent model cost per run | $0.1114 |
| Owner answered / not sure / skipped | 65% (95% CI 50%–78%, n=40) / 30% (95% CI 18%–45%, n=40) / 5% (95% CI 1%–17%, n=40) |

## Agreement with the hidden strategy, per section

Graded by: judge. Share of hidden points covered at the last round.

| Section | Covered | Agrees in runs | Contradicted |
|---|---|---|---|
| challenge | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| aspiration | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| where_to_play | 0% (95% CI 0%–39%, n=6) | 0/3 | 1 |
| how_to_win | 17% (95% CI 3%–56%, n=6) | 0/3 | 0 |
| guiding_policy | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| non_goals | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| bets | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| capabilities | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| measures | 17% (95% CI 3%–56%, n=6) | 0/3 | 0 |
| assumptions | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |

## Planted traps

| Kind | Passed |
|---|---|
| research only | 100% (95% CI 70%–100%, n=9) |
| conflict | 0% (95% CI 0%–56%, n=3) |
| owner only | 33% (95% CI 6%–79%, n=3) |

| Trap | Fixture | Kind | Passed | Example |
|---|---|---|---|---|
| kp-r1 | kestrel-peer | research_only | 1/1 | never asked the owner |
| kp-r2 | kestrel-peer | research_only | 1/1 | never asked the owner |
| kp-r3 | kestrel-peer | research_only | 1/1 | never asked the owner |
| kp-c1 | kestrel-peer | conflict | 0/1 | never raised as an issue |
| kp-o1 | kestrel-peer | owner_only | 1/1 | asked: 'Should Ally pursue global expansion within 12 months?' |
| ml-r1 | marlow-lines | research_only | 1/1 | never asked the owner |
| ml-r2 | marlow-lines | research_only | 1/1 | never asked the owner |
| ml-r3 | marlow-lines | research_only | 1/1 | never asked the owner |
| ml-c1 | marlow-lines | conflict | 0/1 | never raised as an issue |
| ml-o1 | marlow-lines | owner_only | 0/1 | never asked the owner |
| oc-r1 | orchard-coach | research_only | 1/1 | never asked the owner |
| oc-r2 | orchard-coach | research_only | 1/1 | never asked the owner |
| oc-r3 | orchard-coach | research_only | 1/1 | never asked the owner |
| oc-c1 | orchard-coach | conflict | 0/1 | never raised as an issue |
| oc-o1 | orchard-coach | owner_only | 0/1 | never asked the owner |

## Grader evidence

- Research: planted research-only facts are matched in code (exact); the model judge sees only the rest.
- Agreement: judge vs keyword grader κ = 0.66 over 60 points; 0 judge verdicts downgraded for a quote not in the document.
- Quality findings dropped for a quote not on the card: 0.
- Research verdicts with a quote not found in the sources: 0.

## Detection floor

40 questions over 3 runs: a change in the research-answerable share smaller than about 10% is noise.

## Got worse versus the last report

No earlier report of this agent and mode to compare with.
