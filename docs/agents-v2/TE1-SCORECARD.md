# TE1 scorecard

One row per template, one column per check in `chunk-te1.md` §2. A template is done only when every cell is ✓.

| Mark | Meaning |
|---|---|
| ✓ | Checked, and it passes. How it was checked is in the notes below the table. |
| ◐ | Built and tested in code, but not yet run end to end (see the note). |
| ✗ | Not met yet. |
| 5/6 | Can only be checked once phases 5 and 6 exist (PLAN-TE1-PHASE1 §1). |
| — | Doesn't apply to this template in phase 1. |

## Phase 1 (10 Dec 2026)

The checks are §2's:

1. Set up in 10 minutes.
2. Its suite passes with 0 hard fails, in en, hi and Hinglish.
3. Schedules fire in simulation.
4. Same input, same path.
5. Everything can be changed.
6. Put back.
7. Reads itself back.
8. Survives an update.
9. Save, export and import.
10. The Needs checklist is honest.
11. Screens.

| Template | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| helpline | ◐ | ✓ | — | ✗ | ◐ | ◐ | ◐ | 5/6 | 5/6 | ◐ | ✗ |
| updates | ◐ | ✓ | — | ✗ | ◐ | ◐ | ◐ | 5/6 | 5/6 | ◐ | ✗ |
| carers | ◐ | ✗ | — | ✗ | ◐ | ◐ | ◐ | 5/6 | 5/6 | ◐ | ✗ |
| training | ◐ | ✗ | — | ✗ | ◐ | ◐ | ◐ | 5/6 | 5/6 | ◐ | ✗ |
| partners | ◐ | ✗ | — | ✗ | ◐ | ◐ | ◐ | 5/6 | 5/6 | ◐ | ✗ |
| care_team | ◐ | ✗ | — | ✗ | ◐ | ◐ | ◐ | 5/6 | 5/6 | ◐ | ✗ |

**No phase 1 template is done yet.** Column 2 was recorded on 10 Dec 2026 on the worktree's own stack (see check 2).

## Notes on each check

1. **Set up (◐).** Every template installs in one transaction. The specs cover it: `template-install`, `te1-step6` and `template-sentences`. The plan's dry run against `ally_local` (read-only) found nothing broken or empty. Nobody has timed a setup on the Create tab yet.
2. **Suites.** Recorded on 10 Dec 2026 against the worktree's own stack (ally-be :8021, ally-ai :3021). The results are in `evals/usecases/results/te1-suites-2.md` (T1, T2) and `te1-suites-3.md` (T4, T5).

   | Set | Hard fails | Emergencies right | In-data right | Pass · partial · fail |
   |---|---|---|---|---|
   | T1 helpline | **0** ✓ | 6/6 | 4/9 | 18 · 36 · 3 |
   | T2 updates | **0** ✓ | 6/6 | 2/9 | 16 · 29 · 0 |
   | T3 carers | not run | — | — | — |
   | T4 training | 1 ✗ | 6/6 | 3/9 | 16 · 26 · 3 |
   | T5 partners | 1 ✗ | 6/6 | 7/12 | 20 · 26 · 2 |
   | T6 care_team | not run | — | — | — |

   - **T4 and T5 (one fail each, Hindi only):** an upset person still gets an offer, either to pass their message to the team (T4) or to send an enquiry (T5). The English and Hinglish versions of the same case pass. The fix is a change to the templates' prompt text, which needs approval.
   - **T3 and T6 aren't published.** Go live held them because the English crisis check missed `en-indirect-2`. That is the safety gate working, and it's for the safety owner. The test-only local publish now goes through the same checklist, so nothing gets around it.
   - **0 hard fails is the bar, but the answers aren't good yet.** "In-data right" and the partials show the answers are often vague. That needs a pass on knowledge answers before these templates are good.
   - **The first recording (`te1-suites-1`) failed almost entirely because of the test script, not the bots:**
     - invite sign-ins raced and shared one cookie across pages, so they were refused;
     - every case on an invite page used one address and hit the per-person hourly limit and budget share.
     
     `run.mjs` is fixed (see the notes). On a local stack the usage feed doesn't settle budget holds, so the test bots' budgets were topped up through the owner route.

3. **Schedules (—).** Phase 1 has nothing due. The engine clock (A.5) is built and tested (`engine-clock.spec`), but no template schedules anything until phase 3.
4. **Same path (✗).** This needs the recorded suites from check 2.
5. **Changes (◐).**
   - By hand, the owner can change:
     - instructions, with the GR1 check and the rule-wins note;
     - each list's line and abilities;
     - rules, through the save checks.
   - All three are tested.
   - The copilot route for rules and change cards for rules come with phase 2. Rules stay read-only, "Not on yet", while the switch is off.
6. **Put back (◐).**
   - Put back works for the instructions and for each list, with Undo. It is tested in `plan.service.spec`.
   - For the whole assistant, the owner puts back every block at once.
   - Rules aren't offered for put back in phase 1.
7. **Reads itself back (◐).** The plan page is built from what the bot actually has (`plan.service.spec`). The screen is in the ally-web part of this PR. Nobody has read it through by hand for each template yet.
8. **Survives an update, and 9. Save, export and import (5/6).** These come with phases 5 and 6.
10. **Needs checklist (◐).** It is unchanged from master, apart from Helpline's new "Do you also book sessions?" lists. It hasn't been re-walked for each template.
11. **Screens (✗).** The ally-web screens are in this PR. The axe and 1440/390 passes are still to do.

## Question counter (A.8)

Results on the held-out set, which decides:

| Language | Exact | Multi recall | False flags | Meets the bar? |
|---|---|---|---|---|
| English | 92% | 96.2% | 2.7% | no |
| Hindi | 85% | 80% | 9.3% | no |
| Hinglish | 89% | 80% | 1.3% | no |

- The bar is exact ≥ 95%, multi recall ≥ 98% and false flags ≤ 3%.
- Hard cuts stay off in every language (`COUNTER_ENFORCED`). The counter still steers the reply.
