"""Telling a Roleplay Lab job apart from every other job the worker takes.

ally-be starts a Lab session in a ``lab-`` room and dispatches the roleplay
worker into it with ``{"kind": "roleplay_lab", "roleplayId", "language",
"runId", "voice"?, "audience"?}``. ``runId`` names the run ally-be recorded for
it; the worker sends the run's log there at the end (``runlog.py``). ``voice`` is
there only when staff chose a voice for the roleplay in the Lab: ``{"id",
"name", "provider", "config"}``, a row of ally-be's voice catalog, spoken instead
of the roleplay's own default (``LabSession.start_voice``). ``audience`` is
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
from typing import Any, Dict, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.core.logger import get_logger

logger = get_logger(__name__)

ROLEPLAY_LAB_KIND = "roleplay_lab"
ROLEPLAY_LAB_ROOM_PREFIX = "lab-"
_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class LabVoiceChoice(BaseModel):
    """A voice staff chose for the roleplay, from ally-be's voice catalog."""

    model_config = ConfigDict(extra="ignore")

    id: Optional[str] = Field(default=None, max_length=80)
    name: str = Field(default="", max_length=120)
    #: A provider the TTS factory knows (``google``, ``sarvam``…), any case.
    provider: str = Field(min_length=1, max_length=40)
    #: The provider's config, as ally-be keeps it for the voice.
    config: Dict[str, Any] = Field(default_factory=dict)


class LabDispatch(BaseModel):
    model_config = ConfigDict(extra="ignore", populate_by_name=True)

    kind: Literal["roleplay_lab"]
    roleplay_id: str = Field(alias="roleplayId", min_length=1, max_length=80)
    language: str = Field(default="en", max_length=16)
    #: The run ally-be recorded for this session. None (an older backend, or a
    #: malformed id) means the run is played but not recorded.
    run_id: Optional[str] = Field(default=None, alias="runId")
    #: The voice staff chose; None: the roleplay's own default.
    voice: Optional[LabVoiceChoice] = None

    @field_validator("voice", mode="before")
    @classmethod
    def _voice(cls, value: Any) -> Optional[LabVoiceChoice]:
        # A voice that cannot be read must not turn a Lab job into a scenario
        # job: the call goes ahead in the roleplay's default voice.
        if value is None:
            return None
        try:
            return LabVoiceChoice.model_validate(value)
        except ValidationError:
            logger.warning("[ROLEPLAY_LAB] dispatch voice ignored: malformed")
            return None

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
