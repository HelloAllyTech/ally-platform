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

### ING-037-REV2 · 1.1.0 · shipped

### ING-037-REV1 · 1.0.0 · shipped
