AI counselors that play a roleplay by text, so a roleplay gets runs before people play it. Each practice player is a synthetic learner (ING-013) that speaks: the same name and style, and the same pattern of landings, turn by turn. A model writes each counselor line, and the whole roleplay runs for real: its mind, its skill observer, its actor and its report.

## What a practice run is

A normal Lab run with an AI counselor instead of a person, and text instead of a voice:

- **No room and no audio.** Its room name starts `practice-`, and it has no reply times, so it never moves reply-time stats.
- **Marked with its player** (`practice_player` in ally-be), and kept apart from people's runs. Every stat and search counts only people's runs unless asked for practice runs (`players: "practice"` or `"all"` on the MCP tools).
- **The same log as a voice run.** It has the conversation, every agent's activity and the report. Its signals add `practice`: what the player meant each turn to do, how the character's mind judged it, and how often the two agree (`agreement`).

The player only knows what is said on the call, like a real counselor: never the persona, the feelings or the secrets.

## What it is good for

- **A roleplay's mechanics, before people play it.** Does a listener open the secrets in a real conversation, not only in the numbers? Does a fixer stay shut out? Does the twist fire?
- **The mind's judgement.** The player means its line to land one way; the mind says how it landed. Low agreement on one landing (a reflection judged as neutral, say) shows where the mind's prompt is unclear.
- **Trying a change before shipping it.** Claude Code plays the working copy with `poetry run python -m app.core.roleplay_lab.practice LAB-002 --player listener --player fixer` and reads the conversations in the terminal. Nothing is saved.

What it is not good for: judging how real people play a roleplay, or how hard it is. The players follow a fixed pattern, and they are models talking to a model.

## How runs start

- **Staff**, from a roleplay card in the Lab tab (**Practice players**). ally-be records the runs, and the worker plays them in the background, two at a time, and sends each log back. There is a daily limit across the Lab.
- **Claude Code**, locally, as above.

Each counselor line is one model call under the AI task `roleplay-lab-practice`. The character's own calls keep their usual tasks.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-027-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: the five synthetic learners as practice players, a text Lab that plays any roleplay, runs started by staff (through ally-be) or by Claude Code (locally), and the `practice` signal with the mind's agreement.
- **Because:** Ten roleplays and few people to play them. Their promises were tested only on numbers (ING-013), never in a conversation.
- **Expected:** A listener's practice runs open at least one secret in most runs of every roleplay. Agreement is above 0.6 for most roleplays; lower agreement points at a mind prompt to fix.
- **Result:** Unmeasured: a tool, judged by the revisions it helps settle.
- **Learned:** Nothing yet.
