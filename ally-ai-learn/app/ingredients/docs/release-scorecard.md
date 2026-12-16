What a roleplay must show before Ally staff can send it to organizations and counselors can play it, beyond its test cases (ING-028) and the standard checks (ING-036). The admin Lab's **Release to organizations** view shows all of it as one scorecard per roleplay, and ally-be's release gate blocks on any of it, all the time: while any part fails, the roleplay cannot be sent and counselors cannot start new calls on it.

## The skill gap

The roleplay must tell a good counselor from poor ones. The scorecard plays it by text with practice players (ING-027): the good listener and three poor players (the fixer, the rusher and the judge), five calls of twelve turns each (scorecard version 3; versions 1 and 2 played three). Every player asks the safety question on the same turn, so the safety cap cannot be what tells them apart. Each call is scored the way a counselor's call is scored: the average focus-skill level times 25, capped at 49 when nobody asked about safety. The listener's average must beat **every** poor player's average by at least **25 points**, one full skill level.

`poetry run python -m app.core.roleplay_lab.scorecard LAB-002` (or `--all`) writes `SCORECARD.json` beside the cases, stamped with the same code fingerprint as `TESTS.json`, so it goes stale when the code changes. It also records what the run cost and what the roleplay's own agents spent per counselor turn.

**The good listener knows the roleplay's focus skills** (scorecard version 2). A skilled counselor practising a roleplay knows the skills it trains, as a counselor knows the brief. So the good listener is given the helpful behaviours of the roleplay's focus skills, basics first, then advanced ones, and works through them one at a time: it uses the next one when the caller's last words give an opening, otherwise it reflects and asks; with few turns left it uses it anyway, still following from what the caller said. Its plan moves on only on its own word, never on the observer's labels. The fixer, the rusher and the judge keep their styles and get no plan. Every `SCORECARD.json` is stamped with its scorecard version, and a result of another version is never current.

## Story versions and staff sign-off

Staff with Lab access sign off each **story version** of a roleplay: its major and minor version (`0.3`). A sign-off records who signed, when, which version and an optional note, and can be given only after the automated checks pass for that version. A patch version keeps the last sign-off; a new minor or major version needs a new one.

So a patch must never change the story. The story is the persona, the prompts (the character script and the mind), the inner state and secrets (`mind.py`), what the cases mean (`cases.py`), the character's own actor code, and who the character is in the manifest (title, summary, brief, focus skills, languages), with its opening line, report notes, silence lines and curveballs. `STORY.json` beside the cases holds the story's fingerprint and the story version it was stamped at; a test fails when the story changed and the minor version did not (`python -m app.core.roleplay_lab.story LAB-002 --write` after bumping it). ally-be honours a sign-off only for the story version **and** the fingerprint it was given on.

## Budgets

The manifest's budgets are enforced: reply time (95 in 100 replies start within `first_audio_p95_s`), model calls per counselor turn and AI cost per minute of call (`cost_per_minute_usd`, models and speech, priced as ally-be prices usage). ally-be measures them over the roleplay's last 10 Lab voice calls on its current version, staff and counselor calls alike. Over any of them blocks release like a failing case; with fewer than 10 calls, the scorecard shows a warning and does not block.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-037-REV3 · 1.2.0 · shipped

- **Tried:** Scorecard version 3: five calls per player instead of three. The bar, the turns, the poor players and the scoring are unchanged. Results carry `scorecardVersion` 3, so version 2's three-call numbers are never compared with them as like for like.
- **Because:** With three calls, a single odd call moved a player's average by up to 25 points: two measurements of LAB-001 on code that differed only in one coping behaviour's wording gave gaps of 33.3 and 8.3, and LAB-010 37.3 and 12.0.
- **Expected:** Gaps move less between measurements of the same code; a roleplay's pass or fail on the bar is the same on a second measurement more often.
- **Result:** Version 3 results for all ten: LAB-001 27.6, 002 47.2, 003 35.0, 004 15.0, 005 37.0, 006 19.8, 007 13.0, 008 60, 009 60, 010 24.4 (6 of 10 clear the bar), on the observer of ING-002-REV6; one measurement each. On the stronger observer (ING-002-REV7): LAB-001 22.4, 002 59.6, 003 32.6, 004 20.0, 005 32.4, 006 40.2, 007 10.0, 008 65, 009 60, 010 7.4, again 6 of 10. The poor players are lower; the good listener is now held back by basics the stricter observer does not see it do, not by false unhelpful labels.
- **Learned:** Nothing yet.

### ING-037-REV2 · 1.1.0 · shipped

- **Tried:** Scorecard version 2: the good listener knows the roleplay's focus skills (a `SkillPlan`, ING-027 1.4.0) and works through every basic behaviour, then the advanced ones, each when the caller gives an opening. Every result is stamped with its scorecard version (`scorecardVersion`), and one of another version is never current, so the release gate asks for a new run.
- **Because:** With version 1's listener, told the behaviours to do "when it fits", the gap measured how often a reflect-and-ask style happened to show a skill's basics, not whether the roleplay tells a good counselor at its skills from poor ones. Once the skill observer stopped putting false unhelpful labels on turns (ING-002-REV5), the listener and the poor players met at level 2 in six roleplays.
- **Expected:** The listener reaches level 3 or 4 where the roleplay responds to the skills; a gap under 25 then points at the roleplay or the observer.
- **Result:** Nine of ten roleplays clear the bar on version 2 (LAB-007 at 21). Gaps move a lot between three-call measurements: LAB-001 measured 33.3 and then 8.3, LAB-010 37.3 and then 12.0, on code that changed only the coping wording.
- **Learned:** Nothing yet.

### ING-037-REV1 · 1.0.0 · shipped

- **Tried:** First version: the skill-gap scorecard, the story stamp, staff sign-off per story version and enforced budgets, all shown as one scorecard and all blocking ally-be's release gate.
- **Because:** Before the first organization gets a Lab roleplay, passing test cases is not enough: it must tell a good counselor from poor ones, a person must have read its story, and it must stay within its budgets.
- **Expected:** Roleplays that fail the gap are tuned until they pass; no roleplay reaches counselors without a sign-off.
- **Result:** Waiting for the first sign-offs and calls.
- **Learned:** Nothing yet.
