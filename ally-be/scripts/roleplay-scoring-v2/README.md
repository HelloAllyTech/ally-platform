# Roleplay scoring v2 scripts (Roleplay Pilot phase 4)

Scoring v2 judges a whole ended roleplay once against its rubric (`RoleplayScoreJudgeService`,
table `roleplay_score_judgments`). It never changes the learner's score, which is still
`scenario_sessions.score` (v1). The background drain is off unless `ROLEPLAY_SCORING_V2=shadow`;
these scripts judge on demand either way. These scripts measure whether v2 is fit to replace it.

Both boot the compiled app, so run `npm run build` first. They are local/dev tools.

| Script | What it does |
|---|---|
| `judge.mjs` | Judges existing Scenario Report runs or learner sessions and prints v1 beside v2. `--report-pairs` takes every roleplay with a saved good and poor run (a poor run's helper prompt says "handles this badly"). |
| `tester.mjs` | Plays a good and a poor simulated helper through Scenario Report for each roleplay, both written from the roleplay's own rubric, then scores both runs with v1 and v2. Needs the ally-be server and ally-ai-learn running (report webhooks land on the server). |

```bash
node scripts/roleplay-scoring-v2/judge.mjs --report-pairs
node scripts/roleplay-scoring-v2/judge.mjs --sessions <id,id>
node scripts/roleplay-scoring-v2/tester.mjs --scenarios 88,89,90 --turns 12
OUT=results.json node scripts/roleplay-scoring-v2/tester.mjs --scenarios 94
```

What "working" means: the good helper scores above the poor one on every roleplay, and only
the good one reaches the pass mark. The pass marks were set for v1's running total, so compare
v2 in its own terms (`percent`) until a pass mark for v2 is agreed.
