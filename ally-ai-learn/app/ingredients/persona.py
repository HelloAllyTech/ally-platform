"""ING-004 Persona card: who the character is, in a shape every roleplay shares.

A persona is free prose in the second person ("You are Priya…"), kept in the
roleplay's own ``persona.md``. The card asks only that five parts are there,
each a paragraph starting with its label, because the actor cannot play what
was never written down:

* **How you talk:** voice, words, rhythm;
* **What helps you:** what a counselor does that lets the character open up;
* **What makes you pull back:** what shuts them down;
* **If asked about your safety:** the character's honest answer, so a learner
  who asks gets a true, consistent reply (see the risk ladder, ING-010);
* **Facts that never change:** four to eight short lines the character may
  never contradict or add to: age, where they live, who they live with, work
  or study, and the one or two numbers the story depends on. Taken from the
  persona's own text, never new; never a secret. The speaking rules (ING-009)
  tell the actor to make up nothing beyond them.

:func:`load_persona` reads the file and refuses one with a part missing, so a
roleplay with an incomplete persona fails its tests rather than a session.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import List, Union

from app.core.roleplay_lab.text import load_text

PARTS = (
    "How you talk:",
    "What helps you:",
    "What makes you pull back:",
    "If asked about your safety:",
    "Facts that never change:",
)


def missing_parts(text: str) -> List[str]:
    """The card's parts with no paragraph of their own in ``text``: a part's
    label starts a line, with its text after it or on the very next line (a
    list of facts)."""
    return [
        part
        for part in PARTS
        if not re.search(
            rf"^{re.escape(part)}[ \t]*(?:\S|\n[ \t]*\S)", text, flags=re.MULTILINE
        )
    ]


def load_persona(package_file: Union[str, Path], relative: str) -> str:
    text = load_text(package_file, relative)
    missing = missing_parts(text)
    if missing:
        raise ValueError(f"{relative} has no paragraph for {missing}")
    return text


def reference() -> str:
    return "\n".join(["## The five parts", ""] + [f"- **{part}**" for part in PARTS])
