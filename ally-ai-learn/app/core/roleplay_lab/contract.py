"""The contract between the Roleplay Lab runtime and a roleplay.

A roleplay is a Python package under ``app/roleplays/`` that Ally engineers
write with Claude Code. Inside it, anything goes: its own agents, graph,
prompts, tools and knowledge. The runtime fixes only the edges:

* a **manifest** — who it is (including its **code**, e.g. ``LAB-001``, the
  name people use for it in the Lab tab and with Claude Code), what it trains,
  which languages it speaks, its cast (shown in the admin Roleplay Lab tab),
  its budgets and the shared ingredients it is built from;
* ``run(lab)`` — given a :class:`LabSession`, take the learner's voice and
  answer with a voice, however the roleplay likes;
* the **activity log** (``lab.log``) — what happens inside, as it happens, in
  one standard shape the admin tab can show without knowing the design;
* a **report** (``lab.log.report``) — the skills the learner showed, kept up to
  date as the session runs.

Nothing in this module calls a model or touches LiveKit.
"""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from typing import TYPE_CHECKING, ClassVar, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

if TYPE_CHECKING:  # pragma: no cover - import cycle guard
    from app.core.roleplay_lab.session import LabSession

#: A roleplay id is a lowercase slug; it names the package and the room.
ROLEPLAY_ID_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
#: A roleplay's code: ``LAB-`` and three digits, given once and never reused.
#: Staff see it in the Lab tab and say it to Claude Code ("improve LAB-001");
#: every run is filed under it (``LAB-001-R12``), so it never changes, even if
#: the id or title does. The next roleplay takes the next free number.
ROLEPLAY_CODE_PATTERN = re.compile(r"^LAB-\d{3}$")
#: A shared ingredient a roleplay is built from, and the version it was built
#: and tested against: ``ING-005@1.0.0`` (see ``app/ingredients/catalog.py``).
INGREDIENT_PIN_PATTERN = re.compile(r"^(ING-\d{3})@(\d+\.\d+\.\d+)$")

#: When an agent runs. ``hot``: the learner waits on it (the reply itself).
#: ``warm``: after a learner turn, off the reply path; it shapes the NEXT turn.
#: ``cold``: after or outside the session.
Lane = Literal["hot", "warm", "cold"]


class CastMember(BaseModel):
    """One agent in a roleplay's design, as the Lab tab shows it."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=40)
    role: str = Field(min_length=1, max_length=160)
    lane: Lane


class Budgets(BaseModel):
    """Limits a roleplay promises to stay within. Recorded, not yet enforced."""

    model_config = ConfigDict(extra="forbid")

    first_audio_p95_s: float = Field(gt=0, le=5)
    model_calls_per_learner_turn: int = Field(ge=1, le=10)


class RoleplayManifest(BaseModel):
    """The only part of a roleplay the platform reads."""

    model_config = ConfigDict(extra="forbid")

    id: str
    #: The stable code people use for it (see ROLEPLAY_CODE_PATTERN).
    code: str
    #: Bump it whenever the roleplay changes, so feedback can be read against
    #: the version it was given on.
    version: str = Field(pattern=r"^\d+\.\d+\.\d+$")
    title: str = Field(min_length=1, max_length=80)
    summary: str = Field(min_length=1, max_length=400)
    #: Skills it trains, in the shared skills vocabulary (snake_case).
    trains: List[str] = Field(min_length=1)
    #: Base language codes it speaks (``en``, ``hi``…); the first is the default.
    languages: List[str] = Field(min_length=1)
    cast: List[CastMember] = Field(min_length=1)
    budgets: Budgets
    #: The shared ingredients it picks, pinned (``ING-005@1.0.0``). The Lab's
    #: own ingredients come with every roleplay and are not listed.
    ingredients: List[str] = Field(default_factory=list)

    @field_validator("id")
    @classmethod
    def _slug(cls, value: str) -> str:
        if not ROLEPLAY_ID_PATTERN.match(value):
            raise ValueError("id must be a lowercase slug, e.g. 'priya-exam-anxiety'")
        return value

    @field_validator("code")
    @classmethod
    def _code(cls, value: str) -> str:
        if not ROLEPLAY_CODE_PATTERN.match(value):
            raise ValueError("code must be LAB- and three digits, e.g. 'LAB-001'")
        return value

    @field_validator("trains")
    @classmethod
    def _skill_names(cls, value: List[str]) -> List[str]:
        for skill in value:
            if not re.match(r"^[a-z][a-z0-9_]*$", skill):
                raise ValueError(f"skill {skill!r} must be snake_case")
        return value

    @field_validator("ingredients")
    @classmethod
    def _pins(cls, value: List[str]) -> List[str]:
        codes = []
        for pin in value:
            match = INGREDIENT_PIN_PATTERN.match(pin)
            if not match:
                raise ValueError(f"{pin!r} must be a pin like 'ING-005@1.0.0'")
            codes.append(match.group(1))
        if len(codes) != len(set(codes)):
            raise ValueError("an ingredient is pinned twice")
        return value

    @field_validator("languages")
    @classmethod
    def _base_codes(cls, value: List[str]) -> List[str]:
        for code in value:
            if not re.match(r"^[a-z]{2}$", code):
                raise ValueError(f"language {code!r} must be a base code like 'en'")
        return value

    def speaks(self, language: Optional[str]) -> str:
        """The language this session runs in: the asked one if spoken, else
        the roleplay's default."""
        base = (language or "").split("-")[0].lower()
        return base if base in self.languages else self.languages[0]


class Roleplay(ABC):
    """Subclass once per roleplay. The runtime makes a fresh instance per
    session, so instance attributes are per-session state."""

    manifest: ClassVar[RoleplayManifest]

    @abstractmethod
    async def run(self, lab: "LabSession") -> None:
        """Start the roleplay in ``lab``'s room and return. The runtime keeps
        the session alive until the learner leaves or ``lab.finish()``."""
