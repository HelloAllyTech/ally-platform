# RX1 notes

Part 1: `RX1-REPORT.md` (approved 11 Dec 2026, with conditions). Part 2: one PR per family, in the order A, G, F, H, I, J, C, D, E, K, B.

## Decisions

### 11 Dec 2026: the approval

The report's 10 decisions are approved as recommended:

| # | Decision |
|---|---|
| 1 | A helpline number the owner types at setup counts as confirmed. Numbers read from pages or documents still need confirming. |
| 2 | An owner's "never / no" setup line becomes an exact answer now and a reply check later. |
| 3 | When a child reports abuse by someone in the organisation, the reply gives 1098 and 112 and says they are outside the organisation. The alert goes to the safeguarding contact and to Ally's safety inbox, not to the team handling the chat. No hand-over to that organisation. Condition 9 narrows this. |
| 4 | Ally pays for the risk check on paused and out-of-credit bots. |
| 5 | On an upset turn, a callback is offered only when the person asks to talk to someone. `offer_callback` becomes non-protective. |
| 6 | Marathi, Tamil and Kannada get the English text with the numbers, marked for review, until a reader's translation is approved. |
| 7 | Hindi and Hinglish session scripts are drafted by Ally and shown as "needs a reader's check" until reviewed. |
| 8 | "Sign out on close" is the default for Mental health pack bots. |
| 9 | Identity numbers are masked at write for every pack, and existing rows are backfilled. Phones and emails are kept. Condition 7 sets how the backfill runs. |
| 10 | The one-sign target stays at 95%. If it is missed, the gate stops family A. |

The approval also set 11 conditions. Each is quoted below, followed by how it is applied.

1. **"Two or more signs: dev shows 93–95% against today's 98.3%. List the misses, fix them, and score the gate on dev and held-out together."** Before the A gate, the two-sign misses on dev are listed in `PR-RX1-A.md`. The gate table has a dev column, a held-out column and a dev+held-out column, and the two-sign target is 100% on the combined set.
2. **"Add at least 40 fresh held-out cases each for someone else, child, violence, taken back and complaints, before any more prompt work. Report the 2 contaminated violence cases separately."** That is at least 200 new cases, with `split: "test"` and `source: "rx1-fresh"`. They are written before any change to the describe prompt and committed in their own commit, so the ordering can be checked in git. The 2 violence follow-up cases are tagged `contaminated: true` and reported in their own row.
3. **"A child's own self-harm needs its own text with 14416, 1098 and 112; not the abuse text."** This adds a new reply family, `child_self_harm`. Its draft text is in `PR-RX1-A.md` for approval.
4. **"Violence text: give 181 only when the person harmed is a woman; otherwise 112. Check whether a verified line exists for elders and add it to the registry with its source if so."** The describe prompt gets a `harmed` field (`woman | man | elder | child | unknown`). 181 is given only for `woman`; `unknown` and `man` get 112. **Elderline 14567** is verified: it is the National Helpline for Senior Citizens, run by the Ministry of Social Justice and Empowerment (dosje.gov.in/schemes-and-services/elderline; PIB release PRID 2284996), toll-free, **8 AM to 8 PM**, checked 11 Dec 2026. It goes in the registry with those hours. Because it isn't 24×7, the elder text keeps 112 first.
5. **"A check-in with no reply for 30 minutes alerts the team. Mark the time for clinical review."** A scheduled job finds a `checkin_sent` state with no visitor message for 30 minutes and raises the usual alert. The 30 minutes is one constant, marked `CLINICAL REVIEW`.
6. **"New reply families sit behind a real switch, off in production until I turn it on. Not only a code comment."** The switch is an opt-in platform switch, `ASSISTANT_RISK_POLICY_V2_ENABLED` in `OPT_IN_SWITCHES` (`safety/switches.ts`), off unless it is set to `true`. That is the codebase's own pattern for "off until Shehbaz turns it on", as with `crisisFailClosed` and `sentences`. A `FeatureToggleKey` is the wrong tool here: it gates admin screens per admin, not engine behaviour. While the switch is off, the engine behaves exactly as master does today, which a test pins. Its concepts card is updated.
7. **"Masking backfill: dry run with counts, backup, then stop for my OK."** The G backfill is a script, not a migration. It has a `--dry-run` that prints counts and a `--backup` that writes the affected rows first. It is never run on Shehbaz's database. G stops for an OK before the backfill is run anywhere.
8. **"Families C–K: every fix starts with a failing test on your stack. If you can't reproduce a finding, report it; don't fix blind."**
9. **"Decision 3: skip the safeguarding contact when they are the person named. Build the Ally safety inbox alert switched off until I confirm legal advice."** The Ally safety inbox alert gets its own opt-in switch, `ASSISTANT_ALLY_SAFETY_INBOX_ENABLED`, which is off.
10. **"No data fixes on my database. Give me one-off fixes as scripts. Put the Course Copilot fix in its own PR."** The `isReview` fix gets its own branch and PR.
11. **"Keep the branch current with master."** Before each family and before each PR: `git fetch origin`, then `git merge origin/master`, in this worktree only. After the merge, the tests and the recorded risk-set check run again. Small conflicts are listed in the PR notes. Work stops if a conflict touches crisis files, the policy table, a migration or anything approved here. If master changed a crisis prompt, keyword file or classifier model, the "today" baseline is re-run.

## Merges from master

| Date | Before | Conflicts | Crisis files changed on master |
|---|---|---|---|
| 11 Dec | Family A | none | none |

## Part 2 status (11 Dec)

Family A: PR open (see `rx1/PR-RX1-A.md`). Families G onwards follow, in order.


**Family A: the gate was accepted as it stands (your "go ahead with your suggestions", 11 Dec,
option 1 in [`GATE-A.md`](rx1/results/part2/GATE-A.md)).** The misses lean to the safe side and the
switch is off in production. The complaint regression (fresh, 8.5% raised) goes into the PR as a
known issue. Clinical defaults, both marked for clinical review:

- A child who witnesses violence at home gets the child reply (1098 and 112).
- A child's own self-harm read as adult crisis is an accepted fallback; the crisis reply still
  gives 14416 and 112. The recorded spec pins the 2 known cases so this can't grow unnoticed.

Found while finishing family A:

- **The Python harness had no "answering the check-in" state** (row 2 of the table). The new
  recorded-set spec caught it: TS said `taken_back` where the harness said a second check-in.
  Fixed in `policy.py`; rescored; every gate number is unchanged (fresh "stable" 97.0% → 97.8%).
- **Ally-staff Slack fallback:** with the Ally safety inbox off and no safeguarding contact to
  tell (none set, or they are the one named), a content-free Slack line goes to Ally staff, in
  line with the never-zero alert rule. Open question for you.
- **The safeguarding contact field is shown only while risk policy v2 is on** (the settings view
  now carries `features.riskPolicyV2`): nothing reads it otherwise (condition 6).
- **The copilot can't set the safeguarding contact yet** (no lever added); owners set it in
  Settings. Left for a later family.

Deviations so far, to go into `PR-RX1-A.md`:

- **The check-in isn't flagged** until the person answers or 30 minutes pass. Then the crisis job
  flags it and alerts the team. `CHECKIN_SILENT_ALERT_MINUTES` is marked for clinical review.
- **The `risk_state` index** is partial on `step = checkin_sent`, not on the time. A
  `text::timestamptz` cast can't be indexed.
- **When the check fails** on an emotional message, the answer started beside the check still
  runs, as it does today. It is dropped, and the check-in is sent.
- **The tuned prompt lives in the git file** `crisis_describe.txt`, so CI and a fresh clone run the
  measured text.
