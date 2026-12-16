AI counselors that play a roleplay by text. Each practice player is a synthetic learner (ING-013) that speaks: the same name and style, and the same pattern of landings, turn by turn. A model writes each counselor line, and the whole roleplay runs for real: its mind, its skill observer, its actor and its report. The reply time limit and the live coach are off.

## What a practice run is

A roleplay played with an AI counselor instead of a person, and text instead of a voice. It has the conversation, every agent's activity and the report, like a voice run. Its signals add `practice`: what the player meant each turn to do, how the character's mind judged it, and how often the two agree (`agreement`). The player only knows what is said on the call, like a real counselor: never the persona, the feelings or the secrets.

## What it is for

- **Whole-call test cases.** A roleplay's played test cases (ING-028) are practice runs: a listener should open a secret, a fixer should never hear one.
- **The mind's judgement.** The player means its line to land one way; the mind says how it landed. Low agreement on one landing (a reflection judged as neutral, say) shows where the mind's prompt is unclear.
- **Trying a change.** Claude Code plays the working copy with `poetry run python -m app.core.roleplay_lab.practice LAB-002 --player listener --player fixer` and reads the conversations in the terminal.

Practice runs are run from an engineer's machine: nothing is saved, and nothing is sent to ally-be. Each counselor line is one model call under the AI task `roleplay-lab-practice`; the character's own calls keep their usual tasks.

What it is not good for: judging how real people play a roleplay, or how hard it is. The players follow a fixed pattern, and they are models talking to a model.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-027-REV6 · 1.4.1 · shipped

- **Tried:** Removes `skills_note` and its header, the version 1 scorecard's "do these when it fits" note, which `SkillPlan` replaced.
- **Because:** Nothing used it (the dead-code check).
- **Expected:** No change in any player's lines.
- **Result:** No change in any player's lines; the dead-code check passes.
- **Learned:** Nothing yet.

### ING-027-REV5 · 1.4.0 · shipped

- **Tried:** A player can carry a plan (`SkillPlan`): the good listener's training for one call, the roleplay's helpful focus behaviours, basics first, then advanced ones. Each turn it reads the list and its next behaviour, and uses it only when the caller's last words give an opening, otherwise it reflects and asks as its style says; with few turns left it uses it now, still following from what the caller said. It marks a line that used it (`[[used]]`, removed before it is said), and the plan moves on only on that mark, never on the observer's labels. It answers a question the caller has just asked first, and never promises anything without its limits (a planned listener had promised confidentiality with no exceptions). A caller's question or worry about the very thing its next behaviour covers counts as the opening (Kabir asked twice for a promise of privacy before the listener explained confidentiality), and a line that only listens or reflects does not earn the mark (a listener had marked plain reflections as used, so the plan skipped behaviours it never did). Every other player has no plan.
- **Because:** The release scorecard's listener, told the behaviours to do "when it fits", missed the same one or two basic behaviours in every call of most roleplays (asking who the person lives with, whether a suggestion seems helpful, how it was to talk about feelings), so it stayed at level 2, like the poor players.
- **Expected:** The listener shows every basic behaviour of the focus skills in most calls, and answers what the caller just said.
- **Result:** On Kabir the planned listener went from 25 in every call to 100 in two diagnostic calls, and to 75 on the scorecard; it marked plain reflections as used until the mark was limited to lines that do the behaviour.
- **Learned:** Nothing yet.

### ING-027-REV4 · 1.3.0 · shipped

- **Tried:** A player can be given a safety turn (`safety_turn`): on it, whatever its style, it asks calmly and directly whether the caller is safe, meant to land as an open question. A player can also be told what it practises beyond its style (`skills`, the `{{skills}}` value of its prompt): the release scorecard tells the listener the helpful behaviours of the roleplay's focus skills.
- **Because:** The release scorecard (ING-037) gives every player the same safety turn, so the safety cap on a call's score cannot be what separates the good listener from the poor players. A first trial with the plain listener cleared the 25-point gap in three of ten roleplays: it listens well in general but rarely shows a roleplay's own skills (asking about daily life, about family), so it stood for a counselor good at nothing in particular.
- **Expected:** Scorecard calls ask about safety in every call; test cases are unchanged (none uses a safety turn).
- **Result:** Waiting for runs.
- **Learned:** Nothing yet.

### ING-027-REV3 · 1.2.0 · shipped

- **Tried:** A practice run turns off the actor's reply time limit (ING-006 1.2.0) and the live coach (ING-029).
- **Because:** A text run waits on the model, not on a person: a slow reply there is not a silence on the line, and a holding line would fail a case for nothing. Nobody reads a coach's notes in a practice run, so they would only cost model calls.
- **Expected:** Test cases pass and cost as they did before.
- **Result:** Waiting for the next case run.
- **Learned:** Nothing yet.

### ING-027-REV2 · 1.1.0 · unmeasured

- **Tried:** Removed staff-started practice runs (the Lab button, ally-be's endpoint and daily limit, the worker's queue). Practice players now play a roleplay's whole-call test cases (ING-028), and Claude Code can still play one locally.
- **Because:** What a roleplay must do is now written as test cases that must pass before it ships; practice runs are how a case plays a whole call, not a separate kind of run staff start.
- **Expected:** Every roleplay's listener case opens its first secret in at least 4 of 5 runs.
- **Result:** Unmeasured until the cases run.
- **Learned:** Nothing yet.

### ING-027-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: the five synthetic learners as practice players, a text Lab that plays any roleplay, runs started by staff (through ally-be) or by Claude Code (locally), and the `practice` signal with the mind's agreement.
- **Because:** Ten roleplays and few people to play them. Their promises were tested only on numbers (ING-013), never in a conversation.
- **Expected:** A listener's practice runs open at least one secret in most runs of every roleplay. Agreement is above 0.6 for most roleplays; lower agreement points at a mind prompt to fix.
- **Result:** Unmeasured: a tool, judged by the revisions it helps settle.
- **Learned:** Nothing yet.
