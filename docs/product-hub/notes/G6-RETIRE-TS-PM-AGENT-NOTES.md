# G6: retire the TypeScript PM Agent

Chunk 13g, piece G6 (`docs/product-hub/chunks/chunk-13g.md`). The goal is to retire the
TypeScript PM Agent (`ally-be/src/pm-agent/`) in favour of its LangGraph port (G2,
`ally-ai/app/core/product_pm_agent/`).

**State, 2026-12-18:** the switch is built and tested, and it is **off**. Nothing is released.
The comparison could not be done on prod, because the shadow has never run there (see below).
**Verdict: the port is not yet shown good enough to retire the TS agent.** Do not turn the
switch on before a prod comparison.

## 1. Comparison on prod (read-only, aggregates only)

### What exists in prod

| | Value |
|---|---|
| Migration `CreatePmAgentShadow1995941200000` | applied |
| `pm_agent_shadow_runs` rows | **0** |
| `llm_usage` rows with task `product_hub_pm_agent_shadow` | **0** |
| `PM_AGENT_SHADOW_ENABLED` on `ally-core-green` | **unset**, so the shadow is off |

The G2 code is live, but the shadow has never run on prod. There is no paired TS/port run to
compare, so findings per run, overlap, misses and cost of the port **cannot be measured on
prod today**. Nothing was invented to fill the gap.

### The TS agent on prod: the baseline the port must meet

These are the 60 days to 2026-12-18. Runs started on 2026-11-17.

| | TS PM Agent |
|---|---|
| Completed runs | 48 (32 scheduled, 21 manual; 4 skipped in the last 30 days) |
| Runs that produced at least one card | 9 (19%) |
| Cards | 12: 10 recommendations, 2 questions (0.25 a run) |
| Recommendations now | 6 filed to the old Roadmap, 3 needs attention, 1 queued |
| Critic | 31 runs reached it; it passed 12 of 59 candidates (20%) |
| Stop reasons | 38 no candidates · 7 none · 2 queue full · 1 timeout |
| Lanes a run | 3.1 on average; the cheap-model degrade was never used (0/48) |
| Spend a run | mean $0.30, median $0.29, max $0.92 (30 days: $14.25 for 42 runs) |
| Monthly budget | $100 |
| Hub notes from TS filings (G3 copy) | 6 (`source = pm_agent`, `sourceRef = pm_card:…`) |

### What we know about the port (local only, from G2)

`notes/G2-PM-AGENT-PORT-NOTES.md`, 13 paired local runs on seed-like data. No quality number
from these is trustworthy.

- **The port's critic is much more lenient.** It passed 23 of 41 (56%). The TS critic passed
  1 of 29 locally and 12 of 59 (20%) on prod.
- **Cost.** The port spent $0.36–0.41 a run locally, about 11× the local TS run ($0.04). On
  prod the TS run costs $0.30, because its GitHub tools work there. The port's prod cost is
  unknown. Its cap is `min($5, TS reservation)`, which is $5 at a $100 monthly budget.
- **Overlap.** Local recall of TS cards was 0/1 and precision 0/23. That says nothing, because
  local TS runs made almost no cards.

### Verdict

**Not good enough to retire the TS agent yet.** There is no prod evidence. The local evidence
points the wrong way: the critic is lenient, and the lanes research about 12× longer than the
TS lanes. To decide:

1. **Owner:** turn the shadow on in prod (`PM_AGENT_SHADOW_ENABLED=true` in the ally-be env,
   then a restart). It runs only while someone holds `PRODUCT_HUB`; today that is the owner.
   Expect about 1.6 shadow runs a day. Each is capped at $5, and the local spend was about
   $0.4 a run.
2. After about 2 weeks (about 20 paired runs, perhaps 5 TS cards), export the rows read-only
   and run `ally-ai/scripts/pm_agent_shadow_compare.py` as the G2 notes describe. With about
   20 pairs, only large differences show (about ±20 points on a rate). Expect a direction,
   not parity.
3. Before that, re-test the port's critic model alone (G2 open question): Gemini 2.5 Pro, or
   Gemini 3 Flash with high thinking.

**What "good enough" should mean** (proposed, for the owner to agree): of the TS
recommendations the owner kept (filed and not declined), the port finds at least as many by
meaning. Its critic pass rate is within 15 points of TS's. Its cost a run is at most 2× TS.

## 2. Port findings reach the Hub as notes (`source = pm_agent`)

**State before G6:** G3 copies each *filed* TS recommendation into `product_hub_notes`
(`GeneratorService.copyPmFilings`, `sourceRef = pm_card:<cardId>`, on the generator tick when
the `pm_agent` source is on). The port's own findings reached nothing: shadow rows are only
compared.

**G6:** when the port runs as the PM Agent (a *primary* run, below), `PmAgentShadowService.finish`
copies each ranked **recommendation** into `product_hub_notes`:

- `source = 'pm_agent'`, no author, `input = 'typed'`;
- in the same words as G3's TS filings (`pmFilingNote`);
- `sourceRef = pm_port:<shadowRunId>:<n>`, so each is copied once (the same partial unique
  index G3 relies on).

Questions are not copied, because G3 copies only filed recommendations. A plain shadow run
(not primary) still copies nothing. If it did, the Hub would get unvetted duplicates beside the
TS filings.

## 3. The switch: `PM_AGENT_PORT_PRIMARY`

Env flag, default off (`AppConfigService.pmAgentPortPrimary`; on only when exactly `true`). It
is **active** only when the flag is on **and** someone holds `PRODUCT_HUB`
(`PmAgentPortHandOffService.active`). So the old Roadmap keeps working whenever the Hub is off.

