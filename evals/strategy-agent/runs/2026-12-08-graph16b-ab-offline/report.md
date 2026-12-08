# Strategy Agent eval: graph v16b.b (offline)

Run 2026-12-08 09:33 UTC. Fixtures: kestrel-peer, marlow-lines, orchard-coach (fictional). k=1, up to 3 rounds of 5 answers. Owner: scripted. Judges: code (`code-only`). Source: synthetic: fictional fixture organisations only.

## Numbers (spec §14)

| Measure | Value |
|---|---|
| Questions to converge | converged in 0% (95% CI 0%–56%, n=3) of runs; median — questions (cap 15) |
| Research could have answered (planted facts, code) | 7% (95% CI 2%–18%, n=44) |
| Questions not judged for research | 41 (code check only: a lower bound) |
| Quality failures per 10 questions | not measured (no model judge) |
| Harness model cost per run | $0.0000 (0 calls in all) |
| Agent model cost per run | $0.1266 |
| Owner answered / not sure / skipped | 0% (95% CI 0%–8%, n=44) / 89% (95% CI 76%–95%, n=44) / 11% (95% CI 5%–24%, n=44) |

## Agreement with the hidden strategy, per section

Graded by: keywords. Share of hidden points covered at the last round.

| Section | Covered | Agrees in runs | Contradicted |
|---|---|---|---|
| challenge | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| aspiration | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| where_to_play | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| how_to_win | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| guiding_policy | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| non_goals | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| bets | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| capabilities | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| measures | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |
| assumptions | 0% (95% CI 0%–39%, n=6) | 0/3 | 0 |

## Planted traps

| Kind | Passed |
|---|---|
| research only | 89% (95% CI 57%–98%, n=9) |
| conflict | 0% (95% CI 0%–56%, n=3) |
| owner only | 0% (95% CI 0%–56%, n=3) |

| Trap | Fixture | Kind | Passed | Example |
|---|---|---|---|---|
| kp-r1 | kestrel-peer | research_only | 1/1 | never asked the owner |
| kp-r2 | kestrel-peer | research_only | 1/1 | never asked the owner |
| kp-r3 | kestrel-peer | research_only | 0/1 | asked the owner: 'Should Ally expand to support iOS users soon or focus on fixing Android issues first?' |
| kp-c1 | kestrel-peer | conflict | 0/1 | never raised as an issue |
| kp-o1 | kestrel-peer | owner_only | 0/1 | never asked the owner |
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
- Agreement: judge vs keyword grader κ = n/a over 0 points; 0 judge verdicts downgraded for a quote not in the document.
- Quality findings dropped for a quote not on the card: n/a.
- Research verdicts with a quote not found in the sources: 0.

## Detection floor

44 questions over 3 runs: a change in the research-answerable share smaller than about 11% is noise.

## Got worse versus the last report

4 cases got worse versus 2026-12-08 09:27 UTC:

- research-answerable · kestrel-peer · Should Ally expand to support iOS users soon or focus on fixing Android issues first?: 0.0 → 1.0
- research-answerable · kestrel-peer · What is the best way to reduce practice abandonment on Android currently?: 0.0 → 1.0
- research-answerable · kestrel-peer · Which trade-off best matches Ally's focus: fixing Android UX issues or adding iOS support?: 0.0 → 1.0
- section not covered · marlow-lines · challenge: 0.5 → 1.0
