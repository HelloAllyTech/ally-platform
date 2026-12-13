"""Priya's skill observer: the shared skill observer (ING-002), watching for
every behaviour in the skills vocabulary (ING-001).

It sits outside the story: it never changes how Priya feels or what she says.
Its tally feeds the live report (``report.py``).
"""

from __future__ import annotations

from typing import Any

from app.core.roleplay_lab.activity import ActivityLog
from app.ingredients.observer import SkillObserver

#: Who the observer is told the counselor is talking to.
ABOUT = "Priya, a 19-year-old student who called a helpline"


def make_observer(model: Any, log: ActivityLog) -> SkillObserver:
    return SkillObserver(model, log, character="Priya", about=ABOUT)
