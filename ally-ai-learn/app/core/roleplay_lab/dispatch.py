"""Telling a Roleplay Lab job apart from every other job the worker takes.

ally-be starts a Lab session in a ``lab-`` room and dispatches the roleplay
worker into it with ``{"kind": "roleplay_lab", "roleplayId", "language"}``.
Locally the worker auto-joins every room with an empty job payload, so the
room's own metadata (which carries the same fields) is the fallback.

A job is a Lab job only when BOTH the kind matches and the room is a ``lab-``
room: a learner's session room can never be taken for one.
"""

from __future__ import annotations

import json
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.logger import get_logger

logger = get_logger(__name__)

ROLEPLAY_LAB_KIND = "roleplay_lab"
ROLEPLAY_LAB_ROOM_PREFIX = "lab-"


class LabDispatch(BaseModel):
    model_config = ConfigDict(extra="ignore", populate_by_name=True)

    kind: Literal["roleplay_lab"]
    roleplay_id: str = Field(alias="roleplayId", min_length=1, max_length=80)
    language: str = Field(default="en", max_length=16)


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
