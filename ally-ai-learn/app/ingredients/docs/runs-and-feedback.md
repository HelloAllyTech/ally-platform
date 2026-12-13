The Lab's record of every session, and what staff thought of it. Every time someone plays a roleplay, the Lab records a **run** with a reference like LAB-001-R12: the conversation, what each agent did, the report, and the roleplay's version. Staff leave overall feedback after a session and can comment on any words they select in the conversation.

## How it is used

Staff name a roleplay or a run to Claude Code ("improve LAB-001", "look at LAB-001-R12"). Claude Code reads runs, feedback and comments through the Lab's read-only MCP (see the improve-roleplay skill, ING-016), changes the roleplay's code and bumps its version, so later feedback can be read against the version it was given on. Each run also carries its measurements, which are summed across runs (see run signals and stats, ING-023).

## Where it lives

The voice service writes the run log (`app/core/roleplay_lab/runlog.py`); the backend stores runs, feedback and comments.

## Changes

- **1.0.0** — First version: runs, their logs, feedback and comments on words in the conversation.
