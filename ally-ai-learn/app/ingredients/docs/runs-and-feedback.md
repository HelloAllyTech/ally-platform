The Lab's record of every session, and what staff thought of it. Every time someone plays a roleplay, the Lab records a **run** with a reference like LAB-001-R12: the conversation, what each agent did, the report, and the roleplay's version. Staff leave overall feedback after a session and can comment on any words they select in the conversation.

## How it is used

Staff name a roleplay or a run to Claude Code ("improve LAB-001", "look at LAB-001-R12"). Claude Code reads runs, feedback and comments through the Lab's read-only MCP (see the improve-roleplay skill, ING-016), changes the roleplay's code and bumps its version, so later feedback can be read against the version it was given on. Each run also carries its measurements, which are summed across runs (see run signals and stats, ING-023).

## Whole conversations

Claude Code reads every line of a conversation, not a summary of it. `read_lab_conversations` returns whole conversations: the runs named, or every run that matches a filter (a version, a rating, no secret opened…). Each line comes with the comments staff left on it and the run's overall feedback. On request, it also gives each agent's notes at the moment they happened, so Claude Code can see what the character felt and what the observer saw on each line.

Claude Code stops reading a tool's answer at a size limit and does not say so, so no answer from the Lab is larger than about 50,000 characters. When conversations need more room, the answer ends with a `next` to continue from, and a very long conversation comes in parts. No line is ever left out. `read_lab_run` leaves out agent activity before it would leave out a line, and says what it left out and how to read it.

## Where it lives

The voice service writes the run log (`app/core/roleplay_lab/runlog.py`); the backend stores runs, feedback and comments.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-014-REV2 · 1.1.0 · unmeasured

- **Tried:** Whole conversations for Claude Code: read_lab_conversations pages every line of any runs, with comments and feedback, and each agent's notes when asked; read_lab_run leaves out activity rather than be cut off.
- **Because:** Claude Code drops the end of a long tool answer without a word, so a long conversation could be read only in part.
- **Expected:** Claude Code reads every line of the conversations it opens.
- **Result:** Unmeasured: it changes what Claude Code can read, not how a roleplay plays.
- **Learned:** Nothing yet.

### ING-014-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: runs, their logs, feedback and comments on words in the conversation.
- **Because:** Staff play roleplays and need to say what worked, and Claude Code needs to read it.
- **Expected:** Every run keeps its conversation, and feedback lands on it.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