| Part of the TS agent | Switch off (default) | Switch active |
|---|---|---|
| Run guard: enabled, one running, queue cap, monthly budget | unchanged | unchanged. The port's month spend and open caps now count against the PM Agent budget (`committedUsd`) |
| Lane selection and degrade plan | unchanged | unchanged: these are the lanes the port gets |
| TS lanes, critic, ranker, cards | unchanged | **not run**. The run is closed `completed` with `stopReason = handed_off`, $0 and 0 cards, and its log is marked `handedOffToPort` |
| The port | shadow only, behind `PM_AGENT_SHADOW_ENABLED` | started on that run (`shadow.start(run, { primary: true })`), whatever the shadow flag says. Cap: `min($5, run reservation)` |
| Revisions and Revise now | unchanged | Revise now is refused (`handed_off`). Feedback rows stay pending |
| Old-Roadmap filing (outbox drain, every 30 s) | unchanged | **paused** before its lock. Rows stay pending, so turning the switch off files them as before |
| Roadmap reconcile, expiry, impact checks | unchanged | unchanged (they only follow existing cards) |
| Shadow tick | unchanged | also sweeps stale primary rows when the shadow flag is off. A handed-off run is never shadowed |
| PM Agent screen | unchanged | a handed-off run reads "The new PM Agent did this run. Its findings go to the Product Hub as notes." |

Turning it on is an env change plus a restart, and the owner decides when (CONTEXT rule 7:
the old Roadmap keeps working until cut-over). **It was not turned on.**

### Code map

| File | Change |
|---|---|
| `ally-be/src/config/config.service.ts` | `pmAgentPortPrimary` |
| `ally-be/src/pm-agent/shadow/pm-agent-port-handoff.service.ts` (new) | `active`, `start`, `committedUsd` |
| `ally-be/src/pm-agent/pipeline/pm-pipeline.types.ts` | `PmPortHandOff` seam |
| `ally-be/src/pm-agent/pipeline/pm-run-pipeline.ts` | optional `handOff` dep; budget adds the port's committed spend; hand-off after lane selection |
| `ally-be/src/pm-agent/service/pm-agent-run.service.ts` | passes the hand-off; Revise now refuses while active |
| `ally-be/src/pm-agent/service/pm-agent-scheduler.service.ts` | the outbox drain pauses while active |
| `ally-be/src/pm-agent/shadow/pm-agent-shadow.service.ts` | `start(run, { primary })`, the primary mark at the claim, `copyToHub`, `nextRun` skips handed-off runs, tick sweep |
| `ally-be/src/pm-agent/constants/pm-agent-pipeline.constants.ts`, `util/pm-run-funnel.util.ts` | `PmStopReason.HANDED_OFF` and its text |
| `ally-be/src/pm-agent/shadow/pm-agent-shadow.constants.ts` | `PM_PORT_NOTE_REF` |
| `helloallytech.github.io/wiki/platform/concepts.md` | PM Agent card |

No migration and no new table. A primary run is a `pm_agent_shadow_runs` row with
`inputs.primary = true`.

## How to test

```bash
cd ally-be
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/pm-agent        # 19 suites
NODE_OPTIONS=--max-old-space-size=8192 npx jest src/app.module.spec.ts   # DI graph
PRODUCT_HUB_TEST_DB=postgres://…@localhost:5477/ally_local \
  npx jest src/pm-agent/shadow/test/pm-agent-port-handoff.pg.spec.ts
```

`pm-agent-port-handoff.spec.ts` covers both sides:

- **Switch off:** an inactive hand-off gives the same run as no hand-off: the same cards,
  outbox, model calls, spend, stop reason and feedback. The real service is query-free when the
  flag is unset. Revise now and the outbox drain run as before. The shadow tick does nothing
  with both flags off.
- **Switch on:** no TS model or tool call, no card, no outbox row, revisions left pending, and
  the port started with the chosen lanes. Port spend counts against the budget. Revise now is
  refused, and the drain pauses without taking its lock. The service is active only while
  someone holds `PRODUCT_HUB`.
- **Primary runs:** a primary start needs only the primary flag. Its recommendations become
  notes once each, and a plain shadow writes none.

The pg spec runs the two new SQL statements on real Postgres. Results on 2026-12-18: all
pm-agent suites pass (368 tests with the new file), `app.module.spec` passes, the pg spec
passes on local `ally_local`, and eslint and tsc are clean.

Not tested end to end: a primary run through ally-ai, locally. The ally-ai request is the same
one the G2 shadow sends, with no TS findings. The packer reads the handed-off run's `lanes` log,
which has the same shape as a TS run's.

## Open questions and follow-ups

1. **Owner: turn the shadow on in prod** to get the comparison (section 1).
2. **Owner: when to turn the switch on.** By the rule, not before the Hub cut-over (chunk 10b)
   and a prod comparison that passes.
3. **G3's `hub_gen_pm_findings` read tool** still reads TS cards only. Once the switch is on, no
   new TS cards appear. The port's recommendations arrive as notes, which the generator already
   packs, so nothing is lost. A read tool over `pm_agent_shadow_runs` is optional.
4. **Accepting old cards while the switch is on** queues an outbox row that waits until the
   switch goes off. If the old PM Agent feed is still in use then, hide Accept or say so.
5. **One TS outbox row on prod has been `running` for 15 days** (3 failed, 6 done). It is
   unrelated to G6 and worth a look.
6. Deleting the TS lanes, critic and prompts is a later cleanup, after the switch has been on
   for a while. G6 only stops them running.

Manual: none — the switch is off and nothing a user sees changes. Propose the PM Agent page
change when the owner turns it on.
