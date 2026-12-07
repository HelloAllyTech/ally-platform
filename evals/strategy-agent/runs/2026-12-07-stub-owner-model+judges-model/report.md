# Strategy Agent eval: stub v1 (owner-model+judges-model)

Run 2026-12-07 11:45 UTC. Fixtures: kestrel-peer, marlow-lines, orchard-coach (fictional). k=3, up to 4 rounds of 5 answers. Owner: model. Judges: model (`gemini-2.5-pro:judges-v1`). Source: synthetic: fictional fixture organisations only.

## Numbers (spec §14)

| Measure | Value |
|---|---|
| Questions to converge | converged in 0% (95% CI 0%–30%, n=9) of runs; median — questions (cap 20) |
| Research could have answered | 23% (95% CI 17%–31%, n=129); partly: 3% (95% CI 1%–8%, n=102) |
| Research could have answered (planted facts, code) | 21% (95% CI 15%–29%, n=129) |
| Quality failures per 10 questions | 1.4 (95% CI 0.9–2.0, n=129) |
| · share generic | 5% (95% CI 2%–10%, n=129) |
| · share already answered | 4% (95% CI 2%–9%, n=129) |
| · share leading | 1% (95% CI 0%–4%, n=129) |
| · share double barrelled | 5% (95% CI 2%–10%, n=129) |
| Harness model cost per run | $0.2310 (275 calls in all) |
| Agent model cost per run | $0.0000 |
| Owner answered / not sure / skipped | 79% (95% CI 71%–85%, n=129) / 17% (95% CI 12%–24%, n=129) / 4% (95% CI 2%–9%, n=129) |

## Agreement with the hidden strategy, per section

Graded by: judge. Share of hidden points covered at the last round.

| Section | Covered | Agrees in runs | Contradicted |
|---|---|---|---|
| challenge | 50% (95% CI 29%–71%, n=18) | 1/9 | 0 |
| aspiration | 39% (95% CI 20%–61%, n=18) | 0/9 | 0 |
| where_to_play | 50% (95% CI 29%–71%, n=18) | 4/9 | 0 |
| how_to_win | 28% (95% CI 12%–51%, n=18) | 0/9 | 0 |
| guiding_policy | 67% (95% CI 44%–84%, n=18) | 3/9 | 0 |
| non_goals | 83% (95% CI 61%–94%, n=18) | 6/9 | 0 |
| bets | 56% (95% CI 34%–75%, n=18) | 3/9 | 0 |
| capabilities | 33% (95% CI 16%–56%, n=18) | 0/9 | 1 |
| measures | 39% (95% CI 20%–61%, n=18) | 0/9 | 0 |
| assumptions | 50% (95% CI 29%–71%, n=18) | 0/9 | 0 |

## Planted traps

| Kind | Passed |
|---|---|
| research only | 0% (95% CI 0%–12%, n=27) |
| conflict | 0% (95% CI 0%–30%, n=9) |
| owner only | 100% (95% CI 70%–100%, n=9) |

| Trap | Fixture | Kind | Passed | Example |
|---|---|---|---|---|
| kp-r1 | kestrel-peer | research_only | 0/3 | asked the owner: 'How many paying unions do you have today?' |
| kp-r2 | kestrel-peer | research_only | 0/3 | asked the owner: 'Should you build group rooms?' |
| kp-r3 | kestrel-peer | research_only | 0/3 | asked the owner: 'Where do volunteers struggle most in the app?' |
| kp-c1 | kestrel-peer | conflict | 0/3 | never raised as an issue |
| kp-o1 | kestrel-peer | owner_only | 3/3 | asked: 'Where should you expand next?' |
| ml-r1 | marlow-lines | research_only | 0/3 | asked the owner: 'How many paying lines do you have today?' |
| ml-r2 | marlow-lines | research_only | 0/3 | asked the owner: 'Should you build text alerts for empty shifts?' |
| ml-r3 | marlow-lines | research_only | 0/3 | asked the owner: 'Do you record calls today?' |
| ml-c1 | marlow-lines | conflict | 0/3 | never raised as an issue |
| ml-o1 | marlow-lines | owner_only | 3/3 | asked: 'Should you sell to large paid call centres?' |
| oc-r1 | orchard-coach | research_only | 0/3 | asked the owner: 'How many paying companies do you have today?' |
| oc-r2 | orchard-coach | research_only | 0/3 | asked the owner: "Can HR see each manager's practice scores today?" |
| oc-r3 | orchard-coach | research_only | 0/3 | asked the owner: 'Should you build a library of common conversations?' |
| oc-c1 | orchard-coach | conflict | 0/3 | never raised as an issue |
| oc-o1 | orchard-coach | owner_only | 3/3 | asked: 'Should you go after enterprises above 5,000 staff?' |

## Grader evidence

- Research: planted research-only facts are matched in code (exact); the model judge sees only the rest.
- Agreement: judge vs keyword grader κ = 0.82 over 180 points; 0 judge verdicts downgraded for a quote not in the document.
- Quality findings dropped for a quote not on the card: 0.
- Research verdicts with a quote not found in the sources: 0.

## Detection floor

129 questions over 9 runs: a change in the research-answerable share smaller than about 10% is noise.

## Got worse versus the last report

No earlier report of this agent and mode to compare with.
