A coach who reads along during a call and, now and then, gives the counselor one short note on the roleplay's focus skills, such as "She has told you how tired she is; you could say that back before asking anything else." It runs on the warm lane after the skill observer and the report, never in front of the reply, and stays quiet far more often than it speaks.

## What it sees

Only what a supervisor listening in would know: the roleplay's brief, the character's name, the focus skills and their helpful behaviours, what the skill observer saw in the counselor's latest turn and so far in the call, the notes it has already given, and the last six lines of the call. Never the persona, the secrets, the gates or the mind's state, so a note cannot give away what the character is holding back.

## Its limits are code

A model asked whether to speak tends to speak, so the limits are in code (`app/ingredients/coach.py`), not left to the prompt:

- at most one note a counselor turn, and at least two turns between notes;
- at most ten notes a call;
- a note is one line of at most 240 characters, cut at a word;
- no note while the counselor has hidden the coach or paused the call, checked again when the model answers.

A turn it does not look at costs no model call. A note goes to the activity log (ING-021) as agent `coach`, kind `note`, with the turn it follows (`data.turn`). The run's `coach` signal (ING-023) counts the notes given and the turns it skipped, kept quiet on or missed.

## What a note is

One or two short sentences to "you", about this moment and the focus skills: what the counselor could try next, or what to keep doing. Never praise, a level or a score; never a line to say word for word; never a guess at what the caller is keeping back. Practice runs (ING-027) have no coach.

## Where it came from

The main engine's live supervisor notes (`app/core/supervisor/service.py`, `app/prompts/supervisor/live_note.txt`): one cheap model call beside each learner turn, off the reply's path, with the caps in code. The Lab's coach keeps those ideas and reads the skill observer's labels, so its notes are about the roleplay's focus skills.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-029-REV1 · 1.0.0 · shipped

- **Tried:** First version. After each counselor turn, once the observer and the report are done, one model call (`WARM_MODEL`, temperature 0.2, answering in JSON `{"note": ...}`) decides whether a short note on the focus skills helps now. All ten roleplays pin it, through the call loop (ING-026 1.2.0), so a counselor turn can now make four model calls.
- **Because:** The Lab's call screen has a coach beside the call. A counselor practising alone hears nothing about the focus skills until the report at the end; the main engine's supervisor notes showed that a few concrete notes during a call help someone unsure what good looks like.
- **Expected:** A typical call gets two to five notes, none giving away a secret or scripting a line; the reply's time to first audio is unchanged, since the coach runs after the warm lane.
- **Result:** Waiting for runs: check the `coach` signal (notes per call, skipped, missed) with lab_roleplay_stats, and read the notes in a sample of runs.
- **Learned:** Nothing yet.
