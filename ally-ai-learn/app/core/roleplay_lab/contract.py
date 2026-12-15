"""The contract between the Roleplay Lab runtime and a roleplay.

A roleplay is a Python package under ``app/roleplays/`` that Ally engineers
write with Claude Code. Inside it, anything goes: its own agents, graph,
prompts, tools and knowledge. The runtime fixes only the edges:

* a **manifest** — who it is (including its **code**, e.g. ``LAB-001``, the
  name people use for it in the Lab tab and with Claude Code, and its
  **brief**, what the counselor knows before picking up), the micro skills
  it is for (its **focus**, from the shared library, ING-001), which languages
  it speaks, its cast (shown in the admin Roleplay Lab tab),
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
from typing import TYPE_CHECKING, ClassVar, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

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


#: Where the conversation happens; it decides which behaviours of a skill can
#: happen (see ``app/ingredients/skills.py``). Every Lab roleplay so far is a
#: phone call.
Setting = Literal["in_person", "video", "phone"]


class FocusSkill(BaseModel):
    """A micro skill the roleplay exists to practise (``MS-02``)."""

    model_config = ConfigDict(extra="forbid")

    skill: str = Field(pattern=r"^MS-\d{2}$")
    #: Behaviours of the skill that cannot happen in this story, each with why
    #: (``{"MS-10.U4": "No one else is on the call."}``). They are not
    #: assessed, and need no test case.
    skip: Dict[str, str] = Field(default_factory=dict)


class ExtraBehaviour(BaseModel):
    """A roleplay's own behaviour for a skill it focuses on, beside the
    library's: ``LAB-009-X1``."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^LAB-\d{3}-X\d+$")
    skill: str = Field(pattern=r"^MS-\d{2}$")
    kind: Literal["unhelpful", "basic", "advanced"]
    text: str = Field(min_length=1, max_length=160)
    example: str = Field(default="", max_length=200)


class Budgets(BaseModel):
    """Limits a roleplay promises to stay within. Enforced by ally-be's release
    gate once measured: over any of them across the roleplay's last 10 Lab
    voice calls on its current version (staff and counselor calls), it cannot
    be sent and counselors cannot start new calls; with fewer calls, the Lab
    shows a warning. Each reply's latency is also logged against
    ``first_audio_p95_s`` as it happens."""

    model_config = ConfigDict(extra="forbid")

    #: 95 in 100 replies start within this many seconds of the counselor
    #: finishing.
    first_audio_p95_s: float = Field(gt=0, le=5)
    #: Model calls per counselor turn, every agent counted.
    model_calls_per_learner_turn: int = Field(ge=1, le=10)
    #: AI cost (models, speech in and out) per minute of call, in US dollars,
    #: priced as ally-be prices usage. Set from measured numbers with headroom.
    cost_per_minute_usd: float = Field(gt=0, le=1)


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
    #: What a counselor knows before picking up the call, in one to three
    #: sentences: who is calling and why ("A 19-year-old student is calling a
    #: student helpline late at night…"). Shown before and during the call, so
    #: never a secret, never how to open one, never the focus skills.
    brief: str = Field(min_length=1, max_length=400)
    #: The micro skills it exists to practise, from the shared library.
    focus: List[FocusSkill] = Field(min_length=1)
    setting: Setting = "phone"
    #: Its own behaviours for skills in ``focus`` (``LAB-009-X1``).
    extra_behaviours: List[ExtraBehaviour] = Field(default_factory=list)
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

    @field_validator("focus")
    @classmethod
    def _focus_once(cls, value: List[FocusSkill]) -> List[FocusSkill]:
        codes = [f.skill for f in value]
        if len(codes) != len(set(codes)):
            raise ValueError("a skill is in focus twice")
        return value

    @model_validator(mode="after")
    def _own_behaviours(self) -> "RoleplayManifest":
        focus = {f.skill for f in self.focus}
        seen = set()
        for extra in self.extra_behaviours:
            if not extra.id.startswith(self.code + "-"):
                raise ValueError(f"{extra.id} must start with the code {self.code}")
            if extra.skill not in focus:
                raise ValueError(f"{extra.id} is for {extra.skill}, not in focus")
            if extra.id in seen:
                raise ValueError(f"{extra.id} is listed twice")
            seen.add(extra.id)
        for f in self.focus:
            for skipped in f.skip:
                if not skipped.startswith(f.skill + "."):
                    raise ValueError(f"{skipped} is not a behaviour of {f.skill}")
        return self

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
