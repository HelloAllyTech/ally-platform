"""ING-009 Speaking guardrails: rules every character keeps on a call.

The same few lines go into every actor's prompt: stay short and spoken, no
lists or stage directions, never coach the counselor, ask again when the
words did not make sense. They are kept here, once, so a fix (say, a new
habit the model falls into) reaches every character at the same time.
"""

from __future__ import annotations

from app.core.roleplay_lab.text import load_text

SPEAKING_RULES = load_text(__file__, "prompts/speaking_rules.md").strip()


def reference() -> str:
    return "## The rules, as the actor reads them\n\n" + SPEAKING_RULES
