"""Telling a Roleplay Lab job apart from every other job the worker takes.

ally-be starts a Lab session in a ``lab-`` room and dispatches the roleplay
worker into it with ``{"kind": "roleplay_lab", "roleplayId", "language",
"runId", "audience"}``. ``runId`` names the run ally-be recorded for it; the
worker sends the run's log there at the end (``runlog.py``). ``audience`` is
``staff`` (the admin Lab tab; the default when absent) or ``counselor`` (a
roleplay released to counselors, played from Learn → Simulations): a counselor
room never receives the character's inner state (``activity.counselor_view``).
Locally the worker auto-joins every room with an empty job payload, so the
room's own metadata (which carries the same fields) is the fallback.

A job is a Lab job only when BOTH the kind matches and the room is a ``lab-``
room: a learner's session room can never be taken for one.
"""

from __future__ import annotations

import json
import re
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.core.logger import get_logger

logger = get_logger(__name__)

ROLEPLAY_LAB_KIND = "roleplay_lab"
ROLEPLAY_LAB_ROOM_PREFIX = "lab-"
_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class LabDispatch(BaseModel):
    model_config = ConfigDict(extra="ignore", populate_by_name=True)

    kind: Literal["roleplay_lab"]
    roleplay_id: str = Field(alias="roleplayId", min_length=1, max_length=80)
    language: str = Field(default="en", max_length=16)
    #: The run ally-be recorded for this session. None (an older backend, or a
    #: malformed id) means the run is played but not recorded.
    run_id: Optional[str] = Field(default=None, alias="runId")
    #: Who is in the room. Absent (staff Lab tab, or an older backend): staff.
    #: Any other value is taken as counselor, the view that shows less.
    audience: Literal["staff", "counselor"] = "staff"

    @field_validator("audience", mode="before")
    @classmethod
    def _audience(cls, value: Any) -> str:
        if value is None or value == "staff":
            return "staff"
        if value != "counselor":
            logger.warning("[ROLEPLAY_LAB] unknown dispatch audience; using counselor")
        return "counselor"

    @property
    def counselor(self) -> bool:
        return self.audience == "counselor"

    @field_validator("run_id", mode="before")
    @classmethod
    def _run_id(cls, value: Any) -> Optional[str]:
        # It goes into a URL path: anything but a UUID is dropped, and a bad id
        # must not turn a Lab job into a scenario job, so it never fails parsing.
        if isinstance(value, str) and _UUID.match(value.lower()):
            return value.lower()
        if value is not None:
            logger.warning("[ROLEPLAY_LAB] dispatch runId ignored: not a UUID")
        return None


def parse_lab_dispatch(raw: Optional[str]) -> Optional[LabDispatch]:
    """The Lab dispatch in ``raw``, or None for anything else.

    Cheap on the hot join path: a payload that does not even mention the kind
    (every scenario envelope) is rejected before it is parsed.
    """
    if not raw or ROLEPLAY_LAB_KIND not in raw:
        return None
    try:
        data = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(data, dict) or data.get("kind") != ROLEPLAY_LAB_KIND:
        return None
    try:
        return LabDispatch.model_validate(data)
    except ValidationError as exc:
        logger.warning("[ROLEPLAY_LAB] malformed dispatch ignored: %s", exc)
        return None


def lab_dispatch_for_job(job: Any) -> Optional[LabDispatch]:
    """The Lab dispatch for a LiveKit job, or None when it is not a Lab job."""
    room = getattr(job, "room", None)
    room_name = getattr(room, "name", "") or ""
    if not room_name.startswith(ROLEPLAY_LAB_ROOM_PREFIX):
        return None
    return parse_lab_dispatch(getattr(job, "metadata", None)) or parse_lab_dispatch(
        getattr(room, "metadata", None)
    )
