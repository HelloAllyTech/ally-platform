"""Structured outputs for the builder's model calls, one per sub-task.

The 3a rules apply: flat shapes, defaults rather than Optional, an Enum rather than
a one-value Literal. Nothing here can name a draft path: the conversation step
proposes values for a fixed set of fields, and code turns them into patches, so the
model cannot even express a change to the safety pack, the documents or the access
list.
"""

from __future__ import annotations

from enum import Enum
from typing import Any, List, Type

from pydantic import BaseModel, BeforeValidator, Field
from typing_extensions import Annotated

from app.schemas.builder import CareTopic, Industry, LearnedSection, PrechatFieldType


def lenient(enum: Type[Enum], default: Any) -> Any:
    """`enum` in the schema the model is given, but an unknown value read as
    `default` rather than failing the whole call: one stray label ("press" for a
    section) must not lose a batch of facts."""
    values = {member.value for member in enum}

    def coerce(value: Any) -> Any:
        raw = value.value if isinstance(value, Enum) else value
        return raw if raw in values else default

    return Annotated[enum, BeforeValidator(coerce)]


class Tone(str, Enum):
    UNCHANGED = "unchanged"
    WARM = "warm"
    PROFESSIONAL = "professional"
    FRIENDLY = "friendly"
    FORMAL = "formal"


class DesignChoice(str, Enum):
    NONE = "none"
    GUIDE = "guide"
    ENQUIRIES = "enquiries"
    SUPPORT = "support"


# --- extract -----------------------------------------------------------------


class FactOut(BaseModel):
    # A plain string checked in code, so an unknown section drops one fact, not the
    # batch; the model still sees the sections as an enum.
    section: str = Field(
        LearnedSection.ABOUT.value,
        json_schema_extra={"enum": [s.value for s in LearnedSection]},
    )
    text: str = ""
    # The page number it came from, as numbered in the prompt. A number, not a URL:
    # an out-of-range number is easy to catch, a made-up URL is not.
    page: int = 0


class ExtractOut(BaseModel):
    facts: List[FactOut] = Field(default_factory=list)
    # The business's own name as the pages write it; "" when they don't say.
    business_name: str = ""


# --- classify ----------------------------------------------------------------


class ClassifyOut(BaseModel):
    industry: lenient(Industry, Industry.OTHER) = Industry.OTHER
    # Unknown topics are dropped, not failed: lenient per item, filtered in code.
    care_topics: List[str] = Field(
        default_factory=list,
        json_schema_extra={"items": {"enum": [t.value for t in CareTopic]}},
    )
    confidence: float = 0.0


# --- gaps --------------------------------------------------------------------


class ExtraGap(BaseModel):
    item: str = ""
    why: str = ""


class GapsOut(BaseModel):
    # Checklist keys the business's information does not answer.
    missing: List[str] = Field(default_factory=list)
    # Up to two things the site itself leaves open, beyond the checklist.
    extra: List[ExtraGap] = Field(default_factory=list)


# --- purposes (chunk 20a-2) ----------------------------------------------------


class PurposeChoice(str, Enum):
    ANSWER = "answer"
    ENQUIRIES = "enquiries"
    TRAINING = "training"
    GUIDE = "guide"


class PurposeCardOut(BaseModel):
    id: lenient(PurposeChoice, PurposeChoice.ANSWER) = PurposeChoice.ANSWER
    best_for: str = ""
    visitor_line: str = ""
    assistant_line: str = ""


class PurposesOut(BaseModel):
    recommended: lenient(PurposeChoice, PurposeChoice.ANSWER) = PurposeChoice.ANSWER
    cards: List[PurposeCardOut] = Field(default_factory=list)


def _text(value: Any) -> Any:
    """A text field the model sometimes answers as a list of lines (the care-team
    draft's instructions, 10 Dec 2026): joined, so the owner's setup doesn't end in
    "Something went wrong"."""
    if isinstance(value, list):
        return "\n".join(str(v).strip() for v in value if str(v).strip())
    return value


#: A string that also takes a list of lines.
Text = Annotated[str, BeforeValidator(_text)]


# --- draft -------------------------------------------------------------------


class PrechatOut(BaseModel):
    label: str = ""
    type: lenient(PrechatFieldType, PrechatFieldType.TEXT) = PrechatFieldType.TEXT
    required: bool = False
    options: List[str] = Field(default_factory=list)


class DraftOut(BaseModel):
    assistant_name: str = ""
    introduction: Text = ""
    instructions: Text = ""
    tone: lenient(Tone, Tone.WARM) = Tone.WARM
    topics: List[str] = Field(default_factory=list)
    suggested_questions: List[str] = Field(default_factory=list)
    prechat: List[PrechatOut] = Field(default_factory=list)
    decline_text: Text = ""


# --- the conversation step ---------------------------------------------------


class OwnerFact(BaseModel):
    section: lenient(LearnedSection, LearnedSection.ABOUT) = LearnedSection.ABOUT
    text: str = ""


class ConverseOut(BaseModel):
    message: str = ""
    chips: List[str] = Field(default_factory=list)
    # True when the owner is happy to move on from this step.
    step_done: bool = False
    # The owner's answer to the question asked last, in their words, tidied; "" if
    # this message doesn't answer it.
    answer: str = ""
    # Proposed changes. Empty or "unchanged" means no change.
    name: str = ""
    assistant_name: str = ""
    tone: lenient(Tone, Tone.UNCHANGED) = Tone.UNCHANGED
    languages: List[str] = Field(default_factory=list)
    decline_text: str = ""
    design: lenient(DesignChoice, DesignChoice.NONE) = DesignChoice.NONE
    # Details the owner told you in this message, to add to "What we learned".
    owner_facts: List[OwnerFact] = Field(default_factory=list)
    # A stricter safety pack the owner asked for in this message (Q3-fast stop 1): one
    # of the pack ids; empty otherwise. ally-be applies it only when it is stricter.
    safety_pack: str = ""
