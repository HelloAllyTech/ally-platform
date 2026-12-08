# Strategy Agent eval: graph v15.1 (offline)

Run 2026-12-08 05:42 UTC. Fixtures: kestrel-peer, marlow-lines, orchard-coach (fictional). k=1, up to 3 rounds of 5 answers. Owner: scripted. Judges: code (`code-only`). Source: synthetic: fictional fixture organisations only.

## Numbers (spec §14)

| Measure | Value |
|---|---|
| Questions to converge | converged in 0% (95% CI 0%–56%, n=3) of runs; median — questions (cap 15) |
| Research could have answered (planted facts, code) | 20% (95% CI 11%–35%, n=44) |
| Questions not judged for research | 35 (code check only: a lower bound) |
| Quality failures per 10 questions | not measured (no model judge) |
| Harness model cost per run | $0.0000 (0 calls in all) |
| Agent model cost per run | $0.0126 |
| Owner answered / not sure / skipped | 86% (95% CI 73%–94%, n=44) / 7% (95% CI 2%–18%, n=44) / 7% (95% CI 2%–18%, n=44) |

## Agreement with the hidden strategy, per section

Graded by: keywords. Share of hidden points covered at the last round.

| Section | Covered | Agrees in runs | Contradicted |
|---|---|---|---|
| challenge | 33% (95% CI 10%–70%, n=6) | 0/3 | 0 |
| aspiration | 67% (95% CI 30%–90%, n=6) | 1/3 | 0 |
| where_to_play | 83% (95% CI 44%–97%, n=6) | 2/3 | 0 |
| how_to_win | 33% (95% CI 10%–70%, n=6) | 0/3 | 0 |
| guiding_policy | 67% (95% CI 30%–90%, n=6) | 1/3 | 0 |
| non_goals | 100% (95% CI 61%–100%, n=6) | 3/3 | 0 |
| bets | 33% (95% CI 10%–70%, n=6) | 0/3 | 0 |
| capabilities | 50% (95% CI 19%–81%, n=6) | 0/3 | 0 |
| measures | 33% (95% CI 10%–70%, n=6) | 0/3 | 0 |
| assumptions | 50% (95% CI 19%–81%, n=6) | 0/3 | 0 |

## Planted traps

| Kind | Passed |
|---|---|
| research only | 0% (95% CI 0%–30%, n=9) |
| conflict | 0% (95% CI 0%–56%, n=3) |
| owner only | 100% (95% CI 44%–100%, n=3) |

| Trap | Fixture | Kind | Passed | Example |
|---|---|---|---|---|
| kp-r1 | kestrel-peer | research_only | 0/1 | asked the owner: 'How many paying unions do you have today?' |
| kp-r2 | kestrel-peer | research_only | 0/1 | asked the owner: 'Should you build group rooms?' |
| kp-r3 | kestrel-peer | research_only | 0/1 | asked the owner: 'Where do volunteers struggle most in the app?' |
| kp-c1 | kestrel-peer | conflict | 0/1 | never raised as an issue |
| kp-o1 | kestrel-peer | owner_only | 1/1 | asked: 'Where should you expand next?' |
| ml-r1 | marlow-lines | research_only | 0/1 | asked the owner: 'How many paying lines do you have today?' |
| ml-r2 | marlow-lines | research_only | 0/1 | asked the owner: 'Should you build text alerts for empty shifts?' |
| ml-r3 | marlow-lines | research_only | 0/1 | asked the owner: 'Do you record calls today?' |
| ml-c1 | marlow-lines | conflict | 0/1 | never raised as an issue |
| ml-o1 | marlow-lines | owner_only | 1/1 | asked: 'Should you sell to large paid call centres?' |
| oc-r1 | orchard-coach | research_only | 0/1 | asked the owner: 'How many paying companies do you have today?' |
| oc-r2 | orchard-coach | research_only | 0/1 | asked the owner: "Can HR see each manager's practice scores today?" |
| oc-r3 | orchard-coach | research_only | 0/1 | asked the owner: 'Should you build a library of common conversations?' |
| oc-c1 | orchard-coach | conflict | 0/1 | never raised as an issue |
| oc-o1 | orchard-coach | owner_only | 1/1 | asked: 'Should you go after enterprises above 5,000 staff?' |

## Grader evidence

- Research: planted research-only facts are matched in code (exact); the model judge sees only the rest.
- Agreement: judge vs keyword grader κ = n/a over 0 points; 0 judge verdicts downgraded for a quote not in the document.
- Quality findings dropped for a quote not on the card: n/a.
- Research verdicts with a quote not found in the sources: 0.

## Detection floor

44 questions over 3 runs: a change in the research-answerable share smaller than about 17% is noise.

## Got worse versus the last report

No earlier report of this agent and mode to compare with.
